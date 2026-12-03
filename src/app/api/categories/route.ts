import { NextResponse } from "next/server";
import { parseJsonBody, requireRole, withApiHandler } from "@/server/policies/rbac";
import { taxonomyService } from "@/server/services/taxonomyService";
import { createCategorySchema } from "@/server/validators/taxonomy";

export const runtime = "nodejs";

export const GET = withApiHandler(async (req) => {
  const includeInactive = req.nextUrl.searchParams.get("all") === "true";
  const categories = await taxonomyService.listCategories(includeInactive);
  return NextResponse.json({ categories });
});

export const POST = withApiHandler(async (req, ctx) => {
  const admin = await requireRole(["ADMIN"]);
  const body = await parseJsonBody(req);
  const input = createCategorySchema.parse(body);
  const category = await taxonomyService.createCategory(input, admin.id, ctx.requestId);
  return NextResponse.json({ category }, { status: 201 });
});
