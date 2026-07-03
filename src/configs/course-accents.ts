// ─── Course accent whitelist (D-125 §12 / design_philosophy.md §12) ──────────
// The teacher-facing "customize course color" feature (plan-gated:
// customize_appearance) may only pick from this fixed, AA-checked set — no
// free hex, so a course can never break contrast or the brand. Each accent
// carries a light + dark scheme variant; `courseAccentCssVars` turns one into
// a scoped CSS-variable override (player subtree / card trim) that re-points
// the MUI `primary` slot and the `--lh-*` action roles at the accent.
//
// null / undefined accent = the brand default (pine) — no override emitted.

export const COURSE_ACCENT_KEYS = [
  "son",
  "straw",
  "lake",
  "plum",
  "moss",
  "rose",
  "slate",
] as const;

export type CourseAccentKey = (typeof COURSE_ACCENT_KEYS)[number];

interface AccentScheme {
  main: string;
  dark: string;
  light: string;
  contrastText: string;
}

export const COURSE_ACCENTS: Record<CourseAccentKey, { light: AccentScheme; dark: AccentScheme }> =
  {
    son: {
      light: { main: "#B93E22", dark: "#96311B", light: "#E68D6F", contrastText: "#FFFFFF" },
      dark: { main: "#E68D6F", dark: "#B93E22", light: "#F0AF97", contrastText: "#2A130B" },
    },
    straw: {
      light: { main: "#A67526", dark: "#82591D", light: "#E1B966", contrastText: "#FFFFFF" },
      dark: { main: "#E1B966", dark: "#A67526", light: "#ECD096", contrastText: "#2E2410" },
    },
    lake: {
      light: { main: "#2E6D95", dark: "#22526F", light: "#78A9C8", contrastText: "#FFFFFF" },
      dark: { main: "#7FB3D6", dark: "#2E6D95", light: "#A5C9E3", contrastText: "#0E2231" },
    },
    plum: {
      light: { main: "#6D4396", dark: "#533071", light: "#B592DB", contrastText: "#FFFFFF" },
      dark: { main: "#B592DB", dark: "#6D4396", light: "#CDB3E8", contrastText: "#241239" },
    },
    moss: {
      light: { main: "#5B7C34", dark: "#455E26", light: "#A3C378", contrastText: "#FFFFFF" },
      dark: { main: "#A3C378", dark: "#5B7C34", light: "#BDD79C", contrastText: "#1C260E" },
    },
    rose: {
      light: { main: "#B14E63", dark: "#8A3A4C", light: "#E294A6", contrastText: "#FFFFFF" },
      dark: { main: "#E294A6", dark: "#B14E63", light: "#EDB8C4", contrastText: "#3B121C" },
    },
    slate: {
      light: { main: "#5A6470", dark: "#434B55", light: "#A7B0BC", contrastText: "#FFFFFF" },
      dark: { main: "#A7B0BC", dark: "#5A6470", light: "#C2C9D2", contrastText: "#171C21" },
    },
  };

export function isCourseAccentKey(v: unknown): v is CourseAccentKey {
  return typeof v === "string" && (COURSE_ACCENT_KEYS as readonly string[]).includes(v);
}

/** "#RRGGBB" → "r g b" (MUI channel format, space-separated). */
function hexChannel(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

/**
 * Scoped CSS-variable override for one accent in one scheme. Applying this as
 * inline style on a subtree root re-accents everything that reads the MUI
 * `primary` vars or the `--lh-*` action roles (buttons, links, focus ring,
 * progress, rail active state) — layout and every other color stay put.
 */
export function courseAccentCssVars(
  key: CourseAccentKey,
  scheme: "light" | "dark",
): Record<string, string> {
  const a = COURSE_ACCENTS[key][scheme];
  const ch = hexChannel(a.main);
  return {
    "--mui-palette-primary-main": a.main,
    "--mui-palette-primary-dark": a.dark,
    "--mui-palette-primary-light": a.light,
    "--mui-palette-primary-contrastText": a.contrastText,
    "--mui-palette-primary-mainChannel": ch,
    // Interaction tints follow the accent (same alphas as semantic.ts).
    "--mui-palette-action-hover": `rgba(${ch.replaceAll(" ", ",")},${scheme === "light" ? 0.06 : 0.1})`,
    "--mui-palette-action-selected": `rgba(${ch.replaceAll(" ", ",")},${scheme === "light" ? 0.1 : 0.16})`,
    "--mui-palette-action-focus": `rgba(${ch.replaceAll(" ", ",")},${scheme === "light" ? 0.18 : 0.24})`,
    "--lh-action-primary": a.main,
    "--lh-action-primary-strong": a.dark,
    "--lh-action-on-primary": a.contrastText,
    "--lh-course-accent": a.main,
    "--lh-selection-bg": `rgba(${ch.replaceAll(" ", ",")},${scheme === "light" ? 0.18 : 0.3})`,
  };
}
