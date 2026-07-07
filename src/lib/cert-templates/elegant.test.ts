import { PDFDocument, PDFPage } from "pdf-lib";
import fontkit from "pdf-fontkit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { embedFonts, embedImageAuto, generateQrPng, hexToRgb } from "../cert-generator";
import type { CertRenderData } from "../cert-generator";
import { drawElegant } from "./elegant";
import { CERT_LABELS, type DrawCtx } from "./types";

/**
 * drawElegant renders the "elegant" cert layout onto a real pdf-lib document.
 * Distinctives vs classic: two hairline borders PLUS an ornamental divider line
 * (3 drawLine calls with a signature, but no signature underline), issuer text
 * is centered, and the credential code is drawn on its own (no "ID:" prefix).
 */

const BASE: CertRenderData = {
  studentName: "Jane Doe",
  courseTitle: "Advanced Calligraphy",
  issuerName: "Dr. Lin",
  issuerTitle: "Dean",
  completionDate: new Date("2026-03-20T12:00:00.000Z"),
  code: "ELG-777",
  verifyUrl: "https://app.example.com/verify/ELG-777",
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
    accent: hexToRgb("#B93E22"),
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

describe("drawElegant", () => {
  it("adds one A4-landscape page with two hairline borders and the divider", async () => {
    const pdf = await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    await drawElegant(pdf, await buildCtx(pdf, { logo: false, signature: false }));

    expect(pdf.getPageCount()).toBe(1);
    expect(Math.round(pdf.getPage(0).getWidth())).toBe(842);
    expect(drawRectangle).toHaveBeenCalledTimes(2);
    // Ornamental divider under the name (no separate signature underline here).
    expect(drawLine).toHaveBeenCalledTimes(1);
  });

  it("draws localized labels, recipient, course, centered issuer and bare code", async () => {
    const pdf = await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    await drawElegant(pdf, await buildCtx(pdf, { logo: false, signature: false }));

    const t = texts();
    expect(t).toContain(CERT_LABELS.en.heading);
    expect(t).toContain("Jane Doe");
    expect(t).toContain("Advanced Calligraphy");
    expect(t).toContain("Dr. Lin");
    expect(t).toContain("Dean");
    // Elegant draws the raw code with no "Credential ID:" prefix.
    expect(t).toContain("ELG-777");
  });

  it("draws only the QR when logo and signature are absent", async () => {
    const pdf = await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    await drawElegant(pdf, await buildCtx(pdf, { logo: false, signature: false }));
    expect(drawImage).toHaveBeenCalledTimes(1);
  });

  it("draws logo + signature + QR when both are provided", async () => {
    const pdf = await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    await drawElegant(pdf, await buildCtx(pdf, { logo: true, signature: true }));
    expect(drawImage).toHaveBeenCalledTimes(3);
  });

  it("omits issuer lines when name/title are absent", async () => {
    const a = await PDFDocument.create();
    a.registerFontkit(fontkit);
    await drawElegant(a, await buildCtx(a, { logo: false, signature: false }));
    const withCount = drawText.mock.calls.length;

    vi.restoreAllMocks();
    drawText = vi.spyOn(PDFPage.prototype, "drawText");

    const b = await PDFDocument.create();
    b.registerFontkit(fontkit);
    await drawElegant(
      b,
      await buildCtx(b, {
        logo: false,
        signature: false,
        data: { issuerName: null, issuerTitle: null },
      }),
    );
    expect(withCount - drawText.mock.calls.length).toBe(2);
    expect(texts()).not.toContain("Dr. Lin");
  });

  it("renders Vietnamese diacritics without throwing", async () => {
    const pdf = await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    const ctx = await buildCtx(pdf, {
      logo: true,
      signature: true,
      data: { language: "vi", studentName: "Lê Văn Cường" },
    });
    await expect(drawElegant(pdf, ctx)).resolves.toBeUndefined();
    expect(texts()).toContain("Lê Văn Cường");
    expect(texts()).toContain(CERT_LABELS.vi.heading);
  });
});
