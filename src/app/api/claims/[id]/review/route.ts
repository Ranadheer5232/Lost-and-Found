import { NextRequest, NextResponse } from "next/server";
import { parseJsonBody, requireRole, withApiHandler } from "@/server/policies/rbac";
import { claimService } from "@/server/services/claimService";
import { reviewClaimSchema } from "@/server/validators/claim";

export const runtime = "nodejs";

export async function POST(
  req: NextRequest,
  context: { params: { id: string } },
): Promise<Response> {
  return withApiHandler(async (r, ctx) => {
    const officer = await requireRole(["SECURITY", "ADMIN"]);
    const body = await parseJsonBody(r);
    const input = reviewClaimSchema.parse(body);
    const claim = await claimService.reviewClaim(
      context.params.id,
      input,
      officer,
      ctx.requestId,
      ctx.ip,
    );
    return NextResponse.json({ claim });
  })(req);
}
