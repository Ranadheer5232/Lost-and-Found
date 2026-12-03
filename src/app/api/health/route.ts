import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: "campus-lost-and-found",
    timestamp: new Date().toISOString(),
  });
}
