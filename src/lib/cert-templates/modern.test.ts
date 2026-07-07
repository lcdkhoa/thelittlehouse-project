import { PDFDocument, PDFPage } from "pdf-lib";
import fontkit from "pdf-fontkit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { embedFonts, embedImageAuto, generateQrPng, hexToRgb } from "../cert-generator";
import type { CertRenderData } from "../cert-generator";
import { drawModern } from "./modern";
import { CERT_LABELS, type DrawCtx } from "./types";

/**
 * drawModern renders the "modern" cert layout: a single filled accent side-bar
 * (one drawRectangle, no border frame), left-anchored sans content, a signature
 * underline, and an "Credential ID: <code>" line under the bottom-right QR.
 */

const BASE: CertRenderData = {
  studentName: "Jane Doe",
  courseTitle: "Systems Design",
  issuerName: "Alex Ray",
  issuerTitle: "Program Lead",
  completionDate: new Date("2026-05-10T12:00:00.000Z"),
  code: "MOD-42",
  verifyUrl: "https://app.example.com/verify/MOD-42",
  language: "en",
};

async function buildCtx(
  pdf: PDFDocument,
  opts: { logo: boolean; signature: boolean; data?: Partial<CertRenderData> },
): Promise<DrawCtx> {
  const fonts = await embedFonts(pdf);
  const qrBytes = await generateQrPng(BASE.verifyUrl);
  const qrImage = await pdf.embedPng(qrBytes);
  const img = opts.logo || opts.signature ? await embedImageAuto(pdf, qrBytes) : null;
  return {
    fonts,
    qrImage,
    logo: opts.logo ? img : null,
    signature: opts.signature ? img : null,
    accent: hexToRgb("#1F5C43"),
    data: { ...BASE, ...opts.data },
  };
}

let drawText: ReturnType<typeof vi.spyOn>;
let drawImage: ReturnType<typeof vi.spyOn>;
let drawRectangle: ReturnType<typeof vi.spyOn>;
let drawLine: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  drawText = vi.spyOn(PDFPage.prototype, "drawText");
  drawImage = vi.spyOn(PDFPage.prototype, "drawImage");
  drawRectangle = vi.spyOn(PDFPage.prototype, "drawRectangle");
  drawLine = vi.spyOn(PDFPage.prototype, "drawLine");
});

afterEach(() => {
  vi.restoreAllMocks();
});

const texts = () => drawText.mock.calls.map((c) => c[0] as string);

describe("drawModern", () => {
  it("adds one A4-landscape page with a single side-bar and signature rule", async () => {
    const pdf = await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    await drawModern(pdf, await buildCtx(pdf, { logo: false, signature: false }));

    expect(pdf.getPageCount()).toBe(1);
    expect(Math.round(pdf.getPage(0).getWidth())).toBe(842);
    expect(drawRectangle).toHaveBeenCalledTimes(1); // accent side-bar only
    expect(drawLine).toHaveBeenCalledTimes(1);
  });

  it("draws localized labels, recipient, course, issuer and the id line", async () => {
    const pdf = await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    await drawModern(pdf, await buildCtx(pdf, { logo: false, signature: false }));

    const t = texts();
    expect(t).toContain(CERT_LABELS.en.heading);
    expect(t).toContain(CERT_LABELS.en.completed);
    expect(t).toContain("Jane Doe");
    expect(t).toContain("Systems Design");
    expect(t).toContain("Alex Ray");
    expect(t).toContain("Program Lead");
    // id line: "Credential ID: MOD-42"
    expect(t.some((s) => s.includes("MOD-42") && s.includes(CERT_LABELS.en.idLabel))).toBe(true);
  });

  it("draws only the QR when logo and signature are absent", async () => {
    const pdf = await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    await drawModern(pdf, await buildCtx(pdf, { logo: false, signature: false }));
    expect(drawImage).toHaveBeenCalledTimes(1);
  });

  it("draws logo + signature + QR when both are provided", async () => {
    const pdf = await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    await drawModern(pdf, await buildCtx(pdf, { logo: true, signature: true }));
    expect(drawImage).toHaveBeenCalledTimes(3);
  });

  it("omits issuer lines when name/title are absent", async () => {
    const a = await PDFDocument.create();
    a.registerFontkit(fontkit);
    await drawModern(a, await buildCtx(a, { logo: false, signature: false }));
    const withCount = drawText.mock.calls.length;

    vi.restoreAllMocks();
    drawText = vi.spyOn(PDFPage.prototype, "drawText");

    const b = await PDFDocument.create();
    b.registerFontkit(fontkit);
    await drawModern(
      b,
      await buildCtx(b, {
        logo: false,
        signature: false,
        data: { issuerName: null, issuerTitle: null },
      }),
    );
    expect(withCount - drawText.mock.calls.length).toBe(2);
    expect(texts()).not.toContain("Alex Ray");
  });

  it("renders Vietnamese labels/name without throwing", async () => {
    const pdf = await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    const ctx = await buildCtx(pdf, {
      logo: true,
      signature: true,
      data: { language: "vi", studentName: "Trần Thị Bích" },
    });
    await expect(drawModern(pdf, ctx)).resolves.toBeUndefined();
    expect(texts()).toContain("Trần Thị Bích");
    expect(texts()).toContain(CERT_LABELS.vi.heading);
  });
});
