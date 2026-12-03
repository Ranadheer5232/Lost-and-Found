import { NextResponse } from "next/server";
import { parseJsonBody, requireRole, withApiHandler } from "@/server/policies/rbac";
import { taxonomyService } from "@/server/services/taxonomyService";
import { createLocationSchema } from "@/server/validators/taxonomy";

export const runtime = "nodejs";

export const GET = withApiHandler(async (req) => {
  const includeInactive = req.nextUrl.searchParams.get("all") === "true";
  const locations = await taxonomyService.listLocations(includeInactive);
  return NextResponse.json({ locations });
});

export const POST = withApiHandler(async (req, ctx) => {
  const admin = await requireRole(["ADMIN"]);
  const body = await parseJsonBody(req);
  const input = createLocationSchema.parse(body);
  const location = await taxonomyService.createLocation(input, admin.id, ctx.requestId);
  return NextResponse.json({ location }, { status: 201 });
});
