import type { Locale } from "@/i18n/config";
import { bcp47 } from "@/utils/format";

/**
 * Điểm trung bình trên thang 10 của một hàng điểm. Chỉ tính ô đã có điểm và cột có
 * `max > 0`; không có ô nào hợp lệ ⇒ null.
 */
export function averageOnTen(
  items: { lessonId: string; max: number }[],
  cells: Record<string, { score: number | null } | undefined>,
): number | null {
  let sum = 0;
  let counted = 0;
  for (const item of items) {
    if (item.max <= 0) continue;
    const score = cells[item.lessonId]?.score;
    if (score == null) continue;
    sum += score / item.max;
    counted += 1;
  }
  if (counted === 0) return null;
  // mean × 10 = thang 10, làm tròn 1 chữ số thập phân.
  return Math.round((sum / counted) * 10 * 10) / 10;
}

/** Điểm thô: tối đa 2 chữ số thập phân, theo ngôn ngữ hiển thị. */
export function formatScore(value: number, locale: Locale): string {
  return new Intl.NumberFormat(bcp47(locale), { maximumFractionDigits: 2 }).format(value);
}

/** Điểm trung bình: luôn đúng 1 chữ số thập phân. */
export function formatAverage(value: number, locale: Locale): string {
  return new Intl.NumberFormat(bcp47(locale), {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(value);
}
