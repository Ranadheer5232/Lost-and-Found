import { describe, it, expect } from "vitest";
import {
  decryptString,
  encryptString,
  hashNormalizedAnswer,
} from "@/server/security/crypto";
import { rotatePrivateDetailKeys } from "@/server/jobs/rotate-keys";
import { itemService } from "@/server/services/itemService";
import { claimService, scoreVerificationAnswer } from "@/server/services/claimService";
import { taxonomyService } from "@/server/services/taxonomyService";
import { ClaimModel, ItemPrivateDetailsModel, UserModel } from "@/server/models";
import { hashPassword } from "@/server/security/password";

describe("Phase 5: Field-Level Encryption, Key Rotation, DTO Redaction & Claim Verification", () => {
  it("encrypts with AES-256-GCM per-record IV and supports key rotation v1 -> v2", async () => {
    const p1 = encryptString("SERIAL-999", "v1");
    const p2 = encryptString("SERIAL-999", "v1");
    expect(p1.iv).not.toBe(p2.iv);
    expect(p1.ciphertext).not.toBe(p2.ciphertext);
    expect(decryptString(p1)).toBe("SERIAL-999");

    const admin = await UserModel.create({
      email: "admin-p5@campus.edu",
      name: "Admin",
      passwordHash: await hashPassword("AdminPass123!"),
      role: "ADMIN",
    });
    const cat = await taxonomyService.createCategory(
      {
        name: "Wallets",
        slug: "wallets-p5",
        defaultAgeingNotifyDays: 30,
        defaultAgeingDisposeDays: 60,
        sensitiveTerms: [],
        active: true,
      },
      admin._id.toString(),
    );
    const loc = await taxonomyService.createLocation(
      {
        name: "Cafeteria West",
        code: "CAFE-W",
        building: "Commons",
        zone: "West Quad",
        publicAreaLabel: "West Quad",
        active: true,
      },
      admin._id.toString(),
    );

    const created = await itemService.createReport(
      {
        type: "FOUND",
        title: "Brown Leather Wallet",
        description: "Found brown wallet near dining hall tables",
        categoryId: cat._id.toString(),
        locationId: loc._id.toString(),
        occurredAt: new Date(),
        images: [],
        attributes: { color: "Brown" },
        privateDetails: { contents: "Student ID ending 4412 and $20" },
        verificationQuestions: [
          { prompt: "Last 4 of ID?", expectedAnswer: "4412", tolerance: "EXACT" },
          { prompt: "What sticker is on the inner sleeve?", expectedAnswer: "Blue dragon", tolerance: "FUZZY" },
        ],
      },
      {
        id: admin._id.toString(),
        email: admin.email,
        name: admin.name,
        role: "ADMIN",
        tokenVersion: 0,
        forcePasswordReset: false,
        locale: "en",
      },
    );

    // Rotate active key from v1 to v2
    process.env.FIELD_ENCRYPTION_ACTIVE_VERSION = "v2";
    const rot = await rotatePrivateDetailKeys();
    expect(rot.rotated).toBe(1);

    const privDoc = await ItemPrivateDetailsModel.findOne({ itemId: created.id });
    expect(privDoc?.keyVersion).toBe("v2");
    expect(privDoc?.verificationQuestions[0]?.answerKeyVersion).toBe("v2");

    // Reset back to v1 for subsequent tests
    process.env.FIELD_ENCRYPTION_ACTIVE_VERSION = "v1";
  });

  it("scores exact and fuzzy answers, enforces 3-attempt lockout, and respects idempotency", async () => {
    const exactHash = hashNormalizedAnswer("A12B");
    expect(scoreVerificationAnswer("a12b!", "A12B", exactHash, "EXACT").matched).toBe(true);
    expect(scoreVerificationAnswer("A12C", "A12B", exactHash, "EXACT").matched).toBe(false);

    const fuzzyHash = hashNormalizedAnswer("Blue Dragon Sticker");
    expect(
      scoreVerificationAnswer("blue dragoon sticker", "Blue Dragon Sticker", fuzzyHash, "FUZZY")
        .matched,
    ).toBe(true);

    const admin = await UserModel.create({
      email: "admin-p5b@campus.edu",
      name: "Admin",
      passwordHash: await hashPassword("AdminPass123!"),
      role: "ADMIN",
    });
    const claimant = await UserModel.create({
      email: "claimant-p5@campus.edu",
      name: "Claimant",
      passwordHash: await hashPassword("UserPass123!"),
      role: "MEMBER",
    });
    const imposter = await UserModel.create({
      email: "imposter-p5@campus.edu",
      name: "Imposter",
      passwordHash: await hashPassword("UserPass123!"),
      role: "MEMBER",
    });

    const cat = await taxonomyService.createCategory(
      {
        name: "Keys",
        slug: "keys-p5",
        defaultAgeingNotifyDays: 30,
        defaultAgeingDisposeDays: 60,
        sensitiveTerms: [],
        active: true,
      },
      admin._id.toString(),
    );
    const loc = await taxonomyService.createLocation(
      {
        name: "Gym Locker Desk",
        code: "GYM-D",
        building: "Recreation Center",
        zone: "South Field",
        publicAreaLabel: "South Field",
        active: true,
      },
      admin._id.toString(),
    );

    const found = await itemService.createReport(
      {
        type: "FOUND",
        title: "Silver Keyring",
        description: "Found keyring with multiple keys",
        categoryId: cat._id.toString(),
        locationId: loc._id.toString(),
        occurredAt: new Date(),
        images: [],
        attributes: { color: "Silver" },
        privateDetails: { engraving: "TOYOTA-99" },
        verificationQuestions: [
          { prompt: "What car brand is on the fob?", expectedAnswer: "Toyota", tolerance: "FUZZY" },
          { prompt: "What keychain charm is attached?", expectedAnswer: "Brass compass", tolerance: "FUZZY" },
        ],
      },
      {
        id: admin._id.toString(),
        email: admin.email,
        name: admin.name,
        role: "ADMIN",
        tokenVersion: 0,
        forcePasswordReset: false,
        locale: "en",
      },
    );

    // Public question endpoint never exposes expected answers
    const prompts = await itemService.getQuestionPromptsForClaim(found.id);
    expect(prompts.length).toBe(2);
    expect(JSON.stringify(prompts)).not.toContain("Toyota");
    expect(JSON.stringify(prompts)).not.toContain("Brass compass");

    const imposterActor = {
      id: imposter._id.toString(),
      email: imposter.email,
      name: imposter.name,
      role: "MEMBER" as const,
      tokenVersion: 0,
      forcePasswordReset: false,
      locale: "en" as const,
    };

    // 3 failed attempts lock out imposter
    for (let i = 1; i <= 3; i++) {
      const attempt = await claimService.submitVerificationClaim(
        found.id,
        {
          answers: prompts.map((p) => ({ questionId: p.questionId, answer: "Wrong answer" })),
        },
        imposterActor,
      );
      expect(attempt.attemptNumber).toBe(i);
      if (i === 3) {
        expect(attempt.lockedOut).toBe(true);
        expect(attempt.claim.status).toBe("NEEDS_REVIEW");
      }
    }

    await expect(
      claimService.submitVerificationClaim(
        found.id,
        {
          answers: prompts.map((p) => ({ questionId: p.questionId, answer: "Toyota" })),
        },
        imposterActor,
      ),
    ).rejects.toThrow(/Maximum verification attempts/);

    // Legitimate owner passes on first try & idempotency key prevents duplicate attempts
    const ownerActor = {
      id: claimant._id.toString(),
      email: claimant.email,
      name: claimant.name,
      role: "MEMBER" as const,
      tokenVersion: 0,
      forcePasswordReset: false,
      locale: "en" as const,
    };

    const idemKey = "idem-owner-claim-1234";
    const pass = await claimService.submitVerificationClaim(
      found.id,
      {
        idempotencyKey: idemKey,
        answers: [
          { questionId: prompts[0]!.questionId, answer: "Toyota" },
          { questionId: prompts[1]!.questionId, answer: "brass compas" },
        ],
      },
      ownerActor,
    );
    expect(pass.outcome).toBe("AUTO_PASSED");
    expect(pass.claim.status).toBe("VERIFICATION_PASSED");

    // Replaying with same idempotency key returns same claim without error
    await claimService.submitVerificationClaim(
      found.id,
      {
        idempotencyKey: idemKey,
        answers: [
          { questionId: prompts[0]!.questionId, answer: "Toyota" },
          { questionId: prompts[1]!.questionId, answer: "brass compas" },
        ],
      },
      ownerActor,
    );
    const ownerClaim = await ClaimModel.findById(pass.claim._id);
    expect(ownerClaim?.attemptCount).toBe(1);

    // Single-letter or tiny substring must never bypass FUZZY verification via contains-shortcut
    const expectedPhone = "Samsung Galaxy S23";
    const expectedPhoneHash = hashNormalizedAnswer(expectedPhone);
    const singleCharAttempt = scoreVerificationAnswer("s", expectedPhone, expectedPhoneHash, "FUZZY");
    expect(singleCharAttempt.matched).toBe(false);
    expect(singleCharAttempt.score).toBeLessThan(20);

    const shortCharAttempt = scoreVerificationAnswer("a", expectedPhone, expectedPhoneHash, "FUZZY");
    expect(shortCharAttempt.matched).toBe(false);
    expect(shortCharAttempt.score).toBeLessThan(20);

    // Genuine >= 60% prefix/substring match still succeeds
    const validFuzzy = scoreVerificationAnswer("Samsung Galaxy", expectedPhone, expectedPhoneHash, "FUZZY");
    expect(validFuzzy.matched).toBe(true);
    expect(validFuzzy.score).toBeGreaterThanOrEqual(85);
  });
});
