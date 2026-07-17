import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

/**
 * `discounts.ts` wraps the pure `discount-core.ts` math (already 100% covered)
 * with DB access: code lookup, per-user redemption counting, and combining a
 * buyer-typed code with AUTO campaigns. This covers the DB-facing branches:
 * unknown/inactive code, per-user cap exhaustion, AUTO-campaign gathering, and
 * the no-stacking "best of all candidates" pick in resolveCheckoutDiscount.
 */

vi.mock("./prisma", () => ({ prisma: prismaMock }));

import { DomainError } from "@/lib/api-helpers";
import {
  findApplicableAutoDiscounts,
  resolveCheckoutDiscount,
  resolveDiscountCode,
} from "./discounts";

beforeEach(() => {
  resetPrismaMock();
});

function makeDiscount(overrides: Record<string, unknown> = {}) {
  return {
    id: "d1",
    code: "SAVE10",
    kind: "CODE",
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
    maxRedemptionsPerUser: null,
    isActive: true,
    createdAt: new Date("2026-01-01"),
    ...overrides,
  };
}

describe("resolveDiscountCode", () => {
  it("throws INVALID_CODE when the code does not exist", async () => {
    prismaMock.discount.findUnique.mockResolvedValue(null);
    await expect(
      resolveDiscountCode({
        code: "nope",
        userId: "u1",
        planKey: "premium",
        interval: "MONTH",
        amount: 100000,
      }),
    ).rejects.toMatchObject({ message: "INVALID_CODE", status: 400 });
    await expect(
      resolveDiscountCode({
        code: "nope",
        userId: "u1",
        planKey: "premium",
        interval: "MONTH",
        amount: 100000,
      }),
    ).rejects.toBeInstanceOf(DomainError);
  });

  it("throws INVALID_CODE when the row is an AUTO campaign, not a CODE", async () => {
    prismaMock.discount.findUnique.mockResolvedValue(makeDiscount({ kind: "AUTO" }));
    await expect(
      resolveDiscountCode({
        code: "SAVE10",
        userId: "u1",
        planKey: "premium",
        interval: "MONTH",
        amount: 100000,
      }),
    ).rejects.toMatchObject({ message: "INVALID_CODE" });
  });

  it("normalizes the code for lookup (trim + uppercase)", async () => {
    prismaMock.discount.findUnique.mockResolvedValue(makeDiscount());
    await resolveDiscountCode({
      code: " save10 ",
      userId: "u1",
      planKey: "premium",
      interval: "MONTH",
      amount: 100000,
    });
    expect(prismaMock.discount.findUnique).toHaveBeenCalledWith({ where: { code: "SAVE10" } });
  });

  it("throws INVALID_CODE when not applicable (e.g. expired)", async () => {
    prismaMock.discount.findUnique.mockResolvedValue(
      makeDiscount({ endsAt: new Date("2020-01-01") }),
    );
    await expect(
      resolveDiscountCode({
        code: "SAVE10",
        userId: "u1",
        planKey: "premium",
        interval: "MONTH",
        amount: 100000,
      }),
    ).rejects.toMatchObject({ message: "INVALID_CODE" });
  });

  it("throws INVALID_CODE when the per-user cap is exhausted (used >= max)", async () => {
    prismaMock.discount.findUnique.mockResolvedValue(makeDiscount({ maxRedemptionsPerUser: 2 }));
    prismaMock.order.count.mockResolvedValue(2);
    await expect(
      resolveDiscountCode({
        code: "SAVE10",
        userId: "u1",
        planKey: "premium",
        interval: "MONTH",
        amount: 100000,
      }),
    ).rejects.toMatchObject({ message: "INVALID_CODE" });
    expect(prismaMock.order.count).toHaveBeenCalledWith({
      where: { userId: "u1", discountId: "d1", status: { in: ["PENDING", "PAID"] } },
    });
  });

  it("allows a per-user-capped code when usage is still under the cap", async () => {
    prismaMock.discount.findUnique.mockResolvedValue(makeDiscount({ maxRedemptionsPerUser: 2 }));
    prismaMock.order.count.mockResolvedValue(1);
    const resolved = await resolveDiscountCode({
      code: "SAVE10",
      userId: "u1",
      planKey: "premium",
      interval: "MONTH",
      amount: 100000,
    });
    expect(resolved.discountAmount).toBe(10000);
    expect(resolved.finalAmount).toBe(90000);
    expect(resolved.originalAmount).toBe(100000);
  });

  it("throws INVALID_CODE when the computed discount amount is 0 (floor already reached)", async () => {
    prismaMock.discount.findUnique.mockResolvedValue(makeDiscount({ value: 10 }));
    await expect(
      resolveDiscountCode({
        code: "SAVE10",
        userId: "u1",
        planKey: "premium",
        interval: "MONTH",
        amount: 1000,
      }),
    ).rejects.toMatchObject({ message: "INVALID_CODE" });
  });

  it("does not check the per-user cap when maxRedemptionsPerUser is null", async () => {
    prismaMock.discount.findUnique.mockResolvedValue(makeDiscount({ maxRedemptionsPerUser: null }));
    await resolveDiscountCode({
      code: "SAVE10",
      userId: "u1",
      planKey: "premium",
      interval: "MONTH",
      amount: 100000,
    });
    expect(prismaMock.order.count).not.toHaveBeenCalled();
  });
});

