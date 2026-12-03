import { z } from "zod";
import { CUSTODY_EVENT_TYPES } from "@/lib/constants";

export const startHandoverSchema = z.object({
  idempotencyKey: z.string().min(8).max(120).optional(),
});

export const completeHandoverSchema = z.object({
  otp: z.string().regex(/^\d{6}$/, "OTP must be a 6-digit code"),
  signatureDataUrl: z.string().startsWith("data:image/png;base64,", "Valid PNG signature required"),
  idCheckNote: z.string().max(300).optional(),
  idempotencyKey: z.string().min(8).max(120).optional(),
});

export const recordCustodyEventSchema = z.object({
  eventType: z.enum(
    CUSTODY_EVENT_TYPES.filter((t) =>
      ["RECEIVED_BY_SECURITY", "STORED_AT_LOCATION", "TRANSFERRED_TO_ADMIN"].includes(t),
    ) as ["RECEIVED_BY_SECURITY", "STORED_AT_LOCATION", "TRANSFERRED_TO_ADMIN"],
  ),
  locationId: z.string().optional(),
  locationLabel: z.string().min(2).max(160).trim(),
  notes: z.string().max(1000).optional(),
  newStatus: z.enum(["IN_CUSTODY"]).optional(),
});
