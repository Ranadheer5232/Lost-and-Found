import { NextResponse } from "next/server";
import { requireRole, withApiHandler } from "@/server/policies/rbac";
import { adminService } from "@/server/services/adminService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiHandler(async (req) => {
  await requireRole(["ADMIN"]);
  const action = req.nextUrl.searchParams.get("action") || undefined;
  const logs = await adminService.listAuditLogs(action);
  return NextResponse.json({ logs });
});
