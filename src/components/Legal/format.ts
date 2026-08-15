import type { Locale } from "@/contexts/LocaleContext";

/**
 * Ngày hiệu lực của văn bản pháp lý, in theo ngôn ngữ đang đọc (D-388).
 *
 * Nhận chuỗi `YYYY-MM-DD` và dựng `Date` ở **UTC giữa ngày** chứ không
 * `new Date("2026-08-15")` rồi in theo giờ máy: máy ở múi giờ âm sẽ lùi về ngày
 * 14, và ngày hiệu lực của một văn bản pháp lý thì không được lệch một ngày tuỳ
 * theo người đọc ngồi ở đâu.
 */
export function formatLegalDate(iso: string, locale: Locale): string {
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return iso;

  const date = new Date(Date.UTC(year, month - 1, day, 12));
  return new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "en-GB", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(date);
}
