/**
 * Recursively strips MongoDB operator keys (starting with "$" or containing ".")
 * from untrusted request payloads to mitigate NoSQL injection.
 */
export function stripNoSqlOperators<T>(input: T): T {
  if (input === null || input === undefined) {
    return input;
  }
  if (Array.isArray(input)) {
    return input.map((item) => stripNoSqlOperators(item)) as unknown as T;
  }
  if (input instanceof Date) {
    return input;
  }
  if (typeof input === "object") {
    const clean: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
      if (key.startsWith("$") || key.includes(".")) {
        continue;
      }
      clean[key] = stripNoSqlOperators(value);
    }
    return clean as T;
  }
  return input;
}

export function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return headers.get("x-real-ip")?.trim() || "127.0.0.1";
}
