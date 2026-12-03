import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export interface IHandover extends Document {
  claimId: Types.ObjectId;
  itemId: Types.ObjectId;
  claimantId: Types.ObjectId;
  officerId: Types.ObjectId;
  otpHash: string;
  otpExpiresAt: Date;
  otpAttempts: number;
  otpUsedAt?: Date | null;
  signatureKey?: string | null;
  idCheckNote?: string | null;
  proofPdfKey?: string | null;
  custodyHeadHash?: string | null;
  completedAt?: Date | null;
  idempotencyKey?: string;
  createdAt: Date;
  updatedAt: Date;
}

const handoverSchema = new Schema<IHandover>(
  {
    claimId: { type: Schema.Types.ObjectId, ref: "Claim", required: true, unique: true },
    itemId: { type: Schema.Types.ObjectId, ref: "Item", required: true, index: true },
    claimantId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    officerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    otpHash: { type: String, required: true },
    otpExpiresAt: { type: Date, required: true },
    otpAttempts: { type: Number, default: 0, required: true },
    otpUsedAt: { type: Date, default: null },
    signatureKey: { type: String, default: null },
    idCheckNote: { type: String, maxlength: 300, default: null },
    proofPdfKey: { type: String, default: null },
    custodyHeadHash: { type: String, default: null },
    completedAt: { type: Date, default: null },
    idempotencyKey: { type: String },
  },
  { timestamps: true },
);

handoverSchema.index({ idempotencyKey: 1 }, { unique: true, sparse: true });

export const HandoverModel: Model<IHandover> =
  mongoose.models.Handover || mongoose.model<IHandover>("Handover", handoverSchema);
