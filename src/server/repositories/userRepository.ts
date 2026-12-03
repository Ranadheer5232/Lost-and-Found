import {
  UserModel,
  PasswordResetTokenModel,
  EmailVerificationTokenModel,
  type IUser,
  type IPasswordResetToken,
  type IEmailVerificationToken,
} from "@/server/models";
import type { UserRole } from "@/lib/constants";

export const userRepository = {
  async findByEmail(email: string): Promise<IUser | null> {
    return UserModel.findOne({ email: email.toLowerCase().trim() });
  },

  async findById(id: string): Promise<IUser | null> {
    return UserModel.findById(id);
  },

  async createUser(data: {
    email: string;
    name: string;
    passwordHash: string;
    role: UserRole;
    campusId?: string;
    department?: string;
    emailVerifiedAt?: Date | null;
  }): Promise<IUser> {
    return UserModel.create({
      ...data,
      email: data.email.toLowerCase().trim(),
      tokenVersion: 0,
      passwordChangedAt: new Date(),
    });
  },

  async updatePasswordAndBumpSession(
    userId: string,
    passwordHash: string,
    clearForceReset = true,
  ): Promise<IUser | null> {
    return UserModel.findByIdAndUpdate(
      userId,
      {
        $set: {
          passwordHash,
          passwordChangedAt: new Date(),
          ...(clearForceReset ? { forcePasswordReset: false } : {}),
        },
        $inc: { tokenVersion: 1 },
      },
      { new: true },
    );
  },

  async markForcePasswordReset(userId: string): Promise<IUser | null> {
    return UserModel.findByIdAndUpdate(
      userId,
      {
        $set: { forcePasswordReset: true },
        $inc: { tokenVersion: 1 },
      },
      { new: true },
    );
  },

  async createResetToken(data: {
    userId: string;
    tokenHash: string;
    otpHash?: string;
    expiresAt: Date;
    requestIp?: string;
  }): Promise<IPasswordResetToken> {
    return PasswordResetTokenModel.create(data);
  },

  async findValidResetToken(tokenHash: string): Promise<IPasswordResetToken | null> {
    return PasswordResetTokenModel.findOne({
      tokenHash,
      usedAt: null,
      expiresAt: { $gt: new Date() },
    });
  },

  async findLatestValidResetTokenForUser(userId: string): Promise<IPasswordResetToken | null> {
    return PasswordResetTokenModel.findOne({
      userId,
      usedAt: null,
      expiresAt: { $gt: new Date() },
      otpAttempts: { $lt: 5 },
    }).sort({ createdAt: -1 });
  },

  async markResetTokenUsedAndInvalidateOthers(
    tokenId: string,
    userId: string,
  ): Promise<void> {
    const now = new Date();
    await PasswordResetTokenModel.updateOne({ _id: tokenId }, { $set: { usedAt: now } });
    await PasswordResetTokenModel.updateMany(
      { userId, usedAt: null, _id: { $ne: tokenId } },
      { $set: { usedAt: now } },
    );
  },

  async createEmailVerificationToken(data: {
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<IEmailVerificationToken> {
    return EmailVerificationTokenModel.create(data);
  },

  async consumeEmailVerificationToken(tokenHash: string): Promise<IUser | null> {
    const tokenDoc = await EmailVerificationTokenModel.findOneAndUpdate(
      { tokenHash, usedAt: null, expiresAt: { $gt: new Date() } },
      { $set: { usedAt: new Date() } },
      { new: true },
    );
    if (!tokenDoc) return null;
    return UserModel.findByIdAndUpdate(
      tokenDoc.userId,
      { $set: { emailVerifiedAt: new Date() } },
      { new: true },
    );
  },
};
