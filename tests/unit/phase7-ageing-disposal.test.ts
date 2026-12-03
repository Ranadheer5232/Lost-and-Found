import { describe, it, expect } from "vitest";
import { CustodyEventModel, ItemModel, JobRunModel, UserModel } from "@/server/models";
import { hashPassword } from "@/server/security/password";
import { taxonomyService } from "@/server/services/taxonomyService";
import { itemService } from "@/server/services/itemService";
import { ageingService } from "@/server/services/ageingService";
import { custodyService } from "@/server/services/custodyService";

describe("Phase 7: Unclaimed-Item Ageing & Disposal Workflow", () => {
  it("transitions items through AGEING -> ELIGIBLE_FOR_DISPOSAL -> DISPOSED with category overrides and custody events", async () => {
    const admin = await UserModel.create({
      email: "admin-p7@campus.edu",
      name: "Admin P7",
      passwordHash: await hashPassword("AdminPass123!"),
      role: "ADMIN",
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

    const cat = await taxonomyService.createCategory(
      {
        name: "Umbrellas",
        slug: "umbrellas-p7",
        defaultAgeingNotifyDays: 10,
        defaultAgeingDisposeDays: 20,
        sensitiveTerms: [],
        active: true,
      },
      adminActor.id,
    );
    const loc = await taxonomyService.createLocation(
      {
        name: "North Gate",
        code: "GATE-N",
        building: "Security Booth",
        zone: "North Campus",
        publicAreaLabel: "North Campus",
        active: true,
      },
      adminActor.id,
    );

    await ageingService.upsertPolicy(
      {
        scope: "CATEGORY",
        categoryId: cat._id.toString(),
        notifyAfterDays: 7,
        disposeAfterDays: 14,
        active: true,
      },
      adminActor.id,
    );

    const item = await itemService.createReport(
      {
        type: "FOUND",
        title: "Black Folding Umbrella",
        description: "Found umbrella near gate",
        categoryId: cat._id.toString(),
        locationId: loc._id.toString(),
        occurredAt: new Date(),
        images: [],
        attributes: { color: "Black" },
        privateDetails: { notes: "Torn strap" },
        verificationQuestions: [
          { prompt: "Handle color?", expectedAnswer: "Wood", tolerance: "FUZZY" },
          { prompt: "Any defect?", expectedAnswer: "Torn strap", tolerance: "FUZZY" },
        ],
      },
      adminActor,
    );

    // Simulate 9 days elapsed -> AGEING
    const day9 = new Date(Date.now() + 9 * 24 * 60 * 60 * 1000);
    const sweep1 = await ageingService.runAgeingSweep(day9, adminActor.id);
    expect(sweep1.notifiedCount).toBe(1);

    let updated = await ItemModel.findById(item.id);
    expect(updated?.status).toBe("AGEING");

    // Simulate 16 days elapsed -> ELIGIBLE_FOR_DISPOSAL
    const day16 = new Date(Date.now() + 16 * 24 * 60 * 60 * 1000);
    const sweep2 = await ageingService.runAgeingSweep(day16, adminActor.id);
    expect(sweep2.eligibleCount).toBe(1);

    updated = await ItemModel.findById(item.id);
    expect(updated?.status).toBe("ELIGIBLE_FOR_DISPOSAL");

    // Admin approves disposal
    const disposed = await ageingService.approveDisposal(
      item.id,
      {
        disposition: "DONATED",
        reason: "Unclaimed past 14-day umbrella retention window",
      },
      adminActor,
    );
    expect(disposed.status).toBe("DISPOSED");
    expect(disposed.disposalInfo?.disposition).toBe("DONATED");

    const chainCheck = await custodyService.verifyChain(item.id);
    expect(chainCheck.valid).toBe(true);
    const events = await CustodyEventModel.find({ itemId: item.id }).sort({ sequence: 1 });
    expect(events.map((e) => e.eventType)).toEqual([
      "REPORTED_FOUND",
      "MARKED_AGEING",
      "MARKED_ELIGIBLE_FOR_DISPOSAL",
      "DISPOSED",
    ]);

    const runs = await JobRunModel.find({ jobName: "ageing-sweep" });
    expect(runs.length).toBe(2);
    expect(runs[0]?.status).toBe("SUCCEEDED");
  });
});
