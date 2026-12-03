import { NextResponse } from "next/server";
import { withApiHandler } from "@/server/policies/rbac";
import { publicBoardService } from "@/server/services/publicBoardService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApiHandler(async (req) => {
  const sp = req.nextUrl.searchParams;
  const typeParam = sp.get("type");
  const type =
    typeParam === "LOST" ? "LOST" : typeParam === "FOUND" ? "FOUND" : "ALL";

  const result = await publicBoardService.listPublicBoard({
    q: sp.get("q") || undefined,
    categoryId: sp.get("categoryId") || undefined,
    zone: sp.get("zone") || undefined,
    locationId: sp.get("locationId") || undefined,
    type,
    from: sp.get("from") || undefined,
    to: sp.get("to") || undefined,
    cursor: sp.get("cursor") || undefined,
    limit: sp.get("limit") ? Number(sp.get("limit")) : undefined,
  });

  return NextResponse.json(result);
});
