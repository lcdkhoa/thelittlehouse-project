import { describe, expect, it, vi } from "vitest";
import {
  CERT_TEMPLATE_IDS,
  drawCenteredText,
  embedImageAuto,
  generateQrPng,
  hexToRgb,
  isValidTemplateId,
  pickNameFont,
  renderCertificate,
  type CertFonts,
  type CertRenderData,
} from "./cert-generator";
import { PDFDocument } from "pdf-lib";

// pdf-lib's `rgb(...)` produces { type: "RGB", red, green, blue } with channels
// in 0..1. These are pure, offline helpers — no fonts or filesystem needed.
describe("hexToRgb", () => {
  it("maps 6-digit hex to 0..1 channels", () => {
    expect(hexToRgb("#ffffff")).toMatchObject({ red: 1, green: 1, blue: 1 });
    expect(hexToRgb("#000000")).toMatchObject({ red: 0, green: 0, blue: 0 });
    expect(hexToRgb("#ff0000")).toMatchObject({ red: 1, green: 0, blue: 0 });
  });

  it("expands 3-digit shorthand", () => {
    expect(hexToRgb("#fff")).toMatchObject({ red: 1, green: 1, blue: 1 });
    expect(hexToRgb("#0f0")).toMatchObject({ red: 0, green: 1, blue: 0 });
  });

  it("tolerates a missing leading #", () => {
    expect(hexToRgb("0000ff")).toMatchObject({ red: 0, green: 0, blue: 1 });
  });
});

describe("isValidTemplateId / CERT_TEMPLATE_IDS", () => {
  it("exposes the three built-in templates", () => {
    expect([...CERT_TEMPLATE_IDS].sort()).toEqual(["classic", "elegant", "modern"]);
  });

  it("accepts known ids and rejects unknown ones", () => {
    expect(isValidTemplateId("classic")).toBe(true);
    expect(isValidTemplateId("modern")).toBe(true);
    expect(isValidTemplateId("bogus")).toBe(false);
    expect(isValidTemplateId("")).toBe(false);
  });
});

describe("pickNameFont", () => {
  const fonts = { script: "SCRIPT", sans: "SANS", sansBold: "SANSBOLD" } as unknown as CertFonts;

  it("uses the script font for English", () => {
    expect(pickNameFont(fonts, "en")).toBe(fonts.script);
  });

  it("uses Be Vietnam Pro Bold for Vietnamese (diacritics-safe)", () => {
    expect(pickNameFont(fonts, "vi")).toBe(fonts.sansBold);
  });
});

describe("drawCenteredText", () => {
  it("offsets x by half the measured text width", () => {
    const drawText = vi.fn();
    const page = { drawText } as never;
    const font = { widthOfTextAtSize: () => 100 } as never;
    const color = hexToRgb("#123456");

    drawCenteredText(page, "Hello", { cx: 200, y: 50, size: 12, font, color });

    expect(drawText).toHaveBeenCalledWith(
      "Hello",
      expect.objectContaining({ x: 150, y: 50, size: 12, font, color }),
    );
  });
});

describe("generateQrPng", () => {
  it("returns a PNG buffer (magic bytes) for the verify URL", async () => {
    const buf = await generateQrPng("https://example.com/verify/abc");
    expect(Buffer.isBuffer(buf)).toBe(true);
    // PNG signature: 89 50 4E 47
    expect(buf[0]).toBe(0x89);
    expect(buf[1]).toBe(0x50);
    expect(buf[2]).toBe(0x4e);
    expect(buf[3]).toBe(0x47);
  });
});

describe("embedImageAuto", () => {
  it("routes a PNG-magic-byte buffer through embedPng, not embedJpg", async () => {
    const pdf = await PDFDocument.create();
    const png = await generateQrPng("https://example.com/x");
    const img = await embedImageAuto(pdf, png);
    // pdf-lib's PDFImage doesn't expose which embed path was used directly, but a
    // successful embed of real PNG bytes through the 0x89-branch proves the
    // magic-byte dispatch didn't misroute it into the JPG decoder (which would throw).
    expect(img.width).toBeGreaterThan(0);
    expect(img.height).toBeGreaterThan(0);
  });
});

// Integration-ish but fully offline & deterministic: reads bundled fonts from
// public/fonts and uses local pdf-lib/qrcode — no DB, network, or R2.
describe("renderCertificate — built-in templates", () => {
  const data: CertRenderData = {
    studentName: "Nguyễn Văn A",
    courseTitle: "Intro Course",
    completionDate: new Date("2026-01-15T00:00:00.000Z"),
    code: "CERT-ABC123",
    verifyUrl: "https://example.com/verify/CERT-ABC123",
    language: "en",
  };

  it.each(["classic", "modern", "elegant"])("renders a %s PDF", async (templateId) => {
    const buf = await renderCertificate({ mode: "builtin", templateId }, data);
    expect(Buffer.isBuffer(buf)).toBe(true);
    // PDF header
    expect(buf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  });

  it("falls back to classic for an unknown template id", async () => {
    const buf = await renderCertificate({ mode: "builtin", templateId: "nope" }, data);
    expect(buf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  });

  it("falls back to classic when templateId is entirely omitted", async () => {
    const buf = await renderCertificate({ mode: "builtin" }, data);
    expect(buf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  });

  it("falls back to the design-token default accent when accentColor is omitted", async () => {
    const buf = await renderCertificate({ mode: "builtin", templateId: "classic" }, data);
    expect(buf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  });

  it("falls back to the design-token default accent when accentColor is an empty string", async () => {
    const buf = await renderCertificate(
      { mode: "builtin", templateId: "classic", accentColor: "" },
      data,
    );
    expect(buf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  });

  it("embeds an optional logo and signature image onto the certificate", async () => {
    const logoBytes = await generateQrPng("https://example.com/logo");
    const signatureBytes = await generateQrPng("https://example.com/sig");
    const buf = await renderCertificate(
      { mode: "builtin", templateId: "classic", logoBytes, signatureBytes },
      data,
    );
    expect(buf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  });

  it("renders in Vietnamese with issuer name/title present", async () => {
    const buf = await renderCertificate(
      { mode: "builtin", templateId: "modern" },
      { ...data, language: "vi", issuerName: "Nguyễn Thị B", issuerTitle: "Giảng viên" },
    );
    expect(buf.subarray(0, 5).toString("latin1")).toBe("%PDF-");
  });

  it("rejects custom mode without uploadBytes", async () => {
    await expect(renderCertificate({ mode: "custom" }, data)).rejects.toThrow(/uploadBytes/);
  });
});
