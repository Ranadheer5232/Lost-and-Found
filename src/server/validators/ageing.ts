import { z } from "zod";
import { DISPOSAL_DISPOSITIONS } from "@/lib/constants";

export const upsertAgeingPolicySchema = z
  .object({
    scope: z.enum(["GLOBAL", "CATEGORY"]),
    categoryId: z.string().nullable().optional(),
    notifyAfterDays: z.number().int().min(1).max(365),
    disposeAfterDays: z.number().int().min(2).max(730),
    active: z.boolean().default(true),
  })
  .refine((d) => d.disposeAfterDays > d.notifyAfterDays, {
    message: "disposeAfterDays must be greater than notifyAfterDays",
    path: ["disposeAfterDays"],
  })
  .refine((d) => d.scope === "GLOBAL" || Boolean(d.categoryId), {
    message: "categoryId is required for CATEGORY scope",
    path: ["categoryId"],
  });

export const disposeItemSchema = z.object({
  disposition: z.enum(DISPOSAL_DISPOSITIONS),
  reason: z.string().min(5, "Disposal reason must be at least 5 characters").max(500).trim(),
  version: z.number().int().positive().optional(),
});

export type UpsertAgeingPolicyInput = z.infer<typeof upsertAgeingPolicySchema>;
export type DisposeItemInput = z.infer<typeof disposeItemSchema>;
