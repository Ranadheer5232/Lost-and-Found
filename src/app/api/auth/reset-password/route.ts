import { NextResponse } from "next/server";
import { parseJsonBody, withApiHandler } from "@/server/policies/rbac";
import { authService } from "@/server/services/authService";
import { resetPasswordSchema } from "@/server/validators/auth";
import { AppError } from "@/server/policies/errors";

export const runtime = "nodejs";

export const GET = withApiHandler(async (req, ctx) => {
  const token = req.nextUrl.searchParams.get("token");
  if (!token || token.length < 32) {
    throw new AppError("INVALID_RESET_TOKEN", "Reset token is missing or invalid", 400);
  }
  const result = await authService.verifyResetToken(token, ctx.ip);
  return NextResponse.json(result, { status: 200 });
});

export const POST = withApiHandler(async (req, ctx) => {
  const body = await parseJsonBody(req);
  const parsed = resetPasswordSchema.parse(body);
  if ("token" in parsed) {
    const result = await authService.resetPassword(
      parsed.token,
      parsed.newPassword,
      ctx.ip,
      ctx.requestId,
    );
    return NextResponse.json(result, { status: 200 });
  }
  const result = await authService.resetPasswordWithOtp(
    parsed.email,
    parsed.otp,
    parsed.newPassword,
    ctx.ip,
    ctx.requestId,
  );
  return NextResponse.json(result, { status: 200 });
});
