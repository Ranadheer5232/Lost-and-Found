import { NextResponse } from "next/server";
import { getDevMailOutbox } from "@/server/providers/notification";
import { getEnv } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const env = getEnv();
  // Strictly disabled in production or when demo mode is off
  if (process.env.NODE_ENV === "production" || !env.DEMO_MODE) {
    return NextResponse.json({ error: { code: "NOT_FOUND", message: "Not found" } }, { status: 404 });
  }
  const smtpConfigured = Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);
  return NextResponse.json({
    smtpConfigured,
    outbox: getDevMailOutbox().map(({ to, subject, etherealPreviewUrl, createdAt }) => ({
      to,
      subject,
      etherealPreviewUrl,
      createdAt,
    })),
  });
}
