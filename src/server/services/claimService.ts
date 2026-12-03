import {
  DEFAULT_AUTO_PASS_THRESHOLD,
  DEFAULT_REVIEW_THRESHOLD,
  MAX_CLAIM_ATTEMPTS,
  type AnswerTolerance,
  type ClaimStatus,
  type VerificationOutcome,
} from "@/lib/constants";
import { ItemModel } from "@/server/models";
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@/server/policies/errors";
import type { AuthenticatedActor } from "@/server/policies/guards";
import { enforceRateLimit } from "@/server/policies/rateLimit";
import { getNotificationProvider } from "@/server/providers/notification";
import { claimRepository } from "@/server/repositories/claimRepository";
import { itemRepository } from "@/server/repositories/itemRepository";
import { taxonomyRepository } from "@/server/repositories/taxonomyRepository";
import {
  decryptString,
  hashNormalizedAnswer,
  normalizeAnswerText,
} from "@/server/security/crypto";
import type { ReviewClaimInput, SubmitClaimInput } from "@/server/validators/claim";
import { recordAuditLog } from "./auditService";
import { custodyService } from "./custodyService";

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0]!;
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j]!;
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j]! + 1, dp[j - 1]! + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n]!;
}

export function scoreVerificationAnswer(
  submitted: string,
  expectedPlain: string,
  expectedHash: string,
  tolerance: AnswerTolerance,
): { score: number; matched: boolean } {
  const subHash = hashNormalizedAnswer(submitted);
  if (subHash === expectedHash) {
    return { score: 100, matched: true };
  }
  if (tolerance === "EXACT") {
    return { score: 0, matched: false };
  }

  const normSub = normalizeAnswerText(submitted);
  const normExp = normalizeAnswerText(expectedPlain);
  if (!normSub || !normExp) {
    return { score: 0, matched: false };
  }

  if (normSub.includes(normExp) || normExp.includes(normSub)) {
    const ratio = Math.min(normSub.length, normExp.length) / Math.max(normSub.length, normExp.length);
    if (ratio >= 0.6) {
      const score = Math.round(Math.max(85, ratio * 100));
      return { score, matched: true };
    }
  }

  const dist = levenshtein(normSub, normExp);
  const maxLen = Math.max(normSub.length, normExp.length);
  const levScore = Math.round(((maxLen - dist) / maxLen) * 100);

  const subTokens = new Set(normSub.split(" "));
  const expTokens = new Set(normExp.split(" "));
  let overlap = 0;
  for (const t of expTokens) {
    if (subTokens.has(t)) overlap++;
  }
  const tokenScore = Math.round((overlap / Math.max(1, expTokens.size)) * 100);

  const best = Math.max(levScore, tokenScore);
  return { score: best, matched: best >= 75 };
}

export function classifyVerificationOutcome(score: number): VerificationOutcome {
  if (score >= DEFAULT_AUTO_PASS_THRESHOLD) return "AUTO_PASSED";
  if (score >= DEFAULT_REVIEW_THRESHOLD) return "NEEDS_REVIEW";
  return "FAILED";
}

