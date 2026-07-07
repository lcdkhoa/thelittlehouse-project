import { describe, expect, it } from "vitest";
import { computeModuleLock } from "./module-gating";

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
