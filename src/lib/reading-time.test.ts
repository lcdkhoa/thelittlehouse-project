import { describe, expect, it } from "vitest";
import { countWords, estimateReadingMinutes, WORDS_PER_MINUTE } from "./reading-time";

// Sample unit test for a pure module. Fast, no mocks — the ideal base of the
// pyramid. Aim to cover every branch, including the boundary cases.

describe("countWords", () => {
  it("counts whitespace-delimited words", () => {
    expect(countWords("the quick brown fox")).toBe(4);
  });

  it("collapses runs of whitespace and newlines", () => {
    expect(countWords("  a   b\n\tc  ")).toBe(3);
  });

  it("returns 0 for empty or whitespace-only input", () => {
    expect(countWords("")).toBe(0);
    expect(countWords("   \n\t ")).toBe(0);
  });
});

describe("estimateReadingMinutes", () => {
  it("returns 0 for no words", () => {
    expect(estimateReadingMinutes(0)).toBe(0);
    expect(estimateReadingMinutes(-5)).toBe(0);
  });

  it("rounds to at least 1 minute for any readable content", () => {
    expect(estimateReadingMinutes(1)).toBe(1);
    expect(estimateReadingMinutes(WORDS_PER_MINUTE - 1)).toBe(1);
  });

  it("scales with word count at the default WPM", () => {
    expect(estimateReadingMinutes(WORDS_PER_MINUTE)).toBe(1);
    expect(estimateReadingMinutes(WORDS_PER_MINUTE * 3)).toBe(3);
    // 500 / 200 = 2.5 → rounds to 3 (round-half-up)
    expect(estimateReadingMinutes(500)).toBe(3);
  });

  it("respects a custom words-per-minute rate", () => {
    expect(estimateReadingMinutes(600, 300)).toBe(2);
  });
});
