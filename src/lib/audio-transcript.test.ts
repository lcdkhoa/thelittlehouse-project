import { describe, expect, it } from "vitest";
import {
  canSeeTranscript,
  readQuestionTranscript,
  resolveReveal,
  resolveTranscript,
  TRANSCRIPT_MAX_LEN,
} from "./audio-transcript";

describe("resolveTranscript", () => {
  it("prefers the per-usage override over the asset's", () => {
    expect(resolveTranscript("mine", "asset")).toBe("mine");
  });

  it("falls back to the asset's transcript when there is no override", () => {
    expect(resolveTranscript(null, "asset")).toBe("asset");
    expect(resolveTranscript(undefined, "asset")).toBe("asset");
  });

  it("treats a blank or whitespace-only override as absent", () => {
    expect(resolveTranscript("", "asset")).toBe("asset");
    expect(resolveTranscript("   \n ", "asset")).toBe("asset");
  });

  it("returns null when neither source has text", () => {
    expect(resolveTranscript(null, null)).toBeNull();
    expect(resolveTranscript("  ", "")).toBeNull();
  });

  it("trims the value it returns", () => {
    expect(resolveTranscript("  hello  ", null)).toBe("hello");
  });

  it("ignores non-string inputs instead of throwing", () => {
    expect(resolveTranscript(42 as never, null)).toBeNull();
  });
});

describe("readQuestionTranscript", () => {
  it("reads the override out of Question.data", () => {
    expect(readQuestionTranscript({ audioTranscript: "text" })).toBe("text");
  });

  it("returns null for absent, blank, wrong-typed, or nullish data", () => {
    expect(readQuestionTranscript({})).toBeNull();
    expect(readQuestionTranscript({ audioTranscript: "  " })).toBeNull();
    expect(readQuestionTranscript({ audioTranscript: 5 })).toBeNull();
    expect(readQuestionTranscript(null)).toBeNull();
    expect(readQuestionTranscript(undefined)).toBeNull();
  });
});

describe("resolveReveal", () => {
  it("returns 'always' only when explicitly set", () => {
    expect(resolveReveal({ audioTranscriptReveal: "always" })).toBe("always");
  });

  it("defaults to after_submit for absent, unknown, or nullish data", () => {
    expect(resolveReveal({})).toBe("after_submit");
    expect(resolveReveal({ audioTranscriptReveal: "after_submit" })).toBe("after_submit");
    expect(resolveReveal({ audioTranscriptReveal: "on_correct" })).toBe("after_submit");
    expect(resolveReveal(null)).toBe("after_submit");
    expect(resolveReveal(undefined)).toBe("after_submit");
  });
});

describe("canSeeTranscript", () => {
  it("always lets the author see it", () => {
    expect(
      canSeeTranscript({ reveal: "after_submit", submitted: false, isOwnerOrAdmin: true }),
    ).toBe(true);
  });

  it("shows an always-transcript before submitting", () => {
    expect(canSeeTranscript({ reveal: "always", submitted: false, isOwnerOrAdmin: false })).toBe(
      true,
    );
  });

  it("hides an after_submit transcript until the learner has submitted", () => {
    expect(
      canSeeTranscript({ reveal: "after_submit", submitted: false, isOwnerOrAdmin: false }),
    ).toBe(false);
    expect(
      canSeeTranscript({ reveal: "after_submit", submitted: true, isOwnerOrAdmin: false }),
    ).toBe(true);
  });
});

describe("TRANSCRIPT_MAX_LEN", () => {
  it("is the shared ceiling the validation schema reuses", () => {
    expect(TRANSCRIPT_MAX_LEN).toBe(20000);
  });
});
