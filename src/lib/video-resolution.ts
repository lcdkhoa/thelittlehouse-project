/**
 * Pure mapping from the `video_upload_max_resolution` enum to a pixel height.
 * No DB, no I/O — safe to import anywhere.
 *
 * Before D-272 the upload gate was a hardcoded boolean (`value === "4k"` plus a
 * literal `sourceHeight > 1080`). That only worked while the enum had exactly
 * two options; adding the 1440p tier under that logic would have REJECTED every
 * 1440p upload on the very plan that grants it. Resolutions are compared by
 * height here so a new bracket only has to be added in one place.
 *
 * D-273 removed 4K from the platform: 1440p is the ceiling on every plan.
 * "4k" is intentionally still MAPPED below — a stale DB cell or an old backup
 * must resolve to a sane height rather than silently falling back to 1080p and
 * rejecting uploads a teacher could previously make. It is simply no longer
 * OFFERED (it is gone from FEATURE_REGISTRY's `options`).
 */

/** Enum option → the tallest source height it permits. */
const HEIGHT_BY_OPTION: Record<string, number> = {
  "1080p": 1080,
  "1440p": 1440,
  "4k": 2160, // legacy value only — no longer selectable, see above
};

/** Lowest bracket — used when the value is unknown/missing (fail-closed). */
const FALLBACK_HEIGHT = 1080;

/**
 * Tallest source height allowed for a resolved `video_upload_max_resolution`.
 * Unknown values fail closed to 1080p rather than throwing: a typo in the DB
 * must not make uploads impossible, only conservative.
 */
export function maxSourceHeight(resolutionValue: string | null | undefined): number {
  if (!resolutionValue) return FALLBACK_HEIGHT;
  return HEIGHT_BY_OPTION[resolutionValue] ?? FALLBACK_HEIGHT;
}

/** Human label for an over-limit rejection ("1440p", "4K", …). */
export function resolutionLabel(resolutionValue: string | null | undefined): string {
  return resolutionValue === "4k" ? "4K" : (resolutionValue ?? "1080p");
}
