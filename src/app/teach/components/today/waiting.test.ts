import { describe, expect, it } from "vitest";
import { waitingSince } from "./waiting";

const MIN = 60 * 1000;
const HOUR = 60 * MIN;

describe("waitingSince", () => {
  const now = new Date("2026-11-14T12:00:00.000Z");

  it("returns underHour for 0 minutes", () => {
    expect(waitingSince(now, now)).toEqual({
      key: "teach.today.waiting.underHour",
      count: 0,
      stale: false,
    });
  });

  it("returns underHour for 30 minutes", () => {
    const oldest = new Date(now.getTime() - 30 * MIN);
    expect(waitingSince(oldest, now)).toEqual({
      key: "teach.today.waiting.underHour",
      count: 0,
      stale: false,
    });
  });

  it("returns underHour for 59 minutes", () => {
    const oldest = new Date(now.getTime() - 59 * MIN);
    expect(waitingSince(oldest, now)).toEqual({
      key: "teach.today.waiting.underHour",
      count: 0,
      stale: false,
    });
  });

  it("returns hours=1 for 1 hour", () => {
    const oldest = new Date(now.getTime() - 1 * HOUR);
    expect(waitingSince(oldest, now)).toEqual({
      key: "teach.today.waiting.hours",
      count: 1,
      stale: false,
    });
  });

  it("returns hours=23 for 23 hours 59 minutes", () => {
    const oldest = new Date(now.getTime() - (23 * HOUR + 59 * MIN));
    expect(waitingSince(oldest, now)).toEqual({
      key: "teach.today.waiting.hours",
      count: 23,
      stale: false,
    });
  });

  it("returns days=1 and stale=false for 24 hours", () => {
    const oldest = new Date(now.getTime() - 24 * HOUR);
    expect(waitingSince(oldest, now)).toEqual({
      key: "teach.today.waiting.days",
      count: 1,
      stale: false,
    });
  });

  it("returns days=1 and stale=false for 47 hours", () => {
    const oldest = new Date(now.getTime() - 47 * HOUR);
    expect(waitingSince(oldest, now)).toEqual({
      key: "teach.today.waiting.days",
      count: 1,
      stale: false,
    });
  });

  it("returns days=2 and stale=true for 49 hours", () => {
    const oldest = new Date(now.getTime() - 49 * HOUR);
    expect(waitingSince(oldest, now)).toEqual({
      key: "teach.today.waiting.days",
      count: 2,
      stale: true,
    });
  });

  it("returns underHour for negative diff (clock skew)", () => {
    const oldest = new Date(now.getTime() + 10 * MIN);
    expect(waitingSince(oldest, now)).toEqual({
      key: "teach.today.waiting.underHour",
      count: 0,
      stale: false,
    });
  });
});
