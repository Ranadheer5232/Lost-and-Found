import { NextResponse } from "next/server";
import { requireRole, withApiHandler } from "@/server/policies/rbac";
import { claimService } from "@/server/services/claimService";
import { CLAIM_STATUSES, type ClaimStatus } from "@/lib/constants";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiHandler(async (req) => {
  await requireRole(["SECURITY", "ADMIN"]);
  const statusParam = req.nextUrl.searchParams.get("status") ?? undefined;
  const status =
    statusParam && (CLAIM_STATUSES as readonly string[]).includes(statusParam)
      ? (statusParam as ClaimStatus)
      : undefined;
  const claims = await claimService.listSecurityClaims(status);
  return NextResponse.json({ claims });
});
