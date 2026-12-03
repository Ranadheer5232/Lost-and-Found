import { NextRequest, NextResponse } from "next/server";
import { parseJsonBody, requireRole, withApiHandler } from "@/server/policies/rbac";
import { taxonomyService } from "@/server/services/taxonomyService";
import { updateLocationSchema } from "@/server/validators/taxonomy";

export const runtime = "nodejs";

export async function PATCH(
  req: NextRequest,
  context: { params: { id: string } },
): Promise<Response> {
  return withApiHandler(async (r, ctx) => {
    const admin = await requireRole(["ADMIN"]);
    const body = await parseJsonBody(r);
    const input = updateLocationSchema.parse(body);
    const location = await taxonomyService.updateLocation(
      context.params.id,
      input,
      admin.id,
      ctx.requestId,
    );
    return NextResponse.json({ location });
  })(req);
}

export async function DELETE(
  req: NextRequest,
  context: { params: { id: string } },
): Promise<Response> {
  return withApiHandler(async (_r, ctx) => {
    const admin = await requireRole(["ADMIN"]);
    const result = await taxonomyService.deleteLocation(
      context.params.id,
      admin.id,
      ctx.requestId,
    );
    return NextResponse.json(result);
  })(req);
}
