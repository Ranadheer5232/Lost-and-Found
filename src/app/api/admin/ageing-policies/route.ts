import { NextResponse } from "next/server";
import { parseJsonBody, requireRole, withApiHandler } from "@/server/policies/rbac";
import { ageingService } from "@/server/services/ageingService";
import { upsertAgeingPolicySchema } from "@/server/validators/ageing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiHandler(async () => {
  await requireRole(["ADMIN"]);
  const policies = await ageingService.listPolicies();
  return NextResponse.json({ policies });
});

export const POST = withApiHandler(async (req, ctx) => {
  const admin = await requireRole(["ADMIN"]);
  const body = await parseJsonBody(req);
  const input = upsertAgeingPolicySchema.parse(body);
  const policy = await ageingService.upsertPolicy(input, admin.id, ctx.requestId);
  return NextResponse.json({ policy });
});
