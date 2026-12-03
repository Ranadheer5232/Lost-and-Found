import { NextResponse } from "next/server";
import { z } from "zod";
import { parseJsonBody, requireRole, withApiHandler } from "@/server/policies/rbac";
import { adminService } from "@/server/services/adminService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const flagSchema = z.object({
  key: z.string().min(2).max(80),
  value: z.union([z.string(), z.boolean(), z.number()]),
  description: z.string().max(300).optional(),
});

export const GET = withApiHandler(async () => {
  await requireRole(["ADMIN"]);
  const system = await adminService.getSystemOverview();
  return NextResponse.json(system);
});

export const POST = withApiHandler(async (req, ctx) => {
  const admin = await requireRole(["ADMIN"]);
  const body = await parseJsonBody(req);
  const input = flagSchema.parse(body);
  const flag = await adminService.upsertFeatureFlag(
    input.key,
    input.value,
    input.description,
    admin.id,
    ctx.requestId,
  );
  return NextResponse.json({ flag });
});
