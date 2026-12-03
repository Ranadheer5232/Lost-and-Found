import { getEnv } from "@/lib/env";
import { getSharedRedisClient } from "@/server/policies/rateLimit";

interface CacheEntry {
  value: string;
  expiresAt: number;
}

const memoryCache = new Map<string, CacheEntry>();
let localBoardVersion = 1;

export function getBoardCacheVersion(): number {
  return localBoardVersion;
}

export function invalidateBoardCache(): void {
  localBoardVersion += 1;
  for (const key of memoryCache.keys()) {
    if (key.startsWith("board:")) {
      memoryCache.delete(key);
    }
  }
}

export async function getCachedJson<T>(key: string): Promise<T | null> {
  const redisUrl = getEnv().REDIS_URL;
  if (redisUrl && process.env.NODE_ENV !== "test") {
    try {
      const client = await getSharedRedisClient(redisUrl);
      const raw = await client.get(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      // fall through to memory cache
    }
  }
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  return JSON.parse(entry.value) as T;
}

export async function setCachedJson(key: string, value: unknown, ttlSeconds = 30): Promise<void> {
  const serialized = JSON.stringify(value);
  const redisUrl = getEnv().REDIS_URL;
  if (redisUrl && process.env.NODE_ENV !== "test") {
    try {
      const client = await getSharedRedisClient(redisUrl);
      await client.set(key, serialized, "EX", ttlSeconds);
      return;
    } catch {
      // fall through
    }
  }
  memoryCache.set(key, { value: serialized, expiresAt: Date.now() + ttlSeconds * 1000 });
}

export function clearMemoryCache(): void {
  memoryCache.clear();
}
