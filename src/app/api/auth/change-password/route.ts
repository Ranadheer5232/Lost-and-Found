import { NextResponse } from "next/server";
import { parseJsonBody, requireAuth, withApiHandler } from "@/server/policies/rbac";
import { authService } from "@/server/services/authService";
import { changePasswordSchema } from "@/server/validators/auth";

export const runtime = "nodejs";

export const POST = withApiHandler(async (req, ctx) => {
  const actor = await requireAuth();
  const body = await parseJsonBody(req);
  const { currentPassword, newPassword } = changePasswordSchema.parse(body);
  const result = await authService.changePassword(
    actor.id,
    currentPassword,
    newPassword,
    ctx.ip,
    ctx.requestId,
  );
  return NextResponse.json(result, { status: 200 });
});
