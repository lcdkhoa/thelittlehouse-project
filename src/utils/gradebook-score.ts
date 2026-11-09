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
  // Quy về phần trăm TRƯỚC rồi mới làm tròn: (sum / counted) * 10 sinh sai số dấu
  // phẩy động (0,285 × 10 = 2,8499…), nên 28,5/100 từng bị làm tròn thành 2,8
  // thay vì 2,9.
  const pct = Number(((sum / counted) * 100).toFixed(6));
  return Math.round(pct) / 10;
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
