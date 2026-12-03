import crypto from "crypto";
import { MAX_OTP_ATTEMPTS, OTP_EXPIRY_MINUTES } from "@/lib/constants";
import { ClaimModel, HandoverModel, ItemModel, MatchModel } from "@/server/models";
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@/server/policies/errors";
import type { AuthenticatedActor } from "@/server/policies/guards";
import { enforceRateLimit } from "@/server/policies/rateLimit";
import { invalidateBoardCache } from "@/server/providers/cache";
import { emitBoardUpdate, getNotificationProvider } from "@/server/providers/notification";
import { getStorageProvider } from "@/server/providers/storage";
import { claimRepository } from "@/server/repositories/claimRepository";
import { taxonomyRepository } from "@/server/repositories/taxonomyRepository";
import { userRepository } from "@/server/repositories/userRepository";
import { sha256Hex } from "@/server/security/password";
import { recordAuditLog } from "./auditService";
import { custodyService } from "./custodyService";
import { validateAndEncodeSignaturePng } from "./imageService";
import { generateHandoverProofPdf } from "./pdfService";

function isMongoDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: number }).code === 11000
  );
}

export const handoverService = {
  async startHandover(
    claimId: string,
    officer: AuthenticatedActor,
    idempotencyKey?: string,
    requestId?: string,
    ip?: string,
  ) {
    if (idempotencyKey) {
      const existing = await HandoverModel.findOne({ idempotencyKey });
      if (existing) {
        return {
          handoverId: existing._id.toString(),
          claimId: existing.claimId.toString(),
          otpExpiresAt: existing.otpExpiresAt,
          status: "HANDOVER_SCHEDULED",
        };
      }
    }

    const claim = await claimRepository.findById(claimId);
    if (!claim) throw new NotFoundError("Claim");
    if (!["VERIFICATION_PASSED", "HANDOVER_SCHEDULED"].includes(claim.status)) {
      throw new ConflictError(
        `Claim must pass verification before handover (current status: ${claim.status})`,
      );
    }

    const item = await ItemModel.findById(claim.itemId);
    if (!item) throw new NotFoundError("Item");
    if (item.status === "RETURNED" || item.status === "DISPOSED") {
      throw new ConflictError(`Item is already ${item.status}`);
    }

    const claimant = await userRepository.findById(claim.claimantId.toString());
    if (!claimant) throw new NotFoundError("Claimant");

    // Atomically transition Claim -> HANDOVER_SCHEDULED BEFORE creating Handover
    // so the unique partial index on Claim(itemId) prevents simultaneous claims and avoids orphan handovers
    let transitionedClaimVersion: number | null = null;
    if (claim.status === "VERIFICATION_PASSED") {
      try {
        const updated = await claimRepository.updateClaimOptimistic(
          claim._id.toString(),
          claim.version,
          { status: "HANDOVER_SCHEDULED" },
        );
        if (!updated) {
          throw new ConflictError("Concurrent claim modification detected");
        }
        transitionedClaimVersion = updated.version;
      } catch (err) {
        if (isMongoDuplicateKeyError(err)) {
          throw new ConflictError(
            "Another claim already has an active or completed handover for this item",
          );
        }
        throw err;
      }
    } else {
      // Already HANDOVER_SCHEDULED (resending OTP): still verify no competing scheduled/completed claim
      const competing = await ClaimModel.findOne({
        itemId: item._id,
        _id: { $ne: claim._id },
        status: { $in: ["HANDOVER_SCHEDULED", "COMPLETED"] },
      });
      if (competing) {
        throw new ConflictError(
          "Another claim already has an active or completed handover for this item",
        );
      }
    }

    const otp = crypto.randomInt(100000, 1000000).toString();
    const otpHash = sha256Hex(otp);
    const otpExpiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);

    let handover;
    try {
      handover = await HandoverModel.findOneAndUpdate(
        { claimId: claim._id },
        {
          $set: {
            itemId: item._id,
            claimantId: claim.claimantId,
            officerId: officer.id,
            otpHash,
            otpExpiresAt,
            otpAttempts: 0,
            otpUsedAt: null,
            ...(idempotencyKey ? { idempotencyKey } : {}),
          },
        },
        { upsert: true, new: true },
      );
    } catch (err) {
      if (transitionedClaimVersion !== null) {
        await claimRepository.updateClaimOptimistic(claim._id.toString(), transitionedClaimVersion, {
          status: "VERIFICATION_PASSED",
        });
      }
      throw err;
    }

    const loc = item.locationId
      ? await taxonomyRepository.findLocationById(item.locationId.toString())
      : null;
    await custodyService.appendEvent({
      itemId: item._id.toString(),
      eventType: "HANDOVER_SCHEDULED",
      actorId: officer.id,
      actorRole: officer.role,
      locationId: item.locationId ? item.locationId.toString() : null,
      locationLabel: loc?.name ?? item.customLocation ?? item.generalArea,
      notes: "Security scheduled supervised handover and issued claimant OTP",
    });

    await getNotificationProvider().notify({
      userId: claimant._id.toString(),
      type: "HANDOVER_OTP",
      title: "Your Handover OTP Code",
      body: `Your 6-digit handover OTP was sent to your email and live session alert (expires in ${OTP_EXPIRY_MINUTES} minutes).`,
      sseBody: `Provide this 6-digit OTP to Campus Security within ${OTP_EXPIRY_MINUTES} minutes: ${otp}`,
      link: `/items/${item._id.toString()}/claim`,
      email: {
        to: claimant.email,
        subject: "CampusVerify Handover OTP",
        text: `Your single-use 6-digit handover OTP for "${item.title}" is ${otp}. It expires in ${OTP_EXPIRY_MINUTES} minutes.`,
        devOtpPreview: otp,
      },
    });

    await recordAuditLog({
      actorId: officer.id,
      actorRole: officer.role,
      action: "HANDOVER_STARTED",
      targetType: "Handover",
      targetId: handover._id.toString(),
      requestId,
      ip,
      metadata: { claimId, itemId: item._id.toString() },
    });

    // Never return raw OTP to the security officer response!
    return {
      handoverId: handover._id.toString(),
      claimId: claim._id.toString(),
      otpExpiresAt,
      status: "HANDOVER_SCHEDULED",
    };
  },

  async completeHandover(
    claimId: string,
    input: {
      otp: string;
      signatureDataUrl: string;
      idCheckNote?: string;
      idempotencyKey?: string;
    },
    officer: AuthenticatedActor,
    requestId?: string,
    ip?: string,
  ) {
    await enforceRateLimit(`otp:claim:${claimId}`, 12, 600);

    if (input.idempotencyKey) {
      const existingCompleted = await HandoverModel.findOne({
        idempotencyKey: input.idempotencyKey,
        completedAt: { $ne: null },
      });
      if (existingCompleted) {
        return {
          handoverId: existingCompleted._id.toString(),
          completedAt: existingCompleted.completedAt,
          proofUrl: `/api/handovers/${claimId}/proof`,
          custodyHeadHash: existingCompleted.custodyHeadHash,
        };
      }
    }

    // Step 1: Validate & Sharp-encode signature PNG BEFORE any DB mutations or OTP consumption
    const cleanSignaturePng = await validateAndEncodeSignaturePng(input.signatureDataUrl);

    const handover = await HandoverModel.findOne({ claimId });
    if (!handover) {
      throw new NotFoundError("Handover session (start handover first)");
    }
    if (handover.otpUsedAt || handover.completedAt) {
      throw new ConflictError("Handover has already been completed");
    }
    if (handover.otpExpiresAt.getTime() < Date.now()) {
      throw new AppError("OTP_EXPIRED", "Handover OTP has expired. Issue a new OTP.", 400);
    }
    if (handover.otpAttempts >= MAX_OTP_ATTEMPTS) {
      throw new ForbiddenError("Maximum OTP attempts exceeded. Issue a new handover OTP.");
    }

    const claim = await claimRepository.findById(claimId);
    if (!claim) throw new NotFoundError("Claim");
    if (!["HANDOVER_SCHEDULED", "VERIFICATION_PASSED"].includes(claim.status)) {
      throw new ConflictError(`Claim cannot complete handover in status ${claim.status}`);
    }

    const item = await ItemModel.findById(claim.itemId);
    if (!item) throw new NotFoundError("Item");
    if (item.status === "RETURNED" || item.status === "DISPOSED") {
      throw new ConflictError(`Item is already ${item.status}`);
    }

    // Step 2: Atomic single-use OTP check & consumption (prevents parallel OTP guess races)
    const now = new Date();
    const submittedHash = sha256Hex(input.otp);
    const matchedHandover = await HandoverModel.findOneAndUpdate(
      {
        _id: handover._id,
        otpHash: submittedHash,
        otpUsedAt: null,
        completedAt: null,
        otpExpiresAt: { $gt: now },
        otpAttempts: { $lt: MAX_OTP_ATTEMPTS },
      },
      { $set: { otpUsedAt: now } },
      { new: true },
    );

    if (!matchedHandover) {
      const latest = await HandoverModel.findById(handover._id);
      if (!latest) throw new NotFoundError("Handover");
      if (latest.otpUsedAt || latest.completedAt) {
        throw new ConflictError("Handover has already been completed");
      }
      if (latest.otpExpiresAt.getTime() <= now.getTime()) {
        throw new AppError("OTP_EXPIRED", "Handover OTP has expired. Issue a new OTP.", 400);
      }

      // Atomic increment prevents parallel guesses from bypassing MAX_OTP_ATTEMPTS
      const incResult = await HandoverModel.findOneAndUpdate(
        {
          _id: handover._id,
          otpUsedAt: null,
          completedAt: null,
          otpAttempts: { $lt: MAX_OTP_ATTEMPTS },
        },
        { $inc: { otpAttempts: 1 } },
        { new: true },
      );
      if (!incResult) {
        throw new ForbiddenError("Maximum OTP attempts exceeded. Issue a new handover OTP.");
      }

      await recordAuditLog({
        actorId: officer.id,
        actorRole: officer.role,
        action: "HANDOVER_OTP_FAILED",
        targetType: "Handover",
        targetId: handover._id.toString(),
        requestId,
        ip,
        metadata: { attempts: incResult.otpAttempts },
      });

      if (incResult.otpAttempts >= MAX_OTP_ATTEMPTS) {
        throw new ForbiddenError("Maximum OTP attempts exceeded. Issue a new handover OTP.");
      }
      throw new AppError(
        "INVALID_OTP",
        `Invalid OTP. ${Math.max(0, MAX_OTP_ATTEMPTS - incResult.otpAttempts)} attempt(s) left.`,
        400,
      );
    }

    // Step 3: Store signature, transition Item + Claim with compensating rollback on failure
    const storage = getStorageProvider();
    const signatureKey = `signatures/${crypto.randomUUID()}.png`;
    let proofPdfKey: string | null = null;
    let lockedItemVersion: number | null = null;
    let updatedClaimVersion: number | null = null;
    const previousItemStatus = item.status;
    const previousClaimStatus = claim.status;

    try {
      await storage.putObject(signatureKey, cleanSignaturePng, "image/png");

      const lockedItem = await ItemModel.findOneAndUpdate(
        { _id: item._id, status: { $ne: "RETURNED" }, version: item.version },
        { $set: { status: "RETURNED", returnedAt: now }, $inc: { version: 1 } },
        { new: true },
      );
      if (!lockedItem) {
        throw new ConflictError("Item was already returned or modified concurrently");
      }
      lockedItemVersion = lockedItem.version;

      const updatedClaim = await claimRepository.updateClaimOptimistic(
        claim._id.toString(),
        claim.version,
        { status: "COMPLETED" },
      );
      if (!updatedClaim) {
        throw new ConflictError("Claim state changed concurrently");
      }
      updatedClaimVersion = updatedClaim.version;

      const [loc, cat, claimant] = await Promise.all([
        item.locationId
          ? taxonomyRepository.findLocationById(item.locationId.toString())
          : Promise.resolve(null),
        taxonomyRepository.findCategoryById(item.categoryId.toString()),
        userRepository.findById(claim.claimantId.toString()),
      ]);

      const custodyEv = await custodyService.appendEvent({
        itemId: item._id.toString(),
        eventType: "HANDOVER_COMPLETED",
        actorId: officer.id,
        actorRole: officer.role,
        locationId: item.locationId ? item.locationId.toString() : null,
        locationLabel: loc?.name ?? item.customLocation ?? "Security Desk",
        notes: `Handover completed with OTP + signature.${input.idCheckNote ? ` ID note: ${input.idCheckNote}` : ""}`,
        occurredAt: now,
      });

      const pdfBuf = await generateHandoverProofPdf({
        handoverId: handover._id.toString(),
        itemId: item._id.toString(),
        itemTitle: item.title,
        itemCategory: cat?.name ?? "General",
        generalArea: item.generalArea,
        claimantName: claimant?.name ?? "Claimant",
        claimantEmail: claimant?.email ?? "",
        officerName: officer.name,
        officerEmail: officer.email,
        idCheckNote: input.idCheckNote,
        completedAt: now,
        custodyHeadHash: custodyEv.hash,
        signaturePng: cleanSignaturePng,
      });

      proofPdfKey = `proofs/handover-${handover._id.toString()}.pdf`;
      await storage.putObject(proofPdfKey, pdfBuf, "application/pdf");

      matchedHandover.signatureKey = signatureKey;
      matchedHandover.idCheckNote = input.idCheckNote ?? null;
      matchedHandover.proofPdfKey = proofPdfKey;
      matchedHandover.custodyHeadHash = custodyEv.hash;
      matchedHandover.completedAt = now;
      if (input.idempotencyKey) {
        matchedHandover.idempotencyKey = input.idempotencyKey;
      }
      await matchedHandover.save();

      // Close any open matched LOST reports belonging to the verified claimant so they no longer remain on the public board
      const linkedMatches = await MatchModel.find({ foundItemId: item._id }).lean();
      const matchedLostIds = linkedMatches.map((m) => m.lostItemId);
      const claimantLostItems =
        matchedLostIds.length > 0
          ? await ItemModel.find({
              _id: { $in: matchedLostIds },
              type: "LOST",
              reportedById: claim.claimantId,
              status: { $nin: ["RETURNED", "DISPOSED"] },
            })
              .select("_id")
              .lean()
          : [];

      if (claimantLostItems.length > 0) {
        const closedLostIds = claimantLostItems.map((li) => li._id);
        await ItemModel.updateMany(
          { _id: { $in: closedLostIds } },
          { $set: { status: "RETURNED", returnedAt: now }, $inc: { version: 1 } },
        );
        await MatchModel.updateMany(
          { foundItemId: item._id, lostItemId: { $in: closedLostIds } },
          { $set: { status: "LINKED" } },
        );
        await MatchModel.updateMany(
          {
            $or: [
              { foundItemId: item._id, lostItemId: { $nin: closedLostIds } },
              { lostItemId: { $in: closedLostIds }, foundItemId: { $ne: item._id } },
            ],
            status: "SUGGESTED",
          },
          { $set: { status: "DISMISSED" } },
        );
        for (const closedLost of claimantLostItems) {
          emitBoardUpdate({
            itemId: closedLost._id.toString(),
            type: "LOST",
            status: "RETURNED",
            action: "UPDATED",
          });
        }
      } else {
        await MatchModel.updateMany(
          { foundItemId: item._id, status: "SUGGESTED" },
          { $set: { status: "DISMISSED" } },
        );
      }

      if (claimant) {
        await getNotificationProvider().notify({
          userId: claimant._id.toString(),
          type: "CLAIM_UPDATE",
          title: "Item Handover Completed",
          body: `Your handover for "${item.title}" is complete. Your signed receipt is ready.`,
          link: `/custody/${item._id.toString()}`,
        });
      }

      await recordAuditLog({
        actorId: officer.id,
        actorRole: officer.role,
        action: "HANDOVER_COMPLETED",
        targetType: "Handover",
        targetId: matchedHandover._id.toString(),
        requestId,
        ip,
        metadata: { claimId, itemId: item._id.toString(), custodyHeadHash: custodyEv.hash },
      });

      invalidateBoardCache();
      emitBoardUpdate({
        itemId: item._id.toString(),
        type: item.type,
        status: "RETURNED",
        action: "UPDATED",
      });

      return {
        handoverId: matchedHandover._id.toString(),
        completedAt: now,
        proofUrl: `/api/handovers/${claimId}/proof`,
        custodyHeadHash: custodyEv.hash,
      };
    } catch (err) {
      // Compensating rollback so failed handovers never leave Item stuck as RETURNED
      if (updatedClaimVersion !== null) {
        await ClaimModel.updateOne(
          { _id: claim._id, version: updatedClaimVersion },
          { $set: { status: previousClaimStatus }, $inc: { version: 1 } },
        ).catch(() => {});
      }
      if (lockedItemVersion !== null) {
        await ItemModel.updateOne(
          { _id: item._id, version: lockedItemVersion },
          { $set: { status: previousItemStatus, returnedAt: null }, $inc: { version: 1 } },
        ).catch(() => {});
      }
      await HandoverModel.updateOne(
        { _id: matchedHandover._id, completedAt: null },
        { $set: { otpUsedAt: null } },
      ).catch(() => {});
      await storage.deleteObject(signatureKey).catch(() => {});
      if (proofPdfKey) {
        await storage.deleteObject(proofPdfKey).catch(() => {});
      }
      throw err;
    }
  },

  async getHandoverProof(claimId: string, actor: AuthenticatedActor) {
    const handover = await HandoverModel.findOne({ claimId });
    if (!handover || !handover.proofPdfKey) {
      throw new NotFoundError("Handover proof PDF");
    }
    if (
      handover.claimantId.toString() !== actor.id &&
      actor.role !== "SECURITY" &&
      actor.role !== "ADMIN"
    ) {
      throw new ForbiddenError("You do not have permission to download this handover proof");
    }
    const obj = await getStorageProvider().getObject(handover.proofPdfKey);
    if (!obj) throw new NotFoundError("Proof file");
    return obj.data;
  },
};
