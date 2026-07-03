import "server-only";
import { PDFDocument } from "pdf-lib";
import {
  drawCenteredText,
  embedFonts,
  generateQrPng,
  hexToRgb,
  type CertAnchor,
  type CertRenderConfig,
  type CertRenderData,
} from "./cert-generator";

/**
 * Custom-template renderer. Overlays field text + a verification QR onto a
 * teacher-uploaded image or PDF, positioned by normalized anchors (0..1). Text
 * sizes are a fraction of page height; the QR reuses `fontSize` as its box size.
 */

function fieldText(field: CertAnchor["field"], data: CertRenderData): string {
  switch (field) {
    case "studentName":
      return data.studentName;
    case "courseTitle":
      return data.courseTitle;
    case "completionDate":
      return new Intl.DateTimeFormat(data.language === "vi" ? "vi-VN" : "en-US", {
        dateStyle: "long",
      }).format(data.completionDate);
    case "credentialId":
      return data.code;
    case "qr":
      return "";
  }
}

export async function drawCustom(
  pdf: PDFDocument,
  config: CertRenderConfig,
  data: CertRenderData,
): Promise<Uint8Array> {
  if (!config.uploadBytes) throw new Error("custom mode requires uploadBytes");
  const fonts = await embedFonts(pdf);

  let width: number;
  let height: number;
  let page;

  if (config.uploadType === "pdf") {
    const [embedded] = await pdf.embedPdf(config.uploadBytes, [0]);
    width = embedded.width;
    height = embedded.height;
    page = pdf.addPage([width, height]);
    page.drawPage(embedded, { x: 0, y: 0, width, height });
  } else {
    const img =
      config.uploadBytes[0] === 0x89
        ? await pdf.embedPng(config.uploadBytes)
        : await pdf.embedJpg(config.uploadBytes);
    width = img.width;
    height = img.height;
    page = pdf.addPage([width, height]);
    page.drawImage(img, { x: 0, y: 0, width, height });
  }

  const fontMap = { serif: fonts.sansBold, sans: fonts.sans, script: fonts.script };

  for (const a of config.anchors ?? []) {
    const px = a.x * width;
    const py = height - a.y * height; // normalized y is top-down; PDF is bottom-up
    const size = a.fontSize * height;

    if (a.field === "qr") {
      const qr = await pdf.embedPng(await generateQrPng(data.verifyUrl));
      page.drawImage(qr, { x: px - size / 2, y: py - size / 2, width: size, height: size });
      continue;
    }

    const text = fieldText(a.field, data);
    if (!text) continue;
    const font = fontMap[a.font] ?? fonts.sans;
    const color = hexToRgb(a.color);
    if (a.align === "center") {
      drawCenteredText(page, text, { cx: px, y: py, size, font, color });
    } else {
      const w = font.widthOfTextAtSize(text, size);
      page.drawText(text, { x: a.align === "right" ? px - w : px, y: py, size, font, color });
    }
  }

  return pdf.save();
}
