// Curated color palette for the block editor (text color + highlight).
// See docs/editor-rich-content.md §6 Phase A / decision A1.
//
// Why CSS variables (not raw hex): the stored document references a var
// (e.g. "var(--rc-text-red)"), whose value is defined once in theme.ts's
// MuiCssBaseline, so `renderDoc` (server-side, theme-agnostic) needs no theme
// knowledge. We deliberately do NOT offer a free-form hex picker — arbitrary
// colors break contrast + a11y.

export interface RichColor {
  /** Stable key persisted nowhere directly, but used for i18n + active-state matching. */
  key: string;
  /** The CSS custom property name, e.g. "--rc-text-red". */
  cssVar: string;
  /** What the editor stores as the mark's color attr: `var(<cssVar>)`. */
  value: string;
  /** Resolved color (emitted into :root by theme.ts). */
  color: string;
}

function mk(prefix: "text" | "hl", key: string, color: string): RichColor {
  const cssVar = `--rc-${prefix}-${key}`;
  return { key, cssVar, value: `var(${cssVar})`, color };
}

// Text colors: darker shades for good contrast on the light page.
// Reuses Lumen ramps (rose/amber/gold/mint/sky/indigo) for brand cohesion.
export const TEXT_COLORS: readonly RichColor[] = [
  mk("text", "red", "#B4262B"),
  mk("text", "orange", "#B85716"),
  mk("text", "gold", "#C77F12"),
  mk("text", "green", "#0B7C5C"),
  mk("text", "blue", "#1F5FD0"),
  mk("text", "purple", "#4F46E5"),
] as const;

// Highlights: translucent tints so the underlying text stays readable (the tint
// sits over whatever background/text color is present).
export const HIGHLIGHT_COLORS: readonly RichColor[] = [
  mk("hl", "yellow", "rgba(245,165,36,0.28)"),
  mk("hl", "green", "rgba(16,163,122,0.20)"),
  mk("hl", "blue", "rgba(62,139,255,0.18)"),
  mk("hl", "pink", "rgba(229,72,77,0.16)"),
  mk("hl", "purple", "rgba(79,70,229,0.14)"),
] as const;

/** All `var(--rc-*)` values the editor is allowed to store — used to reject
 *  anything else at render time (defense against crafted JSON injecting styles). */
export const ALLOWED_COLOR_VALUES: ReadonlySet<string> = new Set(
  [...TEXT_COLORS, ...HIGHLIGHT_COLORS].map((c) => c.value),
);

/** Emits the `--rc-*` custom-property map (consumed by theme.ts). */
export function richColorVars(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of [...TEXT_COLORS, ...HIGHLIGHT_COLORS]) {
    out[c.cssVar] = c.color;
  }
  return out;
}
