import { NextResponse } from "next/server";
import { requireRole, withApiHandler } from "@/server/policies/rbac";
import { adminService } from "@/server/services/adminService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiHandler(async (req) => {
  await requireRole(["ADMIN"]);
  const sp = req.nextUrl.searchParams;
  const csv = await adminService.generateItemsCsv({
    from: sp.get("from") || undefined,
    to: sp.get("to") || undefined,
  });
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="campus-lost-found-report.csv"',
    },
  });
});
