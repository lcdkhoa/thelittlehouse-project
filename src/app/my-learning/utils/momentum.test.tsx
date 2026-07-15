import { describe, expect, it } from "vitest";
import {
  BADGE_KEYS,
  XP_PER_LESSON,
  XP_PER_LEVEL,
  badgeEarned,
  computeStreak,
  computeXp,
  type MomentumInput,
} from "./momentum";

describe("computeXp", () => {
  it("computes xp/level for zero completions", () => {
    expect(computeXp(0)).toEqual({ xp: 0, level: 1, xpIntoLevel: 0, xpForLevel: XP_PER_LEVEL });
  });

  it("computes xp/level for a partial level", () => {
    // 5 lessons * 10 xp = 50 xp, level 1, 50 into level
    expect(computeXp(5)).toEqual({ xp: 50, level: 1, xpIntoLevel: 50, xpForLevel: 100 });
  });

  it("rolls over to the next level exactly at the boundary", () => {
    // 10 lessons * 10 xp = 100 xp -> level 2, 0 into level
    expect(computeXp(10)).toEqual({ xp: 100, level: 2, xpIntoLevel: 0, xpForLevel: 100 });
  });

  it("clamps negative completedCount to 0", () => {
    expect(computeXp(-5)).toEqual({ xp: 0, level: 1, xpIntoLevel: 0, xpForLevel: 100 });
  });

  it("handles a large completedCount across many levels", () => {
    // 137 lessons * 10 = 1370 xp -> level 14, 70 into level
    expect(computeXp(137)).toEqual({ xp: 1370, level: 14, xpIntoLevel: 70, xpForLevel: 100 });
  });

  it("XP_PER_LESSON and XP_PER_LEVEL are the documented constants", () => {
    expect(XP_PER_LESSON).toBe(10);
    expect(XP_PER_LEVEL).toBe(100);
  });
});

describe("computeStreak", () => {
  it("returns zero streak when there are no completions", () => {
    expect(computeStreak([], new Date("2026-07-15T12:00:00"))).toEqual({ current: 0, record: 0 });
  });

  it("ignores unparsable ISO strings", () => {
    expect(computeStreak(["not-a-date"], new Date("2026-07-15T12:00:00"))).toEqual({
      current: 0,
      record: 0,
    });
  });

  it("counts a single day as a streak of 1", () => {
    const now = new Date("2026-07-15T09:00:00");
    const result = computeStreak(["2026-07-15T08:00:00Z".replace("Z", "")], now);
    expect(result).toEqual({ current: 1, record: 1 });
  });

  it("computes a current run ending today", () => {
    const now = new Date(2026, 6, 15, 10, 0, 0); // local July 15
    const completed = [
      new Date(2026, 6, 13, 9).toISOString(),
      new Date(2026, 6, 14, 9).toISOString(),
      new Date(2026, 6, 15, 9).toISOString(),
    ];
    const result = computeStreak(completed, now);
    expect(result.current).toBe(3);
    expect(result.record).toBe(3);
  });

  it("applies a one-day grace when nothing completed today but yesterday continues the run", () => {
    const now = new Date(2026, 6, 15, 23, 0, 0); // today has no completion
    const completed = [
      new Date(2026, 6, 13, 9).toISOString(),
      new Date(2026, 6, 14, 9).toISOString(),
    ];
    const result = computeStreak(completed, now);
    expect(result.current).toBe(2);
    expect(result.record).toBe(2);
  });

  it("returns current 0 when the gap is more than a day (grace exhausted)", () => {
    const now = new Date(2026, 6, 15, 10, 0, 0);
    const completed = [new Date(2026, 6, 10, 9).toISOString()];
    const result = computeStreak(completed, now);
    expect(result.current).toBe(0);
    expect(result.record).toBe(1);
  });

  it("tracks a historical record longer than the current run", () => {
    const now = new Date(2026, 6, 20, 10, 0, 0);
    const completed = [
      // A 4-day historical run, then a gap, then today only.
      new Date(2026, 6, 1, 9).toISOString(),
      new Date(2026, 6, 2, 9).toISOString(),
      new Date(2026, 6, 3, 9).toISOString(),
      new Date(2026, 6, 4, 9).toISOString(),
      new Date(2026, 6, 20, 9).toISOString(),
    ];
    const result = computeStreak(completed, now);
    expect(result.current).toBe(1);
    expect(result.record).toBe(4);
  });

  it("dedupes multiple completions on the same local day", () => {
    const now = new Date(2026, 6, 15, 23, 0, 0);
    const completed = [
      new Date(2026, 6, 15, 1).toISOString(),
      new Date(2026, 6, 15, 12).toISOString(),
      new Date(2026, 6, 15, 22).toISOString(),
    ];
    const result = computeStreak(completed, now);
    expect(result.current).toBe(1);
    expect(result.record).toBe(1);
  });
});

describe("badgeEarned", () => {
  const baseInput: MomentumInput = {
    completedAtISO: [],
    completedCount: 0,
    coursesCompletedCount: 0,
    certificateCount: 0,
  };
  const zeroStreak = { current: 0, record: 0 };

  it("BADGE_KEYS has the documented six-badge catalog", () => {
    expect(BADGE_KEYS).toEqual([
      "firstLesson",
      "streak5",
      "lessons50",
      "firstCourse",
      "courses3",
      "firstCertificate",
    ]);
  });

  it("firstLesson requires at least 1 completed lesson", () => {
    expect(badgeEarned("firstLesson", baseInput, zeroStreak)).toBe(false);
    expect(badgeEarned("firstLesson", { ...baseInput, completedCount: 1 }, zeroStreak)).toBe(
      true,
    );
  });

  it("streak5 is earned by current streak or historical record", () => {
    expect(badgeEarned("streak5", baseInput, zeroStreak)).toBe(false);
    expect(badgeEarned("streak5", baseInput, { current: 5, record: 5 })).toBe(true);
    expect(badgeEarned("streak5", baseInput, { current: 1, record: 5 })).toBe(true);
    expect(badgeEarned("streak5", baseInput, { current: 4, record: 4 })).toBe(false);
  });

  it("lessons50 requires 50 completed lessons", () => {
    expect(badgeEarned("lessons50", { ...baseInput, completedCount: 49 }, zeroStreak)).toBe(
      false,
    );
    expect(badgeEarned("lessons50", { ...baseInput, completedCount: 50 }, zeroStreak)).toBe(true);
  });

  it("firstCourse requires 1 completed course", () => {
    expect(
      badgeEarned("firstCourse", { ...baseInput, coursesCompletedCount: 0 }, zeroStreak),
    ).toBe(false);
    expect(
      badgeEarned("firstCourse", { ...baseInput, coursesCompletedCount: 1 }, zeroStreak),
    ).toBe(true);
  });

  it("courses3 requires 3 completed courses", () => {
    expect(
      badgeEarned("courses3", { ...baseInput, coursesCompletedCount: 2 }, zeroStreak),
    ).toBe(false);
    expect(
      badgeEarned("courses3", { ...baseInput, coursesCompletedCount: 3 }, zeroStreak),
    ).toBe(true);
  });

  it("firstCertificate requires at least 1 non-revoked certificate", () => {
    expect(
      badgeEarned("firstCertificate", { ...baseInput, certificateCount: 0 }, zeroStreak),
    ).toBe(false);
    expect(
      badgeEarned("firstCertificate", { ...baseInput, certificateCount: 1 }, zeroStreak),
    ).toBe(true);
  });
});
