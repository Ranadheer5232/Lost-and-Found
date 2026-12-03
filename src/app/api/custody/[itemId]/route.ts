import { NextRequest, NextResponse } from "next/server";
import {
  getSessionActor,
  parseJsonBody,
  requireRole,
  withApiHandler,
} from "@/server/policies/rbac";
import { custodyService } from "@/server/services/custodyService";
import { recordCustodyEventSchema } from "@/server/validators/handover";

export const runtime = "nodejs";

export async function GET(
  req: NextRequest,
  context: { params: { itemId: string } },
): Promise<Response> {
  return withApiHandler(async () => {
    const actor = await getSessionActor();
    // Allow authenticated users to inspect custody verification timeline for found items
    // Security/Admin see actor details; unauthenticated users get 401
    if (!actor) {
      await requireRole(["MEMBER", "SECURITY", "ADMIN"]);
    }
    const timeline = await custodyService.getTimeline(context.params.itemId);
    return NextResponse.json(timeline);
  })(req);
}

export async function POST(
  req: NextRequest,
  context: { params: { itemId: string } },
): Promise<Response> {
  return withApiHandler(async (r, ctx) => {
    const officer = await requireRole(["SECURITY", "ADMIN"]);
    const body = await parseJsonBody(r);
    const input = recordCustodyEventSchema.parse(body);
    const event = await custodyService.recordSecurityCustodyAction(
      {
        itemId: context.params.itemId,
        eventType: input.eventType,
        actorId: officer.id,
        actorRole: officer.role,
        locationId: input.locationId,
        locationLabel: input.locationLabel,
        notes: input.notes,
        newStatus: input.newStatus,
      },
      ctx.requestId,
    );
    return NextResponse.json({ event }, { status: 201 });
  })(req);
}
