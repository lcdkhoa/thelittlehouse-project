import { describe, expect, it } from "vitest";
import { collectOverrides, NO_OVERRIDES } from "./class-schedule-core";
import {
  computeAccessLock,
  computeModuleLock,
  lessonLockTiers,
  OPEN_ACCESS_LOCK,
} from "./module-gating";

// `module-gating.ts` imports "server-only"; the vitest config aliases that to an
// empty stub so this pure engine can be tested directly. This is the highest-
// value kind of unit test: server-enforced access logic, exhaustively branched.

const base = {
  passwordHash: null,
  availableFrom: null,
  availableUntil: null,
  isUnlocked: false,
  isOwnerOrAdmin: false,
};

describe("computeModuleLock", () => {
  it("is unlocked when there is no password and no schedule", () => {
    const lock = computeModuleLock(base);
    expect(lock.locked).toBe(false);
    expect(lock.reasons).toEqual([]);
    expect(lock.hasPassword).toBe(false);
  });

  it("owners and admins bypass all gating", () => {
    const lock = computeModuleLock({
      ...base,
      passwordHash: "hash",
      availableFrom: new Date("2999-01-01"),
      isOwnerOrAdmin: true,
    });
    expect(lock.locked).toBe(false);
    expect(lock.reasons).toEqual([]);
    // metadata still reflects the real config for owner-side preview
    expect(lock.hasPassword).toBe(true);
  });

  it("locks with schedule_before when now precedes availableFrom", () => {
    const lock = computeModuleLock({
      ...base,
      availableFrom: new Date("2026-01-10T00:00:00Z"),
      now: new Date("2026-01-01T00:00:00Z"),
    });
    expect(lock.locked).toBe(true);
    expect(lock.reasons).toContain("schedule_before");
  });

  it("locks with schedule_after when now is past availableUntil", () => {
    const lock = computeModuleLock({
      ...base,
      availableUntil: new Date("2026-01-01T00:00:00Z"),
      now: new Date("2026-01-10T00:00:00Z"),
    });
    expect(lock.locked).toBe(true);
    expect(lock.reasons).toContain("schedule_after");
  });

  it("locks on password until the viewer has unlocked it", () => {
    const locked = computeModuleLock({ ...base, passwordHash: "hash", isUnlocked: false });
    expect(locked.locked).toBe(true);
    expect(locked.reasons).toContain("password");

    const unlocked = computeModuleLock({ ...base, passwordHash: "hash", isUnlocked: true });
    expect(unlocked.locked).toBe(false);
    expect(unlocked.reasons).not.toContain("password");
  });

  it("accumulates multiple lock reasons", () => {
    const lock = computeModuleLock({
      ...base,
      passwordHash: "hash",
      availableFrom: new Date("2999-01-01T00:00:00Z"),
      now: new Date("2026-01-01T00:00:00Z"),
    });
    expect(lock.reasons).toEqual(expect.arrayContaining(["schedule_before", "password"]));
    expect(lock.locked).toBe(true);
  });

  it("is open inside the scheduled window with no password", () => {
    const lock = computeModuleLock({
      ...base,
      availableFrom: new Date("2026-01-01T00:00:00Z"),
      availableUntil: new Date("2026-12-31T00:00:00Z"),
      now: new Date("2026-06-01T00:00:00Z"),
    });
    expect(lock.locked).toBe(false);
    expect(lock.reasons).toEqual([]);
  });
});

