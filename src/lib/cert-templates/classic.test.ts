import { PDFDocument, PDFPage } from "pdf-lib";
import fontkit from "pdf-fontkit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { embedFonts, embedImageAuto, generateQrPng, hexToRgb } from "../cert-generator";
import type { CertRenderData } from "../cert-generator";
import { drawClassic } from "./classic";
import { CERT_LABELS, type DrawCtx } from "./types";

/**
 * drawClassic draws a PDF page (void return, mutating a pdf-lib document) rather
 * than building a string. We render into a real document with real embedded
 * fonts + a real QR image, then assert behavior by (a) capturing the text
 * strings passed to page.drawText and (b) counting image/text calls across the
 * optional-field branches (logo, signature, issuerName, issuerTitle).
 */

const BASE: CertRenderData = {
  studentName: "Jane Doe",
  courseTitle: "Intro to Testing",
  issuerName: "Prof. Smith",
  issuerTitle: "Head of Faculty",
  completionDate: new Date("2026-01-15T12:00:00.000Z"),
  code: "CERT-ABC-123",
  verifyUrl: "https://app.example.com/verify/CERT-ABC-123",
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

describe("drawClassic", () => {
  it("adds one A4-landscape page with the double border and QR", async () => {
    const pdf = await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    const ctx = await buildCtx(pdf, { logo: false, signature: false });

    await drawClassic(pdf, ctx);

    expect(pdf.getPageCount()).toBe(1);
    const [w, h] = [pdf.getPage(0).getWidth(), pdf.getPage(0).getHeight()];
    expect(Math.round(w)).toBe(842);
    expect(Math.round(h)).toBe(595);
    expect(drawRectangle).toHaveBeenCalledTimes(2); // double border
    expect(drawLine).toHaveBeenCalledTimes(1); // signature rule
  });

  it("draws the localized labels, recipient, course, and credential id", async () => {
    const pdf = await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    const ctx = await buildCtx(pdf, { logo: false, signature: false });

    await drawClassic(pdf, ctx);

    const t = texts();
    expect(t).toContain(CERT_LABELS.en.heading);
    expect(t).toContain(CERT_LABELS.en.intro);
    expect(t).toContain("Jane Doe");
    expect(t).toContain("Intro to Testing");
    expect(t).toContain("Prof. Smith");
    expect(t).toContain("Head of Faculty");
    // id line is "Credential ID: CERT-ABC-123"; date line embeds the year.
    expect(t.some((s) => s.includes("CERT-ABC-123"))).toBe(true);
    expect(t.some((s) => s.includes("2026"))).toBe(true);
  });

  it("draws only the QR image when logo and signature are absent", async () => {
    const pdf = await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    const ctx = await buildCtx(pdf, { logo: false, signature: false });

    await drawClassic(pdf, ctx);
    expect(drawImage).toHaveBeenCalledTimes(1); // QR only
  });

  it("draws logo + signature + QR when both images are provided", async () => {
    const pdf = await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    const ctx = await buildCtx(pdf, { logo: true, signature: true });

    await drawClassic(pdf, ctx);
    expect(drawImage).toHaveBeenCalledTimes(3);
  });

  it("omits issuer name/title lines when those fields are absent", async () => {
    const withIssuer = await PDFDocument.create();
    withIssuer.registerFontkit(fontkit);
    await drawClassic(withIssuer, await buildCtx(withIssuer, { logo: false, signature: false }));
    const withCount = drawText.mock.calls.length;

    vi.restoreAllMocks();
    drawText = vi.spyOn(PDFPage.prototype, "drawText");

    const noIssuer = await PDFDocument.create();
    noIssuer.registerFontkit(fontkit);
    await drawClassic(
      noIssuer,
      await buildCtx(noIssuer, {
        logo: false,
        signature: false,
        data: { issuerName: null, issuerTitle: null },
      }),
    );
    const noCount = drawText.mock.calls.length;
    // Two fewer drawText calls: the issuerName and issuerTitle lines.
    expect(withCount - noCount).toBe(2);
    expect(texts()).not.toContain("Prof. Smith");
  });

  it("uses the Vietnamese labels and renders diacritics without throwing", async () => {
    const pdf = await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    const ctx = await buildCtx(pdf, {
      logo: true,
      signature: true,
      data: { language: "vi", studentName: "Nguyễn Thị Hoà" },
    });

    await expect(drawClassic(pdf, ctx)).resolves.toBeUndefined();
    const t = texts();
    expect(t).toContain(CERT_LABELS.vi.heading);
    expect(t).toContain("Nguyễn Thị Hoà");
    expect(t.some((s) => s.includes(CERT_LABELS.vi.idLabel))).toBe(true);
  });
});
