import { NextRequest, NextResponse } from "next/server";
import { requireAuth, withApiHandler } from "@/server/policies/rbac";
import { itemService } from "@/server/services/itemService";

export const runtime = "nodejs";

export async function GET(
  req: NextRequest,
  context: { params: { id: string } },
): Promise<Response> {
  return withApiHandler(async () => {
    const actor = await requireAuth();
    const questions = await itemService.getQuestionPromptsForClaim(context.params.id, actor.id);
    return NextResponse.json({ questions });
  })(req);
}
