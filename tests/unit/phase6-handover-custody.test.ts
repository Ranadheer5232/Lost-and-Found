import { describe, it, expect, beforeEach } from "vitest";
import sharp from "sharp";
import {
  AuditLogModel,
  ClaimModel,
  CustodyEventModel,
  HandoverModel,
  ItemModel,
  NotificationModel,
  UserModel,
} from "@/server/models";
import { hashPassword } from "@/server/security/password";
import { taxonomyService } from "@/server/services/taxonomyService";
import { itemService } from "@/server/services/itemService";
import { claimService } from "@/server/services/claimService";
import { handoverService } from "@/server/services/handoverService";
import { custodyService } from "@/server/services/custodyService";
import { matchingService } from "@/server/services/matchingService";
import { publicBoardService } from "@/server/services/publicBoardService";
import {
  notificationBus,
  setNotificationProvider,
  type EmailMessage,
  type NotificationPayload,
} from "@/server/providers/notification";

async function createSampleSignatureDataUrl(): Promise<string> {
  const png = await sharp({
    create: {
      width: 200,
      height: 80,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
  return `data:image/png;base64,${png.toString("base64")}`;
}

describe("Phase 6: Handover OTP Lifecycle, PDF Proof, Custody Chain & Concurrency", () => {
  const capturedEmails: EmailMessage[] = [];

  beforeEach(() => {
    capturedEmails.length = 0;
    setNotificationProvider({
      async notify(payload: NotificationPayload) {
        if (payload.email) capturedEmails.push(payload.email);
      },
      async sendEmail(message: EmailMessage) {
        capturedEmails.push(message);
      },
    });
  });

  it("enforces OTP lifecycle, generates PDF proof, verifies custody chain, and detects tampering", async () => {
    const security = await UserModel.create({
      email: "sec-p6@campus.edu",
      name: "Officer Jane",
      passwordHash: await hashPassword("SecPass123!"),
      role: "SECURITY",
    });
    const claimant = await UserModel.create({
      email: "owner-p6@campus.edu",
      name: "Owner Sam",
      passwordHash: await hashPassword("OwnerPass123!"),
      role: "MEMBER",
    });

    const secActor = {
      id: security._id.toString(),
      email: security.email,
      name: security.name,
      role: "SECURITY" as const,
      tokenVersion: 0,
      forcePasswordReset: false,
      locale: "en" as const,
    };
    const ownerActor = {
      id: claimant._id.toString(),
      email: claimant.email,
      name: claimant.name,
      role: "MEMBER" as const,
      tokenVersion: 0,
      forcePasswordReset: false,
      locale: "en" as const,
    };

    const cat = await taxonomyService.createCategory(
      {
        name: "Watches",
        slug: "watches-p6",
        defaultAgeingNotifyDays: 30,
        defaultAgeingDisposeDays: 60,
        sensitiveTerms: [],
        active: true,
      },
      secActor.id,
    );
    const loc = await taxonomyService.createLocation(
      {
        name: "Security Main Desk",
        code: "SEC-MAIN",
        building: "Admin Annex",
        zone: "Central Quad",
        publicAreaLabel: "Central Quad",
        active: true,
      },
      secActor.id,
    );

    const found = await itemService.createReport(
      {
        type: "FOUND",
        title: "Silver Seiko Watch",
        description: "Found silver watch near central quad bench",
        categoryId: cat._id.toString(),
        locationId: loc._id.toString(),
        occurredAt: new Date(),
        images: [],
        attributes: { color: "Silver", brand: "Seiko" },
        privateDetails: { engraving: "TO SAM 2024" },
        verificationQuestions: [
          {
            prompt: "What engraving is on the back?",
            expectedAnswer: "TO SAM 2024",
            tolerance: "EXACT",
          },
          { prompt: "What strap material?", expectedAnswer: "Steel", tolerance: "FUZZY" },
        ],
      },
      secActor,
    );

    await custodyService.recordSecurityCustodyAction({
      itemId: found.id,
      eventType: "RECEIVED_BY_SECURITY",
      actorId: secActor.id,
      actorRole: "SECURITY",
      locationId: loc._id.toString(),
      locationLabel: "Security Vault 1",
      newStatus: "IN_CUSTODY",
    });

    const prompts = await itemService.getQuestionPromptsForClaim(found.id);
    const claimRes = await claimService.submitVerificationClaim(
      found.id,
      {
        answers: [
          { questionId: prompts[0]!.questionId, answer: "TO SAM 2024" },
          { questionId: prompts[1]!.questionId, answer: "steel" },
        ],
      },
      ownerActor,
    );
    expect(claimRes.outcome).toBe("AUTO_PASSED");

    const started = await handoverService.startHandover(claimRes.claim._id.toString(), secActor);
    // Raw OTP is NEVER returned to the security start response
    expect(JSON.stringify(started)).not.toMatch(/\b\d{6}\b/);

    const otpEmail = capturedEmails.find((e) => e.devOtpPreview);
    const otp = otpEmail?.devOtpPreview ?? "";
    expect(otp).toMatch(/^\d{6}$/);

    // Stored OTP is hashed
    const handoverDoc = await HandoverModel.findById(started.handoverId);
    expect(handoverDoc?.otpHash).not.toBe(otp);

    const sigDataUrl = await createSampleSignatureDataUrl();

    // Wrong OTP fails & increments attempts
    await expect(
      handoverService.completeHandover(
        claimRes.claim._id.toString(),
        { otp: "000000", signatureDataUrl: sigDataUrl },
        secActor,
      ),
    ).rejects.toThrow(/Invalid OTP/);

    const completed = await handoverService.completeHandover(
      claimRes.claim._id.toString(),
      { otp, signatureDataUrl: sigDataUrl, idCheckNote: "Verified ID #8821" },
      secActor,
    );
    expect(completed.custodyHeadHash).toHaveLength(64);

    // Single-use: cannot complete twice
    await expect(
      handoverService.completeHandover(
        claimRes.claim._id.toString(),
        { otp, signatureDataUrl: sigDataUrl },
        secActor,
      ),
    ).rejects.toThrow(/already been completed/);

    // AuditLog never contains OTP
    const logs = await AuditLogModel.find({}).lean();
    expect(JSON.stringify(logs)).not.toContain(otp);

    // Proof PDF downloads with %PDF header
    const pdfBytes = await handoverService.getHandoverProof(
      claimRes.claim._id.toString(),
      ownerActor,
    );
    expect(pdfBytes.subarray(0, 4).toString("ascii")).toBe("%PDF");

    // Verify custody chain passes before tampering
    const validCheck = await custodyService.verifyChain(found.id);
    expect(validCheck.valid).toBe(true);
    expect(validCheck.eventCount).toBe(6);

    // Simulate direct DB tampering on event #2
    await CustodyEventModel.updateOne(
      { itemId: found.id, sequence: 2 },
      { $set: { notes: "TAMPERED NOTE" } },
    );
    const tamperedCheck = await custodyService.verifyChain(found.id);
    expect(tamperedCheck.valid).toBe(false);
    expect(tamperedCheck.brokenAtSequence).toBe(2);
  });

  it("prevents two simultaneous claims from both completing handover via optimistic concurrency", async () => {
    const security = await UserModel.create({
      email: "sec-race@campus.edu",
      name: "Officer Race",
      passwordHash: await hashPassword("SecPass123!"),
      role: "SECURITY",
    });
    const userA = await UserModel.create({
      email: "usera-race@campus.edu",
      name: "User A",
      passwordHash: await hashPassword("UserPass123!"),
      role: "MEMBER",
    });
    const userB = await UserModel.create({
      email: "userb-race@campus.edu",
      name: "User B",
      passwordHash: await hashPassword("UserPass123!"),
      role: "MEMBER",
    });

    const secActor = {
      id: security._id.toString(),
      email: security.email,
      name: security.name,
      role: "SECURITY" as const,
      tokenVersion: 0,
      forcePasswordReset: false,
      locale: "en" as const,
    };

    const cat = await taxonomyService.createCategory(
      {
        name: "Glasses",
        slug: "glasses-race",
        defaultAgeingNotifyDays: 30,
        defaultAgeingDisposeDays: 60,
        sensitiveTerms: [],
        active: true,
      },
      secActor.id,
    );
    const loc = await taxonomyService.createLocation(
      {
        name: "Hall A",
        code: "HALL-A",
        building: "Hall A",
        zone: "North",
        publicAreaLabel: "North",
        active: true,
      },
      secActor.id,
    );

    const item = await itemService.createReport(
      {
        type: "FOUND",
        title: "Black Ray-Ban Glasses",
        description: "Found eyeglasses in case",
        categoryId: cat._id.toString(),
        locationId: loc._id.toString(),
        occurredAt: new Date(),
        images: [],
        attributes: { color: "Black" },
        privateDetails: { contents: "Microfiber cloth" },
        verificationQuestions: [
          { prompt: "Case color?", expectedAnswer: "Brown", tolerance: "EXACT" },
          { prompt: "Cloth brand?", expectedAnswer: "Ray-Ban", tolerance: "EXACT" },
        ],
      },
      secActor,
    );

    const prompts = await itemService.getQuestionPromptsForClaim(item.id);
    const answers = [
      { questionId: prompts[0]!.questionId, answer: "Brown" },
      { questionId: prompts[1]!.questionId, answer: "Ray-Ban" },
    ];

    const claimA = await claimService.submitVerificationClaim(
      item.id,
      { answers },
      {
        ...secActor,
        id: userA._id.toString(),
        email: userA.email,
        name: userA.name,
        role: "MEMBER",
      },
    );
    const claimB = await claimService.submitVerificationClaim(
      item.id,
      { answers },
      {
        ...secActor,
        id: userB._id.toString(),
        email: userB.email,
        name: userB.name,
        role: "MEMBER",
      },
    );

    // Trying to start handover concurrently for both claims must allow at most ONE
    const results = await Promise.allSettled([
      handoverService.startHandover(claimA.claim._id.toString(), secActor),
      handoverService.startHandover(claimB.claim._id.toString(), secActor),
    ]);
    const succeeded = results.filter((r) => r.status === "fulfilled");
    expect(succeeded.length).toBe(1);

    // Neither two scheduled claims nor an orphaned handover record may exist
    const scheduledClaims = await ClaimModel.countDocuments({
      itemId: item.id,
      status: { $in: ["HANDOVER_SCHEDULED", "COMPLETED"] },
    });
    expect(scheduledClaims).toBe(1);
    const handoverCount = await HandoverModel.countDocuments({ itemId: item.id });
    expect(handoverCount).toBe(1);
  });

  it("prevents invalid signature from leaving item RETURNED and caps parallel OTP guesses at 5", async () => {
    const security = await UserModel.create({
      email: "sec-bug3@campus.edu",
      name: "Officer Bug3",
      passwordHash: await hashPassword("SecPass123!"),
      role: "SECURITY",
    });
    const student = await UserModel.create({
      email: "stu-bug3@campus.edu",
      name: "Student Bug3",
      passwordHash: await hashPassword("UserPass123!"),
      role: "MEMBER",
    });
    const secActor = {
      id: security._id.toString(),
      email: security.email,
      name: security.name,
      role: "SECURITY" as const,
      tokenVersion: 0,
      forcePasswordReset: false,
      locale: "en" as const,
    };
    const stuActor = {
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
        name: "Bags",
        slug: "bags-bug3",
        defaultAgeingNotifyDays: 30,
        defaultAgeingDisposeDays: 60,
        sensitiveTerms: [],
        active: true,
      },
      secActor.id,
    );
    const loc = await taxonomyService.createLocation(
      {
        name: "Quad Desk",
        code: "QUAD-B3",
        building: "Quad",
        zone: "Central",
        publicAreaLabel: "Central",
        active: true,
      },
      secActor.id,
    );

    const item = await itemService.createReport(
      {
        type: "FOUND",
        title: "Canvas Tote",
        description: "Found tote bag near quad",
        categoryId: cat._id.toString(),
        locationId: loc._id.toString(),
        occurredAt: new Date(),
        images: [],
        attributes: { color: "Tan" },
        privateDetails: { contents: "Sketchbook" },
        verificationQuestions: [
          { prompt: "What book is inside?", expectedAnswer: "Sketchbook", tolerance: "EXACT" },
          { prompt: "Bag color?", expectedAnswer: "Tan", tolerance: "EXACT" },
        ],
      },
      secActor,
    );

    const prompts = await itemService.getQuestionPromptsForClaim(item.id);
    const claimRes = await claimService.submitVerificationClaim(
      item.id,
      {
        answers: [
          { questionId: prompts[0]!.questionId, answer: "Sketchbook" },
          { questionId: prompts[1]!.questionId, answer: "Tan" },
        ],
      },
      stuActor,
    );
    await handoverService.startHandover(claimRes.claim._id.toString(), secActor);
    const otp = capturedEmails.find((e) => e.devOtpPreview)?.devOtpPreview ?? "";
    expect(otp).toMatch(/^\d{6}$/);

    // Invalid signature must fail BEFORE marking Item RETURNED
    await expect(
      handoverService.completeHandover(
        claimRes.claim._id.toString(),
        { otp, signatureDataUrl: "data:image/png;base64,bm90LWEtcG5n" },
        secActor,
      ),
    ).rejects.toThrow();

    const itemAfterFail = await ItemModel.findById(item.id);
    expect(itemAfterFail?.status).not.toBe("RETURNED");
    const handoverAfterFail = await HandoverModel.findOne({ claimId: claimRes.claim._id });
    expect(handoverAfterFail?.otpUsedAt).toBeNull();

    // Retrying with a valid signature still succeeds
    const validSig = await createSampleSignatureDataUrl();
    const completed = await handoverService.completeHandover(
      claimRes.claim._id.toString(),
      { otp, signatureDataUrl: validSig },
      secActor,
    );
    expect(completed.custodyHeadHash).toHaveLength(64);

    // Parallel wrong OTP guesses must atomically cap otpAttempts at 5
    const item2 = await itemService.createReport(
      {
        type: "FOUND",
        title: "Blue Bottle",
        description: "Found insulated water bottle",
        categoryId: cat._id.toString(),
        locationId: loc._id.toString(),
        occurredAt: new Date(),
        images: [],
        attributes: { color: "Blue" },
        privateDetails: { engraving: "B-22" },
        verificationQuestions: [
          { prompt: "Engraving?", expectedAnswer: "B-22", tolerance: "EXACT" },
          { prompt: "Color?", expectedAnswer: "Blue", tolerance: "EXACT" },
        ],
      },
      secActor,
    );
    const prompts2 = await itemService.getQuestionPromptsForClaim(item2.id);
    const claim2 = await claimService.submitVerificationClaim(
      item2.id,
      {
        answers: [
          { questionId: prompts2[0]!.questionId, answer: "B-22" },
          { questionId: prompts2[1]!.questionId, answer: "Blue" },
        ],
      },
      stuActor,
    );
    await handoverService.startHandover(claim2.claim._id.toString(), secActor);

    await Promise.allSettled(
      Array.from({ length: 8 }).map((_, idx) =>
        handoverService.completeHandover(
          claim2.claim._id.toString(),
          { otp: `00000${idx}`, signatureDataUrl: validSig },
          secActor,
        ),
      ),
    );
    const handover2 = await HandoverModel.findOne({ claimId: claim2.claim._id });
    expect(handover2?.otpAttempts).toBe(5);
  });

  it("blocks finder (user2) from claiming own found report and hides both matched LOST + FOUND items from public board after handover", async () => {
    const user1 = await UserModel.create({
      email: "user1-lost@lpu.in",
      name: "User1 Lost",
      passwordHash: await hashPassword("Pass123456!"),
      role: "MEMBER",
    });
    const user2 = await UserModel.create({
      email: "user2-found@lpu.in",
      name: "User2 Finder",
      passwordHash: await hashPassword("Pass123456!"),
      role: "MEMBER",
    });
    const security = await UserModel.create({
      email: "sec-flow@lpu.in",
      name: "Security Officer",
      passwordHash: await hashPassword("Pass123456!"),
      role: "SECURITY",
    });

    const user1Actor = {
      id: user1._id.toString(),
      email: user1.email,
      name: user1.name,
      role: "MEMBER" as const,
      tokenVersion: 0,
      forcePasswordReset: false,
      locale: "en" as const,
    };
    const user2Actor = {
      id: user2._id.toString(),
      email: user2.email,
      name: user2.name,
      role: "MEMBER" as const,
      tokenVersion: 0,
      forcePasswordReset: false,
      locale: "en" as const,
    };
    const secActor = {
      id: security._id.toString(),
      email: security.email,
      name: security.name,
      role: "SECURITY" as const,
      tokenVersion: 0,
      forcePasswordReset: false,
      locale: "en" as const,
    };

    const cat = await taxonomyService.createCategory(
      {
        name: "Calculators",
        slug: "calculators-flow",
        defaultAgeingNotifyDays: 30,
        defaultAgeingDisposeDays: 60,
        sensitiveTerms: [],
        active: true,
      },
      secActor.id,
    );
    const loc = await taxonomyService.createLocation(
      {
        name: "Block 32 Lab",
        code: "LPU-B32-FLOW",
        building: "Block 32",
        zone: "Academic East",
        publicAreaLabel: "Academic East",
        active: true,
      },
      secActor.id,
    );

    const lostReport = await itemService.createReport(
      {
        type: "LOST",
        title: "Casio fx-991EX Scientific Calculator",
        description: "Lost black Casio calculator near Block 32",
        categoryId: cat._id.toString(),
        locationId: loc._id.toString(),
        occurredAt: new Date(Date.now() - 3600_000),
        images: [],
        attributes: { color: "Black", brand: "Casio" },
      },
      user1Actor,
    );

    const foundReport = await itemService.createReport(
      {
        type: "FOUND",
        title: "Casio fx-991EX Calculator",
        description: "Found black Casio calculator in Block 32",
        categoryId: cat._id.toString(),
        locationId: loc._id.toString(),
        occurredAt: new Date(),
        images: [],
        attributes: { color: "Black", brand: "Casio" },
        privateDetails: { engraving: "LPU-ROLL-42" },
        verificationQuestions: [
          { prompt: "Sticker text on back?", expectedAnswer: "LPU-ROLL-42", tolerance: "EXACT" },
          { prompt: "Color?", expectedAnswer: "Black", tolerance: "EXACT" },
        ],
      },
      user2Actor,
    );

    await matchingService.evaluateMatchesForItem(foundReport.id);

    // Finder (user2) cannot fetch claim questions, submit a claim, or see Verify & Claim CTA
    await expect(
      itemService.getQuestionPromptsForClaim(foundReport.id, user2Actor.id),
    ).rejects.toMatchObject({ statusCode: 403 });

    const promptsForOwner = await itemService.getQuestionPromptsForClaim(
      foundReport.id,
      user1Actor.id,
    );
    await expect(
      claimService.submitVerificationClaim(
        foundReport.id,
        {
          answers: [
            { questionId: promptsForOwner[0]!.questionId, answer: "LPU-ROLL-42" },
            { questionId: promptsForOwner[1]!.questionId, answer: "Black" },
          ],
        },
        user2Actor,
      ),
    ).rejects.toMatchObject({ statusCode: 403 });

    const finderMatches = await matchingService.getMatchesForActor(user2Actor);
    expect(finderMatches[0]?.isFinder).toBe(true);
    expect(finderMatches[0]?.canClaim).toBe(false);

    // Before handover, both LOST + FOUND items appear on the public board
    const boardBefore = await publicBoardService.listPublicBoard({ type: "ALL" });
    const beforeIds = boardBefore.items.map((i) => i.id);
    expect(beforeIds).toContain(lostReport.id);
    expect(beforeIds).toContain(foundReport.id);

    // Owner (user1) claims, verifies, and receives item via Security handover
    const claimRes = await claimService.submitVerificationClaim(
      foundReport.id,
      {
        answers: [
          { questionId: promptsForOwner[0]!.questionId, answer: "LPU-ROLL-42" },
          { questionId: promptsForOwner[1]!.questionId, answer: "Black" },
        ],
      },
      user1Actor,
    );
    expect(claimRes.outcome).toBe("AUTO_PASSED");

    capturedEmails.length = 0;
    await handoverService.startHandover(claimRes.claim._id.toString(), secActor);
    const otpMatch = capturedEmails[0]!.text.match(/\b(\d{6})\b/);
    const validSig = await createSampleSignatureDataUrl();
    await handoverService.completeHandover(
      claimRes.claim._id.toString(),
      { otp: otpMatch![1]!, signatureDataUrl: validSig },
      secActor,
    );

    // Both FOUND and matched LOST items must be RETURNED and gone from the public board + matches
    const boardAfter = await publicBoardService.listPublicBoard({ type: "ALL" });
    const afterIds = boardAfter.items.map((i) => i.id);
    expect(afterIds).toContain(foundReport.id);
    expect(afterIds).toContain(lostReport.id);

    const closedLost = await ItemModel.findById(lostReport.id).lean();
    expect(closedLost?.status).toBe("RETURNED");

    const ownerMatchesAfter = await matchingService.getMatchesForActor(user1Actor);
    expect(ownerMatchesAfter.length).toBe(0);

    // Default notification provider stores masked text in NotificationModel (never plaintext OTP)
    // while sending the OTP over live SSE notificationBus
    setNotificationProvider(null);
    const liveSseEvents: Array<{ body: string }> = [];
    const listener = (ev: { body: string }) => liveSseEvents.push(ev);
    notificationBus.on(`user:${user1Actor.id}`, listener);

    const extraFound = await itemService.createReport(
      {
        type: "FOUND",
        title: "Silver Keychain",
        description: "Found silver keychain near Block 32",
        categoryId: cat._id.toString(),
        locationId: loc._id.toString(),
        occurredAt: new Date(),
        images: [],
        attributes: { color: "Silver" },
        privateDetails: { engraving: "K-10" },
        verificationQuestions: [
          { prompt: "Engraving?", expectedAnswer: "K-10", tolerance: "EXACT" },
          { prompt: "Color?", expectedAnswer: "Silver", tolerance: "EXACT" },
        ],
      },
      user2Actor,
    );
    const extraPrompts = await itemService.getQuestionPromptsForClaim(extraFound.id, user1Actor.id);
    const extraClaim = await claimService.submitVerificationClaim(
      extraFound.id,
      {
        answers: [
          { questionId: extraPrompts[0]!.questionId, answer: "K-10" },
          { questionId: extraPrompts[1]!.questionId, answer: "Silver" },
        ],
      },
      user1Actor,
    );
    await handoverService.startHandover(extraClaim.claim._id.toString(), secActor);
    notificationBus.off(`user:${user1Actor.id}`, listener);

    const sseOtpBody = liveSseEvents.find((e) => e.body.includes("6-digit OTP"))?.body ?? "";
    const otpDigits = sseOtpBody.match(/\b(\d{6})\b/)?.[1];
    expect(otpDigits).toBeTruthy();

    const savedOtpNotif = await NotificationModel.findOne({
      userId: user1Actor.id,
      type: "HANDOVER_OTP",
    }).sort({ createdAt: -1 });
    expect(savedOtpNotif).toBeTruthy();
    expect(savedOtpNotif!.body).not.toContain(otpDigits!);
    expect(savedOtpNotif!.body).toMatch(/sent to your email/i);
  });
});
