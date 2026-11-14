import "server-only";
import fs from "fs";
import path from "path";
import { PDFDocument, PDFFont, PDFImage, PDFPage, rgb } from "pdf-lib";
import fontkit from "pdf-fontkit";
import QRCode from "qrcode";
import { tokens } from "@/styles/color";
import { drawClassic } from "./cert-templates/classic";
import { drawModern } from "./cert-templates/modern";
import { drawElegant } from "./cert-templates/elegant";

/**
 * Certificate generator. Renders a chosen built-in template (layout drawn in
 * code) with branding + a verification QR, or overlays fields onto a
 * teacher-uploaded template (custom mode — Phase B). Fonts are embedded from
 * public/fonts so the server never calls out at render time.
 *
 * Font set (all Vietnamese-capable except `script`):
 *   script  = Dancing Script Bold (Latin display only — no full VI diacritics)
 *   sans    = Be Vietnam Pro Regular
 *   sansBold= Be Vietnam Pro Bold  (also used for headings)
 * Use `pickNameFont` for the recipient name so Vietnamese names never render in
 * the script font.
 */

export interface CertRenderData {
  studentName: string;
  courseTitle: string;
  issuerName?: string | null;
  issuerTitle?: string | null;
  completionDate: Date;
  code: string;
  verifyUrl: string;
  language: "vi" | "en";
}

export interface CertAnchor {
  field: "studentName" | "completionDate" | "courseTitle" | "credentialId" | "qr";
  x: number; // 0..1
  y: number; // 0..1 (top-down)
  fontSize: number; // 0..1 (fraction of page height)
  color: string; // hex
  align: "left" | "center" | "right";
  font: "serif" | "sans" | "script";
}

export interface CertRenderConfig {
  mode: "builtin" | "custom";
  templateId?: string | null;
  accentColor?: string | null;
  logoBytes?: Buffer | null;
  signatureBytes?: Buffer | null;
  uploadBytes?: Buffer | null;
  uploadType?: "image" | "pdf" | null;
  anchors?: CertAnchor[] | null;
}

const FONT_PATHS = {
  script: path.join(
    /*turbopackIgnore: true*/ process.cwd(),
    "public",
    "fonts",
    "DancingScript-Bold.ttf",
  ),
  sans: path.join(
    /*turbopackIgnore: true*/ process.cwd(),
    "public",
    "fonts",
    "BeVietnamPro-Regular.ttf",
  ),
  sansBold: path.join(
    /*turbopackIgnore: true*/ process.cwd(),
    "public",
    "fonts",
    "BeVietnamPro-Bold.ttf",
  ),
} as const;

export type FontKey = keyof typeof FONT_PATHS;

/** Loaded, embeddable fonts for a document. */
export interface CertFonts {
  script: PDFFont;
  sans: PDFFont;
  sansBold: PDFFont;
}

export async function embedFonts(pdf: PDFDocument): Promise<CertFonts> {
  const entries = await Promise.all(
    (Object.keys(FONT_PATHS) as FontKey[]).map(async (k) => {
      const bytes = fs.readFileSync(/*turbopackIgnore: true*/ FONT_PATHS[k]);
      return [k, await pdf.embedFont(bytes, { subset: true })] as const;
    }),
  );
  return Object.fromEntries(entries) as unknown as CertFonts;
}

/** Recipient-name font: script for Latin (en), Be Vietnam Pro Bold for vi. */
export function pickNameFont(fonts: CertFonts, language: "vi" | "en"): PDFFont {
  return language === "en" ? fonts.script : fonts.sansBold;
}

export function hexToRgb(hex: string) {
  const h = hex.replace("#", "");
  const full =
    h.length === 3
      ? h
          .split("")
          .map((c) => c + c)
          .join("")
      : h;
  const n = parseInt(full, 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

export function drawCenteredText(
  page: PDFPage,
  text: string,
  opts: { cx: number; y: number; size: number; font: PDFFont; color: ReturnType<typeof rgb> },
) {
  const w = opts.font.widthOfTextAtSize(text, opts.size);
  page.drawText(text, {
    x: opts.cx - w / 2,
    y: opts.y,
    size: opts.size,
    font: opts.font,
    color: opts.color,
  });
}

/** Embed a PNG or JPG buffer, detected by magic bytes. */
export async function embedImageAuto(pdf: PDFDocument, bytes: Buffer): Promise<PDFImage> {
  return bytes[0] === 0x89 ? pdf.embedPng(bytes) : pdf.embedJpg(bytes);
}

/** QR PNG bytes pointing at the verify URL. */
export async function generateQrPng(url: string): Promise<Buffer> {
  return QRCode.toBuffer(url, { type: "png", margin: 1, width: 240, errorCorrectionLevel: "M" });
}

const BUILTIN = {
  classic: drawClassic,
  modern: drawModern,
  elegant: drawElegant,
} as const;

export const CERT_TEMPLATE_IDS = Object.keys(BUILTIN) as readonly (keyof typeof BUILTIN)[];
export function isValidTemplateId(id: string): boolean {
  return (CERT_TEMPLATE_IDS as readonly string[]).includes(id);
}

export async function renderCertificate(
  config: CertRenderConfig,
  data: CertRenderData,
): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);

  if (config.mode === "custom") {
    const { drawCustom } = await import("./cert-custom");
    return Buffer.from(await drawCustom(pdf, config, data));
  }

  const templateId = (config.templateId ?? "classic") as keyof typeof BUILTIN;
  const draw = BUILTIN[templateId] ?? BUILTIN.classic;
  const fonts = await embedFonts(pdf);
  const qrImage = await pdf.embedPng(await generateQrPng(data.verifyUrl));
  const logo = config.logoBytes ? await embedImageAuto(pdf, config.logoBytes) : null;
  const signature = config.signatureBytes ? await embedImageAuto(pdf, config.signatureBytes) : null;

  await draw(pdf, {
    fonts,
    qrImage,
    logo,
    signature,
    accent: hexToRgb(config.accentColor || tokens.primary[600]),
    data,
  });

  return Buffer.from(await pdf.save());
}
