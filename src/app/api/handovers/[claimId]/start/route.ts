import { NextRequest, NextResponse } from "next/server";
import { parseJsonBody, requireRole, withApiHandler } from "@/server/policies/rbac";
import { handoverService } from "@/server/services/handoverService";
import { startHandoverSchema } from "@/server/validators/handover";

export const runtime = "nodejs";

export async function POST(
  req: NextRequest,
  context: { params: { claimId: string } },
): Promise<Response> {
  return withApiHandler(async (r, ctx) => {
    const officer = await requireRole(["SECURITY", "ADMIN"]);
    let rawBody: Record<string, unknown> = {};
    try {
      rawBody = (await parseJsonBody(r)) as Record<string, unknown>;
    } catch {
      rawBody = {};
    }
    const input = startHandoverSchema.parse({
      idempotencyKey: rawBody.idempotencyKey ?? r.headers.get("idempotency-key") ?? undefined,
    });
    const res = await handoverService.startHandover(
      context.params.claimId,
      officer,
      input.idempotencyKey,
      ctx.requestId,
      ctx.ip,
    );
    return NextResponse.json(res, { status: 201 });
  })(req);
}
