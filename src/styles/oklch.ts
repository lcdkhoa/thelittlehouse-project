// ─── Toán màu OkLCH thuần (D-383) ────────────────────────────────────────────
// Không phụ thuộc React/MUI/theme — chỉ số học, để test được bằng giá trị đối
// chiếu. Port từ script rà soát `design-review.local/derive-colors.mjs` (D-382).
// OkLCH chứ không phải HSL: HSL cho "cùng L" mà mắt thấy sáng tối khác nhau, nên
// không kiểm được tương phản một cách nhất quán giữa các hue.

const srgbToLin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const linToSrgb = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export type Rgb = [number, number, number];

export function hexToRgb(hex: string): Rgb {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as Rgb;
}

export function rgbToHex([r, g, b]: Rgb): string {
  const f = (x: number) =>
    Math.round(clamp01(x) * 255)
      .toString(16)
      .padStart(2, "0")
      .toUpperCase();
  return `#${f(r)}${f(g)}${f(b)}`;
}

function srgbToOklab([r, g, b]: Rgb): [number, number, number] {
  const R = srgbToLin(r);
  const G = srgbToLin(g);
  const B = srgbToLin(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToSrgb([L, a, bb]: [number, number, number]): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * bb) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * bb) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * bb) ** 3;
  return [
    linToSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    linToSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    linToSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

const norm360 = (h: number) => ((h % 360) + 360) % 360;

const toLab = (L: number, C: number, h: number): [number, number, number] => [
  L,
  C * Math.cos((h * Math.PI) / 180),
  C * Math.sin((h * Math.PI) / 180),
];

export function srgbToOklch(hex: string): { L: number; C: number; h: number } {
  const [L, a, b] = srgbToOklab(hexToRgb(hex));
  return { L, C: Math.hypot(a, b), h: norm360((Math.atan2(b, a) * 180) / Math.PI) };
}

export const oklchToHex = (L: number, C: number, h: number): string =>
  rgbToHex(oklabToSrgb(toLab(L, C, h)));

const inGamut = ([r, g, b]: Rgb) => [r, g, b].every((c) => c >= -0.0005 && c <= 1.0005);

/** Chroma lớn nhất còn nằm trong sRGB ở độ sáng + hue này (tìm nhị phân). */
export function maxChroma(L: number, h: number): number {
  let lo = 0;
  let hi = 0.45;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (inGamut(oklabToSrgb(toLab(L, mid, h)))) lo = mid;
    else hi = mid;
  }
  return lo;
}

const relLum = (rgb: Rgb) => {
  const [R, G, B] = rgb.map(srgbToLin);
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
};

/** Tỉ lệ tương phản WCAG 2.1 giữa hai màu đặc. */
export function contrast(hexA: string, hexB: string): number {
  const a = relLum(hexToRgb(hexA));
  const b = relLum(hexToRgb(hexB));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** Trộn `fg` ở độ mờ `alpha` lên nền ĐẶC `bg`, trả về hex đặc. */
export function blend(fg: string, bg: string, alpha: number): string {
  const f = hexToRgb(fg);
  const b = hexToRgb(bg);
  return rgbToHex(f.map((v, i) => v * alpha + b[i] * (1 - alpha)) as Rgb);
}
