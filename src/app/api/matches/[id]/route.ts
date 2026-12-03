import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { parseJsonBody, requireAuth, withApiHandler } from "@/server/policies/rbac";
import { matchingService } from "@/server/services/matchingService";

export const runtime = "nodejs";

const patchSchema = z.object({
  status: z.enum(["DISMISSED", "LINKED"]),
});

export async function PATCH(
  req: NextRequest,
  context: { params: { id: string } },
): Promise<Response> {
  return withApiHandler(async (r) => {
    const actor = await requireAuth();
    const body = await parseJsonBody(r);
    const { status } = patchSchema.parse(body);
    const match = await matchingService.updateMatchStatus(context.params.id, status, actor);
    return NextResponse.json({ match });
  })(req);
}
