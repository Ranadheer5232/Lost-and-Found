import { getEnv } from "@/lib/env";
import { logger } from "@/lib/logger";

export async function captureServerException(
  err: unknown,
  context?: { requestId?: string; path?: string },
): Promise<void> {
  const dsn = getEnv().SENTRY_DSN;
  if (!dsn) return;

  try {
    const parsed = new URL(dsn);
    const projectId = parsed.pathname.replace(/^\/+/, "");
    const publicKey = parsed.username;
    const storeUrl = `${parsed.protocol}//${parsed.host}/api/${projectId}/store/`;

    const message = err instanceof Error ? err.message : String(err);
    await fetch(storeUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${publicKey}, sentry_client=campusverify/1.0`,
      },
      body: JSON.stringify({
        platform: "node",
        level: "error",
        message,
        tags: context,
        timestamp: Math.floor(Date.now() / 1000),
      }),
      signal: AbortSignal.timeout(2000),
    });
  } catch (reportErr) {
    logger.warn({ reportErr }, "Failed to forward exception to Sentry");
  }
}
