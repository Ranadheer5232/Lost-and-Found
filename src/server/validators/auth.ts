import { z } from "zod";
import { USER_ROLES } from "@/lib/constants";

export const passwordPolicySchema = z
  .string()
  .min(10, "Password must be at least 10 characters")
  .max(128, "Password is too long")
  .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
  .regex(/[a-z]/, "Password must contain at least one lowercase letter")
  .regex(/[0-9]/, "Password must contain at least one number");

export const registerSchema = z
  .object({
    email: z.string().email("Valid campus email required").max(160).transform((v) => v.toLowerCase().trim()),
    name: z.string().min(2, "Name must be at least 2 characters").max(120).trim(),
    password: passwordPolicySchema,
    role: z.literal("MEMBER").default("MEMBER"),
    campusId: z.string().max(40).optional(),
    department: z.string().max(80).optional(),
  })
  .refine((data) => data.password.toLowerCase() !== data.email.toLowerCase(), {
    message: "Password cannot be equal to your email address",
    path: ["password"],
  });

export const loginSchema = z.object({
  email: z.string().email().transform((v) => v.toLowerCase().trim()),
  password: z.string().min(1, "Password is required"),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email("Enter a valid email address").transform((v) => v.toLowerCase().trim()),
});

export const resetPasswordSchema = z.union([
  z.object({
    token: z.string().min(32, "Invalid reset token").max(256),
    newPassword: passwordPolicySchema,
  }),
  z.object({
    email: z.string().email("Valid email required").transform((v) => v.toLowerCase().trim()),
    otp: z.string().regex(/^\d{6}$/, "Enter the 6-digit OTP sent to your email"),
    newPassword: passwordPolicySchema,
  }),
]);

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: passwordPolicySchema,
});

export const verifyEmailSchema = z.object({
  token: z.string().min(32).max(256),
});

export const adminUpdateUserSchema = z.object({
  role: z.enum(USER_ROLES).optional(),
  active: z.boolean().optional(),
  forcePasswordReset: z.boolean().optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
