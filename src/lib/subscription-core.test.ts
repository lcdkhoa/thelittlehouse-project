import { describe, expect, it } from "vitest";
import {
  addDays,
  canonicalDailyRate,
  computeDowngrade,
  computeGrant,
  DAY_MS,
  effectiveTier,
  EXPIRY_REMINDER_STAGES,
  GRACE_DAYS,
  graceEndsAt,
  remainingDays,
  reminderStageFor,
  renewalPath,
  shouldSendReminder,
  subscriptionPhase,
  TERM_DAYS,
  type ExpiryReminderStage,
} from "./subscription-core";

/**
 * Migrated from scripts/test-subscription-core.ts and expanded. Pure Google-Play
 * time-proration math: leftover value converts to bonus days, never refunded.
 */
const NOW = new Date("2026-06-01T00:00:00.000Z");
const MONTHLY = { free: 0, premium: 99000, ultra: 199000 };
const RANKS = { free: 0, premium: 1, ultra: 2 };

describe("constants", () => {
  it("term days and day length", () => {
    expect(TERM_DAYS.MONTH).toBe(30);
    expect(TERM_DAYS.YEAR).toBe(365);
    expect(DAY_MS).toBe(86_400_000);
  });
});

describe("addDays", () => {
  it("adds and subtracts whole days", () => {
    expect(addDays(NOW, 1).getTime()).toBe(NOW.getTime() + DAY_MS);
    expect(addDays(NOW, -2).getTime()).toBe(NOW.getTime() - 2 * DAY_MS);
  });
});

describe("canonicalDailyRate", () => {
  it("is monthly / 30", () => {
    expect(canonicalDailyRate(99000)).toBe(3300);
    expect(canonicalDailyRate(0)).toBe(0);
  });
});

describe("remainingDays", () => {
  it("floors at 0 for null or past expiry", () => {
    expect(remainingDays(null, NOW)).toBe(0);
    expect(remainingDays(new Date("2026-05-01T00:00:00Z"), NOW)).toBe(0);
  });

  it("counts whole days to a future expiry", () => {
    expect(remainingDays(addDays(NOW, 15), NOW)).toBe(15);
    // partial day floors down
    expect(remainingDays(new Date(NOW.getTime() + DAY_MS * 2 + 1000), NOW)).toBe(2);
  });
});

describe("effectiveTier", () => {
  it("keeps a paid tier while unexpired", () => {
    expect(effectiveTier("premium", addDays(NOW, 5), NOW)).toBe("premium");
  });

  it("paid tier past grace reads as free", () => {
    expect(effectiveTier("premium", addDays(NOW, -8), NOW)).toBe("free");
  });

  it("free stays free; null tier defaults to free", () => {
    expect(effectiveTier("free", null, NOW)).toBe("free");
    expect(effectiveTier(null, null, NOW)).toBe("free");
    expect(effectiveTier(undefined, undefined, NOW)).toBe("free");
  });

  it("paid tier with no expiry is treated as perpetual (defensive)", () => {
    expect(effectiveTier("ultra", null, NOW)).toBe("ultra");
  });
});

