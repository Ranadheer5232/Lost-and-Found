import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export interface IAgeingPolicy extends Document {
  scope: "GLOBAL" | "CATEGORY";
  categoryId?: Types.ObjectId | null;
  notifyAfterDays: number;
  disposeAfterDays: number;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const ageingPolicySchema = new Schema<IAgeingPolicy>(
  {
    scope: { type: String, enum: ["GLOBAL", "CATEGORY"], required: true },
    categoryId: { type: Schema.Types.ObjectId, ref: "Category", default: null },
    notifyAfterDays: { type: Number, required: true, min: 1, max: 365 },
    disposeAfterDays: { type: Number, required: true, min: 2, max: 730 },
    active: { type: Boolean, default: true, required: true },
  },
  { timestamps: true },
);

ageingPolicySchema.index({ scope: 1, categoryId: 1 }, { unique: true });

export const AgeingPolicyModel: Model<IAgeingPolicy> =
  mongoose.models.AgeingPolicy ||
  mongoose.model<IAgeingPolicy>("AgeingPolicy", ageingPolicySchema);

export interface IFeatureFlag extends Document {
  key: string;
  value: string | boolean | number;
  description?: string;
  updatedById?: Types.ObjectId | null;
  updatedAt: Date;
}

const featureFlagSchema = new Schema<IFeatureFlag>(
  {
    key: { type: String, required: true, unique: true, trim: true },
    value: { type: Schema.Types.Mixed, required: true },
    description: { type: String, maxlength: 300 },
    updatedById: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

export const FeatureFlagModel: Model<IFeatureFlag> =
  mongoose.models.FeatureFlag || mongoose.model<IFeatureFlag>("FeatureFlag", featureFlagSchema);

export interface IJobRun extends Document {
  jobName: string;
  status: "RUNNING" | "SUCCEEDED" | "FAILED";
  startedAt: Date;
  finishedAt?: Date | null;
  summary?: Record<string, unknown>;
  error?: string | null;
}

const jobRunSchema = new Schema<IJobRun>(
  {
    jobName: { type: String, required: true, index: true },
    status: { type: String, enum: ["RUNNING", "SUCCEEDED", "FAILED"], required: true },
    startedAt: { type: Date, required: true },
    finishedAt: { type: Date, default: null },
    summary: { type: Schema.Types.Mixed, default: {} },
    error: { type: String, default: null },
  },
  { timestamps: false },
);

jobRunSchema.index({ jobName: 1, startedAt: -1 });

export const JobRunModel: Model<IJobRun> =
  mongoose.models.JobRun || mongoose.model<IJobRun>("JobRun", jobRunSchema);
