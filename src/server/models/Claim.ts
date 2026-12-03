import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import { CLAIM_STATUSES, type ClaimStatus } from "@/lib/constants";

export interface IClaim extends Document {
  itemId: Types.ObjectId;
  claimantId: Types.ObjectId;
  status: ClaimStatus;
  verificationScore: number;
  attemptCount: number;
  lockedOut: boolean;
  flaggedForSecurityReview: boolean;
  reviewedById?: Types.ObjectId | null;
  reviewNotes?: string;
  idempotencyKey?: string;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

const claimSchema = new Schema<IClaim>(
  {
    itemId: { type: Schema.Types.ObjectId, ref: "Item", required: true },
    claimantId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    status: { type: String, enum: CLAIM_STATUSES, default: "SUBMITTED", required: true },
    verificationScore: { type: Number, default: 0, min: 0, max: 100 },
    attemptCount: { type: Number, default: 0, min: 0 },
    lockedOut: { type: Boolean, default: false, required: true },
    flaggedForSecurityReview: { type: Boolean, default: false, required: true },
    reviewedById: { type: Schema.Types.ObjectId, ref: "User", default: null },
    reviewNotes: { type: String, maxlength: 1000 },
    idempotencyKey: { type: String },
    version: { type: Number, default: 1, required: true },
  },
  { timestamps: true },
);

claimSchema.index({ itemId: 1, claimantId: 1 }, { unique: true });
claimSchema.index(
  { itemId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ["HANDOVER_SCHEDULED", "COMPLETED"] },
    },
    name: "unique_active_handover_claim_per_item",
  },
);
claimSchema.index({ status: 1, createdAt: -1 });
claimSchema.index({ claimantId: 1, createdAt: -1 });
claimSchema.index({ idempotencyKey: 1 }, { unique: true, sparse: true });

export const ClaimModel: Model<IClaim> =
  mongoose.models.Claim || mongoose.model<IClaim>("Claim", claimSchema);
