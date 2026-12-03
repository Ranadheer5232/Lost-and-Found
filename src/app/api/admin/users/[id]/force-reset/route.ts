import { NextRequest, NextResponse } from "next/server";
import { requireRole, withApiHandler } from "@/server/policies/rbac";
import { authService } from "@/server/services/authService";

export const runtime = "nodejs";

export async function POST(
  req: NextRequest,
  context: { params: { id: string } },
): Promise<Response> {
  return withApiHandler(async (_r, ctx) => {
    const admin = await requireRole(["ADMIN"]);
    const result = await authService.adminForcePasswordReset(
      context.params.id,
      admin.id,
      ctx.ip,
      ctx.requestId,
    );
    return NextResponse.json(result, { status: 200 });
  })(req);
}
