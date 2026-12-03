import { NextRequest, NextResponse } from "next/server";
import { requireRole, withApiHandler } from "@/server/policies/rbac";
import { itemRepository } from "@/server/repositories/itemRepository";
import { ClaimModel } from "@/server/models";
import { NotFoundError } from "@/server/policies/errors";

export const runtime = "nodejs";

export async function GET(
  req: NextRequest,
  context: { params: { token: string } },
): Promise<Response> {
  return withApiHandler(async () => {
    await requireRole(["SECURITY", "ADMIN"]);
    const item = await itemRepository.findByQrToken(context.params.token);
    if (!item) throw new NotFoundError("QR Tag");

    const activeClaims = await ClaimModel.find({
      itemId: item._id,
      status: { $in: ["VERIFICATION_PASSED", "HANDOVER_SCHEDULED", "NEEDS_REVIEW"] },
    })
      .select("_id status verificationScore")
      .lean();

    return NextResponse.json({
      item: {
        id: item._id.toString(),
        title: item.title,
        status: item.status,
        generalArea: item.generalArea,
      },
      activeClaims: activeClaims.map((c) => ({
        id: String(c._id),
        status: c.status,
        verificationScore: c.verificationScore,
      })),
    });
  })(req);
}