describe("computeGrant", () => {
  it("first buy from free (MONTH) grants 30 days", () => {
    const r = computeGrant({
      now: NOW,
      currentTier: "free",
      currentExpiresAt: null,
      currentMonthly: null,
      purchasedTier: "premium",
      purchasedMonthly: MONTHLY.premium,
      interval: "MONTH",
      ranks: RANKS,
    });
    expect(r.eventType).toBe("GRANT");
    expect(r.tier).toBe("premium");
    expect(r.expiresAt.getTime()).toBe(addDays(NOW, 30).getTime());
  });

  it("first buy from free (YEAR) grants 365 days", () => {
    const r = computeGrant({
      now: NOW,
      currentTier: "free",
      currentExpiresAt: null,
      currentMonthly: null,
      purchasedTier: "ultra",
      purchasedMonthly: MONTHLY.ultra,
      interval: "YEAR",
      ranks: RANKS,
    });
    expect(r.expiresAt.getTime()).toBe(addDays(NOW, 365).getTime());
  });

  it("renewing the same plan stacks onto the current expiry", () => {
    const exp = addDays(NOW, 15);
    const r = computeGrant({
      now: NOW,
      currentTier: "premium",
      currentExpiresAt: exp,
      currentMonthly: MONTHLY.premium,
      purchasedTier: "premium",
      purchasedMonthly: MONTHLY.premium,
      interval: "MONTH",
      ranks: RANKS,
    });
    expect(r.eventType).toBe("RENEW");
    expect(r.expiresAt.getTime()).toBe(addDays(exp, 30).getTime());
  });

  it("upgrade premium→ultra adds 30 + floored bonus days", () => {
    const r = computeGrant({
      now: NOW,
      currentTier: "premium",
      currentExpiresAt: addDays(NOW, 15),
      currentMonthly: MONTHLY.premium,
      purchasedTier: "ultra",
      purchasedMonthly: MONTHLY.ultra,
      interval: "MONTH",
      ranks: RANKS,
    });
    expect(r.eventType).toBe("UPGRADE");
    // bonus = floor(15 * 99000 / 199000) = floor(7.46) = 7
    expect(r.expiresAt.getTime()).toBe(addDays(NOW, 37).getTime());
  });

  it("upgrade with a zero purchased price yields no bonus days", () => {
    const r = computeGrant({
      now: NOW,
      currentTier: "premium",
      currentExpiresAt: addDays(NOW, 15),
      currentMonthly: MONTHLY.premium,
      purchasedTier: "ultra",
      purchasedMonthly: 0,
      interval: "MONTH",
      ranks: RANKS,
    });
    expect(r.expiresAt.getTime()).toBe(addDays(NOW, 30).getTime());
  });

  it("a current plan past grace is treated as a first buy, not a renew", () => {
    const r = computeGrant({
      now: NOW,
      currentTier: "premium",
      currentExpiresAt: addDays(NOW, -8),
      currentMonthly: MONTHLY.premium,
      purchasedTier: "premium",
      purchasedMonthly: MONTHLY.premium,
      interval: "MONTH",
      ranks: RANKS,
    });
    expect(r.eventType).toBe("GRANT");
    expect(r.expiresAt.getTime()).toBe(addDays(NOW, 30).getTime());
  });

  it("throws on an unknown interval", () => {
    expect(() =>
      computeGrant({
        now: NOW,
        currentTier: "free",
        currentExpiresAt: null,
        currentMonthly: null,
        purchasedTier: "premium",
        purchasedMonthly: MONTHLY.premium,
        interval: "WEEK",
        ranks: RANKS,
      }),
    ).toThrow(/Unknown interval/);
  });
});

describe("computeDowngrade", () => {
  it("cheaper target ⇒ more days from converted leftover value", () => {
    const r = computeDowngrade({
      now: NOW,
      currentExpiresAt: addDays(NOW, 10),
      currentMonthly: MONTHLY.ultra,
      targetMonthly: MONTHLY.premium,
      targetTier: "premium",
    });
    expect(r.tier).toBe("premium");
    // days = floor(10 * 199000 / 99000) = floor(20.1) = 20
    expect(r.expiresAt.getTime()).toBe(addDays(NOW, 20).getTime());
  });

  it("zero target price yields zero days (same-instant expiry)", () => {
    const r = computeDowngrade({
      now: NOW,
      currentExpiresAt: addDays(NOW, 10),
      currentMonthly: MONTHLY.ultra,
      targetMonthly: 0,
      targetTier: "free",
    });
    expect(r.expiresAt.getTime()).toBe(NOW.getTime());
  });
});

