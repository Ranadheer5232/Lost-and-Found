import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import {
  CUSTODY_EVENT_TYPES,
  USER_ROLES,
  type CustodyEventType,
  type UserRole,
} from "@/lib/constants";

export interface ICustodyEvent extends Document {
  itemId: Types.ObjectId;
  sequence: number;
  eventType: CustodyEventType;
  actorId: Types.ObjectId;
  actorRole: UserRole;
  locationId?: Types.ObjectId | null;
  locationLabel: string;
  notes?: string;
  metadata?: Record<string, unknown>;
  occurredAt: Date;
  prevHash: string;
  hash: string;
  createdAt: Date;
}

const custodyEventSchema = new Schema<ICustodyEvent>(
  {
    itemId: { type: Schema.Types.ObjectId, ref: "Item", required: true },
    sequence: { type: Number, required: true, min: 1 },
    eventType: { type: String, enum: CUSTODY_EVENT_TYPES, required: true },
    actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    actorRole: { type: String, enum: USER_ROLES, required: true },
    locationId: { type: Schema.Types.ObjectId, ref: "CampusLocation", default: null },
    locationLabel: { type: String, required: true, trim: true, maxlength: 160 },
    notes: { type: String, trim: true, maxlength: 1000 },
    metadata: { type: Schema.Types.Mixed, default: {} },
    occurredAt: { type: Date, required: true },
    prevHash: { type: String, required: true },
    hash: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

custodyEventSchema.index({ itemId: 1, sequence: 1 }, { unique: true });
custodyEventSchema.index({ itemId: 1, occurredAt: 1 });

export const CustodyEventModel: Model<ICustodyEvent> =
  mongoose.models.CustodyEvent ||
  mongoose.model<ICustodyEvent>("CustodyEvent", custodyEventSchema);
