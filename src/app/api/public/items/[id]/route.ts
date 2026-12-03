import { NextRequest, NextResponse } from "next/server";
import { withApiHandler } from "@/server/policies/rbac";
import { itemService } from "@/server/services/itemService";

export const runtime = "nodejs";

export async function GET(
  req: NextRequest,
  context: { params: { id: string } },
): Promise<Response> {
  return withApiHandler(async () => {
    const item = await itemService.getPublicItemById(context.params.id);
    return NextResponse.json({ item });
  })(req);
}
