import { NextRequest, NextResponse } from "next/server";
import { requireAuth, withApiHandler } from "@/server/policies/rbac";
import { claimService } from "@/server/services/claimService";

export const runtime = "nodejs";

export async function POST(
  req: NextRequest,
  context: { params: { id: string } },
): Promise<Response> {
  return withApiHandler(async (_r, ctx) => {
    const actor = await requireAuth();
    const claim = await claimService.cancelClaim(context.params.id, actor, ctx.requestId);
    return NextResponse.json({ claim });
  })(req);
}
