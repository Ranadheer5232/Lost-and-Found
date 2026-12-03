import { NextResponse } from "next/server";
import { requireAuth, withApiHandler } from "@/server/policies/rbac";
import { itemService } from "@/server/services/itemService";

export const runtime = "nodejs";

export const GET = withApiHandler(async () => {
  const actor = await requireAuth();
  const items = await itemService.getMyReports(actor);
  return NextResponse.json({ items });
});
