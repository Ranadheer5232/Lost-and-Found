import crypto from "crypto";
import { PASSWORD_RESET_EXPIRY_MINUTES } from "@/lib/constants";
import { getEnv } from "@/lib/env";
import { AppError, ConflictError, NotFoundError, UnauthorizedError } from "@/server/policies/errors";
import { enforceRateLimit } from "@/server/policies/rateLimit";
import { getNotificationProvider } from "@/server/providers/notification";
import { PasswordResetTokenModel } from "@/server/models";
import { userRepository } from "@/server/repositories/userRepository";
import {
  generateOpaqueToken,
  hashPassword,
  sha256Hex,
  validatePasswordStrength,
  verifyPassword,
} from "@/server/security/password";
import { recordAuditLog } from "./auditService";
import type { RegisterInput } from "@/server/validators/auth";

export const GENERIC_RESET_MESSAGE =
  "If an account with that email exists, a password reset link has been sent.";

export const authService = {
  async register(input: RegisterInput, ip?: string, requestId?: string) {
    const existing = await userRepository.findByEmail(input.email);
    if (existing) {
      throw new ConflictError("An account with this email already exists");
    }

    const strengthError = validatePasswordStrength(input.password, input.email);
    if (strengthError) {
      throw new AppError("WEAK_PASSWORD", strengthError, 400);
    }

    const passwordHash = await hashPassword(input.password);
    const user = await userRepository.createUser({
      email: input.email,
      name: input.name,
      passwordHash,
      role: input.role,
      campusId: input.campusId,
      department: input.department,
      emailVerifiedAt: null,
    });

    const rawVerifyToken = generateOpaqueToken(32);
    await userRepository.createEmailVerificationToken({
      userId: user._id.toString(),
      tokenHash: sha256Hex(rawVerifyToken),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });

    const verifyUrl = `${getEnv().NEXT_PUBLIC_APP_URL}/verify-email?token=${rawVerifyToken}`;
    await getNotificationProvider().sendEmail({
      to: user.email,
      subject: "Verify your CampusVerify account",
      text: `Welcome to CampusVerify! Verify your email using this link: ${verifyUrl}`,
      devPreviewUrl: verifyUrl,
    });

    await recordAuditLog({
      actorId: user._id.toString(),
      actorRole: user.role,
      action: "USER_REGISTERED",
      targetType: "User",
      targetId: user._id.toString(),
      requestId,
      ip,
    });

    return {
      id: user._id.toString(),
      email: user.email,
      name: user.name,
      role: user.role,
    };
  },

  async verifyEmail(rawToken: string, ip?: string, requestId?: string) {
    const tokenHash = sha256Hex(rawToken);
    const user = await userRepository.consumeEmailVerificationToken(tokenHash);
    if (!user) {
      throw new AppError("INVALID_TOKEN", "Verification link is invalid or expired", 400);
    }

    await recordAuditLog({
      actorId: user._id.toString(),
      actorRole: user.role,
      action: "EMAIL_VERIFIED",
      targetType: "User",
      targetId: user._id.toString(),
      requestId,
      ip,
    });

    return { verified: true, email: user.email };
  },

  async requestPasswordReset(email: string, ip: string, requestId?: string) {
    const normalizedEmail = email.toLowerCase().trim();
    // Rate limit: max 5 reset requests per hour per email and per IP
    await enforceRateLimit(`pwd-reset:ip:${ip}`, 5, 3600);
    await enforceRateLimit(`pwd-reset:email:${normalizedEmail}`, 5, 3600);

    const user = await userRepository.findByEmail(normalizedEmail);
    if (user && user.active) {
      const rawToken = generateOpaqueToken(32);
      const tokenHash = sha256Hex(rawToken);
      const otp = crypto.randomInt(100000, 1000000).toString();
      const otpHash = sha256Hex(otp);
      const expiresAt = new Date(Date.now() + PASSWORD_RESET_EXPIRY_MINUTES * 60 * 1000);

      await userRepository.createResetToken({
        userId: user._id.toString(),
        tokenHash,
        otpHash,
        expiresAt,
        requestIp: ip,
      });

      const resetUrl = `${getEnv().NEXT_PUBLIC_APP_URL}/reset-password?token=${rawToken}`;
      await getNotificationProvider().sendEmail({
        to: user.email,
        subject: "LPU Lost & Found — Password Reset Code & Link",
        text: `Your 6-digit password reset OTP is ${otp} (valid for ${PASSWORD_RESET_EXPIRY_MINUTES} minutes).\n\nOr click this single-use link to reset your password:\n${resetUrl}`,
        devPreviewUrl: resetUrl,
        devOtpPreview: otp,
      });

      await recordAuditLog({
        actorId: user._id.toString(),
        actorRole: user.role,
        action: "PASSWORD_RESET_REQUESTED",
        targetType: "User",
        targetId: user._id.toString(),
        requestId,
        ip,
      });
    } else {
      await recordAuditLog({
        actorId: null,
        actorRole: "ANONYMOUS",
        action: "PASSWORD_RESET_REQUESTED",
        targetType: "User",
        requestId,
        ip,
        metadata: { accountFound: false },
      });
    }

    return { message: GENERIC_RESET_MESSAGE };
  },

  async verifyResetToken(rawToken: string, ip: string) {
    await enforceRateLimit(`pwd-verify:ip:${ip}`, 10, 3600);
    const tokenDoc = await userRepository.findValidResetToken(sha256Hex(rawToken));
    if (!tokenDoc) {
      return { valid: false };
    }
    return { valid: true };
  },

  async resetPassword(rawToken: string, newPassword: string, ip: string, requestId?: string) {
    await enforceRateLimit(`pwd-verify:ip:${ip}`, 10, 3600);

    const tokenDoc = await userRepository.findValidResetToken(sha256Hex(rawToken));
    if (!tokenDoc) {
      throw new AppError("INVALID_RESET_TOKEN", "Reset token is invalid or has expired", 400);
    }

    const user = await userRepository.findById(tokenDoc.userId.toString());
    if (!user || !user.active) {
      throw new AppError("INVALID_RESET_TOKEN", "Reset token is invalid or has expired", 400);
    }

    const strengthError = validatePasswordStrength(newPassword, user.email);
    if (strengthError) {
      throw new AppError("WEAK_PASSWORD", strengthError, 400);
    }

    const passwordHash = await hashPassword(newPassword);
    await userRepository.updatePasswordAndBumpSession(user._id.toString(), passwordHash, true);
    await userRepository.markResetTokenUsedAndInvalidateOthers(
      tokenDoc._id.toString(),
      user._id.toString(),
    );

    await getNotificationProvider().sendEmail({
      to: user.email,
      subject: "Your LPU Lost & Found password was changed",
      text: "Your password was recently reset. If you did not perform this action, contact LPU Campus Security immediately.",
    });

    await recordAuditLog({
      actorId: user._id.toString(),
      actorRole: user.role,
      action: "PASSWORD_RESET_COMPLETED",
      targetType: "User",
      targetId: user._id.toString(),
      requestId,
      ip,
    });

    return { reset: true };
  },

  async resetPasswordWithOtp(
    email: string,
    otp: string,
    newPassword: string,
    ip: string,
    requestId?: string,
  ) {
    await enforceRateLimit(`pwd-verify:ip:${ip}`, 10, 3600);
    const normalizedEmail = email.toLowerCase().trim();
    const user = await userRepository.findByEmail(normalizedEmail);
    if (!user || !user.active) {
      throw new AppError("INVALID_RESET_TOKEN", "Invalid or expired reset OTP", 400);
    }

    const tokenDoc = await userRepository.findLatestValidResetTokenForUser(user._id.toString());
    if (!tokenDoc || !tokenDoc.otpHash) {
      throw new AppError("INVALID_RESET_TOKEN", "Invalid or expired reset OTP", 400);
    }

    const submittedOtpHash = sha256Hex(otp);
    const matched = await PasswordResetTokenModel.findOneAndUpdate(
      {
        _id: tokenDoc._id,
        otpHash: submittedOtpHash,
        usedAt: null,
        expiresAt: { $gt: new Date() },
        otpAttempts: { $lt: 5 },
      },
      { $set: { usedAt: new Date() } },
      { new: true },
    );

    if (!matched) {
      await PasswordResetTokenModel.updateOne(
        { _id: tokenDoc._id, usedAt: null, otpAttempts: { $lt: 5 } },
        { $inc: { otpAttempts: 1 } },
      );
      throw new AppError("INVALID_RESET_TOKEN", "Invalid or expired reset OTP", 400);
    }

    const strengthError = validatePasswordStrength(newPassword, user.email);
    if (strengthError) {
      // Unmark usedAt if only the new password failed policy validation
      await PasswordResetTokenModel.updateOne({ _id: tokenDoc._id }, { $set: { usedAt: null } });
      throw new AppError("WEAK_PASSWORD", strengthError, 400);
    }

    const passwordHash = await hashPassword(newPassword);
    await userRepository.updatePasswordAndBumpSession(user._id.toString(), passwordHash, true);
    await userRepository.markResetTokenUsedAndInvalidateOthers(
      tokenDoc._id.toString(),
      user._id.toString(),
    );

    await getNotificationProvider().sendEmail({
      to: user.email,
      subject: "Your LPU Lost & Found password was changed",
      text: "Your password was recently reset via OTP. If you did not perform this action, contact LPU Campus Security immediately.",
    });

    await recordAuditLog({
      actorId: user._id.toString(),
      actorRole: user.role,
      action: "PASSWORD_RESET_COMPLETED",
      targetType: "User",
      targetId: user._id.toString(),
      requestId,
      ip,
    });

    return { reset: true };
  },

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    ip?: string,
    requestId?: string,
  ) {
    const user = await userRepository.findById(userId);
    if (!user || !user.active) {
      throw new UnauthorizedError("Account not found or inactive");
    }

    const validCurrent = await verifyPassword(currentPassword, user.passwordHash);
    if (!validCurrent) {
      throw new UnauthorizedError("Current password is incorrect");
    }

    const strengthError = validatePasswordStrength(newPassword, user.email);
    if (strengthError) {
      throw new AppError("WEAK_PASSWORD", strengthError, 400);
    }

    const passwordHash = await hashPassword(newPassword);
    const updated = await userRepository.updatePasswordAndBumpSession(userId, passwordHash, true);

    await getNotificationProvider().sendEmail({
      to: user.email,
      subject: "Your CampusVerify password was changed",
      text: "Your account password was changed. All other active sessions have been signed out.",
    });

    await recordAuditLog({
      actorId: user._id.toString(),
      actorRole: user.role,
      action: "PASSWORD_CHANGED",
      targetType: "User",
      targetId: user._id.toString(),
      requestId,
      ip,
    });

    return { changed: true, tokenVersion: updated?.tokenVersion ?? user.tokenVersion + 1 };
  },

  async adminForcePasswordReset(
    targetUserId: string,
    adminId: string,
    ip?: string,
    requestId?: string,
  ) {
    const user = await userRepository.markForcePasswordReset(targetUserId);
    if (!user) {
      throw new NotFoundError("User");
    }

    const rawToken = generateOpaqueToken(32);
    await userRepository.createResetToken({
      userId: user._id.toString(),
      tokenHash: sha256Hex(rawToken),
      expiresAt: new Date(Date.now() + PASSWORD_RESET_EXPIRY_MINUTES * 60 * 1000),
      requestIp: ip,
    });

    const resetUrl = `${getEnv().NEXT_PUBLIC_APP_URL}/reset-password?token=${rawToken}`;
    await getNotificationProvider().sendEmail({
      to: user.email,
      subject: "Action required: Reset your CampusVerify password",
      text: `An administrator has required a password reset on your account. Reset here: ${resetUrl}`,
      devPreviewUrl: resetUrl,
    });

    await recordAuditLog({
      actorId: adminId,
      actorRole: "ADMIN",
      action: "ADMIN_FORCE_PASSWORD_RESET",
      targetType: "User",
      targetId: user._id.toString(),
      requestId,
      ip,
    });

    return { forced: true };
  },
};
