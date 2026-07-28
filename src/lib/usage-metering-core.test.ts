import { describe, expect, it } from "vitest";
import {
  ACTIVE_WINDOW_DAYS,
  BYTES_PER_GB,
  USAGE_WARN_LEVELS,
  activeSince,
  bitrateBpsForHeight,
  bytesToGb,
  estimatePlayBytes,
  nextWarnLevel,
  periodKey,
  usagePct,
} from "./usage-metering-core";

/**
 * Pure pricing math behind the two D-272 usage axes. Untested until now (the
 * feature shipped during the testing pause), which is how a broken metering
 * path lived in the repo unnoticed — see usage-metering.test.ts.
 */

describe("bitrateBpsForHeight", () => {
  // The brackets are compared by PIXEL HEIGHT, never by a label like "4k" — a
  // 2160-tall source and a "4K"-named 1080p upload must not price the same.
  it.each([
    [null, 2_500_000],
    [undefined, 2_500_000],
    [0, 2_500_000],
    [-1, 2_500_000],
    [360, 1_500_000],
    [720, 1_500_000],
    [721, 2_500_000],
    [1080, 2_500_000],
    [1440, 5_000_000],
    [2160, 10_000_000],
    [4320, 10_000_000],
  ])("height %s → %s bps", (height, expected) => {
    expect(bitrateBpsForHeight(height as number | null | undefined)).toBe(expected);
  });
});

describe("estimatePlayBytes", () => {
  it("returns 0 for an unmeasurable duration rather than guessing", () => {
    expect(estimatePlayBytes(null, 1080)).toBe(0);
    expect(estimatePlayBytes(0, 1080)).toBe(0);
    expect(estimatePlayBytes(-30, 1080)).toBe(0);
  });

  it("prices a clip at its height's bitrate", () => {
    // 60s × 2.5 Mbps / 8 = 18,750,000 bytes
    expect(estimatePlayBytes(60, 1080)).toBe(18_750_000);
    // …and the same clip at 720p costs proportionally less.
    expect(estimatePlayBytes(60, 720)).toBe(11_250_000);
  });

  it("caps a corrupt duration at 6 hours so one play can't end the month", () => {
    const sixHours = estimatePlayBytes(6 * 3600, 1080);
    expect(estimatePlayBytes(10 * 365 * 86_400, 1080)).toBe(sixHours);
  });
});

describe("periodKey / activeSince", () => {
  it("buckets by UTC calendar month, zero-padded", () => {
    expect(periodKey(new Date("2026-07-28T23:59:59Z"))).toBe("2026-07");
    expect(periodKey(new Date("2026-01-01T00:00:00Z"))).toBe("2026-01");
  });

  it("opens the activity window ACTIVE_WINDOW_DAYS back", () => {
    const now = new Date("2026-07-28T00:00:00Z");
    expect(activeSince(now).toISOString()).toBe("2026-06-28T00:00:00.000Z");
    expect(ACTIVE_WINDOW_DAYS).toBe(30);
    expect(activeSince(now, 1).toISOString()).toBe("2026-07-27T00:00:00.000Z");
  });
});

describe("usagePct", () => {
  it("floors the percentage", () => {
    expect(usagePct(1, 3)).toBe(33);
    expect(usagePct(15, 15)).toBe(100);
    expect(usagePct(30, 15)).toBe(200); // over-limit is reported, not clamped
  });

  // A zero/negative limit must never produce Infinity or NaN — those compare
  // falsely against the warning levels and would silently disable the gate.
  it("treats a non-positive limit as no allowance at all", () => {
    expect(usagePct(1, 0)).toBe(100);
    expect(usagePct(0, 0)).toBe(0);
    expect(usagePct(1, -5)).toBe(100);
  });

  it("reports 0 for non-positive usage", () => {
    expect(usagePct(0, 15)).toBe(0);
    expect(usagePct(-3, 15)).toBe(0);
  });
});

describe("nextWarnLevel", () => {
  it("returns the highest level newly crossed", () => {
    expect(nextWarnLevel(100, 0)).toBe(100);
    expect(nextWarnLevel(85, 0)).toBe(80);
  });

  it("stays silent for a level already announced this period", () => {
    expect(nextWarnLevel(85, 80)).toBeNull();
    expect(nextWarnLevel(100, 100)).toBeNull();
  });

  it("still announces 100 to someone already warned at 80", () => {
    expect(nextWarnLevel(100, 80)).toBe(100);
  });

  it("returns null below the first level", () => {
    expect(nextWarnLevel(79, 0)).toBeNull();
    expect(USAGE_WARN_LEVELS).toEqual([80, 100]);
  });
});

describe("bytesToGb", () => {
  it("converts on binary GB", () => {
    expect(bytesToGb(BYTES_PER_GB)).toBe(1);
    expect(bytesToGb(BYTES_PER_GB / 2)).toBe(0.5);
    expect(bytesToGb(0)).toBe(0);
  });
});
