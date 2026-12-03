import { NextResponse } from "next/server";
import { pingDB } from "@/server/db/connect";
import { getEnv } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function pingRedis(): Promise<{ ok: boolean; skipped?: boolean; latencyMs?: number; error?: string }> {
  const redisUrl = getEnv().REDIS_URL;
  if (!redisUrl) {
    return { ok: true, skipped: true };
  }
  const start = Date.now();
  try {
    const { default: Redis } = await import("ioredis");
    const client = new Redis(redisUrl, {
      lazyConnect: true,
      connectTimeout: 2000,
      maxRetriesPerRequest: 1,
    });
    await client.connect();
    await client.ping();
    await client.quit();
    return { ok: true, latencyMs: Date.now() - start };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : "Redis check failed",
    };
  }
}

export async function GET() {
  const [mongo, redis] = await Promise.all([pingDB(), pingRedis()]);
  const ready = mongo.ok && redis.ok;

  return NextResponse.json(
    {
      status: ready ? "ready" : "degraded",
      checks: { mongo, redis },
      timestamp: new Date().toISOString(),
    },
    { status: ready ? 200 : 503 },
  );
}
