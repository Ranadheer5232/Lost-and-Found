import { NextResponse } from "next/server";
import { requireAuth, withApiHandler } from "@/server/policies/rbac";
import { claimService } from "@/server/services/claimService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiHandler(async () => {
  const actor = await requireAuth();
  const claims = await claimService.listMyClaims(actor);
  return NextResponse.json({ claims });
});
