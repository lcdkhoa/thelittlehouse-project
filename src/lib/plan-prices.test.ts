import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyPlanPrices } from "./plan-prices";

/**
 * Tests for applyPlanPrices — the admin console's per-term price writer (D-284).
 * The transaction client is a stub: what matters is the SHAPE of the write, since
 * the two arms mean different things to /pricing and to checkout (an empty amount
 * stops selling the term without losing the last price).
 */

function makeTx() {
  return {
    planPrice: {
      upsert: vi.fn().mockResolvedValue({}),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
  };
}

type Tx = ReturnType<typeof makeTx>;
const call = (tx: Tx, prices: unknown) =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  applyPlanPrices(tx as any, "plan-1", prices as any);

let tx: Tx;
beforeEach(() => {
  tx = makeTx();
});

describe("applyPlanPrices", () => {
  it("writes nothing when the payload carries no prices at all", async () => {
    await call(tx, undefined);
    expect(tx.planPrice.upsert).not.toHaveBeenCalled();
    expect(tx.planPrice.updateMany).not.toHaveBeenCalled();
  });

  it("leaves a term untouched when its entry is absent — PATCH stays partial per term", async () => {
    await call(tx, { MONTH: { amount: 99000 }, QUARTER: undefined, YEAR: null });
    expect(tx.planPrice.upsert).toHaveBeenCalledTimes(1);
    expect(tx.planPrice.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { planId_interval: { planId: "plan-1", interval: "MONTH" } },
      }),
    );
    expect(tx.planPrice.updateMany).not.toHaveBeenCalled();
  });

  it("upserts a priced term, defaulting the badge to on with no pinned percent", async () => {
    await call(tx, { MONTH: { amount: 99000 } });
    expect(tx.planPrice.upsert).toHaveBeenCalledWith({
      where: { planId_interval: { planId: "plan-1", interval: "MONTH" } },
      create: {
        planId: "plan-1",
        interval: "MONTH",
        amount: 99000,
        savingPct: null,
        showSaving: true,
      },
      update: { amount: 99000, isActive: true },
    });
  });

  it("re-activates a term that was previously stopped, on the update arm", async () => {
    await call(tx, { YEAR: { amount: 950400 } });
    const update = tx.planPrice.upsert.mock.calls[0][0].update;
    // isActive:true is what makes /pricing offer the term again after the admin
    // cleared it once — an upsert that only wrote `amount` would stay hidden.
    expect(update).toMatchObject({ amount: 950400, isActive: true });
  });

  it("deactivates instead of deleting when the admin clears the amount", async () => {
    await call(tx, { QUARTER: { amount: null } });
    expect(tx.planPrice.updateMany).toHaveBeenCalledWith({
      where: { planId: "plan-1", interval: "QUARTER" },
      data: { isActive: false },
    });
    // The row survives: order history still resolves the old price, and the admin
    // gets it back as a suggestion instead of retyping it.
    expect(tx.planPrice.upsert).not.toHaveBeenCalled();
  });

  it("keeps the badge choice when the payload omits the badge fields", async () => {
    await call(tx, { MONTH: { amount: 99000 }, QUARTER: { amount: null } });
    expect(tx.planPrice.upsert.mock.calls[0][0].update).not.toHaveProperty("savingPct");
    expect(tx.planPrice.upsert.mock.calls[0][0].update).not.toHaveProperty("showSaving");
    expect(tx.planPrice.updateMany.mock.calls[0][0].data).not.toHaveProperty("showSaving");
  });

  it("forwards a pinned percent and an explicitly-off badge, including on the clear path", async () => {
    await call(tx, {
      YEAR: { amount: 950400, savingPct: 20, showSaving: true },
      QUARTER: { amount: null, savingPct: null, showSaving: false },
    });
    expect(tx.planPrice.upsert.mock.calls[0][0].update).toMatchObject({
      amount: 950400,
      isActive: true,
      savingPct: 20,
      showSaving: true,
    });
    // savingPct:null means "auto" (derive from the price), not "unchanged" — so it
    // must reach the DB rather than be dropped as a missing key.
    expect(tx.planPrice.updateMany.mock.calls[0][0].data).toEqual({
      isActive: false,
      savingPct: null,
      showSaving: false,
    });
  });

  it("processes every term in one payload, each on its own arm", async () => {
    await call(tx, {
      MONTH: { amount: 109000 },
      QUARTER: { amount: 294300 },
      YEAR: { amount: null },
    });
    expect(tx.planPrice.upsert).toHaveBeenCalledTimes(2);
    expect(tx.planPrice.updateMany).toHaveBeenCalledTimes(1);
    expect(tx.planPrice.upsert.mock.calls.map((c) => c[0].create.interval)).toEqual([
      "MONTH",
      "QUARTER",
    ]);
    expect(tx.planPrice.updateMany.mock.calls[0][0].where.interval).toBe("YEAR");
  });

  it("accepts a zero amount as a real price, not as a cleared term", async () => {
    // 0 is falsy but is a legitimate write (a promotional free term); only an
    // explicit null means "stop selling".
    await call(tx, { MONTH: { amount: 0 } });
    expect(tx.planPrice.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: { amount: 0, isActive: true } }),
    );
    expect(tx.planPrice.updateMany).not.toHaveBeenCalled();
  });
});
