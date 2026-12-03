import { NextResponse } from "next/server";
import { getSessionActor, withApiHandler } from "@/server/policies/rbac";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiHandler(async () => {
  const actor = await getSessionActor();
  return NextResponse.json({ user: actor }, { status: 200 });
});
