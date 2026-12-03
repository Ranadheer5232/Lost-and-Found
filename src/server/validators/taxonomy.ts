import { z } from "zod";

export const createCategorySchema = z.object({
  name: z.string().min(2).max(80).trim(),
  slug: z
    .string()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/, "Slug must be lowercase alphanumeric with hyphens")
    .trim(),
  description: z.string().max(300).optional(),
  defaultAgeingNotifyDays: z.number().int().min(1).max(365).default(30),
  defaultAgeingDisposeDays: z.number().int().min(2).max(730).default(60),
  sensitiveTerms: z.array(z.string().max(60)).max(50).default([]),
  active: z.boolean().default(true),
});

export const updateCategorySchema = createCategorySchema.partial();

export const createLocationSchema = z.object({
  name: z.string().min(2).max(120).trim(),
  code: z
    .string()
    .min(2)
    .max(30)
    .regex(/^[A-Z0-9_-]+$/i, "Location code must be alphanumeric/hyphens")
    .transform((v) => v.toUpperCase().trim()),
  building: z.string().min(2).max(100).trim(),
  zone: z.string().min(2).max(100).trim(),
  publicAreaLabel: z.string().min(2).max(120).trim(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  active: z.boolean().default(true),
});

export const updateLocationSchema = createLocationSchema.partial();

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
export type CreateLocationInput = z.infer<typeof createLocationSchema>;
export type UpdateLocationInput = z.infer<typeof updateLocationSchema>;
