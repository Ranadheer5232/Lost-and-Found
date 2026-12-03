import { NextRequest, NextResponse } from "next/server";
import { requireAuth, withApiHandler } from "@/server/policies/rbac";
import { handoverService } from "@/server/services/handoverService";

export const runtime = "nodejs";

export async function GET(
  req: NextRequest,
  context: { params: { claimId: string } },
): Promise<Response> {
  return withApiHandler(async () => {
    const actor = await requireAuth();
    const pdfBuf = await handoverService.getHandoverProof(context.params.claimId, actor);
    return new NextResponse(new Uint8Array(pdfBuf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="handover-proof-${context.params.claimId}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  })(req);
}
