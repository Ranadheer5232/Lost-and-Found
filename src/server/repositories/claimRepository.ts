import {
  ClaimModel,
  VerificationAttemptModel,
  type IClaim,
  type IVerificationAttempt,
} from "@/server/models";
import type { ClaimStatus } from "@/lib/constants";

export const claimRepository = {
  async findByItemAndClaimant(itemId: string, claimantId: string): Promise<IClaim | null> {
    return ClaimModel.findOne({ itemId, claimantId });
  },

  async findByIdempotencyKey(idempotencyKey: string): Promise<IClaim | null> {
    return ClaimModel.findOne({ idempotencyKey });
  },

  async findById(claimId: string): Promise<IClaim | null> {
    return ClaimModel.findById(claimId);
  },

  async findByClaimant(claimantId: string): Promise<IClaim[]> {
    return ClaimModel.find({ claimantId }).sort({ createdAt: -1 });
  },

  async listForSecurity(status?: ClaimStatus): Promise<IClaim[]> {
    const filter = status ? { status } : {};
    return ClaimModel.find(filter).sort({ createdAt: -1 }).limit(100);
  },

  async createClaim(data: {
    itemId: string;
    claimantId: string;
    status: ClaimStatus;
    verificationScore: number;
    attemptCount: number;
    lockedOut: boolean;
    flaggedForSecurityReview: boolean;
    idempotencyKey?: string;
  }): Promise<IClaim> {
    return ClaimModel.create(data);
  },

  async updateClaimOptimistic(
    claimId: string,
    expectedVersion: number,
    update: Record<string, unknown>,
  ): Promise<IClaim | null> {
    return ClaimModel.findOneAndUpdate(
      { _id: claimId, version: expectedVersion },
      { $set: update, $inc: { version: 1 } },
      { new: true },
    );
  },

  async createAttempt(data: {
    claimId: string;
    itemId: string;
    claimantId: string;
    attemptNumber: number;
    submittedAnswerHashes: string[];
    perQuestionScores: IVerificationAttempt["perQuestionScores"];
    totalScore: number;
    outcome: IVerificationAttempt["outcome"];
  }): Promise<IVerificationAttempt> {
    return VerificationAttemptModel.create(data);
  },
};
