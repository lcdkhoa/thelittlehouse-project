import "server-only";
import path from "path";
import fs from "fs";
import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "pdf-fontkit";

/**
 * Certificate generator (Phase 9 — D-46).
 *
 * Flow: sample_cert.jpg → pdf-lib embedJpg → pdf-lib drawText (custom TTF)
 *       → PDF Buffer.
 *
 * The font is Dancing Script Bold (TTF) shipped with the app at
 * `public/fonts/DancingScript-Bold.ttf` so the server never calls an external
 * service at generation time.
 *
 * Config is intentionally centralised here so admins can tune placement
 * without touching business logic:
 *   CERT_NAME_X      horizontal centre of the name line (pixels, default 515)
 *   CERT_NAME_Y      vertical baseline of the name line (pixels, default 300)
 *   CERT_NAME_SIZE   font size in pixels (default 65)
 *   CERT_FONT_PATH   absolute path to the TTF (overrides the default)
 *
 * Coordinates are dynamically scaled from the 1030x722 reference canvas
 * (which they were originally designed for) to the actual dimensions of the
 * loaded certificate template image.
 */

// ─── Config ──────────────────────────────────────────────────────────────────

const CERT_TEMPLATE_PATH = path.join(process.cwd(), "public", "images", "certs", "sample_cert.jpg");
const DEFAULT_FONT_PATH = path.join(process.cwd(), "public", "fonts", "DancingScript-Bold.ttf");

function cfg(envKey: string, fallback: number): number {
  const v = process.env[envKey];
  const n = v ? parseInt(v, 10) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

function certConfig() {
  return {
    nameX: cfg("CERT_NAME_X", 515),
    nameY: cfg("CERT_NAME_Y", 340),
    fontSize: cfg("CERT_NAME_SIZE", 65),
    fontPath: process.env.CERT_FONT_PATH?.trim() || DEFAULT_FONT_PATH,
  };
}

// ─── Public API ───────────────────────────────────────────────────────────────

export interface GenerateCertOptions {
  /** Full name of the student as it will appear on the certificate. */
  studentName: string;
}

/**
 * Generates a PDF certificate with the student's name drawn onto the standard
 * cert template. Returns a PDF Buffer ready to upload to R2.
 *
 * Throws if the template image or font file cannot be read.
 */
export async function generateCertPdf(opts: GenerateCertOptions): Promise<Buffer> {
  const { studentName } = opts;
  const config = certConfig();

  // 1. Read resources.
  if (!fs.existsSync(CERT_TEMPLATE_PATH)) {
    throw new Error(`Cert template not found at: ${CERT_TEMPLATE_PATH}`);
  }
  if (!fs.existsSync(config.fontPath)) {
    throw new Error(`Cert font not found at: ${config.fontPath}`);
  }

  const templateBuffer = fs.readFileSync(CERT_TEMPLATE_PATH);
  const fontBytes = fs.readFileSync(config.fontPath);

  // 2. Create PDF and register fontkit.
  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);

  // 3. Embed background image and custom font.
  // Use subset: true to bypass fontkit parsing issues for this font.
  const bgImage = await pdfDoc.embedJpg(templateBuffer);
  const { width, height } = bgImage.scale(1);
  const customFont = await pdfDoc.embedFont(fontBytes, { subset: true });

  // 4. Add page and draw template background.
  const page = pdfDoc.addPage([width, height]);
  page.drawImage(bgImage, { x: 0, y: 0, width, height });

  // 5. Dynamically scale default coordinates (based on 1030x722 reference canvas)
  // to support varying template sizes without breaking layout.
  const scaleX = width / 1030;
  const scaleY = height / 722;

  const finalNameX = config.nameX * scaleX;
  const finalNameY = config.nameY * scaleY;
  const finalFontSize = config.fontSize * scaleX;

  // 6. Draw student name centered horizontally.
  const textWidth = customFont.widthOfTextAtSize(studentName, finalFontSize);
  const drawX = finalNameX - textWidth / 2;

  // Drawing baseline at height - finalNameY positions the text baseline perfectly on the name line.
  const drawY = height - finalNameY;

  page.drawText(studentName, {
    x: drawX,
    y: drawY,
    size: finalFontSize,
    font: customFont,
    color: rgb(0x5a / 255, 0x1a / 255, 0x1a / 255),
  });

  const pdfBytes = await pdfDoc.save();
  return Buffer.from(pdfBytes);
}
