import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import {
  DISPOSAL_DISPOSITIONS,
  ITEM_STATUSES,
  ITEM_TYPES,
  type DisposalDisposition,
  type ItemStatus,
  type ItemType,
} from "@/lib/constants";

export interface IItemImage {
  originalKey: string;
  thumbKey: string;
  blurredKey: string;
  pHash: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
}

export interface IItemAttributes {
  color?: string;
  brand?: string;
  size?: string;
  marks?: string;
}

export interface IItemDisposalInfo {
  disposition: DisposalDisposition;
  reason: string;
  approvedById: Types.ObjectId;
  disposedAt: Date;
}

export interface IItem extends Document {
  type: ItemType;
  status: ItemStatus;
  title: string;
  description: string;
  redactedDescription: string;
  categoryId: Types.ObjectId;
  locationId?: Types.ObjectId | null;
  customLocation?: string;
  generalArea: string;
  occurredAt: Date;
  reportedById: Types.ObjectId;
  images: IItemImage[];
  attributes: IItemAttributes;
  qrCodeToken: string;
  embedding?: number[];
  ageingNotifiedAt?: Date | null;
  eligibleForDisposalAt?: Date | null;
  returnedAt?: Date | null;
  disposalInfo?: IItemDisposalInfo | null;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

const itemImageSchema = new Schema<IItemImage>(
  {
    originalKey: { type: String, required: true },
    thumbKey: { type: String, required: true },
    blurredKey: { type: String, required: true },
    pHash: { type: String, required: true },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    width: { type: Number, required: true },
    height: { type: Number, required: true },
  },
  { _id: false },
);

const itemSchema = new Schema<IItem>(
  {
    type: { type: String, enum: ITEM_TYPES, required: true },
    status: { type: String, enum: ITEM_STATUSES, default: "REPORTED", required: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    redactedDescription: { type: String, required: true, trim: true, maxlength: 2000 },
    categoryId: { type: Schema.Types.ObjectId, ref: "Category", required: true },
    locationId: { type: Schema.Types.ObjectId, ref: "CampusLocation", default: null },
    customLocation: { type: String, trim: true, maxlength: 120 },
    generalArea: { type: String, required: true, trim: true, maxlength: 120 },
    occurredAt: { type: Date, required: true },
    reportedById: { type: Schema.Types.ObjectId, ref: "User", required: true },
    images: { type: [itemImageSchema], default: [] },
    attributes: {
      color: { type: String, trim: true, maxlength: 60 },
      brand: { type: String, trim: true, maxlength: 80 },
      size: { type: String, trim: true, maxlength: 60 },
      marks: { type: String, trim: true, maxlength: 300 },
    },
    qrCodeToken: { type: String, required: true, unique: true },
    embedding: { type: [Number], default: undefined },
    ageingNotifiedAt: { type: Date, default: null },
    eligibleForDisposalAt: { type: Date, default: null },
    returnedAt: { type: Date, default: null },
    disposalInfo: {
      type: {
        disposition: { type: String, enum: DISPOSAL_DISPOSITIONS, required: true },
        reason: { type: String, required: true, maxlength: 500 },
        approvedById: { type: Schema.Types.ObjectId, ref: "User", required: true },
        disposedAt: { type: Date, required: true },
      },
      default: null,
    },
    version: { type: Number, default: 1, required: true },
  },
  { timestamps: true },
);

itemSchema.index(
  { title: "text", description: "text", "attributes.brand": "text", "attributes.color": "text" },
  { name: "item_text_search" },
);
itemSchema.index({ type: 1, status: 1, categoryId: 1, occurredAt: -1 });
itemSchema.index({ locationId: 1, status: 1, createdAt: -1 });
itemSchema.index({ reportedById: 1, createdAt: -1 });
itemSchema.index({ status: 1, createdAt: -1 });

export const ItemModel: Model<IItem> =
  mongoose.models.Item || mongoose.model<IItem>("Item", itemSchema);
