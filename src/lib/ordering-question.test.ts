import { afterEach, describe, expect, it, vi } from "vitest";
import {
  duplicateItemTexts,
  splitOrderingLines,
  stripOrdering,
  type OrderingData,
} from "./ordering-question";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("splitOrderingLines", () => {
  it("splits on newline, trims, and drops blank lines", () => {
    expect(splitOrderingLines("  one  \n\ntwo\n  \nthree")).toEqual(["one", "two", "three"]);
  });

  it("handles Word-style CRLF without leaving carriage returns", () => {
    expect(splitOrderingLines("alpha\r\nbeta\r\n")).toEqual(["alpha", "beta"]);
  });

  it("keeps commas inside a sentence (unlike CLASSIFICATION card split)", () => {
    expect(splitOrderingLines("Hello, world\nNext line")).toEqual(["Hello, world", "Next line"]);
  });
});

describe("duplicateItemTexts", () => {
  it("returns empty when every item is unique under answerMatches", () => {
    expect(duplicateItemTexts(["A", "B", "C"])).toEqual([]);
  });

  it("flags a later item that matches an earlier one (case/whitespace)", () => {
    expect(duplicateItemTexts(["Hello", "world", "  HELLO "])).toEqual(["  HELLO "]);
  });

  it("reports each colliding text only once", () => {
    expect(duplicateItemTexts(["same", "same", "same"])).toEqual(["same"]);
  });
});

describe("stripOrdering", () => {
  it("preserves partialCredit and the same multiset of item texts", () => {
    const o: OrderingData = {
      items: ["first", "second", "third", "fourth"],
      partialCredit: false,
    };
    // Force Fisher–Yates to a deterministic permutation (Math.random → 0).
    vi.spyOn(Math, "random").mockReturnValue(0);
    const publicPayload = stripOrdering(o);
    expect(publicPayload.partialCredit).toBe(false);
    expect([...publicPayload.items].sort()).toEqual([...o.items].sort());
    expect(publicPayload.items).not.toEqual(o.items);
  });

  it("does not mutate the authored items array", () => {
    const items = ["a", "b", "c"];
    const o: OrderingData = { items, partialCredit: true };
    vi.spyOn(Math, "random").mockReturnValue(0);
    stripOrdering(o);
    expect(items).toEqual(["a", "b", "c"]);
  });
});
