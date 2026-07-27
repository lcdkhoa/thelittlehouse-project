/**
 * Pure usage math for the D-272 pricing axes. No DB, no I/O, no `server-only`
 * so it stays trivially testable and importable from anywhere.
 */

/** Rolling window that defines an "active" student. */
export const ACTIVE_WINDOW_DAYS = 30;

/** Warning thresholds (percent of limit) an owner is notified at, ascending. */
export const USAGE_WARN_LEVELS = [80, 100] as const;

/**
 * Estimated delivery bitrate in bits/second by source height.
 *
 * 1080p ≈ 2.5 Mbps is the convention the pricing model was built on (≈1.1 GB
 * per viewing hour); the taller brackets scale roughly with pixel count. These
 * are ESTIMATES for quota accounting, never a player/encoder setting.
 */
export function bitrateBpsForHeight(height: number | null | undefined): number {
  if (!height || height <= 0) return 2_500_000; // unknown → assume 1080p
  if (height <= 720) return 1_500_000;
  if (height <= 1080) return 2_500_000;
  if (height <= 1440) return 5_000_000;
  return 10_000_000; // 2160p+
}

/**
 * Estimated bytes to deliver a clip once, end to end.
 * Returns 0 for a non-positive/unknown duration so an unmeasurable asset adds
 * nothing rather than poisoning the month with a guess.
 */
export function estimatePlayBytes(
  durationSec: number | null | undefined,
  height: number | null | undefined,
): number {
  if (!durationSec || durationSec <= 0) return 0;
  // Guard against a corrupt duration (e.g. a 10-year "clip") turning one play
  // into a month-ending number. 6 hours is far past any real lesson video.
  const cappedSec = Math.min(durationSec, 6 * 60 * 60);
  return Math.round((cappedSec * bitrateBpsForHeight(height)) / 8);
}

/** Calendar month key ("YYYY-MM", UTC) used to bucket usage rows. */
export function periodKey(now: Date): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

/** Inclusive start of the rolling activity window. */
export function activeSince(now: Date, days: number = ACTIVE_WINDOW_DAYS): Date {
  return new Date(now.getTime() - days * 86_400_000);
}

/**
 * Percent of a limit consumed, clamped to [0, ∞) and rounded down.
 * A limit of 0 or less means "no allowance": any usage reads as 100%, and zero
 * usage as 0% — never Infinity or NaN, which would break comparisons.
 */
export function usagePct(used: number, limit: number): number {
  if (limit <= 0) return used > 0 ? 100 : 0;
  if (used <= 0) return 0;
  return Math.floor((used / limit) * 100);
}

/**
 * Highest warning level newly crossed, or null when nothing new should be sent.
 * `alreadyNotified` is the highest level sent for this period so far, so each
 * threshold notifies once per month even though usage is written on every play.
 */
export function nextWarnLevel(pct: number, alreadyNotified: number): number | null {
  let crossed: number | null = null;
  for (const level of USAGE_WARN_LEVELS) {
    if (pct >= level && level > alreadyNotified) crossed = level;
  }
  return crossed;
}

export const BYTES_PER_GB = 1024 ** 3;

export function bytesToGb(bytes: number): number {
  return bytes / BYTES_PER_GB;
}
