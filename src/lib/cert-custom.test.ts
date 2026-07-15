import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import fontkit from "pdf-fontkit";
import { drawCustom } from "./cert-custom";
import {
  generateQrPng,
  type CertAnchor,
  type CertRenderConfig,
  type CertRenderData,
} from "./cert-generator";

// drawCustom overlays field text + a verify QR onto a teacher-uploaded image/PDF.
// Fully offline: bundled fonts + local pdf-lib/qrcode. We build a real (tiny) PNG
// upload with generateQrPng so pdf.embedPng has valid bytes to work with.

const data: CertRenderData = {
  studentName: "Nguyễn Văn A",
  courseTitle: "Intro Course",
  completionDate: new Date("2026-01-15T00:00:00.000Z"),
  code: "CERT-XYZ",
  verifyUrl: "https://example.com/verify/CERT-XYZ",
  language: "en",
};

const anchors: CertAnchor[] = [
  {
    field: "studentName",
    x: 0.5,
    y: 0.4,
    fontSize: 0.05,
    color: "#111111",
    align: "center",
    font: "sans",
  },
  {
    field: "courseTitle",
    x: 0.1,
    y: 0.6,
    fontSize: 0.03,
    color: "#222222",
    align: "left",
    font: "serif",
  },
  {
    field: "completionDate",
    x: 0.9,
    y: 0.7,
    fontSize: 0.02,
    color: "#333333",
    align: "right",
    font: "script",
  },
  {
    field: "credentialId",
    x: 0.5,
    y: 0.8,
    fontSize: 0.02,
    color: "#444444",
    align: "left",
    font: "sans",
  },
  { field: "qr", x: 0.85, y: 0.85, fontSize: 0.1, color: "#000000", align: "center", font: "sans" },
];

async function newPdf(): Promise<PDFDocument> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  return pdf;
}

describe("drawCustom", () => {
  it("throws when uploadBytes is missing", async () => {
    const pdf = await newPdf();
    await expect(drawCustom(pdf, { mode: "custom" } as CertRenderConfig, data)).rejects.toThrow(
      /uploadBytes/,
    );
  });

  it("overlays anchors onto an uploaded PNG image and returns PDF bytes", async () => {
    const pdf = await newPdf();
    const uploadBytes = await generateQrPng("https://example.com/bg"); // a real PNG
    const config: CertRenderConfig = {
      mode: "custom",
      uploadType: "image",
      uploadBytes,
      anchors,
    };

    const out = await drawCustom(pdf, config, data);

    expect(out).toBeInstanceOf(Uint8Array);
    // saved PDF starts with the %PDF- header
    expect(Buffer.from(out.subarray(0, 5)).toString("latin1")).toBe("%PDF-");
    expect(pdf.getPageCount()).toBe(1);
  });

  it("handles an empty anchor list (no overlays, still a valid PDF)", async () => {
    const pdf = await newPdf();
    const uploadBytes = await generateQrPng("https://example.com/bg");
    const out = await drawCustom(
      pdf,
      { mode: "custom", uploadType: "image", uploadBytes, anchors: [] },
      data,
    );
    expect(Buffer.from(out.subarray(0, 5)).toString("latin1")).toBe("%PDF-");
  });

  it("embeds an uploaded PDF template (uploadType: pdf) as the background page", async () => {
    // A real 1-page PDF, standing in for a teacher-uploaded PDF template.
    // pdf-lib refuses to embed a page with no content stream, so draw something.
    const template = await PDFDocument.create();
    const templatePage = template.addPage([300, 200]);
    templatePage.drawRectangle({ x: 0, y: 0, width: 300, height: 200, color: undefined });
    const uploadBytes = await template.save();

    const pdf = await newPdf();
    const out = await drawCustom(
      pdf,
      { mode: "custom", uploadType: "pdf", uploadBytes, anchors },
      data,
    );
    expect(Buffer.from(out.subarray(0, 5)).toString("latin1")).toBe("%PDF-");
    expect(pdf.getPageCount()).toBe(1);
    const [page] = pdf.getPages();
    expect(page.getWidth()).toBe(300);
    expect(page.getHeight()).toBe(200);
  });

  it("skips drawing a field whose value is an empty string", async () => {
    const pdf = await newPdf();
    const uploadBytes = await generateQrPng("https://example.com/bg");
    const emptyNameData: CertRenderData = { ...data, studentName: "" };
    // Only the empty-string field is present; drawCustom must not throw when it
    // silently skips the draw call for it.
    const out = await drawCustom(
      pdf,
      {
        mode: "custom",
        uploadType: "image",
        uploadBytes,
        anchors: [anchors[0]], // studentName anchor
      },
      emptyNameData,
    );
    expect(Buffer.from(out.subarray(0, 5)).toString("latin1")).toBe("%PDF-");
  });

  it("renders the completionDate field in Vietnamese when language is vi", async () => {
    const pdf = await newPdf();
    const uploadBytes = await generateQrPng("https://example.com/bg");
    const viData: CertRenderData = { ...data, language: "vi" };
    const out = await drawCustom(
      pdf,
      { mode: "custom", uploadType: "image", uploadBytes, anchors: [anchors[2]] }, // completionDate
      viData,
    );
    expect(Buffer.from(out.subarray(0, 5)).toString("latin1")).toBe("%PDF-");
  });
});
