/**
 * Annotate help screenshots using Sharp.
 *
 * For each `AnnotationRect` on an image:
 *  1. Draw a rounded rectangle with a semi-transparent fill and a solid border.
 *  2. Draw a circular badge with the step number in the top-right corner.
 *
 * Pure Node.js — no browser required.
 */

import fs from "fs";
import path from "path";
import sharp from "sharp";

export interface AnnotationRect {
  /** Bounding box returned by Playwright's `element.boundingBox()` */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Badge label — typically "1", "2", etc. */
  label: string;
}

/** Design token — matches the Nhà Nhỏ warm-orange accent (#FF6B35) */
const HIGHLIGHT_COLOR = { r: 255, g: 107, b: 53 };
const BADGE_BG = { r: 255, g: 107, b: 53 };
const BADGE_TEXT = { r: 255, g: 255, b: 255 };

const BORDER_WIDTH = 3;
const PADDING = 6; // extra padding around the element bounding box
const BADGE_RADIUS = 14;
const BADGE_FONT_SIZE = 16;

function hexFromRgb(c: { r: number; g: number; b: number }, alpha = 1): string {
  const a = Math.round(alpha * 255)
    .toString(16)
    .padStart(2, "0");
  return `#${c.r.toString(16).padStart(2, "0")}${c.g.toString(16).padStart(2, "0")}${c.b.toString(16).padStart(2, "0")}${a}`;
}

/**
 * Builds an SVG overlay for a list of annotation rectangles.
 * The SVG is transparent except for the drawn shapes.
 */
function buildAnnotationSvg(
  width: number,
  height: number,
  rects: AnnotationRect[],
): string {
  const highlight = hexFromRgb(HIGHLIGHT_COLOR, 0.18);
  const border = hexFromRgb(HIGHLIGHT_COLOR);
  const badgeBg = hexFromRgb(BADGE_BG);
  const badgeText = hexFromRgb(BADGE_TEXT);

  const shapes = rects
    .map((r) => {
      const x = Math.max(0, r.x - PADDING);
      const y = Math.max(0, r.y - PADDING);
      const w = Math.min(width - x, r.width + PADDING * 2);
      const h = Math.min(height - y, r.height + PADDING * 2);
      const rx = 6; // rounded corner radius

      const badgeCx = x + w; // badge center-x = top-right of box
      const badgeCy = Math.max(BADGE_RADIUS, y); // badge center-y = top-right of box

      return `
  <!-- highlight box for step ${r.label} -->
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" ry="${rx}"
        fill="${highlight}" stroke="${border}" stroke-width="${BORDER_WIDTH}" />

  <!-- badge circle -->
  <circle cx="${badgeCx}" cy="${badgeCy}" r="${BADGE_RADIUS}" fill="${badgeBg}" />
  <text x="${badgeCx}" y="${badgeCy}" dy="0.35em" text-anchor="middle"
        font-family="system-ui, sans-serif" font-size="${BADGE_FONT_SIZE}"
        font-weight="bold" fill="${badgeText}">${r.label}</text>
`;
    })
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${shapes}</svg>`;
}

/**
 * Annotates a PNG/WebP screenshot file in-place (overwrites original).
 *
 * @param imagePath  absolute path to the screenshot file
 * @param rects      annotation rectangles (from Playwright `boundingBox()`)
 */
export async function annotateImage(
  imagePath: string,
  rects: AnnotationRect[],
): Promise<void> {
  if (!fs.existsSync(imagePath)) {
    throw new Error(`annotateImage: file not found: ${imagePath}`);
  }
  if (rects.length === 0) return;

  const base = sharp(imagePath);
  const meta = await base.metadata();
  const width = meta.width ?? 1440;
  const height = meta.height ?? 900;

  const svgBuffer = Buffer.from(buildAnnotationSvg(width, height, rects));

  await base
    .composite([{ input: svgBuffer, top: 0, left: 0 }])
    .png()
    .toBuffer()
    .then((buf) => fs.writeFileSync(imagePath, buf));
}

/**
 * Annotates screenshots with auto-detected prominent elements.
 *
 * When the capture script cannot find specific element selectors, it passes raw
 * bounding boxes gathered via Playwright's `evaluate`. This helper re-annotates
 * the image from those boxes.
 */
export async function annotateWithAutoDetected(
  imagePath: string,
  boxes: Array<{ x: number; y: number; width: number; height: number }>,
): Promise<void> {
  const rects: AnnotationRect[] = boxes
    .slice(0, 5) // max 5 highlights per image
    .map((b, i) => ({ ...b, label: String(i + 1) }));
  await annotateImage(imagePath, rects);
}

// ─── CLI ──────────────────────────────────────────────────────────────────────
// Usage: npx ts-node scripts/annotate-help-images.ts <imagePath> [x,y,w,h,label ...]

if (require.main === module) {
  const [, , imagePath, ...rectArgs] = process.argv;

  if (!imagePath) {
    console.error("Usage: annotate-help-images.ts <imagePath> [x,y,w,h,label ...]");
    process.exit(1);
  }

  const rects: AnnotationRect[] = rectArgs.map((arg) => {
    const [x, y, width, height, label] = arg.split(",");
    return {
      x: Number(x),
      y: Number(y),
      width: Number(width),
      height: Number(height),
      label: label ?? "?",
    };
  });

  annotateImage(path.resolve(imagePath), rects)
    .then(() => console.log(`✓ Annotated: ${imagePath}`))
    .catch((err) => {
      console.error("Failed to annotate:", err);
      process.exit(1);
    });
}
