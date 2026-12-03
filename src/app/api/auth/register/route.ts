import { NextResponse } from "next/server";
import { parseJsonBody, withApiHandler } from "@/server/policies/rbac";
import { enforceRateLimit } from "@/server/policies/rateLimit";
import { authService } from "@/server/services/authService";
import { registerSchema } from "@/server/validators/auth";

export const runtime = "nodejs";

export const POST = withApiHandler(async (req, ctx) => {
  await enforceRateLimit(`register:ip:${ctx.ip}`, 10, 3600);
  const body = await parseJsonBody(req);
  const input = registerSchema.parse(body);
  const user = await authService.register(input, ctx.ip, ctx.requestId);
  return NextResponse.json({ user }, { status: 201 });
});
