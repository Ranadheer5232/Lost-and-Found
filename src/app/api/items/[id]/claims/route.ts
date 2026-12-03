import { NextRequest, NextResponse } from "next/server";
import { parseJsonBody, requireAuth, withApiHandler } from "@/server/policies/rbac";
import { claimService } from "@/server/services/claimService";
import { submitClaimSchema } from "@/server/validators/claim";

export const runtime = "nodejs";

export async function POST(
  req: NextRequest,
  context: { params: { id: string } },
): Promise<Response> {
  return withApiHandler(async (r, ctx) => {
    const actor = await requireAuth();
    const body = (await parseJsonBody(r)) as Record<string, unknown>;
    const headerIdem = r.headers.get("idempotency-key") || undefined;
    const input = submitClaimSchema.parse({
      ...body,
      idempotencyKey: body.idempotencyKey ?? headerIdem,
    });
    const result = await claimService.submitVerificationClaim(
      context.params.id,
      input,
      actor,
      ctx.requestId,
      ctx.ip,
    );
    return NextResponse.json(result, { status: 201 });
  })(req);
}
