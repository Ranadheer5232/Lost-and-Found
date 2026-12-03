import { NextResponse } from "next/server";
import { requireRole, withApiHandler } from "@/server/policies/rbac";
import { ageingService } from "@/server/services/ageingService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiHandler(async () => {
  await requireRole(["ADMIN"]);
  const items = await ageingService.listDisposalQueue();
  return NextResponse.json({ items });
});
