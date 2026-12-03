import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import { MATCH_STATUSES, type MatchStatus } from "@/lib/constants";

export interface IMatchBreakdown {
  text: number;
  semantic: number;
  category: number;
  attributes: number;
  location: number;
  time: number;
  imagePHash: number;
}

export interface IMatch extends Document {
  lostItemId: Types.ObjectId;
  foundItemId: Types.ObjectId;
  score: number;
  strategy: "lexical" | "hybrid";
  breakdown: IMatchBreakdown;
  explanations: string[];
  status: MatchStatus;
  createdAt: Date;
  updatedAt: Date;
}

const matchSchema = new Schema<IMatch>(
  {
    lostItemId: { type: Schema.Types.ObjectId, ref: "Item", required: true },
    foundItemId: { type: Schema.Types.ObjectId, ref: "Item", required: true },
    score: { type: Number, required: true, min: 0, max: 100 },
    strategy: { type: String, enum: ["lexical", "hybrid"], default: "lexical", required: true },
    breakdown: {
      text: { type: Number, required: true, default: 0 },
      semantic: { type: Number, required: true, default: 0 },
      category: { type: Number, required: true, default: 0 },
      attributes: { type: Number, required: true, default: 0 },
      location: { type: Number, required: true, default: 0 },
      time: { type: Number, required: true, default: 0 },
      imagePHash: { type: Number, required: true, default: 0 },
    },
    explanations: { type: [String], default: [] },
    status: { type: String, enum: MATCH_STATUSES, default: "SUGGESTED", required: true },
  },
  { timestamps: true },
);

matchSchema.index({ lostItemId: 1, foundItemId: 1 }, { unique: true });
matchSchema.index({ lostItemId: 1, score: -1 });
matchSchema.index({ foundItemId: 1, score: -1 });

export const MatchModel: Model<IMatch> =
  mongoose.models.Match || mongoose.model<IMatch>("Match", matchSchema);
