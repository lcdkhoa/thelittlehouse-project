// ─── Hoa văn nền trang (D-354 pha 4) ─────────────────────────────────────────
// Mỗi bộ giao diện mang hoa văn của CHÍNH VẬT NÓ MANG TÊN, viết bằng gradient
// CSS thuần (0 byte ảnh) và suy từ ramp của bộ đó — đổi màu là hoa văn đổi theo.
//
// Vì sao là một tầng riêng chứ không phải `background.default`: token đó đang
// được dùng làm MÀU ở nhiều component (`ClassificationField.tsx:300` khay thả,
// `GroupField.tsx:64`, `GuestGate.tsx:69`, `DiscussionThread.tsx:242`). Nhét
// gradient vào chính nó thì mọi bề mặt kia cũng bị kẻ sọc. Hoa văn đi đúng lối
// 3 token gradient đã có ở `semantic.ts` (`--lh-hero-gradient`, …): dựng chuỗi
// từ ramp, phát ra CSS var, vẽ ở `body::before`.
//
// ⚠ KHÔNG chép hex từ spec §13.2 vào đây. Spec viết chuỗi với hex của Nhà Nhỏ
// để đọc cho dễ; nguồn màu thật là `ramps`. `page-pattern.test.ts` đổi màu ramp
// rồi đòi chuỗi phải đổi theo, nên chép cứng là test đỏ ngay.
// ─────────────────────────────────────────────────────────────────────────────

import type { BrandRamps } from "@/brands/types";

/** Hoa văn một bộ giao diện có thể khai. `none` = cố ý không có hoa văn. */
export const PAGE_PATTERN_KEYS = [
  "linen",
  "clouds",
  "crayon",
  "ruled",
  "chalk",
  "grid",
  "none",
] as const;

export type PagePatternKey = (typeof PAGE_PATTERN_KEYS)[number];

/** Độ đậm hoa văn — lựa chọn của NGƯỜI DÙNG, không phải của bộ giao diện. */
export const PATTERN_INTENSITIES = ["flat", "soft", "bold"] as const;

export type PatternIntensity = (typeof PATTERN_INTENSITIES)[number];

/** Ba nấc người dùng chọn → giá trị `opacity` thật (spec §13.2). */
export const PATTERN_INTENSITY: Record<PatternIntensity, string> = {
  flat: "0",
  soft: "0.55",
  bold: "1",
};

/** Chưa chọn ⇒ "Nhạt". Giải ở tầng ứng dụng, không phải DEFAULT trong DB. */
export const DEFAULT_PATTERN_INTENSITY: PatternIntensity = "soft";

export function isPatternIntensity(value: unknown): value is PatternIntensity {
  return typeof value === "string" && (PATTERN_INTENSITIES as readonly string[]).includes(value);
}

/** Giá trị đã lưu (có thể là `null`, hoặc một nấc đã bị gỡ khỏi code) → nấc hợp lệ. */
export function resolvePatternIntensity(value: unknown): PatternIntensity {
  return isPatternIntensity(value) ? value : DEFAULT_PATTERN_INTENSITY;
}

/** `#RRGGBB` → `rgba(r,g,b,a)`. Ramp luôn là hex 6 ký tự (skins.test.ts ép). */
function rgba(hex: string, alpha: number): string {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

export interface PagePattern {
  /** Giá trị cho `background-image`. */
  image: string;
  /** Giá trị cho `background-size` (một mục cho mỗi lớp gradient). */
  size: string;
}

/**
 * Dựng hoa văn của một bộ từ ramp của chính bộ đó.
 *
 * Hình dạng (spec §7.3): Sợi lanh · Mây trời · Chấm sáp · Vở kẻ ngang · Bụi phấn.
 */
export function buildPagePattern(key: PagePatternKey, ramps: BrandRamps): PagePattern {
  const p = ramps.primary[600];
  const a = ramps.accent[600];
  const gold = ramps.premium[500];
  const white = ramps.neutral[0];

  switch (key) {
    // "Sợi lanh" — thớ vải đan chéo hai chiều.
    case "linen":
      return {
        image: [
          `repeating-linear-gradient(45deg, ${rgba(p, 0.05)} 0 1px, transparent 1px 7px)`,
          `repeating-linear-gradient(-45deg, ${rgba(p, 0.04)} 0 1px, transparent 1px 7px)`,
        ].join(", "),
        size: "auto",
      };

    // "Mây trời" — vệt mây loang, sáng dần lên đỉnh trang.
    case "clouds":
      return {
        image: [
          `radial-gradient(120% 62% at 50% -12%, ${rgba(p, 0.16)} 0%, transparent 62%)`,
          `radial-gradient(46% 28% at 14% 20%, ${rgba(white, 0.95)} 0%, transparent 72%)`,
          `radial-gradient(38% 22% at 84% 32%, ${rgba(white, 0.9)} 0%, transparent 72%)`,
        ].join(", "),
        size: "100% 100%",
      };

    // "Chấm sáp" — vụn bút sáp, ba màu của chính bộ.
    case "crayon":
      return {
        image: [
          `radial-gradient(circle at 15% 20%, ${rgba(p, 0.2)} 0 2.5px, transparent 3px)`,
          `radial-gradient(circle at 62% 46%, ${rgba(a, 0.18)} 0 2.5px, transparent 3px)`,
          `radial-gradient(circle at 88% 78%, ${rgba(gold, 0.22)} 0 2.5px, transparent 3px)`,
          `radial-gradient(circle at 34% 84%, ${rgba(p, 0.14)} 0 2px, transparent 2.5px)`,
        ].join(", "),
        size: "68px 68px",
      };

    // "Vở kẻ ngang" — dòng kẻ 28px + vạch lề.
    case "ruled":
      return {
        image: [
          `linear-gradient(${rgba(p, 0.12)} 1px, transparent 1px)`,
          `linear-gradient(90deg, transparent 0 46px, ${rgba(a, 0.3)} 46px 47px, transparent 47px)`,
        ].join(", "),
        size: "100% 28px, 100% 100%",
      };

    // "Bụi phấn" — vệt giẻ lau, sáng ở góc trên.
    case "chalk":
      return {
        image: [
          `repeating-linear-gradient(102deg, ${rgba(p, 0.055)} 0 2px, transparent 2px 9px)`,
          `radial-gradient(88% 52% at 18% -4%, ${rgba(white, 0.8)}, transparent 68%)`,
        ].join(", "),
        size: "auto, 100% 100%",
      };

    // "Lưới tọa độ" — các đường kẻ ô vuông 32px nhẹ nhàng cho STEM / Công nghệ.
    case "grid":
      return {
        image: [
          `linear-gradient(${rgba(p, 0.08)} 1px, transparent 1px)`,
          `linear-gradient(90deg, ${rgba(p, 0.08)} 1px, transparent 1px)`,
        ].join(", "),
        size: "32px 32px, 32px 32px",
      };

    case "none":
      return { image: "none", size: "auto" };
  }
}
