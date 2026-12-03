import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import { getEnv } from "@/lib/env";
import { requireRole, withApiHandler } from "@/server/policies/rbac";
import { itemRepository } from "@/server/repositories/itemRepository";
import { NotFoundError } from "@/server/policies/errors";

export const runtime = "nodejs";

export async function GET(
  req: NextRequest,
  context: { params: { id: string } },
): Promise<Response> {
  return withApiHandler(async () => {
    await requireRole(["SECURITY", "ADMIN"]);
    const item = await itemRepository.findById(context.params.id);
    if (!item) throw new NotFoundError("Item");

    const scanUrl = `${getEnv().NEXT_PUBLIC_APP_URL}/scan/${item.qrCodeToken}`;
    const dataUrl = await QRCode.toDataURL(scanUrl, {
      width: 280,
      margin: 2,
      errorCorrectionLevel: "M",
    });

    return NextResponse.json({
      itemId: item._id.toString(),
      title: item.title,
      status: item.status,
      generalArea: item.generalArea,
      qrCodeToken: item.qrCodeToken,
      scanUrl,
      qrDataUrl: dataUrl,
    });
  })(req);
}
