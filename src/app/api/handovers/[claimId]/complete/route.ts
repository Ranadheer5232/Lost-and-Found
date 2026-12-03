import { NextRequest, NextResponse } from "next/server";
import { parseJsonBody, requireRole, withApiHandler } from "@/server/policies/rbac";
import { handoverService } from "@/server/services/handoverService";
import { completeHandoverSchema } from "@/server/validators/handover";

export const runtime = "nodejs";

export async function POST(
  req: NextRequest,
  context: { params: { claimId: string } },
): Promise<Response> {
  return withApiHandler(async (r, ctx) => {
    const officer = await requireRole(["SECURITY", "ADMIN"]);
    const body = (await parseJsonBody(r)) as Record<string, unknown>;
    const input = completeHandoverSchema.parse({
      ...body,
      idempotencyKey: body.idempotencyKey ?? r.headers.get("idempotency-key") ?? undefined,
    });
    const res = await handoverService.completeHandover(
      context.params.claimId,
      input,
      officer,
      ctx.requestId,
      ctx.ip,
    );
    return NextResponse.json(res, { status: 200 });
  })(req);
}
