import mongoose, { Schema, type Document, type Model } from "mongoose";
import { USER_ROLES, type UserRole } from "@/lib/constants";

export interface IUser extends Document {
  email: string;
  name: string;
  passwordHash: string;
  role: UserRole;
  campusId?: string;
  department?: string;
  phone?: string;
  tokenVersion: number;
  passwordChangedAt: Date;
  emailVerifiedAt?: Date | null;
  forcePasswordReset: boolean;
  active: boolean;
  locale: "en" | "es";
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: USER_ROLES, default: "MEMBER", required: true },
    campusId: { type: String, trim: true },
    department: { type: String, trim: true },
    phone: { type: String, trim: true },
    tokenVersion: { type: Number, default: 0, required: true },
    passwordChangedAt: { type: Date, default: () => new Date(), required: true },
    emailVerifiedAt: { type: Date, default: null },
    forcePasswordReset: { type: Boolean, default: false, required: true },
    active: { type: Boolean, default: true, required: true },
    locale: { type: String, enum: ["en", "es"], default: "en", required: true },
  },
  { timestamps: true },
);

userSchema.index({ role: 1, active: 1 });

export const UserModel: Model<IUser> =
  mongoose.models.User || mongoose.model<IUser>("User", userSchema);