export const claimService = {
  async submitVerificationClaim(
    itemId: string,
    input: SubmitClaimInput,
    actor: AuthenticatedActor,
    requestId?: string,
    ip?: string,
  ) {
    await enforceRateLimit(`claim:user:${actor.id}`, 15, 3600);

    if (input.idempotencyKey) {
      const existingIdem = await claimRepository.findByIdempotencyKey(input.idempotencyKey);
      if (existingIdem) {
        if (existingIdem.claimantId.toString() !== actor.id) {
          throw new ConflictError("Idempotency key belongs to another actor");
        }
        return {
          claim: existingIdem,
          outcome: classifyVerificationOutcome(existingIdem.verificationScore),
          totalScore: existingIdem.verificationScore,
          attemptNumber: existingIdem.attemptCount,
          remainingAttempts: Math.max(0, MAX_CLAIM_ATTEMPTS - existingIdem.attemptCount),
          lockedOut: existingIdem.lockedOut,
        };
      }
    }

    const item = await itemRepository.findById(itemId);
    if (!item || item.type !== "FOUND") {
      throw new NotFoundError("Found item");
    }
    if (item.reportedById.toString() === actor.id) {
      throw new ForbiddenError(
        "You reported this found item, so you cannot submit an ownership claim on it.",
      );
    }
    if (["RETURNED", "DISPOSED"].includes(item.status)) {
      throw new AppError("ITEM_CLOSED", "This item is no longer open for claims", 400);
    }

    const privDoc = await itemRepository.findPrivateDetailsByItemId(itemId);
    if (!privDoc || privDoc.verificationQuestions.length === 0) {
      throw new AppError("NO_QUESTIONS", "Item has no verification questions", 400);
    }

    let claim = await claimRepository.findByItemAndClaimant(itemId, actor.id);
    if (claim) {
      if (claim.lockedOut || claim.attemptCount >= MAX_CLAIM_ATTEMPTS) {
        throw new ForbiddenError(
          "Maximum verification attempts reached. This claim is locked for Security review.",
        );
      }
      if (["VERIFICATION_PASSED", "HANDOVER_SCHEDULED", "COMPLETED"].includes(claim.status)) {
        throw new ConflictError(`Claim is already in status ${claim.status}`);
      }
    }

    const answerMap = new Map(input.answers.map((a) => [a.questionId, a.answer]));
    const perQuestionScores = privDoc.verificationQuestions.map((q) => {
      const submitted = answerMap.get(q.questionId) ?? "";
      const expectedPlain = decryptString({
        keyVersion: q.answerKeyVersion,
        iv: q.answerIv,
        authTag: q.answerAuthTag,
        ciphertext: q.answerCiphertext,
      });
      const res = scoreVerificationAnswer(submitted, expectedPlain, q.answerHash, q.tolerance);
      return {
        questionId: q.questionId,
        score: res.score,
        matched: res.matched,
      };
    });

    const totalScore = Math.round(
      perQuestionScores.reduce((acc, q) => acc + q.score, 0) / perQuestionScores.length,
    );
    const outcome = classifyVerificationOutcome(totalScore);
    const attemptNumber = (claim?.attemptCount ?? 0) + 1;
    const lockedOut = outcome !== "AUTO_PASSED" && attemptNumber >= MAX_CLAIM_ATTEMPTS;

    let nextStatus: ClaimStatus;
    let flagged = false;
    if (outcome === "AUTO_PASSED") {
      nextStatus = "VERIFICATION_PASSED";
    } else if (outcome === "NEEDS_REVIEW" || lockedOut) {
      nextStatus = "NEEDS_REVIEW";
      flagged = true;
    } else {
      nextStatus = "SUBMITTED";
    }

    if (!claim) {
      claim = await claimRepository.createClaim({
        itemId,
        claimantId: actor.id,
        status: nextStatus,
        verificationScore: totalScore,
        attemptCount: attemptNumber,
        lockedOut,
        flaggedForSecurityReview: flagged,
        idempotencyKey: input.idempotencyKey,
      });
    } else {
      const updated = await claimRepository.updateClaimOptimistic(claim._id.toString(), claim.version, {
        status: nextStatus,
        verificationScore: totalScore,
        attemptCount: attemptNumber,
        lockedOut,
        flaggedForSecurityReview: flagged || claim.flaggedForSecurityReview,
        ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      });
      if (!updated) {
        throw new ConflictError("Claim was modified concurrently. Please retry.");
      }
      claim = updated;
    }

    await claimRepository.createAttempt({
      claimId: claim._id.toString(),
      itemId,
      claimantId: actor.id,
      attemptNumber,
      submittedAnswerHashes: input.answers.map((a) => hashNormalizedAnswer(a.answer)),
      perQuestionScores,
      totalScore,
      outcome,
    });

    const loc = item.locationId
      ? await taxonomyRepository.findLocationById(item.locationId.toString())
      : null;
    const locId = item.locationId ? item.locationId.toString() : null;
    const locLabel = loc?.name ?? item.customLocation ?? item.generalArea;
    if (attemptNumber === 1) {
      await custodyService.appendEvent({
        itemId,
        eventType: "CLAIM_SUBMITTED",
        actorId: actor.id,
        actorRole: actor.role,
        locationId: locId,
        locationLabel: locLabel,
        notes: `Claim #${claim._id.toString()} submitted (attempt 1)`,
      });
    }

    if (outcome === "AUTO_PASSED") {
      await custodyService.appendEvent({
        itemId,
        eventType: "VERIFIED",
        actorId: actor.id,
        actorRole: actor.role,
        locationId: locId,
        locationLabel: locLabel,
        notes: `Automated ownership verification passed (score ${totalScore}%)`,
      });
      await ItemModel.updateOne(
        { _id: item._id, status: { $in: ["REPORTED", "IN_CUSTODY", "MATCHED", "AGEING"] } },
        { $set: { status: "CLAIMED" }, $inc: { version: 1 } },
      );
    }

    await getNotificationProvider().notify({
      userId: actor.id,
      type: "CLAIM_UPDATE",
      title: `Claim status: ${nextStatus}`,
      body:
        outcome === "AUTO_PASSED"
          ? `Ownership verified (${totalScore}%). Campus Security can now schedule your handover.`
          : lockedOut
            ? `Verification score ${totalScore}%. Maximum attempts reached; flagged for Security review.`
            : `Verification score ${totalScore}%. ${MAX_CLAIM_ATTEMPTS - attemptNumber} attempt(s) remaining.`,
      link: `/items/${itemId}/claim`,
    });

    await recordAuditLog({
      actorId: actor.id,
      actorRole: actor.role,
      action: "CLAIM_VERIFICATION_ATTEMPT",
      targetType: "Claim",
      targetId: claim._id.toString(),
      requestId,
      ip,
      metadata: {
        itemId,
        attemptNumber,
        totalScore,
        outcome,
        lockedOut,
      },
    });

    return {
      claim,
      outcome,
      totalScore,
      attemptNumber,
      remainingAttempts: Math.max(0, MAX_CLAIM_ATTEMPTS - attemptNumber),
      lockedOut,
    };
  },

  async reviewClaim(
    claimId: string,
    input: ReviewClaimInput,
    officer: AuthenticatedActor,
    requestId?: string,
    ip?: string,
  ) {
    const claim = await claimRepository.findById(claimId);
    if (!claim) throw new NotFoundError("Claim");

    if (["COMPLETED", "CANCELLED"].includes(claim.status)) {
      throw new ConflictError(`Cannot review claim in status ${claim.status}`);
    }

    const expectedVersion = input.version ?? claim.version;
    const nextStatus: ClaimStatus =
      input.decision === "APPROVE" ? "VERIFICATION_PASSED" : "REJECTED";

    const updated = await claimRepository.updateClaimOptimistic(claimId, expectedVersion, {
      status: nextStatus,
      reviewedById: officer.id,
      reviewNotes: input.reviewNotes,
    });
    if (!updated) {
      throw new ConflictError("Claim state changed concurrently. Refresh and retry.");
    }

    const item = await itemRepository.findById(claim.itemId.toString());
    if (item) {
      const loc = item.locationId
        ? await taxonomyRepository.findLocationById(item.locationId.toString())
        : null;
      await custodyService.appendEvent({
        itemId: item._id.toString(),
        eventType: input.decision === "APPROVE" ? "VERIFIED" : "CLAIM_REJECTED",
        actorId: officer.id,
        actorRole: officer.role,
        locationId: item.locationId ? item.locationId.toString() : null,
        locationLabel: loc?.name ?? item.customLocation ?? item.generalArea,
        notes: `Security review: ${input.decision} — ${input.reviewNotes}`,
      });
      if (input.decision === "APPROVE") {
        await ItemModel.updateOne(
          { _id: item._id, status: { $in: ["REPORTED", "IN_CUSTODY", "MATCHED", "AGEING"] } },
          { $set: { status: "CLAIMED" }, $inc: { version: 1 } },
        );
      }
    }

    await getNotificationProvider().notify({
      userId: claim.claimantId.toString(),
      type: "CLAIM_UPDATE",
      title: `Claim ${input.decision === "APPROVE" ? "Approved" : "Rejected"}`,
      body: input.reviewNotes,
      link: `/items/${claim.itemId.toString()}/claim`,
    });

    await recordAuditLog({
      actorId: officer.id,
      actorRole: officer.role,
      action: `CLAIM_REVIEW_${input.decision}`,
      targetType: "Claim",
      targetId: claimId,
      requestId,
      ip,
    });

    return updated;
  },

  async cancelClaim(claimId: string, actor: AuthenticatedActor, requestId?: string) {
    const claim = await claimRepository.findById(claimId);
    if (!claim) throw new NotFoundError("Claim");
    if (claim.claimantId.toString() !== actor.id && actor.role !== "ADMIN") {
      throw new ForbiddenError("Only the claimant can cancel this claim");
    }
    if (claim.status === "COMPLETED") {
      throw new ConflictError("Completed claims cannot be cancelled");
    }
    const updated = await claimRepository.updateClaimOptimistic(claimId, claim.version, {
      status: "CANCELLED",
    });
    if (!updated) throw new ConflictError("Concurrent claim update detected");
    await recordAuditLog({
      actorId: actor.id,
      actorRole: actor.role,
      action: "CLAIM_CANCELLED",
      targetType: "Claim",
      targetId: claimId,
      requestId,
    });
    return updated;
  },

  async listMyClaims(actor: AuthenticatedActor) {
    const claims = await claimRepository.findByClaimant(actor.id);
    const itemIds = claims.map((c) => c.itemId);
    const items = await ItemModel.find({ _id: { $in: itemIds } })
      .select("title generalArea status type")
      .lean();
    const itemMap = new Map(items.map((i) => [String(i._id), i]));
    return claims.map((c) => ({
      id: c._id.toString(),
      itemId: c.itemId.toString(),
      item: itemMap.get(c.itemId.toString()) ?? null,
      status: c.status,
      verificationScore: c.verificationScore,
      attemptCount: c.attemptCount,
      lockedOut: c.lockedOut,
      version: c.version,
      createdAt: c.createdAt,
    }));
  },

  async listSecurityClaims(status?: ClaimStatus) {
    const claims = await claimRepository.listForSecurity(status);
    const itemIds = claims.map((c) => c.itemId);
    const items = await ItemModel.find({ _id: { $in: itemIds } })
      .select("title generalArea status type")
      .lean();
    const itemMap = new Map(items.map((i) => [String(i._id), i]));
    return claims.map((c) => ({
      id: c._id.toString(),
      itemId: c.itemId.toString(),
      claimantId: c.claimantId.toString(),
      item: itemMap.get(c.itemId.toString()) ?? null,
      status: c.status,
      verificationScore: c.verificationScore,
      attemptCount: c.attemptCount,
      lockedOut: c.lockedOut,
      flaggedForSecurityReview: c.flaggedForSecurityReview,
      reviewNotes: c.reviewNotes,
      version: c.version,
      createdAt: c.createdAt,
    }));
  },
};
