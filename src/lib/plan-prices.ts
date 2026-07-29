import "server-only";
import type { prisma } from "@/lib/prisma";
import type { planPriceInputSchema } from "@/lib/validation";
import type { z } from "zod";

type PrismaTx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
type PlanPriceInput = z.infer<typeof planPriceInputSchema>;

/**
 * Write the admin console's per-term price edits to PlanPrice (D-284).
 *
 * The term table is the payload's own keys, so adding a purchasable interval to
 * BILLING_INTERVALS needs no change here — an interval the admin left out is
 * simply untouched, which is what keeps PATCH partial per term.
 *
 * `amount: null` DEACTIVATES the term instead of deleting the row: /pricing hides
 * the tab and checkout answers INVALID_PLAN, but the last price stays readable
 * for order history and is restored (not re-typed) if the term is sold again.
 *
 * Must run inside the caller's transaction so a plan and its prices commit
 * together — a plan that briefly exists without its price is a plan /pricing
 * would render as free.
 */
export async function applyPlanPrices(
  tx: PrismaTx,
  planId: string,
  prices: Partial<Record<string, PlanPriceInput>> | undefined,
): Promise<void> {
  if (!prices) return;
  for (const [interval, input] of Object.entries(prices)) {
    if (!input) continue;
    // Badge fields are optional: an absent key must not reset the admin's
    // earlier choice, so they are spread in only when present.
    const badge = {
      ...(input.savingPct !== undefined ? { savingPct: input.savingPct } : {}),
      ...(input.showSaving !== undefined ? { showSaving: input.showSaving } : {}),
    };
    if (input.amount === null) {
      await tx.planPrice.updateMany({
        where: { planId, interval },
        data: { isActive: false, ...badge },
      });
      continue;
    }
    await tx.planPrice.upsert({
      where: { planId_interval: { planId, interval } },
      create: {
        planId,
        interval,
        amount: input.amount,
        savingPct: input.savingPct ?? null,
        showSaving: input.showSaving ?? true,
      },
      update: { amount: input.amount, isActive: true, ...badge },
    });
  }
}
