import { NextRequest, NextResponse } from "next/server";
import { getSessionActor, withApiHandler } from "@/server/policies/rbac";
import { itemService } from "@/server/services/itemService";

export const runtime = "nodejs";

export async function GET(
  req: NextRequest,
  context: { params: { id: string } },
): Promise<Response> {
  return withApiHandler(async () => {
    const actor = await getSessionActor();
    const result = await itemService.getItemForActor(context.params.id, actor);
    return NextResponse.json(result);
  })(req);
}
