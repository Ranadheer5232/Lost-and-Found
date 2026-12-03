import { z } from "zod";

export const submitClaimSchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.string().min(1),
        answer: z.string().min(1, "Answer cannot be empty").max(200).trim(),
      }),
    )
    .min(1),
  idempotencyKey: z.string().min(8).max(120).optional(),
});

export const reviewClaimSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  reviewNotes: z.string().min(3, "Review note is required").max(1000).trim(),
  version: z.number().int().positive().optional(),
});

export type SubmitClaimInput = z.infer<typeof submitClaimSchema>;
export type ReviewClaimInput = z.infer<typeof reviewClaimSchema>;
