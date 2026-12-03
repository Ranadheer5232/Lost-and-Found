import { NextResponse } from "next/server";
import { requireRole, withApiHandler } from "@/server/policies/rbac";
import { adminService } from "@/server/services/adminService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiHandler(async (req) => {
  await requireRole(["ADMIN"]);
  const sp = req.nextUrl.searchParams;
  const data = await adminService.getDashboardAnalytics({
    from: sp.get("from") || undefined,
    to: sp.get("to") || undefined,
    categoryId: sp.get("categoryId") || undefined,
  });
  return NextResponse.json(data);
});
