/**
 * Pure subscription math — no DB, no I/O, no `server-only` (imported by tsx tests).
 * Google Play "time-proration" model: leftover value is converted to extra days,
 * never refunded. Canonical daily rate = plan MONTH price / 30, so month/year
 * mixing reduces to a ratio of monthly prices. See payment design spec §6.
 */

import type { SubscriptionEventType } from "@/lib/status-values";
import { vnDayStart } from "@/utils/format";

export const DAY_MS = 86_400_000;
export const GRACE_DAYS = 7;

export type SubscriptionPhase = "free" | "active" | "grace";
export type ExpiryReminderStage = "T7" | "T3" | "T1" | "GRACE_START" | "GRACE_LAST";

/** Ordered from earliest to latest; array index is stage rank. */
export const EXPIRY_REMINDER_STAGES: readonly ExpiryReminderStage[] = [
  "T7",
  "T3",
  "T1",
  "GRACE_START",
  "GRACE_LAST",
];
/**
 * Purchasable term lengths in days. QUARTER = 90 (3 × the canonical 30-day
 * month) added in D-272. computeGrant reads TERM_DAYS[interval] and throws on
 * an unknown key, so a new purchasable interval MUST be added here as well as
 * to the zod enums in validation.ts — otherwise checkout validates but the IPN
 * that fulfils the order throws.
 */
export const TERM_DAYS: Record<string, number> = { MONTH: 30, QUARTER: 90, YEAR: 365 };

/**
 * Whole months billed up-front per term — the basis for the per-month equivalent
 * and the "save X%" badge on /pricing. Deliberately NOT derived from TERM_DAYS:
 * a YEAR grants 365 days but is priced as 12 canonical 30-day months, so the two
 * tables disagree on purpose. A new purchasable interval needs a row here too.
 */
export const TERM_MONTHS: Record<string, number> = { MONTH: 1, QUARTER: 3, YEAR: 12 };

/**
 * Headline saving of a term vs paying month by month, in whole percent, FLOORED
 * so the badge never overstates the discount. 0 means "nothing to advertise" —
 * a one-month term, a missing/free monthly price, or a term that is not actually
 * cheaper than 12 × monthly (the caller hides the badge rather than showing −0%).
 */
export function autoSavingPct(monthly: number, termAmount: number, interval: string): number {
  const months = TERM_MONTHS[interval] ?? 0;
  if (months <= 1 || monthly <= 0 || termAmount <= 0) return 0;
  const full = monthly * months;
  if (termAmount >= full) return 0;
  return Math.floor(((full - termAmount) / full) * 100);
}

/**
 * The percent actually shown for a term: an admin-pinned `savingPct` wins over
 * the arithmetic, `showSaving: false` silences the badge entirely, and a null
 * `savingPct` falls back to `autoSavingPct`. Returns 0 when no badge should show.
 */
export function resolveSavingPct(
  price: { interval: string; amount: number; savingPct: number | null; showSaving: boolean },
  monthly: number,
): number {
  if (!price.showSaving) return 0;
  if (price.savingPct != null) return Math.min(99, Math.max(0, price.savingPct));
  return autoSavingPct(monthly, price.amount, price.interval);
}

