import { NextResponse } from "next/server";
import { parseJsonBody, withApiHandler } from "@/server/policies/rbac";
import { authService } from "@/server/services/authService";
import { verifyEmailSchema } from "@/server/validators/auth";

export const runtime = "nodejs";

export const POST = withApiHandler(async (req, ctx) => {
  const body = await parseJsonBody(req);
  const { token } = verifyEmailSchema.parse(body);
  const result = await authService.verifyEmail(token, ctx.ip, ctx.requestId);
  return NextResponse.json(result, { status: 200 });
});
