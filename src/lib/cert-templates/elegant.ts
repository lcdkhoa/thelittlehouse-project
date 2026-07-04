import { PDFDocument, rgb } from "pdf-lib";
import { drawCenteredText, pickNameFont } from "../cert-generator";
import { CERT_LABELS, formatCertDate, type DrawCtx } from "./types";

/** Elegant: thin double hairline frame, centered, script name, ornamental divider. */
export async function drawElegant(pdf: PDFDocument, ctx: DrawCtx) {
  const W = 842;
  const H = 595;
  const page = pdf.addPage([W, H]);
  const t = CERT_LABELS[ctx.data.language];
  const ink = rgb(0.16, 0.14, 0.12);
  const muted = rgb(0.45, 0.43, 0.4);

  // Thin double hairline frame.
  page.drawRectangle({
    x: 30,
    y: 30,
    width: W - 60,
    height: H - 60,
    borderColor: ctx.accent,
    borderWidth: 0.75,
  });
  page.drawRectangle({
    x: 38,
    y: 38,
    width: W - 76,
    height: H - 76,
    borderColor: ctx.accent,
    borderWidth: 0.75,
  });

  if (ctx.logo) {
    const lw = 78;
    const scale = lw / ctx.logo.width;
    page.drawImage(ctx.logo, {
      x: W / 2 - lw / 2,
      y: H - 120,
      width: lw,
      height: ctx.logo.height * scale,
    });
  }

  drawCenteredText(page, t.heading, {
    cx: W / 2,
    y: H - 165,
    size: 24,
    font: ctx.fonts.sansBold,
    color: ctx.accent,
  });
  drawCenteredText(page, t.intro, {
    cx: W / 2,
    y: H - 205,
    size: 13,
    font: ctx.fonts.sans,
    color: muted,
  });

  drawCenteredText(page, ctx.data.studentName, {
    cx: W / 2,
    y: H - 272,
    size: 50,
    font: pickNameFont(ctx.fonts, ctx.data.language),
    color: ink,
  });

  // Ornamental divider under the name.
  page.drawLine({
    start: { x: W / 2 - 120, y: H - 288 },
    end: { x: W / 2 + 120, y: H - 288 },
    color: ctx.accent,
    thickness: 0.75,
  });

  drawCenteredText(page, t.completed, {
    cx: W / 2,
    y: H - 320,
    size: 13,
    font: ctx.fonts.sans,
    color: muted,
  });
  drawCenteredText(page, ctx.data.courseTitle, {
    cx: W / 2,
    y: H - 353,
    size: 21,
    font: ctx.fonts.sansBold,
    color: ink,
  });
  drawCenteredText(page, `${t.on} ${formatCertDate(ctx.data.completionDate, ctx.data.language)}`, {
    cx: W / 2,
    y: H - 386,
    size: 12,
    font: ctx.fonts.sans,
    color: muted,
  });

  if (ctx.signature) {
    const sw = 120;
    const scale = sw / ctx.signature.width;
    page.drawImage(ctx.signature, {
      x: W / 2 - sw / 2,
      y: 92,
      width: sw,
      height: ctx.signature.height * scale,
    });
  }
  if (ctx.data.issuerName) {
    drawCenteredText(page, ctx.data.issuerName, {
      cx: W / 2,
      y: 76,
      size: 12,
      font: ctx.fonts.sansBold,
      color: ink,
    });
  }
  if (ctx.data.issuerTitle) {
    drawCenteredText(page, ctx.data.issuerTitle, {
      cx: W / 2,
      y: 60,
      size: 10,
      font: ctx.fonts.sans,
      color: muted,
    });
  }

  // QR + credential id (bottom-right corner).
  const qs = 68;
  page.drawImage(ctx.qrImage, { x: W - 74 - qs, y: 54, width: qs, height: qs });
  drawCenteredText(page, ctx.data.code, {
    cx: W - 74 - qs / 2,
    y: 44,
    size: 8,
    font: ctx.fonts.sans,
    color: muted,
  });
}
