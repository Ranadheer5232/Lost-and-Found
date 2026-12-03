import { NextRequest, NextResponse } from "next/server";
import { parseJsonBody, requireRole, withApiHandler } from "@/server/policies/rbac";
import { taxonomyService } from "@/server/services/taxonomyService";
import { updateCategorySchema } from "@/server/validators/taxonomy";

export const runtime = "nodejs";

export async function PATCH(
  req: NextRequest,
  context: { params: { id: string } },
): Promise<Response> {
  return withApiHandler(async (r, ctx) => {
    const admin = await requireRole(["ADMIN"]);
    const body = await parseJsonBody(r);
    const input = updateCategorySchema.parse(body);
    const category = await taxonomyService.updateCategory(
      context.params.id,
      input,
      admin.id,
      ctx.requestId,
    );
    return NextResponse.json({ category });
  })(req);
}

export async function DELETE(
  req: NextRequest,
  context: { params: { id: string } },
): Promise<Response> {
  return withApiHandler(async (_r, ctx) => {
    const admin = await requireRole(["ADMIN"]);
    const result = await taxonomyService.deleteCategory(
      context.params.id,
      admin.id,
      ctx.requestId,
    );
    return NextResponse.json(result);
  })(req);
}
