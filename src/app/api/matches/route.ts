import { NextResponse } from "next/server";
import { requireAuth, withApiHandler } from "@/server/policies/rbac";
import { matchingService } from "@/server/services/matchingService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiHandler(async () => {
  const actor = await requireAuth();
  const matches = await matchingService.getMatchesForActor(actor);
  return NextResponse.json({ matches });
});
