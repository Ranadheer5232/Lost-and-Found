import mongoose, { Schema, type Document, type Model } from "mongoose";

export interface ICategory extends Document {
  name: string;
  slug: string;
  description?: string;
  defaultAgeingNotifyDays: number;
  defaultAgeingDisposeDays: number;
  sensitiveTerms: string[];
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const categorySchema = new Schema<ICategory>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    description: { type: String, trim: true, maxlength: 300 },
    defaultAgeingNotifyDays: { type: Number, default: 30, min: 1, max: 365 },
    defaultAgeingDisposeDays: { type: Number, default: 60, min: 2, max: 730 },
    sensitiveTerms: { type: [String], default: [] },
    active: { type: Boolean, default: true, required: true },
  },
  { timestamps: true },
);

categorySchema.index({ active: 1, name: 1 });

export const CategoryModel: Model<ICategory> =
  mongoose.models.Category || mongoose.model<ICategory>("Category", categorySchema);
