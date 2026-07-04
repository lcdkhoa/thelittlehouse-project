import { PDFDocument, rgb } from "pdf-lib";
import { drawCenteredText } from "../cert-generator";
import { CERT_LABELS, formatCertDate, type DrawCtx } from "./types";

/** Modern: left accent side-bar, all-sans, left-anchored content, QR top-right. */
export async function drawModern(pdf: PDFDocument, ctx: DrawCtx) {
  const W = 842;
  const H = 595;
  const page = pdf.addPage([W, H]);
  const t = CERT_LABELS[ctx.data.language];
  const ink = rgb(0.13, 0.13, 0.15);
  const muted = rgb(0.42, 0.44, 0.48);
  const bar = 150;
  const left = bar + 56;

  // Accent side-bar.
  page.drawRectangle({ x: 0, y: 0, width: bar, height: H, color: ctx.accent });
  if (ctx.logo) {
    const lw = 84;
    const scale = lw / ctx.logo.width;
    page.drawImage(ctx.logo, {
      x: bar / 2 - lw / 2,
      y: H - 120,
      width: lw,
      height: ctx.logo.height * scale,
    });
  }

  page.drawText(t.heading, {
    x: left,
    y: H - 130,
    size: 26,
    font: ctx.fonts.sansBold,
    color: ctx.accent,
  });
  page.drawText(t.intro, { x: left, y: H - 175, size: 13, font: ctx.fonts.sans, color: muted });

  page.drawText(ctx.data.studentName, {
    x: left,
    y: H - 225,
    size: 38,
    font: ctx.fonts.sansBold,
    color: ink,
  });

  page.drawText(t.completed, { x: left, y: H - 262, size: 13, font: ctx.fonts.sans, color: muted });
  page.drawText(ctx.data.courseTitle, {
    x: left,
    y: H - 296,
    size: 20,
    font: ctx.fonts.sansBold,
    color: ink,
  });
  page.drawText(`${t.on} ${formatCertDate(ctx.data.completionDate, ctx.data.language)}`, {
    x: left,
    y: H - 328,
    size: 12,
    font: ctx.fonts.sans,
    color: muted,
  });

  // Signature block bottom-left of the content area.
  if (ctx.signature) {
    const sw = 120;
    const scale = sw / ctx.signature.width;
    page.drawImage(ctx.signature, {
      x: left,
      y: 95,
      width: sw,
      height: ctx.signature.height * scale,
    });
  }
  page.drawLine({
    start: { x: left, y: 90 },
    end: { x: left + 170, y: 90 },
    color: muted,
    thickness: 1,
  });
  if (ctx.data.issuerName) {
    page.drawText(ctx.data.issuerName, {
      x: left,
      y: 74,
      size: 12,
      font: ctx.fonts.sansBold,
      color: ink,
    });
  }
  if (ctx.data.issuerTitle) {
    page.drawText(ctx.data.issuerTitle, {
      x: left,
      y: 58,
      size: 10,
      font: ctx.fonts.sans,
      color: muted,
    });
  }

  // QR + credential id (bottom-right).
  const qs = 80;
  page.drawImage(ctx.qrImage, { x: W - 60 - qs, y: 60, width: qs, height: qs });
  drawCenteredText(page, `${t.idLabel}: ${ctx.data.code}`, {
    cx: W - 60 - qs / 2,
    y: 48,
    size: 8,
    font: ctx.fonts.sans,
    color: muted,
  });
}