describe("computeGrant with a termDays override (admin grant)", () => {
  const ranks = { free: 0, premium: 1, ultra: 2 };
  const now = new Date("2026-07-13T00:00:00Z");

  it("grants termDays instead of the interval's term to a free user", () => {
    const r = computeGrant({
      now,
      currentTier: "free",
      currentExpiresAt: null,
      currentMonthly: null,
      purchasedTier: "ultra",
      purchasedMonthly: 199000,
      interval: "MONTH",
      termDays: 90,
      ranks,
    });
    expect(r.eventType).toBe("GRANT");
    expect(r.tier).toBe("ultra");
    expect(r.expiresAt).toEqual(new Date("2026-10-11T00:00:00Z")); // now + 90d
  });

  it("extends from the existing expiry when granting the same tier (RENEW)", () => {
    const r = computeGrant({
      now,
      currentTier: "premium",
      currentExpiresAt: new Date("2026-08-12T00:00:00Z"), // 30d left
      currentMonthly: 99000,
      purchasedTier: "premium",
      purchasedMonthly: 99000,
      interval: "MONTH",
      termDays: 90,
      ranks,
    });
    expect(r.eventType).toBe("RENEW");
    expect(r.expiresAt).toEqual(new Date("2026-11-10T00:00:00Z")); // old expiry + 90d
  });

  it("converts leftover value to bonus days when granting a higher tier (UPGRADE)", () => {
    const r = computeGrant({
      now,
      currentTier: "premium",
      currentExpiresAt: new Date("2026-08-12T00:00:00Z"), // 30d left
      currentMonthly: 99000,
      purchasedTier: "ultra",
      purchasedMonthly: 199000,
      interval: "MONTH",
      termDays: 90,
      ranks,
    });
    // bonus = floor(30 * 99000 / 199000) = 14 → now + 90 + 14 = 104d
    expect(r.eventType).toBe("UPGRADE");
    expect(r.expiresAt).toEqual(new Date("2026-10-25T00:00:00Z"));
  });

  it("falls back to the interval term when termDays is omitted", () => {
    const r = computeGrant({
      now,
      currentTier: "free",
      currentExpiresAt: null,
      currentMonthly: null,
      purchasedTier: "premium",
      purchasedMonthly: 99000,
      interval: "MONTH",
      ranks,
    });
    expect(r.expiresAt).toEqual(new Date("2026-08-12T00:00:00Z")); // now + 30d
  });
});

const E = new Date("2026-12-01T00:00:00.000Z");
const D = DAY_MS;

describe("subscriptionPhase / effectiveTier — biên ân hạn", () => {
  it("GRACE_DAYS is 7", () => {
    expect(GRACE_DAYS).toBe(7);
  });

  it.each([
    [-1, "active", "premium"], // E − 1ms
    [0, "grace", "premium"], // E
    [7 * D - 1, "grace", "premium"], // E + 7 ngày − 1ms
    [7 * D, "free", "free"], // E + 7 ngày
  ] as const)("offset %d ms ⇒ %s", (offset, phase, eff) => {
    const now = new Date(E.getTime() + offset);
    expect(subscriptionPhase("premium", E, now)).toBe(phase);
    expect(effectiveTier("premium", E, now)).toBe(eff);
  });

  it("free / null tier ⇒ free; tier trả phí + expiresAt null ⇒ active", () => {
    expect(subscriptionPhase("free", E, E)).toBe("free");
    expect(subscriptionPhase(null, E, E)).toBe("free");
    expect(subscriptionPhase(undefined, E, E)).toBe("free");
    expect(subscriptionPhase("ultra", null, E)).toBe("active");
    expect(effectiveTier("ultra", null, E)).toBe("ultra");
  });

  it("graceEndsAt", () => {
    expect(graceEndsAt(E)).toEqual(new Date(E.getTime() + 7 * D));
    expect(graceEndsAt(null)).toBeNull();
    expect(graceEndsAt(undefined)).toBeNull();
  });
});

