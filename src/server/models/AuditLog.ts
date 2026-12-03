import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import { USER_ROLES, type UserRole } from "@/lib/constants";

export interface IAuditLog extends Document {
  actorId?: Types.ObjectId | null;
  actorRole?: UserRole | "SYSTEM" | "ANONYMOUS";
  action: string;
  targetType: string;
  targetId?: string;
  requestId?: string;
  ip?: string;
  metadata?: Record<string, unknown>;
  createdAt: Date;
}

const auditLogSchema = new Schema<IAuditLog>(
  {
    actorId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    actorRole: { type: String, enum: [...USER_ROLES, "SYSTEM", "ANONYMOUS"], default: "SYSTEM" },
    action: { type: String, required: true, trim: true, maxlength: 100 },
    targetType: { type: String, required: true, trim: true, maxlength: 80 },
    targetId: { type: String, trim: true, maxlength: 120 },
    requestId: { type: String, trim: true, maxlength: 100 },
    ip: { type: String, trim: true, maxlength: 64 },
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

auditLogSchema.index({ action: 1, createdAt: -1 });
auditLogSchema.index({ actorId: 1, createdAt: -1 });
auditLogSchema.index({ createdAt: -1 });

export const AuditLogModel: Model<IAuditLog> =
  mongoose.models.AuditLog || mongoose.model<IAuditLog>("AuditLog", auditLogSchema);
