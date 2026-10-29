import { describe, expect, it } from "vitest";
import {
  applyLockOverride,
  collectOverrides,
  NO_OVERRIDES,
  planShift,
  resolveDueAt,
  shiftDate,
  type ClassOverrideRow,
} from "./class-schedule-core";

const D = (iso: string) => new Date(iso);
const row = (over: Partial<ClassOverrideRow>): ClassOverrideRow => ({
  moduleId: null,
  sectionId: null,
  lessonId: null,
  windowSet: false,
  availableFrom: null,
  availableUntil: null,
  dueSet: false,
  dueAt: null,
  passwordSet: false,
  passwordHash: null,
  ...over,
});

describe("collectOverrides", () => {
  it("keys rows by whichever target id is set and skips missing lists", () => {
    const map = collectOverrides([row({ moduleId: "m1", windowSet: true })], undefined, null, [
      row({ lessonId: "l1", dueSet: true }),
    ]);
    expect([...map.keys()].sort()).toEqual(["l1", "m1"]);
  });
});

describe("applyLockOverride", () => {
  const base = {
    id: "m1",
    passwordHash: "h",
    availableFrom: D("2026-09-01"),
    availableUntil: null,
  };

  it("no override ⇒ the same row object", () => {
    expect(applyLockOverride(base, NO_OVERRIDES)).toBe(base);
  });

  it("windowSet replaces BOTH dates, even with nulls (class drops the window)", () => {
    const map = collectOverrides([row({ moduleId: "m1", windowSet: true })]);
    expect(applyLockOverride(base, map)).toMatchObject({
      availableFrom: null,
      availableUntil: null,
      passwordHash: "h",
    });
  });

  it("passwordSet with null hash removes the password for this class only", () => {
    const map = collectOverrides([row({ moduleId: "m1", passwordSet: true, passwordHash: null })]);
    expect(applyLockOverride(base, map)).toMatchObject({
      passwordHash: null,
      availableFrom: D("2026-09-01"),
    });
  });

  it("dueSet alone does not touch the lock columns", () => {
    const map = collectOverrides([row({ moduleId: "m1", dueSet: true, dueAt: D("2026-10-01") })]);
    expect(applyLockOverride(base, map)).toBe(base);
  });
});

describe("resolveDueAt", () => {
  it.each([
    ["no override ⇒ course", null, D("2026-10-01"), D("2026-10-01")],
    [
      "dueSet=false ⇒ course",
      row({ dueSet: false, dueAt: D("2026-11-01") }),
      D("2026-10-01"),
      D("2026-10-01"),
    ],
    ["class date", row({ dueSet: true, dueAt: D("2026-11-01") }), D("2026-10-01"), D("2026-11-01")],
    ["class drops the due date", row({ dueSet: true, dueAt: null }), D("2026-10-01"), null],
    [
      "class adds a due date the course lacks",
      row({ dueSet: true, dueAt: D("2026-11-01") }),
      null,
      D("2026-11-01"),
    ],
  ])("%s", (_label, override, base, expected) => {
    expect(resolveDueAt(base, override)).toEqual(expected);
  });
});

describe("shiftDate", () => {
  it("adds whole days of 24 h (Vietnam has no DST)", () => {
    expect(shiftDate(D("2026-09-15T01:00:00.000Z"), 30)).toEqual(D("2026-10-15T01:00:00.000Z"));
    expect(shiftDate(D("2026-09-15T01:00:00.000Z"), -15)).toEqual(D("2026-08-31T01:00:00.000Z"));
  });
});

describe("planShift", () => {
  const t = (over: Partial<Parameters<typeof planShift>[0][number]>) => ({
    scope: "module" as const,
    id: "m1",
    availableFrom: null,
    availableUntil: null,
    dueAt: null,
    currentFrom: null,
    currentUntil: null,
    ...over,
  });

  it("skips targets with no course date at all", () => {
    expect(planShift([t({})], 30).writes).toEqual([]);
  });

  it("shifts course dates (not the class's current ones) — repeating the same N gives the same result", () => {
    const target = t({
      availableFrom: D("2026-09-01"),
      currentFrom: D("2026-12-01"),
      currentUntil: null,
    });
    const once = planShift([target], 30).writes;
    expect(once).toEqual([
      {
        scope: "module",
        id: "m1",
        window: { availableFrom: D("2026-10-01"), availableUntil: null },
      },
    ]);
    expect(planShift([target], 30).writes).toEqual(once);
  });

  it("a lesson with only a due date gets only `due`", () => {
    const w = planShift([t({ scope: "lesson", id: "l1", dueAt: D("2026-09-10") })], 7).writes;
    expect(w).toEqual([{ scope: "lesson", id: "l1", due: D("2026-09-17") }]);
  });

  it("enablesLock when a date lands where the class currently sees none", () => {
    const res = planShift([t({ availableFrom: D("2026-09-01"), currentFrom: null })], 30);
    expect(res.enablesLock).toBe(true);
  });

  it("does not enable a lock when the class already sees a date there", () => {
    const res = planShift(
      [t({ availableFrom: D("2026-09-01"), currentFrom: D("2026-09-01") })],
      30,
    );
    expect(res.enablesLock).toBe(false);
  });
});
