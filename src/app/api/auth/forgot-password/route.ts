import { NextResponse } from "next/server";
import { parseJsonBody, withApiHandler } from "@/server/policies/rbac";
import { authService } from "@/server/services/authService";
import { forgotPasswordSchema } from "@/server/validators/auth";

export const runtime = "nodejs";

export const POST = withApiHandler(async (req, ctx) => {
  const body = await parseJsonBody(req);
  const { email } = forgotPasswordSchema.parse(body);
  const result = await authService.requestPasswordReset(email, ctx.ip, ctx.requestId);
  return NextResponse.json(result, { status: 200 });
});
