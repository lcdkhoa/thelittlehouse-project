import { describe, expect, it } from "vitest";
import {
  completionRequirementHint,
  effectiveThreshold,
  MIN_TIME_DEFAULT_SEC,
  rulesForType,
  ruleHasThreshold,
  thresholdUnit,
  WATCH_END_DEFAULT_PCT,
} from "./lesson-completion";

describe("rulesForType", () => {
  it("returns the ordered rule set per lesson type", () => {
    expect(rulesForType("READING")).toEqual(["MANUAL", "SCROLL_END", "MIN_TIME"]);
    expect(rulesForType("VIDEO")).toEqual(["MANUAL", "WATCH_END"]);
    expect(rulesForType("AUDIO")).toEqual(["MANUAL", "WATCH_END"]);
    expect(rulesForType("QUIZ")).toEqual(["PASS_QUIZ"]);
    expect(rulesForType("ASSIGNMENT")).toEqual(["SUBMIT_ASSIGNMENT"]);
  });

  it("falls back to MANUAL for unknown types", () => {
    expect(rulesForType("DISCUSSION")).toEqual(["MANUAL"]);
    expect(rulesForType("")).toEqual(["MANUAL"]);
  });
});

describe("effectiveThreshold", () => {
  it("uses the provided positive threshold", () => {
    expect(effectiveThreshold("WATCH_END", 75)).toBe(75);
    expect(effectiveThreshold("MIN_TIME", 10)).toBe(10);
  });

  it("falls back to per-rule defaults for missing / non-positive values", () => {
    expect(effectiveThreshold("WATCH_END", null)).toBe(WATCH_END_DEFAULT_PCT);
    expect(effectiveThreshold("WATCH_END", 0)).toBe(WATCH_END_DEFAULT_PCT);
    expect(effectiveThreshold("MIN_TIME", undefined)).toBe(MIN_TIME_DEFAULT_SEC);
    expect(effectiveThreshold("MIN_TIME", -5)).toBe(MIN_TIME_DEFAULT_SEC);
  });

  it("returns 0 for rules that carry no threshold", () => {
    expect(effectiveThreshold("MANUAL", null)).toBe(0);
    expect(effectiveThreshold("SCROLL_END", undefined)).toBe(0);
  });
});

describe("ruleHasThreshold / thresholdUnit", () => {
  it("only WATCH_END and MIN_TIME carry a threshold", () => {
    expect(ruleHasThreshold("WATCH_END")).toBe(true);
    expect(ruleHasThreshold("MIN_TIME")).toBe(true);
    expect(ruleHasThreshold("MANUAL")).toBe(false);
    expect(ruleHasThreshold("SCROLL_END")).toBe(false);
  });

  it("maps the threshold unit", () => {
    expect(thresholdUnit("WATCH_END")).toBe("percent");
    expect(thresholdUnit("MIN_TIME")).toBe("seconds");
    expect(thresholdUnit("MANUAL")).toBeNull();
  });
});

describe("completionRequirementHint", () => {
  it("WATCH_END partial vs full, with and without a required quiz", () => {
    expect(completionRequirementHint("WATCH_END", 80, false)).toEqual({
      key: "criteriaWatch",
      params: { pct: 80 },
    });
    expect(completionRequirementHint("WATCH_END", 100, false)).toEqual({
      key: "criteriaWatchFull",
    });
    expect(completionRequirementHint("WATCH_END", 80, true)).toEqual({
      key: "criteriaWatchQuiz",
      params: { pct: 80 },
    });
    expect(completionRequirementHint("WATCH_END", 100, true)).toEqual({
      key: "criteriaWatchFullQuiz",
    });
  });

  it("other rules map to their own keys", () => {
    expect(completionRequirementHint("MIN_TIME", 30, false)).toEqual({
      key: "criteriaMinTime",
      params: { secs: 30 },
    });
    expect(completionRequirementHint("SCROLL_END", 0, false)).toEqual({ key: "criteriaScroll" });
    expect(completionRequirementHint("SUBMIT_ASSIGNMENT", 0, false)).toEqual({
      key: "criteriaSubmit",
    });
    expect(completionRequirementHint("MANUAL", 0, false)).toEqual({ key: "criteriaPending" });
  });
});
