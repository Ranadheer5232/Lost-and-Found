import { NextRequest, NextResponse } from "next/server";
import { parseJsonBody, requireRole, withApiHandler } from "@/server/policies/rbac";
import { adminService } from "@/server/services/adminService";
import { adminUpdateUserSchema } from "@/server/validators/auth";

export const runtime = "nodejs";

export async function PATCH(
  req: NextRequest,
  context: { params: { id: string } },
): Promise<Response> {
  return withApiHandler(async (r, ctx) => {
    const admin = await requireRole(["ADMIN"]);
    const body = await parseJsonBody(r);
    const input = adminUpdateUserSchema.parse(body);
    const user = await adminService.updateUser(context.params.id, input, admin.id, ctx.requestId);
    return NextResponse.json({ user });
  })(req);
}
