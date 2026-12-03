import { NextResponse } from "next/server";
import { parseJsonBody, requireAuth, withApiHandler } from "@/server/policies/rbac";
import { itemService } from "@/server/services/itemService";
import "@/server/services/matchingService";
import { createItemSchema } from "@/server/validators/item";

export const runtime = "nodejs";

export const GET = withApiHandler(async () => {
  const actor = await requireAuth();
  const items = await itemService.getMyReports(actor);
  return NextResponse.json({ items });
});

export const POST = withApiHandler(async (req, ctx) => {
  const actor = await requireAuth();
  const body = await parseJsonBody(req);
  const input = createItemSchema.parse(body);
  const item = await itemService.createReport(input, actor, ctx.requestId, ctx.ip);
  return NextResponse.json({ item }, { status: 201 });
});