export interface GrantInput {
  now: Date;
  currentTier: string; // effective tier — while in grace, still the paid tier
  currentExpiresAt: Date | null;
  currentMonthly: number | null; // MONTH price of current tier; null if free
  purchasedTier: string;
  purchasedMonthly: number; // MONTH price of purchased plan
  interval: string; // "MONTH" | "YEAR"
  /**
   * Override the purchased term length in days. Used by admin grants, which are
   * priced in whole months (1/3/6/12) rather than the two purchasable intervals.
   * When omitted, the term comes from TERM_DAYS[interval] as before.
   */
  termDays?: number;
  ranks: Record<string, number>; // tier → rank
}
export interface GrantResult {
  tier: string;
  expiresAt: Date;
  eventType: Extract<SubscriptionEventType, "GRANT" | "RENEW" | "UPGRADE">;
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

/** End of the post-expiry grace period (23:59:59.999 VN time on day +GRACE_DAYS); null when no expiry. */
export function graceEndsAt(expiresAt: Date | null | undefined): Date | null {
  return expiresAt ? new Date(vnDayStart(addDays(expiresAt, GRACE_DAYS + 1)).getTime() - 1) : null;
}

/** DB cutoff invariant: `subscriptionPhase(t, e, now) === "free"` iff `e < graceCutoff(now)`. */
export function graceCutoff(now: Date): Date {
  return addDays(vnDayStart(now), -GRACE_DAYS);
}

/** free | active (now < expiresAt) | grace (expiresAt <= now <= graceEndsAt(expiresAt)). */
export function subscriptionPhase(
  tier: string | null | undefined,
  expiresAt: Date | null | undefined,
  now: Date,
): SubscriptionPhase {
  const t = tier ?? "free";
  if (t === "free") return "free";
  if (!expiresAt) return "active"; // defensive: perpetual/admin grant
  const nowMs = now.getTime();
  if (nowMs < expiresAt.getTime()) return "active";
  const graceEnd = graceEndsAt(expiresAt);
  if (graceEnd && nowMs <= graceEnd.getTime()) return "grace";
  return "free";
}

/** A paid tier reads as "free" once its grace period has ended. */
export function effectiveTier(
  tier: string | null | undefined,
  expiresAt: Date | null | undefined,
  now: Date,
): string {
  const t = tier ?? "free";
  return subscriptionPhase(t, expiresAt, now) === "free" ? "free" : t;
}

/** Compute the (tier, expiresAt) a paid order grants. */
export function computeGrant(input: GrantInput): GrantResult {
  const purchasedDays = input.termDays ?? TERM_DAYS[input.interval];
  if (!purchasedDays) throw new Error(`Unknown interval: ${input.interval}`);

  const phase = subscriptionPhase(input.currentTier, input.currentExpiresAt, input.now);
  if (phase === "free" || input.currentExpiresAt == null) {
    return {
      tier: input.purchasedTier,
      expiresAt: addDays(input.now, purchasedDays),
      eventType: "GRANT",
    };
  }

  if (input.currentTier === input.purchasedTier) {
    return {
      tier: input.purchasedTier,
      expiresAt: addDays(input.currentExpiresAt, purchasedDays),
      eventType: "RENEW",
    };
  }

  // Buying a lower-ranked tier while in grace starts fresh from now.
  if (
    phase === "grace" &&
    (input.ranks[input.purchasedTier] ?? 0) < (input.ranks[input.currentTier] ?? 0)
  ) {
    return {
      tier: input.purchasedTier,
      expiresAt: addDays(input.now, purchasedDays),
      eventType: "GRANT",
    };
  }

  // Upgrade (higher rank — lower rank while active is blocked at checkout). Convert leftover
  // value to bonus days on the new (pricier) plan: bonus = rem × old/new monthly.
  // The canonical /30 daily rate cancels in the ratio, so compute it directly on
  // integer VND to avoid IEEE float drift (e.g. 10 → 9.999… → floor → 9 days).
  // In grace, remainingDays is 0 so bonusDays is 0.
  const rem = remainingDays(input.currentExpiresAt, input.now);
  const bonusDays =
    input.purchasedMonthly > 0
      ? Math.floor((rem * (input.currentMonthly ?? 0)) / input.purchasedMonthly)
      : 0;
  return {
    tier: input.purchasedTier,
    expiresAt: addDays(input.now, purchasedDays + bonusDays),
    eventType: "UPGRADE",
  };
}

/** Return the reminder stage for `now` relative to `expiresAt`, or null outside all windows. */
export function reminderStageFor(expiresAt: Date, now: Date): ExpiryReminderStage | null {
  const left = expiresAt.getTime() - now.getTime();
  if (left > 7 * DAY_MS) return null;
  if (left > 3 * DAY_MS) return "T7";
  if (left > 1 * DAY_MS) return "T3";
  if (left > 0) return "T1";
  const graceEnd = graceEndsAt(expiresAt)!;
  const graceLeft = graceEnd.getTime() + 1 - now.getTime();
  if (graceLeft > 1 * DAY_MS) return "GRACE_START";
  if (graceLeft > 0) return "GRACE_LAST";
  return null;
}

/** Return true if `stage` has not yet been sent for this `expiresAt` cycle. */
export function shouldSendReminder(
  stage: ExpiryReminderStage,
  expiresAt: Date,
  sent: { for: Date | null; stage: ExpiryReminderStage | null },
): boolean {
  if (!sent.for || sent.for.getTime() !== expiresAt.getTime()) return true;
  // Legacy rows with expiryReminderFor set and expiryReminderStage=null already sent T7.
  const prevStage = sent.stage ?? "T7";
  return EXPIRY_REMINDER_STAGES.indexOf(stage) > EXPIRY_REMINDER_STAGES.indexOf(prevStage);
}

/** Build "/upgrade?plan=<planKey>&interval=<MONTH|QUARTER|YEAR>"; unknown/null interval defaults to MONTH. */
export function renewalPath(planKey: string, interval: string | null | undefined): string {
  const validInterval = interval && Object.hasOwn(TERM_DAYS, interval) ? interval : "MONTH";
  return `/upgrade?plan=${encodeURIComponent(planKey)}&interval=${validInterval}`;
}

/** Convert leftover value of the current (pricier) plan to days of a cheaper plan. */
export function computeDowngrade(input: DowngradeInput): DowngradeResult {
  // Integer-exact ratio (see computeGrant): the /30 daily rate cancels.
  const rem = remainingDays(input.currentExpiresAt, input.now);
  const days =
    input.targetMonthly > 0 ? Math.floor((rem * input.currentMonthly) / input.targetMonthly) : 0;
  return { tier: input.targetTier, expiresAt: addDays(input.now, days) };
}
