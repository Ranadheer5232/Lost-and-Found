import NextAuth, { type DefaultSession } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import type { UserRole } from "@/lib/constants";
import { connectDB } from "@/server/db/connect";
import { UserModel } from "@/server/models";
import { verifyPassword } from "@/server/security/password";
import { enforceRateLimit } from "@/server/policies/rateLimit";
import { getClientIp } from "@/server/policies/sanitize";
import { loginSchema } from "@/server/validators/auth";
import { getEnv } from "@/lib/env";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role: UserRole;
      tokenVersion: number;
      forcePasswordReset: boolean;
      locale: "en" | "es";
    } & DefaultSession["user"];
  }

  interface User {
    role: UserRole;
    tokenVersion: number;
    forcePasswordReset: boolean;
    locale: "en" | "es";
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  session: {
    strategy: "jwt",
    maxAge: 12 * 60 * 60, // 12 hours
  },
  pages: {
    signIn: "/login",
  },
  secret: getEnv().AUTH_SECRET,
  providers: [
    Credentials({
      name: "Campus Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(rawCredentials, request) {
        const parsed = loginSchema.safeParse(rawCredentials);
        if (!parsed.success) return null;

        const { email, password } = parsed.data;
        const ip = request?.headers ? getClientIp(request.headers) : "127.0.0.1";
        try {
          // Enforce per-IP and email+IP limits so attackers cannot lock out another user's email
          await enforceRateLimit(`login:ip:${ip}`, 30, 900);
          await enforceRateLimit(`login:email_ip:${email}:${ip}`, 15, 900);
        } catch {
          return null;
        }

        await connectDB();
        const user = await UserModel.findOne({ email });
        if (!user || !user.active) return null;

        const valid = await verifyPassword(password, user.passwordHash);
        if (!valid) return null;

        return {
          id: user._id.toString(),
          email: user.email,
          name: user.name,
          role: user.role,
          tokenVersion: user.tokenVersion,
          forcePasswordReset: user.forcePasswordReset,
          locale: user.locale,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.sub = user.id;
        token.role = user.role;
        token.tokenVersion = user.tokenVersion;
        token.forcePasswordReset = user.forcePasswordReset;
        token.locale = user.locale;
        return token;
      }

      // Validate tokenVersion & active status against DB to ensure password changes invalidate old sessions
      if (token.sub) {
        try {
          await connectDB();
          const dbUser = await UserModel.findById(token.sub)
            .select("role tokenVersion active forcePasswordReset locale passwordChangedAt")
            .lean();

          if (!dbUser || !dbUser.active || dbUser.tokenVersion !== token.tokenVersion) {
            return { ...token, invalidated: true };
          }

          if (
            typeof token.iat === "number" &&
            dbUser.passwordChangedAt &&
            dbUser.passwordChangedAt.getTime() / 1000 > token.iat + 2
          ) {
            return { ...token, invalidated: true };
          }

          // Refresh role & flags in case of privilege change
          token.role = dbUser.role;
          token.forcePasswordReset = dbUser.forcePasswordReset;
          token.locale = dbUser.locale;
        } catch {
          // Fail closed when revocation/active state cannot be verified against the DB
          return { ...token, invalidated: true };
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (token.invalidated || !token.sub) {
        return { ...session, user: undefined as unknown as typeof session.user };
      }
      session.user.id = token.sub;
      session.user.role = (token.role as UserRole) ?? "MEMBER";
      session.user.tokenVersion = (token.tokenVersion as number) ?? 0;
      session.user.forcePasswordReset = Boolean(token.forcePasswordReset);
      session.user.locale = (token.locale as "en" | "es") ?? "en";
      return session;
    },
  },
});
