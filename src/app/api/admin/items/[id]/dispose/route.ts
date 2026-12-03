import { NextRequest, NextResponse } from "next/server";
import { parseJsonBody, requireRole, withApiHandler } from "@/server/policies/rbac";
import { ageingService } from "@/server/services/ageingService";
import { disposeItemSchema } from "@/server/validators/ageing";

export const runtime = "nodejs";

export async function POST(
  req: NextRequest,
  context: { params: { id: string } },
): Promise<Response> {
  return withApiHandler(async (r, ctx) => {
    const admin = await requireRole(["ADMIN"]);
    const body = await parseJsonBody(r);
    const input = disposeItemSchema.parse(body);
    const item = await ageingService.approveDisposal(
      context.params.id,
      input,
      admin,
      ctx.requestId,
      ctx.ip,
    );
    return NextResponse.json({ item });
  })(req);
}
