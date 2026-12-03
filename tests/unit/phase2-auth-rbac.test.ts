import { describe, it, expect, beforeEach } from "vitest";
import { authService, GENERIC_RESET_MESSAGE } from "@/server/services/authService";
import {
  AuditLogModel,
  PasswordResetTokenModel,
  UserModel,
} from "@/server/models";
import {
  setNotificationProvider,
  type EmailMessage,
  type NotificationPayload,
} from "@/server/providers/notification";
import { resetMemoryRateLimiter } from "@/server/policies/rateLimit";
import { assertOwnerOrRole, assertRole } from "@/server/policies/guards";
import { stripNoSqlOperators } from "@/server/policies/sanitize";
import { sha256Hex } from "@/server/security/password";

describe("Phase 2: Auth, Password Reset, RBAC, and Sanitization", () => {
  const capturedEmails: EmailMessage[] = [];

  beforeEach(() => {
    capturedEmails.length = 0;
    resetMemoryRateLimiter();
    setNotificationProvider({
      async notify(payload: NotificationPayload) {
        if (payload.email) capturedEmails.push(payload.email);
      },
      async sendEmail(message: EmailMessage) {
        capturedEmails.push(message);
      },
    });
  });

  it("registers a user, enforces password policy, and verifies email", async () => {
    await expect(
      authService.register({
        email: "weak@campus.edu",
        name: "Weak",
        password: "short",
        role: "MEMBER",
      }),
    ).rejects.toThrow();

    const created = await authService.register({
      email: "alice@campus.edu",
      name: "Alice Student",
      password: "StrongPass123!",
      role: "MEMBER",
    });
    expect(created.email).toBe("alice@campus.edu");

    expect(capturedEmails.length).toBe(1);
    const verifyUrl = capturedEmails[0]?.devPreviewUrl ?? "";
    const rawToken = new URL(verifyUrl).searchParams.get("token") ?? "";
    expect(rawToken.length).toBeGreaterThanOrEqual(64);

    const verified = await authService.verifyEmail(rawToken);
    expect(verified.verified).toBe(true);

    const dbUser = await UserModel.findById(created.id);
    expect(dbUser?.emailVerifiedAt).toBeTruthy();
  });

  it("prevents user enumeration on forgot-password and enforces single-use reset tokens", async () => {
    const user = await authService.register({
      email: "bob@campus.edu",
      name: "Bob Staff",
      password: "InitialPass123!",
      role: "MEMBER",
    });
    capturedEmails.length = 0;

    const nonExistent = await authService.requestPasswordReset("nobody@campus.edu", "10.0.0.1");
    const existing = await authService.requestPasswordReset("bob@campus.edu", "10.0.0.2");
    expect(nonExistent.message).toBe(GENERIC_RESET_MESSAGE);
    expect(existing.message).toBe(GENERIC_RESET_MESSAGE);

    expect(capturedEmails.length).toBe(1);
    const resetUrl = capturedEmails[0]?.devPreviewUrl ?? "";
    const rawToken = new URL(resetUrl).searchParams.get("token") ?? "";

    // Raw token must NEVER be stored in DB; only SHA-256 hash
    const tokenDoc = await PasswordResetTokenModel.findOne({ userId: user.id });
    expect(tokenDoc).toBeTruthy();
    expect(tokenDoc?.tokenHash).toBe(sha256Hex(rawToken));
    expect(tokenDoc?.tokenHash).not.toBe(rawToken);

    // Issue a second token to verify resetting invalidates all outstanding tokens
    await authService.requestPasswordReset("bob@campus.edu", "10.0.0.3");
    expect(await PasswordResetTokenModel.countDocuments({ userId: user.id, usedAt: null })).toBe(2);

    const checkValid = await authService.verifyResetToken(rawToken, "10.0.0.2");
    expect(checkValid.valid).toBe(true);

    await authService.resetPassword(rawToken, "UpdatedPass456!", "10.0.0.2");

    // Both tokens must now be marked used
    expect(await PasswordResetTokenModel.countDocuments({ userId: user.id, usedAt: null })).toBe(0);

    // Token cannot be reused
    await expect(
      authService.resetPassword(rawToken, "AnotherPass789!", "10.0.0.2"),
    ).rejects.toThrow();

    // Session tokenVersion incremented
    const updatedUser = await UserModel.findById(user.id);
    expect(updatedUser?.tokenVersion).toBe(1);

    // Password-changed notification sent
    expect(capturedEmails.some((e) => e.subject.includes("password was changed"))).toBe(true);

    // AuditLog contains events without leaking tokens or passwords
    const logs = await AuditLogModel.find({ targetId: user.id }).lean();
    const serialized = JSON.stringify(logs);
    expect(serialized).toContain("PASSWORD_RESET_REQUESTED");
    expect(serialized).toContain("PASSWORD_RESET_COMPLETED");
    expect(serialized).not.toContain(rawToken);
    expect(serialized).not.toContain("UpdatedPass456!");
  });

  it("supports resetting password with the 6-digit email OTP", async () => {
    await authService.register({
      email: "otp-user@lpu.in",
      name: "OTP Student",
      password: "InitialPass123!",
      role: "MEMBER",
    });
    capturedEmails.length = 0;

    await authService.requestPasswordReset("otp-user@lpu.in", "10.0.0.9");
    expect(capturedEmails.length).toBe(1);
    const otp = capturedEmails[0]?.devOtpPreview ?? "";
    expect(otp).toMatch(/^\d{6}$/);

    // Wrong OTP rejected
    await expect(
      authService.resetPasswordWithOtp("otp-user@lpu.in", "000000", "BrandNewPass123!", "10.0.0.9"),
    ).rejects.toThrow(/Invalid or expired/);

    // Valid OTP resets password and cannot be reused
    const res = await authService.resetPasswordWithOtp(
      "otp-user@lpu.in",
      otp,
      "BrandNewPass123!",
      "10.0.0.9",
    );
    expect(res.reset).toBe(true);

    await expect(
      authService.resetPasswordWithOtp("otp-user@lpu.in", otp, "AnotherPass456!", "10.0.0.9"),
    ).rejects.toThrow(/Invalid or expired/);
  });

  it("enforces rate limits on password reset requests", async () => {
    for (let i = 0; i < 5; i++) {
      await authService.requestPasswordReset(`user${i}@campus.edu`, "192.168.1.50");
    }
    await expect(
      authService.requestPasswordReset("user6@campus.edu", "192.168.1.50"),
    ).rejects.toThrow(/Too many requests/);
  });

  it("validates current password on changePassword and bumps tokenVersion", async () => {
    const user = await authService.register({
      email: "carol@campus.edu",
      name: "Carol",
      password: "CarolPass123!",
      role: "MEMBER",
    });

    await expect(
      authService.changePassword(user.id, "WrongCurrent1!", "NewCarolPass456!"),
    ).rejects.toThrow();

    const changed = await authService.changePassword(
      user.id,
      "CarolPass123!",
      "NewCarolPass456!",
    );
    expect(changed.changed).toBe(true);
    expect(changed.tokenVersion).toBe(1);
  });

  it("enforces RBAC role and ownership assertions and strips NoSQL operators", () => {
    const studentActor = {
      id: "u1",
      email: "s@campus.edu",
      name: "Student",
      role: "MEMBER" as const,
      tokenVersion: 0,
      forcePasswordReset: false,
      locale: "en" as const,
    };

    expect(() => assertRole(studentActor, ["SECURITY", "ADMIN"])).toThrow(/not permitted/);
    expect(() => assertOwnerOrRole(studentActor, "u2", ["SECURITY", "ADMIN"])).toThrow(
      /do not have access/,
    );
    expect(() => assertOwnerOrRole(studentActor, "u1", ["SECURITY", "ADMIN"])).not.toThrow();

    const sanitized = stripNoSqlOperators({
      email: "a@b.com",
      $where: "1==1",
      nested: { $gt: "", "bad.key": "x", ok: "yes" },
    });
    expect(sanitized).toEqual({
      email: "a@b.com",
      nested: { ok: "yes" },
    });
  });
});
