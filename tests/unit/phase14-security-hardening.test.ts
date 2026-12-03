import { describe, it, expect } from "vitest";
import { getStorageProvider } from "@/server/providers/storage";
import { isOriginAllowed } from "@/middleware";
import { getEnv, resetEnvCache } from "@/lib/env";
import { UserModel } from "@/server/models";
import { hashPassword } from "@/server/security/password";
import { taxonomyService } from "@/server/services/taxonomyService";
import { itemService } from "@/server/services/itemService";
import { claimService } from "@/server/services/claimService";
import { adminService } from "@/server/services/adminService";

describe("Phase 14: Security Hardening, CORS, Storage Guards & Service Workflows", () => {
  it("blocks path traversal in LocalStorageProvider and enforces strict CORS origin checks", async () => {
    const storage = getStorageProvider();
    await expect(storage.putObject("../escape.txt", Buffer.from("bad"), "text/plain")).rejects.toThrow(
      /Invalid storage key/,
    );
    await expect(storage.getObject("../../etc/passwd")).rejects.toThrow(/Invalid storage key/);

    process.env.NEXT_PUBLIC_APP_URL = "https://campusverify.edu";
    expect(isOriginAllowed("https://campusverify.edu", "campusverify.edu")).toBe(true);
    expect(isOriginAllowed("https://evil.attacker.com", "campusverify.edu")).toBe(false);
    expect(isOriginAllowed(null, "campusverify.edu")).toBe(true);
  });

  it("covers taxonomy update/delete, security claim review/cancel, role-scoped item DTOs, and user privilege token bumps", async () => {
    const admin = await UserModel.create({
      email: "admin-p14@campus.edu",
      name: "Admin P14",
      passwordHash: await hashPassword("AdminPass123!"),
      role: "ADMIN",
    });
    const student = await UserModel.create({
      email: "student-p14@campus.edu",
      name: "Student P14",
      passwordHash: await hashPassword("UserPass123!"),
      role: "MEMBER",
    });

    const adminActor = {
      id: admin._id.toString(),
      email: admin.email,
      name: admin.name,
      role: "ADMIN" as const,
      tokenVersion: 0,
      forcePasswordReset: false,
      locale: "en" as const,
    };
    const studentActor = {
      id: student._id.toString(),
      email: student.email,
      name: student.name,
      role: "MEMBER" as const,
      tokenVersion: 0,
      forcePasswordReset: false,
      locale: "en" as const,
    };

    const cat = await taxonomyService.createCategory(
      {
        name: "TempCat",
        slug: "temp-cat-p14",
        defaultAgeingNotifyDays: 30,
        defaultAgeingDisposeDays: 60,
        sensitiveTerms: [],
        active: true,
      },
      adminActor.id,
    );
    const updatedCat = await taxonomyService.updateCategory(
      cat._id.toString(),
      { name: "UpdatedCat" },
      adminActor.id,
    );
    expect(updatedCat.name).toBe("UpdatedCat");

    const loc = await taxonomyService.createLocation(
      {
        name: "TempLoc",
        code: "TMP-14",
        building: "Bldg",
        zone: "Zone",
        publicAreaLabel: "Zone",
        active: true,
      },
      adminActor.id,
    );
    const updatedLoc = await taxonomyService.updateLocation(
      loc._id.toString(),
      { building: "Bldg 2" },
      adminActor.id,
    );
    expect(updatedLoc.building).toBe("Bldg 2");

    const lost = await itemService.createReport(
      {
        type: "LOST",
        title: "Blue Scarf",
        description: "Lost knitted scarf near library",
        categoryId: cat._id.toString(),
        locationId: loc._id.toString(),
        occurredAt: new Date(),
        images: [],
        attributes: { color: "Blue" },
      },
      studentActor,
    );

    // Non-owner student cannot view another user's LOST report; reporter & admin can
    const otherActor = { ...studentActor, id: "000000000000000000000099" };
    await expect(itemService.getItemForActor(lost.id, otherActor)).rejects.toThrow(/permission/);

    const repView = await itemService.getItemForActor(lost.id, studentActor);
    expect(repView.visibility).toBe("REPORTER");

    const secView = await itemService.getItemForActor(lost.id, adminActor);
    expect(secView.visibility).toBe("SECURITY");

    const mine = await itemService.getMyReports(studentActor);
    expect(mine.length).toBe(1);

    const found = await itemService.createReport(
      {
        type: "FOUND",
        title: "Red Umbrella",
        description: "Found red umbrella near hall",
        categoryId: cat._id.toString(),
        locationId: loc._id.toString(),
        occurredAt: new Date(),
        images: [],
        attributes: { color: "Red" },
        privateDetails: { notes: "Initials R.T." },
        verificationQuestions: [
          { prompt: "What initials?", expectedAnswer: "R.T.", tolerance: "EXACT" },
          { prompt: "What handle?", expectedAnswer: "Hook", tolerance: "FUZZY" },
        ],
      },
      adminActor,
    );

    const prompts = await itemService.getQuestionPromptsForClaim(found.id);
    const borderline = await claimService.submitVerificationClaim(
      found.id,
      {
        answers: [
          { questionId: prompts[0]!.questionId, answer: "R.T." },
          { questionId: prompts[1]!.questionId, answer: "Wrong" },
        ],
      },
      studentActor,
    );
    expect(borderline.outcome).toBe("NEEDS_REVIEW");

    const secQueue = await claimService.listSecurityClaims("NEEDS_REVIEW");
    expect(secQueue.length).toBe(1);

    const reviewed = await claimService.reviewClaim(
      borderline.claim._id.toString(),
      { decision: "APPROVE", reviewNotes: "Verified student ID in person" },
      adminActor,
    );
    expect(reviewed.status).toBe("VERIFICATION_PASSED");

    const myClaims = await claimService.listMyClaims(studentActor);
    expect(myClaims.length).toBe(1);

    const cancelled = await claimService.cancelClaim(
      borderline.claim._id.toString(),
      studentActor,
    );
    expect(cancelled.status).toBe("CANCELLED");

    // Privilege update bumps tokenVersion
    const usersList = await adminService.listUsers();
    expect(usersList.length).toBe(2);
    const bumped = await adminService.updateUser(
      student._id.toString(),
      { role: "SECURITY" },
      adminActor.id,
    );
    expect(bumped.role).toBe("SECURITY");
    expect(bumped.tokenVersion).toBe(1);

    const logs = await adminService.listAuditLogs();
    expect(logs.length).toBeGreaterThan(0);

    // Clean up temporary taxonomy delete paths
    const tempCat2 = await taxonomyService.createCategory(
      { name: "DelCat", slug: "del-cat-14", defaultAgeingNotifyDays: 30, defaultAgeingDisposeDays: 60, sensitiveTerms: [], active: true },
      adminActor.id,
    );
    await expect(taxonomyService.deleteCategory(tempCat2._id.toString(), adminActor.id)).resolves.toEqual({ deleted: true });
    const tempLoc2 = await taxonomyService.createLocation(
      { name: "DelLoc", code: "DEL-14", building: "B", zone: "Z", publicAreaLabel: "Z", active: true },
      adminActor.id,
    );
    await expect(taxonomyService.deleteLocation(tempLoc2._id.toString(), adminActor.id)).resolves.toEqual({ deleted: true });

    // Reject missing or default/placeholder secrets when running in production
    const prevEnv = {
      NODE_ENV: process.env.NODE_ENV,
      NEXT_PHASE: process.env.NEXT_PHASE,
      AUTH_SECRET: process.env.AUTH_SECRET,
      CRON_SECRET: process.env.CRON_SECRET,
      FIELD_ENCRYPTION_KEYS: process.env.FIELD_ENCRYPTION_KEYS,
    };
    try {
      (process.env as Record<string, string | undefined>).NODE_ENV = "production";
      delete process.env.NEXT_PHASE;
      process.env.AUTH_SECRET = "replace-with-32-plus-char-random-secret-key";
      resetEnvCache();
      expect(() => getEnv()).toThrow(/Insecure or missing production secret/i);
    } finally {
      Object.assign(process.env, prevEnv);
      resetEnvCache();
    }
  });
});
