import crypto from "crypto";
import { NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { getSessionActor, withApiHandler } from "@/server/policies/rbac";
import { ForbiddenError } from "@/server/policies/errors";
import { ageingService } from "@/server/services/ageingService";

export const runtime = "nodejs";

function timingSafeBearerMatch(headerValue: string | null, expectedSecret: string): boolean {
  if (!headerValue || !expectedSecret) return false;
  const expected = Buffer.from(`Bearer ${expectedSecret}`);
  const actual = Buffer.from(headerValue);
  if (actual.length !== expected.length) {
    crypto.timingSafeEqual(actual, Buffer.alloc(actual.length));
    return false;
  }
  return crypto.timingSafeEqual(actual, expected);
}

export const POST = withApiHandler(async (req) => {
  const authHeader = req.headers.get("authorization");
  const expectedSecret = getEnv().CRON_SECRET;
  const hasCronSecret = timingSafeBearerMatch(authHeader, expectedSecret);

  let triggeredByUserId: string | undefined;
  if (!hasCronSecret) {
    const actor = await getSessionActor();
    if (!actor || actor.role !== "ADMIN") {
      throw new ForbiddenError("Valid CRON_SECRET or Admin session required");
    }
    triggeredByUserId = actor.id;
  }

  const summary = await ageingService.runAgeingSweep(new Date(), triggeredByUserId);
  return NextResponse.json({ summary });
});
