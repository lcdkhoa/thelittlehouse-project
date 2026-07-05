import type { NoteColorKey } from "@/lib/validation";
import { NOTE_COLOR_KEYS } from "@/lib/validation";

export { NOTE_COLOR_KEYS };
export type { NoteColorKey };

/**
 * Highlighter swatches (D-145). These are functional annotation colors (like a
 * physical highlighter set), not brand tokens — defined once here as the single
 * source of truth, with separate values per color scheme so highlighted text
 * keeps AA contrast in dark mode. `swatch` is the opaque chip shown in pickers;
 * `light`/`dark` are the translucent paint behind the text.
 */
export const NOTE_COLORS: Record<NoteColorKey, { swatch: string; light: string; dark: string }> = {
  yellow: {
    swatch: "#f5c518",
    light: "rgba(245, 197, 24, 0.38)",
    dark: "rgba(245, 197, 24, 0.30)",
  },
  green: { swatch: "#4caf50", light: "rgba(76, 175, 80, 0.32)", dark: "rgba(76, 175, 80, 0.30)" },
  blue: { swatch: "#42a5f5", light: "rgba(66, 165, 245, 0.32)", dark: "rgba(66, 165, 245, 0.32)" },
  pink: {
    swatch: "#ec6a9c",
    light: "rgba(236, 106, 156, 0.30)",
    dark: "rgba(236, 106, 156, 0.32)",
  },
};

/** CSS Custom Highlight registry name for a color. */
export function highlightName(color: NoteColorKey): string {
  return `lh-note-${color}`;
}

/**
 * `::highlight()` rules for every swatch, both color schemes. Injected once by
 * the annotator via a <style> tag (the Highlight API is styled only through
 * these pseudo-elements — sx/Emotion can't target them per-instance).
 */
export const HIGHLIGHT_CSS = NOTE_COLOR_KEYS.map(
  (key) => `
::highlight(${highlightName(key)}) { background-color: ${NOTE_COLORS[key].light}; }
[data-color-scheme="dark"] ::highlight(${highlightName(key)}) { background-color: ${NOTE_COLORS[key].dark}; }`,
).join("\n");

/** Feature check — old browsers simply skip painting (notes still work). */
export function supportsCustomHighlights(): boolean {
  return typeof CSS !== "undefined" && "highlights" in CSS;
}
