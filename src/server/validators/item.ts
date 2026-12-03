import { z } from "zod";
import { ANSWER_TOLERANCES, ITEM_TYPES } from "@/lib/constants";

export const itemImageSchema = z.object({
  originalKey: z.string().min(1),
  thumbKey: z.string().min(1),
  blurredKey: z.string().min(1),
  pHash: z.string().min(8).max(64),
  mimeType: z.string().min(1),
  sizeBytes: z.number().int().positive(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});

export const privateDetailsSchema = z.object({
  serialNumber: z.string().max(120).optional(),
  wallpaper: z.string().max(240).optional(),
  contents: z.string().max(500).optional(),
  scratches: z.string().max(300).optional(),
  engraving: z.string().max(240).optional(),
  exactSpot: z.string().max(240).optional(),
  notes: z.string().max(500).optional(),
});

export const verificationQuestionInputSchema = z.object({
  prompt: z.string().min(5, "Question must be at least 5 characters").max(300).trim(),
  expectedAnswer: z.string().min(1, "Expected answer is required").max(200).trim(),
  tolerance: z.enum(ANSWER_TOLERANCES).default("FUZZY"),
});

export const createItemSchema = z
  .object({
    type: z.enum(ITEM_TYPES),
    title: z.string().min(3, "Title must be at least 3 characters").max(160).trim(),
    description: z.string().min(10, "Description must be at least 10 characters").max(2000).trim(),
    categoryId: z.string().min(1, "Category is required"),
    locationId: z.string().optional(),
    customLocation: z.string().trim().max(120).optional(),
    occurredAt: z.coerce.date(),
    images: z.array(itemImageSchema).max(5, "Maximum 5 images allowed").default([]),
    attributes: z
      .object({
        color: z.string().max(60).optional(),
        brand: z.string().max(80).optional(),
        size: z.string().max(60).optional(),
        marks: z.string().max(300).optional(),
      })
      .default({}),
    privateDetails: privateDetailsSchema.optional(),
    verificationQuestions: z.array(verificationQuestionInputSchema).max(5).optional(),
  })
  .superRefine((data, ctx) => {
    const hasSelectedLocation = Boolean(
      data.locationId && data.locationId !== "__OTHER__" && data.locationId.trim().length > 0,
    );
    const hasCustomLocation = Boolean(data.customLocation && data.customLocation.trim().length >= 2);
    if (!hasSelectedLocation && !hasCustomLocation) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Select a campus location or enter an address manually (min 2 characters)",
        path: ["locationId"],
      });
    }

    if (data.type === "FOUND") {
      if (!data.verificationQuestions || data.verificationQuestions.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Found item reports require 2 to 5 ownership verification questions",
          path: ["verificationQuestions"],
        });
      }
      const pd = data.privateDetails;
      const hasAnyPrivateDetail = Boolean(
        pd &&
          (pd.serialNumber ||
            pd.wallpaper ||
            pd.contents ||
            pd.scratches ||
            pd.engraving ||
            pd.exactSpot ||
            pd.notes),
      );
      if (!hasAnyPrivateDetail) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Found item reports require at least one private identifying detail",
          path: ["privateDetails"],
        });
      }
    }
  });

export type CreateItemInput = z.infer<typeof createItemSchema>;
