import crypto from "crypto";
import mongoose from "mongoose";
import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/server/db/connect";
import { UserModel } from "@/server/models";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TARGET_ADMIN_EMAIL = "parispotter5232@gmail.com";
const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

function isAuthorized(req: NextRequest, expectedSecret: string): boolean {
  const authHeader = req.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return false;
  }
  const suppliedToken = authHeader.slice("Bearer ".length);
  if (!suppliedToken) {
    return false;
  }

  const suppliedBuf = Buffer.from(suppliedToken, "utf8");
  const expectedBuf = Buffer.from(expectedSecret, "utf8");
  if (suppliedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(suppliedBuf, expectedBuf);
}

export async function GET(req: NextRequest) {
  const expectedSecret = process.env.DIAG_SECRET?.trim();
  if (!expectedSecret || expectedSecret.length < 32) {
    return NextResponse.json({ error: "Not found" }, { status: 404, headers: NO_STORE_HEADERS });
  }

  if (!isAuthorized(req, expectedSecret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }

  try {
    await connectDB();
    const user = await UserModel.findOne({ email: TARGET_ADMIN_EMAIL })
      .select("active role")
      .lean();

    return NextResponse.json(
      {
        database: mongoose.connection.name,
        adminExists: Boolean(user),
        adminActive: Boolean(user?.active),
        adminRoleIsAdmin: user?.role === "ADMIN",
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch {
    return NextResponse.json(
      { error: "Diagnostic check failed" },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
