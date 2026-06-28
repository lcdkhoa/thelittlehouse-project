// Curated, dark-mode-safe color palette for the block editor (text color +
// highlight). See docs/editor-rich-content.md §6 Phase A / decision A1.
//
// Why CSS variables (not raw hex): the stored document references a var
// (e.g. "var(--rc-text-red)"), and the var's value flips per theme — defined
// once in theme.ts's MuiCssBaseline. A single stored value therefore renders
// with correct contrast in BOTH light and dark, and `renderDoc` (server-side,
// theme-agnostic) needs no theme knowledge. We deliberately do NOT offer a
// free-form hex picker — arbitrary colors break the opposite theme + a11y.

export interface RichColor {
  /** Stable key persisted nowhere directly, but used for i18n + active-state matching. */
  key: string;
  /** The CSS custom property name, e.g. "--rc-text-red". */
  cssVar: string;
  /** What the editor stores as the mark's color attr: `var(<cssVar>)`. */
  value: string;
  /** Resolved color in light mode (emitted into :root by theme.ts). */
  light: string;
  /** Resolved color in dark mode. */
  dark: string;
}

function mk(prefix: "text" | "hl", key: string, light: string, dark: string): RichColor {
  const cssVar = `--rc-${prefix}-${key}`;
  return { key, cssVar, value: `var(${cssVar})`, light, dark };
}

// Text colors: darker shades on light (good contrast on white), brighter on
// dark. Reuses Lumen ramps (rose/amber/gold/mint/sky/indigo) for brand cohesion.
export const TEXT_COLORS: readonly RichColor[] = [
  mk("text", "red", "#B4262B", "#FF8A8F"),
  mk("text", "orange", "#B85716", "#FFA968"),
  mk("text", "gold", "#C77F12", "#FFC65C"),
  mk("text", "green", "#0B7C5C", "#3FD9B0"),
  mk("text", "blue", "#1F5FD0", "#6FA8FF"),
  mk("text", "purple", "#4F46E5", "#8B8FF7"),
] as const;

// Highlights: translucent tints so the underlying text stays readable on both
// themes (the tint sits over whatever background/text color is present).
export const HIGHLIGHT_COLORS: readonly RichColor[] = [
  mk("hl", "yellow", "rgba(245,165,36,0.28)", "rgba(245,165,36,0.34)"),
  mk("hl", "green", "rgba(16,163,122,0.20)", "rgba(63,217,176,0.26)"),
  mk("hl", "blue", "rgba(62,139,255,0.18)", "rgba(111,168,255,0.26)"),
  mk("hl", "pink", "rgba(229,72,77,0.16)", "rgba(255,138,143,0.26)"),
  mk("hl", "purple", "rgba(79,70,229,0.14)", "rgba(139,143,247,0.28)"),
] as const;

/** All `var(--rc-*)` values the editor is allowed to store — used to reject
 *  anything else at render time (defense against crafted JSON injecting styles). */
export const ALLOWED_COLOR_VALUES: ReadonlySet<string> = new Set(
  [...TEXT_COLORS, ...HIGHLIGHT_COLORS].map((c) => c.value),
);

/** Emits the `--rc-*` custom-property map for a theme mode (consumed by theme.ts). */
export function richColorVars(mode: "light" | "dark"): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of [...TEXT_COLORS, ...HIGHLIGHT_COLORS]) {
    out[c.cssVar] = mode === "light" ? c.light : c.dark;
  }
  return out;
}
