/**
 * Pure subscription math — no DB, no I/O, no `server-only` (imported by tsx tests).
 * Google Play "time-proration" model: leftover value is converted to extra days,
 * never refunded. Canonical daily rate = plan MONTH price / 30, so month/year
 * mixing reduces to a ratio of monthly prices. See payment design spec §6.
 */

export const DAY_MS = 86_400_000;
export const TERM_DAYS: Record<string, number> = { MONTH: 30, YEAR: 365 };

export interface GrantInput {
  now: Date;
  currentTier: string;            // effective tier (caller passes free if expired)
  currentExpiresAt: Date | null;
  currentMonthly: number | null;  // MONTH price of current tier; null if free
  purchasedTier: string;
  purchasedMonthly: number;       // MONTH price of purchased plan
  interval: string;               // "MONTH" | "YEAR"
  ranks: Record<string, number>;  // tier → rank
}
export interface GrantResult {
  tier: string;
  expiresAt: Date;
  eventType: "GRANT" | "RENEW" | "UPGRADE";
}
export interface DowngradeInput {
  now: Date;
  currentExpiresAt: Date | null;
  currentMonthly: number;
  targetMonthly: number;
  targetTier: string;
}
export interface DowngradeResult {
  tier: string;
  expiresAt: Date;
}

export function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * DAY_MS);
}

/** Canonical daily rate (VND/day) = monthly price / 30. */
export function canonicalDailyRate(monthlyAmount: number): number {
  return monthlyAmount / 30;
}

/** Whole days remaining from `now` to `expiresAt`, floored at 0. */
export function remainingDays(expiresAt: Date | null, now: Date): number {
  if (!expiresAt) return 0;
  const ms = expiresAt.getTime() - now.getTime();
  return ms <= 0 ? 0 : Math.floor(ms / DAY_MS);
}

/** A paid tier whose `expiresAt` has passed reads as "free". */
export function effectiveTier(
  tier: string | null | undefined,
  expiresAt: Date | null | undefined,
  now: Date,
): string {
  const t = tier ?? "free";
  if (t === "free") return "free";
  if (!expiresAt) return t; // defensive: perpetual/admin grant
  return expiresAt.getTime() > now.getTime() ? t : "free";
}

function isActive(input: GrantInput): boolean {
  return (
    input.currentTier !== "free" &&
    input.currentExpiresAt != null &&
    input.currentExpiresAt.getTime() > input.now.getTime()
  );
}

/** Compute the (tier, expiresAt) a paid order grants. */
export function computeGrant(input: GrantInput): GrantResult {
  const purchasedDays = TERM_DAYS[input.interval];
  if (!purchasedDays) throw new Error(`Unknown interval: ${input.interval}`);

  if (!isActive(input)) {
    return { tier: input.purchasedTier, expiresAt: addDays(input.now, purchasedDays), eventType: "GRANT" };
  }

  if (input.currentTier === input.purchasedTier) {
    return {
      tier: input.purchasedTier,
      expiresAt: addDays(input.currentExpiresAt as Date, purchasedDays),
      eventType: "RENEW",
    };
  }

  // Upgrade (higher rank — lower rank is blocked at checkout). Convert leftover
  // value to bonus days on the new (pricier) plan: bonus = rem × old/new monthly.
  const rem = remainingDays(input.currentExpiresAt, input.now);
  const newDaily = canonicalDailyRate(input.purchasedMonthly);
  const credit = rem * canonicalDailyRate(input.currentMonthly ?? 0);
  const bonusDays = newDaily > 0 ? Math.floor(credit / newDaily) : 0;
  return {
    tier: input.purchasedTier,
    expiresAt: addDays(input.now, purchasedDays + bonusDays),
    eventType: "UPGRADE",
  };
}

/** Convert leftover value of the current (pricier) plan to days of a cheaper plan. */
export function computeDowngrade(input: DowngradeInput): DowngradeResult {
  const rem = remainingDays(input.currentExpiresAt, input.now);
  const value = rem * canonicalDailyRate(input.currentMonthly);
  const targetDaily = canonicalDailyRate(input.targetMonthly);
  const days = targetDaily > 0 ? Math.floor(value / targetDaily) : 0;
  return { tier: input.targetTier, expiresAt: addDays(input.now, days) };
}
