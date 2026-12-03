import mongoose, { Schema, type Document, type Model } from "mongoose";

export interface ICampusLocation extends Document {
  name: string;
  code: string;
  building: string;
  zone: string;
  publicAreaLabel: string;
  lat?: number;
  lng?: number;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const campusLocationSchema = new Schema<ICampusLocation>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    building: { type: String, required: true, trim: true, maxlength: 100 },
    zone: { type: String, required: true, trim: true, maxlength: 100 },
    publicAreaLabel: { type: String, required: true, trim: true, maxlength: 120 },
    lat: { type: Number, min: -90, max: 90 },
    lng: { type: Number, min: -180, max: 180 },
    active: { type: Boolean, default: true, required: true },
  },
  { timestamps: true },
);

campusLocationSchema.index({ zone: 1, building: 1, active: 1 });

export const CampusLocationModel: Model<ICampusLocation> =
  mongoose.models.CampusLocation ||
  mongoose.model<ICampusLocation>("CampusLocation", campusLocationSchema);
