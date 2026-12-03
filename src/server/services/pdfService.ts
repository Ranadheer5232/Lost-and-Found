import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export interface HandoverProofInput {
  handoverId: string;
  itemId: string;
  itemTitle: string;
  itemCategory: string;
  generalArea: string;
  claimantName: string;
  claimantEmail: string;
  officerName: string;
  officerEmail: string;
  idCheckNote?: string | null;
  completedAt: Date;
  custodyHeadHash: string;
  signaturePng: Buffer;
}

export async function generateHandoverProofPdf(input: HandoverProofInput): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595, 842]); // A4
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdf.embedFont(StandardFonts.Helvetica);

  let y = 780;
  const drawLine = (text: string, size = 11, bold = false, color = rgb(0.1, 0.12, 0.18)) => {
    page.drawText(text, {
      x: 50,
      y,
      size,
      font: bold ? fontBold : fontRegular,
      color,
    });
    y -= size + 8;
  };

  drawLine("CAMPUSVERIFY — OFFICIAL HANDOVER & CUSTODY PROOF", 16, true, rgb(0.08, 0.25, 0.6));
  y -= 6;
  drawLine(`Handover Reference: ${input.handoverId}`, 10, false);
  drawLine(`Completed At (UTC): ${input.completedAt.toISOString()}`, 10, false);
  y -= 10;

  drawLine("ITEM SUMMARY (PUBLIC)", 12, true);
  drawLine(`Item ID: ${input.itemId}`);
  drawLine(`Title: ${input.itemTitle}`);
  drawLine(`Category: ${input.itemCategory}`);
  drawLine(`Campus Area: ${input.generalArea}`);
  y -= 10;

  drawLine("PARTIES & VERIFICATION", 12, true);
  drawLine(`Claimant: ${input.claimantName} (${input.claimantEmail})`);
  drawLine(`Security Officer: ${input.officerName} (${input.officerEmail})`);
  drawLine(`OTP Verification: Passed (Single-Use 6-Digit OTP)`);
  if (input.idCheckNote) {
    drawLine(`ID Check Note: ${input.idCheckNote}`);
  }
  y -= 10;

  drawLine("TAMPER-EVIDENT CUSTODY CHAIN", 12, true);
  drawLine(`Custody Head SHA-256: ${input.custodyHeadHash}`, 9, false);
  y -= 14;

  drawLine("CLAIMANT HANDOVER SIGNATURE", 12, true);
  const sigImage = await pdf.embedPng(input.signaturePng);
  const dims = sigImage.scaleToFit(260, 100);
  page.drawRectangle({
    x: 50,
    y: y - dims.height - 12,
    width: 280,
    height: dims.height + 16,
    borderColor: rgb(0.75, 0.78, 0.82),
    borderWidth: 1,
  });
  page.drawImage(sigImage, {
    x: 60,
    y: y - dims.height - 4,
    width: dims.width,
    height: dims.height,
  });

  const bytes = await pdf.save();
  return Buffer.from(bytes);
}
