import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import { VERIFICATION_OUTCOMES, type VerificationOutcome } from "@/lib/constants";

export interface IQuestionVerificationResult {
  questionId: string;
  score: number;
  matched: boolean;
}

export interface IVerificationAttempt extends Document {
  claimId: Types.ObjectId;
  itemId: Types.ObjectId;
  claimantId: Types.ObjectId;
  attemptNumber: number;
  submittedAnswerHashes: string[];
  perQuestionScores: IQuestionVerificationResult[];
  totalScore: number;
  outcome: VerificationOutcome;
  createdAt: Date;
}

const verificationAttemptSchema = new Schema<IVerificationAttempt>(
  {
    claimId: { type: Schema.Types.ObjectId, ref: "Claim", required: true, index: true },
    itemId: { type: Schema.Types.ObjectId, ref: "Item", required: true },
    claimantId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    attemptNumber: { type: Number, required: true, min: 1 },
    submittedAnswerHashes: { type: [String], default: [] },
    perQuestionScores: {
      type: [
        {
          questionId: { type: String, required: true },
          score: { type: Number, required: true },
          matched: { type: Boolean, required: true },
        },
      ],
      default: [],
    },
    totalScore: { type: Number, required: true, min: 0, max: 100 },
    outcome: { type: String, enum: VERIFICATION_OUTCOMES, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

verificationAttemptSchema.index({ itemId: 1, claimantId: 1, attemptNumber: 1 }, { unique: true });

export const VerificationAttemptModel: Model<IVerificationAttempt> =
  mongoose.models.VerificationAttempt ||
  mongoose.model<IVerificationAttempt>("VerificationAttempt", verificationAttemptSchema);
