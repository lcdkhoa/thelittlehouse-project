/**
 * D-460 R1 — Emotion writes `sx` values verbatim, so a `}` in author data
 * escapes the rule and can inject page-wide CSS. These guards are shared by the
 * write path (the zod schemas) and the render sinks, so keep the module free of
 * Node and `server-only` imports.
 */

/** "<n>% <n>%" with 0–100 integers or decimals, or 1–2 position keywords. */
export const CSS_POSITION_RE =
  /^(?:(?:100|\d{1,2})(?:\.\d+)?% (?:100|\d{1,2})(?:\.\d+)?%|(?:center|top|bottom|left|right)(?: (?:center|top|bottom|left|right))?)$/;
export const CSS_HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/** A stored background-position, or null when it is not one of the shapes above. */
export function cssPosition(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return CSS_POSITION_RE.test(trimmed) ? trimmed : null;
}

/** A stored #rgb / #rrggbb colour, or null. */
export function cssHexColor(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return CSS_HEX_COLOR_RE.test(trimmed) ? trimmed : null;
}
