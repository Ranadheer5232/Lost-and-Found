import type Redis from "ioredis";
import { getEnv } from "@/lib/env";
import { RateLimitError } from "./errors";

declare global {
  // eslint-disable-next-line no-var
  var __sharedRedisClient: { url: string; client: Redis } | undefined;
}

export async function getSharedRedisClient(redisUrl: string): Promise<Redis> {
  const existing = globalThis.__sharedRedisClient;
  if (existing && existing.url === redisUrl && existing.client.status !== "end") {
    if (existing.client.status === "wait") {
      await existing.client.connect();
    }
    return existing.client;
  }

  const { default: RedisCtor } = await import("ioredis");
  const client = new RedisCtor(redisUrl, {
    lazyConnect: true,
    connectTimeout: 1500,
    maxRetriesPerRequest: 1,
    enableReadyCheck: false,
  });
  globalThis.__sharedRedisClient = { url: redisUrl, client };
  await client.connect();
  return client;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
}

export interface RateLimiter {
  consume(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult>;
  reset(key: string): Promise<void>;
}

class MemorySlidingWindowRateLimiter implements RateLimiter {
  private buckets = new Map<string, number[]>();

  async consume(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
    const now = Date.now();
    const windowMs = windowSeconds * 1000;
    const cutoff = now - windowMs;
    const existing = (this.buckets.get(key) ?? []).filter((ts) => ts > cutoff);

    if (existing.length >= limit) {
      const oldest = existing[0] ?? now;
      this.buckets.set(key, existing);
      return {
        allowed: false,
        remaining: 0,
        resetAt: oldest + windowMs,
      };
    }

    existing.push(now);
    this.buckets.set(key, existing);
    return {
      allowed: true,
      remaining: Math.max(0, limit - existing.length),
      resetAt: now + windowMs,
    };
  }

  async reset(key: string): Promise<void> {
    this.buckets.delete(key);
  }

  clearAll(): void {
    this.buckets.clear();
  }
}

class RedisSlidingWindowRateLimiter implements RateLimiter {
  private fallback = new MemorySlidingWindowRateLimiter();
  private redisUrl: string;

  constructor(redisUrl: string) {
    this.redisUrl = redisUrl;
  }

  async consume(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
    try {
      const client = await getSharedRedisClient(this.redisUrl);
      const now = Date.now();
      const windowMs = windowSeconds * 1000;
      const member = `${now}-${Math.random().toString(36).slice(2)}`;
      const redisKey = `rl:${key}`;

      const multi = client.multi();
      multi.zremrangebyscore(redisKey, 0, now - windowMs);
      multi.zcard(redisKey);
      multi.zadd(redisKey, now, member);
      multi.pexpire(redisKey, windowMs);
      const results = await multi.exec();

      const countBefore = Number(results?.[1]?.[1] ?? 0);
      if (countBefore >= limit) {
        return {
          allowed: false,
          remaining: 0,
          resetAt: now + windowMs,
        };
      }
      return {
        allowed: true,
        remaining: Math.max(0, limit - (countBefore + 1)),
        resetAt: now + windowMs,
      };
    } catch {
      return this.fallback.consume(key, limit, windowSeconds);
    }
  }

  async reset(key: string): Promise<void> {
    try {
      const client = await getSharedRedisClient(this.redisUrl);
      await client.del(`rl:${key}`);
    } catch {
      await this.fallback.reset(key);
    }
  }
}

const memoryLimiter = new MemorySlidingWindowRateLimiter();
let cachedRedisLimiter: { url: string; limiter: RedisSlidingWindowRateLimiter } | null = null;

export function getRateLimiter(): RateLimiter {
  const redisUrl = getEnv().REDIS_URL;
  if (redisUrl && process.env.NODE_ENV !== "test") {
    if (!cachedRedisLimiter || cachedRedisLimiter.url !== redisUrl) {
      cachedRedisLimiter = {
        url: redisUrl,
        limiter: new RedisSlidingWindowRateLimiter(redisUrl),
      };
    }
    return cachedRedisLimiter.limiter;
  }
  return memoryLimiter;
}

export async function enforceRateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  const result = await getRateLimiter().consume(key, limit, windowSeconds);
  if (!result.allowed) {
    const retryAfter = Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000));
    throw new RateLimitError(retryAfter);
  }
  return result;
}

export function resetMemoryRateLimiter(): void {
  memoryLimiter.clearAll();
}
