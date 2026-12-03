import { NextResponse } from "next/server";
import { buildOpenApiSpec } from "@/server/openapi/spec";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json(buildOpenApiSpec());
}
