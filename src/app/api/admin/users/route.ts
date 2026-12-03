import { NextResponse } from "next/server";
import { requireRole, withApiHandler } from "@/server/policies/rbac";
import { adminService } from "@/server/services/adminService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiHandler(async () => {
  await requireRole(["ADMIN"]);
  const users = await adminService.listUsers();
  return NextResponse.json({ users });
});
