import { NextResponse, type NextRequest } from "next/server";

function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let bin = "";
  for (const b of bytes) {
    bin += String.fromCharCode(b);
  }
  return btoa(bin);
}

function buildCspHeader(nonce: string): string {
  const isDev = process.env.NODE_ENV === "development";
  const scriptSrc = [
    "'self'",
    `'nonce-${nonce}'`,
    "'strict-dynamic'",
    ...(isDev ? ["'unsafe-eval'"] : []),
  ].join(" ");

  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline' https://unpkg.com",
    "img-src 'self' data: blob: https://*.tile.openstreetmap.org",
    "font-src 'self' data:",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

const STATIC_SECURITY_HEADERS: Record<string, string> = {
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(self), microphone=(), geolocation=()",
};

export function isOriginAllowed(origin: string | null, host: string | null): boolean {
  if (!origin) return true; // Same-origin or server-to-server requests without Origin header
  try {
    const originUrl = new URL(origin);
    if (host && originUrl.host === host) return true;
    const configured = process.env.NEXT_PUBLIC_APP_URL;
    if (configured) {
      const appUrl = new URL(configured);
      if (originUrl.origin === appUrl.origin) return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function middleware(req: NextRequest) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");

  if (req.nextUrl.pathname.startsWith("/api/")) {
    if (!isOriginAllowed(origin, host)) {
      return NextResponse.json(
        { error: { code: "CORS_FORBIDDEN", message: "Origin not allowed" } },
        { status: 403 },
      );
    }
    if (req.method === "OPTIONS") {
      const preflight = new NextResponse(null, { status: 204 });
      if (origin) {
        preflight.headers.set("Access-Control-Allow-Origin", origin);
        preflight.headers.set("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS");
        preflight.headers.set(
          "Access-Control-Allow-Headers",
          "Content-Type,Authorization,Idempotency-Key,X-Request-Id",
        );
      }
      return preflight;
    }
  }

  const nonce = generateNonce();
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-nonce", nonce);

  const res = NextResponse.next({
    request: { headers: requestHeaders },
  });

  res.headers.set("Content-Security-Policy", buildCspHeader(nonce));
  for (const [key, value] of Object.entries(STATIC_SECURITY_HEADERS)) {
    res.headers.set(key, value);
  }
  if (origin && isOriginAllowed(origin, host)) {
    res.headers.set("Access-Control-Allow-Origin", origin);
    res.headers.set("Vary", "Origin");
  }
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