describe("findApplicableAutoDiscounts", () => {
  it("only queries kind=AUTO isActive=true campaigns", async () => {
    prismaMock.discount.findMany.mockResolvedValue([]);
    await findApplicableAutoDiscounts({
      userId: "u1",
      planKey: "premium",
      interval: "MONTH",
      amount: 100000,
    });
    expect(prismaMock.discount.findMany).toHaveBeenCalledWith({
      where: { kind: "AUTO", isActive: true },
    });
  });

  it("filters out campaigns that are not applicable to the order context", async () => {
    prismaMock.discount.findMany.mockResolvedValue([
      makeDiscount({ id: "auto1", kind: "AUTO", planKeys: ["ultra"] }), // scope mismatch
      makeDiscount({ id: "auto2", kind: "AUTO" }),
    ]);
    const result = await findApplicableAutoDiscounts({
      userId: "u1",
      planKey: "premium",
      interval: "MONTH",
      amount: 100000,
    });
    expect(result.map((d) => d.id)).toEqual(["auto2"]);
  });

  it("skips the per-user count entirely when userId is omitted (anonymous quote)", async () => {
    prismaMock.discount.findMany.mockResolvedValue([
      makeDiscount({ id: "auto1", kind: "AUTO", maxRedemptionsPerUser: 1 }),
    ]);
    const result = await findApplicableAutoDiscounts({
      userId: null,
      planKey: "premium",
      interval: "MONTH",
      amount: 100000,
    });
    expect(result.map((d) => d.id)).toEqual(["auto1"]);
    expect(prismaMock.order.count).not.toHaveBeenCalled();
  });

  it("excludes a campaign whose per-user cap is already exhausted for this user", async () => {
    prismaMock.discount.findMany.mockResolvedValue([
      makeDiscount({ id: "auto1", kind: "AUTO", maxRedemptionsPerUser: 1 }),
    ]);
    prismaMock.order.count.mockResolvedValue(1);
    const result = await findApplicableAutoDiscounts({
      userId: "u1",
      planKey: "premium",
      interval: "MONTH",
      amount: 100000,
    });
    expect(result).toEqual([]);
  });
});

describe("resolveCheckoutDiscount", () => {
  it("returns null when there is no code and no applicable AUTO campaign", async () => {
    prismaMock.discount.findMany.mockResolvedValue([]);
    const result = await resolveCheckoutDiscount({
      userId: "u1",
      planKey: "premium",
      interval: "MONTH",
      amount: 100000,
    });
    expect(result).toBeNull();
  });

  it("throws INVALID_CODE when a code is supplied without a userId", async () => {
    await expect(
      resolveCheckoutDiscount({
        code: "SAVE10",
        planKey: "premium",
        interval: "MONTH",
        amount: 100000,
      }),
    ).rejects.toMatchObject({ message: "INVALID_CODE" });
  });

  it("picks the buyer-typed code when it is the only candidate", async () => {
    prismaMock.discount.findUnique.mockResolvedValue(makeDiscount({ value: 10 }));
    prismaMock.discount.findMany.mockResolvedValue([]);
    const result = await resolveCheckoutDiscount({
      code: "SAVE10",
      userId: "u1",
      planKey: "premium",
      interval: "MONTH",
      amount: 100000,
    });
    expect(result?.discount.id).toBe("d1");
    expect(result?.discountAmount).toBe(10000);
    expect(result?.finalAmount).toBe(90000);
  });

  it("picks the more favorable of a code and an AUTO campaign (no stacking)", async () => {
    prismaMock.discount.findUnique.mockResolvedValue(
      makeDiscount({ id: "code1", value: 5, createdAt: new Date("2026-02-01") }),
    );
    prismaMock.discount.findMany.mockResolvedValue([
      makeDiscount({
        id: "auto1",
        kind: "AUTO",
        value: 20,
        createdAt: new Date("2026-01-01"),
      }),
    ]);
    prismaMock.order.count.mockResolvedValue(0);
    const result = await resolveCheckoutDiscount({
      code: "SAVE10",
      userId: "u1",
      planKey: "premium",
      interval: "MONTH",
      amount: 100000,
    });
    // AUTO (20%) beats CODE (5%): buyer gets the bigger cut, never both.
    expect(result?.discount.id).toBe("auto1");
    expect(result?.discountAmount).toBe(20000);
  });

  it("propagates INVALID_CODE from a bad code even when an AUTO campaign would apply", async () => {
    prismaMock.discount.findUnique.mockResolvedValue(null);
    await expect(
      resolveCheckoutDiscount({
        code: "BADCODE",
        userId: "u1",
        planKey: "premium",
        interval: "MONTH",
        amount: 100000,
      }),
    ).rejects.toMatchObject({ message: "INVALID_CODE" });
  });
});
