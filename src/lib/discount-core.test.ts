import { describe, expect, it } from "vitest";
import {
  computeDiscountAmount,
  DiscountLike,
  isDiscountApplicable,
  MIN_ORDER_TOTAL,
  normalizeDiscountCode,
  pickBestDiscount,
} from "./discount-core";

const NOW = new Date("2026-07-06T00:00:00Z");

function discount(over: Partial<DiscountLike> = {}): DiscountLike {
  return {
    type: "PERCENT",
    value: 10,
    maxDiscountAmount: null,
    minOrderAmount: null,
    planKeys: [],
    intervals: [],
    startsAt: null,
    endsAt: null,
    maxRedemptions: null,
    redemptionCount: 0,
    isActive: true,
    ...over,
  };
}

const ctx = { planKey: "premium", interval: "MONTH", amount: 99000, now: NOW };

describe("isDiscountApplicable", () => {
  it("applies when active, in-window, in-scope, above minimum, under cap", () => {
    expect(isDiscountApplicable(discount(), ctx)).toBe(true);
  });

  it("rejects an inactive discount", () => {
    expect(isDiscountApplicable(discount({ isActive: false }), ctx)).toBe(false);
  });

  it("respects the start / end window", () => {
    expect(isDiscountApplicable(discount({ startsAt: new Date("2026-08-01Z") }), ctx)).toBe(false);
    expect(isDiscountApplicable(discount({ endsAt: new Date("2026-06-01Z") }), ctx)).toBe(false);
  });

  it("respects plan and interval scope (empty = all)", () => {
    expect(isDiscountApplicable(discount({ planKeys: ["ultra"] }), ctx)).toBe(false);
    expect(isDiscountApplicable(discount({ planKeys: ["premium"] }), ctx)).toBe(true);
    expect(isDiscountApplicable(discount({ intervals: ["YEAR"] }), ctx)).toBe(false);
    expect(isDiscountApplicable(discount({ intervals: ["MONTH"] }), ctx)).toBe(true);
  });

  it("enforces the minimum order amount", () => {
    expect(isDiscountApplicable(discount({ minOrderAmount: 100000 }), ctx)).toBe(false);
    expect(isDiscountApplicable(discount({ minOrderAmount: 99000 }), ctx)).toBe(true);
  });

  it("rejects when the total redemption cap is exhausted", () => {
    expect(isDiscountApplicable(discount({ maxRedemptions: 5, redemptionCount: 5 }), ctx)).toBe(
      false,
    );
  });
});

describe("computeDiscountAmount", () => {
  it("PERCENT takes a floored percentage", () => {
    expect(computeDiscountAmount(99000, discount({ type: "PERCENT", value: 10 }))).toBe(9900);
  });

  it("PERCENT is capped by maxDiscountAmount", () => {
    expect(
      computeDiscountAmount(
        99000,
        discount({ type: "PERCENT", value: 50, maxDiscountAmount: 20000 }),
      ),
    ).toBe(20000);
  });

  it("FIXED takes its value", () => {
    expect(computeDiscountAmount(99000, discount({ type: "FIXED", value: 30000 }))).toBe(30000);
  });

  it("never drops the total below MIN_ORDER_TOTAL", () => {
    // FIXED bigger than (amount - MIN_ORDER_TOTAL) is clamped.
    const cut = computeDiscountAmount(50000, discount({ type: "FIXED", value: 100000 }));
    expect(cut).toBe(50000 - MIN_ORDER_TOTAL);
  });

  it("clamps to 0 (never negative) at/below the floor", () => {
    expect(computeDiscountAmount(MIN_ORDER_TOTAL, discount({ type: "FIXED", value: 5000 }))).toBe(
      0,
    );
  });
});

describe("pickBestDiscount", () => {
  const withCreated = (over: Partial<DiscountLike>, createdAt: Date) => ({
    ...discount(over),
    createdAt,
  });

  it("returns null when no candidate cuts anything", () => {
    expect(pickBestDiscount(99000, [])).toBeNull();
    expect(
      pickBestDiscount(MIN_ORDER_TOTAL, [withCreated({ type: "FIXED", value: 500 }, NOW)]),
    ).toBeNull();
  });

  it("picks the biggest saving", () => {
    const small = withCreated({ type: "FIXED", value: 10000 }, NOW);
    const big = withCreated({ type: "FIXED", value: 30000 }, NOW);
    const best = pickBestDiscount(99000, [small, big]);
    expect(best?.discount).toBe(big);
    expect(best?.discountAmount).toBe(30000);
  });

  it("breaks ties toward the earliest-created candidate", () => {
    const older = withCreated({ type: "FIXED", value: 10000 }, new Date("2026-01-01Z"));
    const newer = withCreated({ type: "FIXED", value: 10000 }, new Date("2026-06-01Z"));
    const best = pickBestDiscount(99000, [newer, older]);
    expect(best?.discount).toBe(older);
  });
});

describe("normalizeDiscountCode", () => {
  it("trims and upper-cases", () => {
    expect(normalizeDiscountCode("  summer24 ")).toBe("SUMMER24");
  });
});