describe("computeGrant — bảng 3.1", () => {
  const base = {
    currentMonthly: 99000,
    purchasedMonthly: 99000,
    interval: "MONTH",
    ranks: RANKS,
  };

  it("grace + cùng gói ⇒ RENEW từ hạn cũ: 01/12 → 31/12 (trả ngày 04/12)", () => {
    const r = computeGrant({
      ...base,
      now: new Date("2026-12-04T00:00:00Z"),
      currentTier: "premium",
      currentExpiresAt: E,
      purchasedTier: "premium",
    });
    expect(r).toEqual({
      tier: "premium",
      expiresAt: new Date("2026-12-31T00:00:00Z"),
      eventType: "RENEW",
    });
  });

  it("grace + gói cao hơn ⇒ UPGRADE now + 30, không bonus", () => {
    const r = computeGrant({
      ...base,
      now: new Date("2026-12-04T00:00:00Z"),
      currentTier: "premium",
      currentExpiresAt: E,
      purchasedTier: "ultra",
      purchasedMonthly: MONTHLY.ultra,
    });
    expect(r).toEqual({
      tier: "ultra",
      expiresAt: new Date("2027-01-03T00:00:00Z"),
      eventType: "UPGRADE",
    });
  });

  it("grace + gói thấp hơn ⇒ GRANT now + 30", () => {
    const r = computeGrant({
      ...base,
      now: new Date("2026-12-04T00:00:00Z"),
      currentTier: "ultra",
      currentMonthly: MONTHLY.ultra,
      currentExpiresAt: E,
      purchasedTier: "premium",
      purchasedMonthly: MONTHLY.premium,
    });
    expect(r).toEqual({
      tier: "premium",
      expiresAt: new Date("2027-01-03T00:00:00Z"),
      eventType: "GRANT",
    });
  });

  it("hết ân hạn (now = E + 7 ngày), caller vẫn truyền tier trả phí ⇒ GRANT now + 30", () => {
    const now = new Date(E.getTime() + 7 * D);
    const r = computeGrant({
      ...base,
      now,
      currentTier: "premium",
      currentExpiresAt: E,
      purchasedTier: "premium",
    });
    expect(r).toEqual({
      tier: "premium",
      expiresAt: addDays(now, 30),
      eventType: "GRANT",
    });
  });

  it("tier trả phí + currentExpiresAt null ⇒ GRANT now + term (giữ hành vi cũ)", () => {
    const now = new Date("2026-12-04T00:00:00Z");
    const r = computeGrant({
      ...base,
      now,
      currentTier: "premium",
      currentExpiresAt: null,
      purchasedTier: "premium",
    });
    expect(r).toEqual({
      tier: "premium",
      expiresAt: addDays(now, 30),
      eventType: "GRANT",
    });
  });
});

describe("reminderStageFor — cả hai biên", () => {
  it.each([
    [-7 * D - 1, null],
    [-7 * D, "T7"],
    [-3 * D - 1, "T7"],
    [-3 * D, "T3"],
    [-1 * D - 1, "T3"],
    [-1 * D, "T1"],
    [-1, "T1"],
    [0, "GRACE_START"],
    [6 * D - 1, "GRACE_START"],
    [6 * D, "GRACE_LAST"],
    [7 * D - 1, "GRACE_LAST"],
    [7 * D, null],
  ] as const)("now = E %+d ms ⇒ %s", (offset, stage) => {
    expect(reminderStageFor(E, new Date(E.getTime() + offset))).toBe(stage);
  });
});

describe("shouldSendReminder", () => {
  const OTHER = new Date("2026-11-01T00:00:00Z");
  it("EXPIRY_REMINDER_STAGES order is T7 < T3 < T1 < GRACE_START < GRACE_LAST", () => {
    expect(EXPIRY_REMINDER_STAGES).toEqual(["T7", "T3", "T1", "GRACE_START", "GRACE_LAST"]);
  });

  it.each([
    ["T7", { for: null, stage: null }, true],
    ["T3", { for: E, stage: "T7" }, true],
    ["T7", { for: E, stage: "T7" }, false], // cùng mốc ⇒ không trùng
    ["T3", { for: E, stage: "T1" }, false], // không lùi mốc
    ["T7", { for: E, stage: null }, false], // dữ liệu cũ = đã gửi T7
    ["T3", { for: E, stage: null }, true],
    ["T7", { for: OTHER, stage: "GRACE_LAST" }, true], // hạn đổi ⇒ chu kỳ mới
  ] as [ExpiryReminderStage, { for: Date | null; stage: ExpiryReminderStage | null }, boolean][])(
    "%s với %o ⇒ %s",
    (stage, sent, want) => {
      expect(shouldSendReminder(stage, E, sent)).toBe(want);
    },
  );
});

describe("renewalPath", () => {
  it("giữ interval hợp lệ, còn lại về MONTH", () => {
    expect(renewalPath("premium", "YEAR")).toBe("/upgrade?plan=premium&interval=YEAR");
    expect(renewalPath("premium", "QUARTER")).toBe("/upgrade?plan=premium&interval=QUARTER");
    expect(renewalPath("ultra", null)).toBe("/upgrade?plan=ultra&interval=MONTH");
    expect(renewalPath("ultra", undefined)).toBe("/upgrade?plan=ultra&interval=MONTH");
    expect(renewalPath("ultra", "WEEK")).toBe("/upgrade?plan=ultra&interval=MONTH");
    expect(renewalPath("ultra", "toString")).toBe("/upgrade?plan=ultra&interval=MONTH");
  });
});
