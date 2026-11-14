import type { Locale } from "@/i18n/config";

/**
 * Shared money/date formatters. Before this, VND amounts, the BCP-47 mapping,
 * and order-date rendering were duplicated (and diverged) across the order,
 * admin-orders, pricing, upgrade and payment-section surfaces. Use these so
 * currency and dates read identically everywhere. See audit UI-M1.
 */

/** Map the app locale to a BCP-47 tag for Intl APIs. */
export function bcp47(locale: Locale): string {
  return locale === "en" ? "en-US" : "vi-VN";
}

/** Format an integer VND amount, e.g. `199.000 ₫` (vi) / `199,000 ₫` (en). */
export function formatVnd(amount: number, locale: Locale): string {
  return `${amount.toLocaleString(bcp47(locale))} ₫`;
}

/**
 * Format a date (date-only by default) in Vietnam time, so a UTC host doesn't
 * shift the day. Pass `withTime` for a date+time rendering.
 */
export function formatDate(
  value: Date | string,
  locale: Locale,
  opts?: { withTime?: boolean },
): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return date.toLocaleString(bcp47(locale), {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    ...(opts?.withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
    timeZone: "Asia/Ho_Chi_Minh",
  });
}

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

/** 00:00 Asia/Ho_Chi_Minh của ngày chứa `now`, trả về Date UTC. */
export function vnDayStart(now: Date): Date {
  const vnTime = new Date(now.getTime() + VN_OFFSET_MS);
  const year = vnTime.getUTCFullYear();
  const month = vnTime.getUTCMonth();
  const day = vnTime.getUTCDate();
  return new Date(Date.UTC(year, month, day) - VN_OFFSET_MS);
}
