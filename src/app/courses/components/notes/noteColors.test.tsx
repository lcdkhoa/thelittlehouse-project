import { describe, expect, it, vi } from "vitest";
import {
  HIGHLIGHT_CSS,
  highlightName,
  NOTE_COLOR_KEYS,
  NOTE_COLORS,
  supportsCustomHighlights,
} from "./noteColors";

/**
 * Pure data/logic for highlighter swatches (D-145). Lives under `src/app/**`, so
 * the file must be named `.test.tsx` to match a vitest project (a `.test.ts`
 * there silently runs in no project).
 */
describe("noteColors", () => {
  it("defines a swatch + paint for every color key", () => {
    for (const key of NOTE_COLOR_KEYS) {
      expect(NOTE_COLORS[key].swatch).toMatch(/^#/);
      expect(NOTE_COLORS[key].paint).toMatch(/^rgba\(/);
    }
  });

  it("namespaces the CSS Custom Highlight registry name per color", () => {
    expect(highlightName("yellow")).toBe("lh-note-yellow");
    expect(highlightName("pink")).toBe("lh-note-pink");
  });

  it("emits one ::highlight() rule per color, each with its paint color", () => {
    for (const key of NOTE_COLOR_KEYS) {
      expect(HIGHLIGHT_CSS).toContain(`::highlight(${highlightName(key)})`);
      expect(HIGHLIGHT_CSS).toContain(NOTE_COLORS[key].paint);
    }
  });

  describe("supportsCustomHighlights", () => {
    it("returns true when the Highlight API is present", () => {
      vi.stubGlobal("CSS", { highlights: new Map() });
      expect(supportsCustomHighlights()).toBe(true);
      vi.unstubAllGlobals();
    });

    it("returns false when CSS lacks the highlights registry", () => {
      vi.stubGlobal("CSS", {});
      expect(supportsCustomHighlights()).toBe(false);
      vi.unstubAllGlobals();
    });

    it("returns false when CSS is undefined (old browser)", () => {
      vi.stubGlobal("CSS", undefined);
      expect(supportsCustomHighlights()).toBe(false);
      vi.unstubAllGlobals();
    });
  });
});