describe("computeAccessLock (D-410)", () => {
  const NOW = new Date("2026-10-07T00:00:00Z");
  const FUTURE = new Date("2999-01-01T00:00:00Z");
  const PAST = new Date("2000-01-01T00:00:00Z");
  const open = { passwordHash: null, availableFrom: null, availableUntil: null };
  const tiers = (over: { m?: object; s?: object | null; l?: object } = {}) =>
    lessonLockTiers(
      {
        module: { id: "m1", ...open, ...over.m },
        section: over.s === null ? null : { id: "s1", ...open, ...over.s },
        lesson: { id: "l1", ...open, ...over.l },
      },
      NO_OVERRIDES,
    );
  const run = (t: ReturnType<typeof tiers>, unlocked: string[] = [], staff = false) =>
    computeAccessLock({
      tiers: t,
      unlockedIds: new Set(unlocked),
      isOwnerOrAdmin: staff,
      now: NOW,
    });

  it("mở khi cả ba tầng đều mở", () => {
    expect(run(tiers())).toEqual(OPEN_ACCESS_LOCK);
  });

  it("bài không thuộc nhóm chỉ có hai tầng", () => {
    expect(tiers({ s: null }).map((t) => t.scope)).toEqual(["module", "lesson"]);
  });

  it("khoá bằng mật khẩu ở tầng NHÓM thì báo scope section", () => {
    const lock = run(tiers({ s: { passwordHash: "h" } }));
    expect(lock).toMatchObject({
      locked: true,
      scope: "section",
      targetId: "s1",
      reasons: ["password"],
    });
  });

  it("khoá lịch ở tầng BÀI thì báo scope lesson", () => {
    const lock = run(tiers({ l: { availableFrom: FUTURE } }));
    expect(lock).toMatchObject({
      locked: true,
      scope: "lesson",
      targetId: "l1",
      reasons: ["schedule_before"],
    });
  });

  it("tầng chặn là tầng NGOÀI CÙNG (BR-3)", () => {
    const lock = run(
      tiers({
        m: { availableUntil: PAST },
        s: { passwordHash: "h" },
        l: { passwordHash: "h" },
      }),
    );
    expect(lock).toMatchObject({ scope: "module", targetId: "m1", reasons: ["schedule_after"] });
  });

  it("mở chương KHÔNG mở nhóm (BR-4)", () => {
    const lock = run(tiers({ m: { passwordHash: "h" }, s: { passwordHash: "h" } }), ["m1"]);
    expect(lock).toMatchObject({ locked: true, scope: "section" });
  });

  it("mở đủ các tầng có mật khẩu thì bài mở", () => {
    const t = tiers({
      m: { passwordHash: "h" },
      s: { passwordHash: "h" },
      l: { passwordHash: "h" },
    });
    expect(run(t, ["m1", "s1", "l1"]).locked).toBe(false);
  });

  it("unlock của bài khác không mở bài này", () => {
    expect(run(tiers({ l: { passwordHash: "h" } }), ["l2"]).locked).toBe(true);
  });

  it("đã mở mật khẩu vẫn bị khoá lịch của cùng tầng", () => {
    const lock = run(tiers({ l: { passwordHash: "h", availableFrom: FUTURE } }), ["l1"]);
    expect(lock).toMatchObject({ locked: true, reasons: ["schedule_before"] });
  });

  it("nhân sự (owner/co-teacher/admin) bỏ qua mọi tầng", () => {
    const t = tiers({
      m: { passwordHash: "h" },
      s: { availableFrom: FUTURE },
      l: { availableUntil: PAST },
    });
    expect(run(t, [], true).locked).toBe(false);
  });

  it("cột undefined (hàng select thiếu cột) được coi là null", () => {
    const t = lessonLockTiers(
      { module: { id: "m1" }, section: null, lesson: { id: "l1" } },
      NO_OVERRIDES,
    );
    expect(t[1]).toEqual({
      scope: "lesson",
      id: "l1",
      passwordHash: null,
      availableFrom: null,
      availableUntil: null,
    });
  });
});

describe("lessonLockTiers + class overrides (P3-2)", () => {
  it("applies a class override to every tier before the lock is computed", () => {
    const overrides = collectOverrides([
      {
        moduleId: "m1",
        sectionId: null,
        lessonId: null,
        windowSet: true,
        availableFrom: null,
        availableUntil: null,
        dueSet: false,
        dueAt: null,
        passwordSet: true,
        passwordHash: null,
      },
    ]);
    const tiers = lessonLockTiers(
      {
        module: {
          id: "m1",
          passwordHash: "h",
          availableFrom: new Date("2999-01-01"),
          availableUntil: null,
        },
        section: null,
        lesson: { id: "l1" },
      },
      overrides,
    );
    expect(computeAccessLock({ tiers, unlockedIds: new Set(), isOwnerOrAdmin: false }).locked).toBe(
      false,
    );
  });
});
