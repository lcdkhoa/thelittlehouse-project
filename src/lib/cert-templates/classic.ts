import { PDFDocument, rgb } from "pdf-lib";
import { drawCenteredText, pickNameFont } from "../cert-generator";
import { CERT_LABELS, formatCertDate, type DrawCtx } from "./types";

/** Classic: A4 landscape, formal double border, centered layout. */
export async function drawClassic(pdf: PDFDocument, ctx: DrawCtx) {
  const W = 842; // A4 landscape pt
  const H = 595;
  const page = pdf.addPage([W, H]);
  const t = CERT_LABELS[ctx.data.language];
  const ink = rgb(0.13, 0.13, 0.15);
  const muted = rgb(0.42, 0.44, 0.48);

  page.drawRectangle({
    x: 24,
    y: 24,
    width: W - 48,
    height: H - 48,
    borderColor: ctx.accent,
    borderWidth: 3,
  });
  page.drawRectangle({
    x: 34,
    y: 34,
    width: W - 68,
    height: H - 68,
    borderColor: ctx.accent,
    borderWidth: 1,
  });

  if (ctx.logo) {
    const lw = 90;
    const scale = lw / ctx.logo.width;
    page.drawImage(ctx.logo, {
      x: W / 2 - lw / 2,
      y: H - 130,
      width: lw,
      height: ctx.logo.height * scale,
    });
  }

  drawCenteredText(page, t.heading, {
    cx: W / 2,
    y: H - 175,
    size: 30,
    font: ctx.fonts.sansBold,
    color: ctx.accent,
  });
  drawCenteredText(page, t.intro, {
    cx: W / 2,
    y: H - 215,
    size: 14,
    font: ctx.fonts.sans,
    color: muted,
  });

  drawCenteredText(page, ctx.data.studentName, {
    cx: W / 2,
    y: H - 278,
    size: 46,
    font: pickNameFont(ctx.fonts, ctx.data.language),
    color: ink,
  });

  drawCenteredText(page, t.completed, {
    cx: W / 2,
    y: H - 315,
    size: 14,
    font: ctx.fonts.sans,
    color: muted,
  });
  drawCenteredText(page, ctx.data.courseTitle, {
    cx: W / 2,
    y: H - 350,
    size: 22,
    font: ctx.fonts.sansBold,
    color: ink,
  });
  drawCenteredText(page, `${t.on} ${formatCertDate(ctx.data.completionDate, ctx.data.language)}`, {
    cx: W / 2,
    y: H - 385,
    size: 13,
    font: ctx.fonts.sans,
    color: muted,
  });

  if (ctx.signature) {
    const sw = 130;
    const scale = sw / ctx.signature.width;
    page.drawImage(ctx.signature, {
      x: 90,
      y: 95,
      width: sw,
      height: ctx.signature.height * scale,
    });
  }
  page.drawLine({ start: { x: 90, y: 90 }, end: { x: 260, y: 90 }, color: muted, thickness: 1 });
  if (ctx.data.issuerName) {
    page.drawText(ctx.data.issuerName, {
      x: 90,
      y: 74,
      size: 12,
      font: ctx.fonts.sansBold,
      color: ink,
    });
  }
  if (ctx.data.issuerTitle) {
    page.drawText(ctx.data.issuerTitle, {
      x: 90,
      y: 58,
      size: 10,
      font: ctx.fonts.sans,
      color: muted,
    });
  }

  const qs = 78;
  page.drawImage(ctx.qrImage, { x: W - 90 - qs, y: 60, width: qs, height: qs });
  drawCenteredText(page, `${t.idLabel}: ${ctx.data.code}`, {
    cx: W - 90 - qs / 2,
    y: 48,
    size: 8,
    font: ctx.fonts.sans,
    color: muted,
  });
}
