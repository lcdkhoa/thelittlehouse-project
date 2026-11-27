import "server-only";

import { getSeatStatus } from "@/lib/class-seats";
import { prisma } from "@/lib/prisma";
import {
  effectiveTier,
  graceEndsAt,
  renewalPath,
  subscriptionPhase,
  type SubscriptionPhase,
} from "@/lib/subscription-core";

/** A single paid billing period of a plan. */
export interface PaidPeriod {
  interval: "MONTH" | "QUARTER" | "YEAR";
  amount: number;
}

/** Everything the account ticket card needs, in one round trip. */
export interface AccountTicketData {
  role: "student" | "teacher" | "admin";
  billing: boolean;
  planKey: string;
  planName: string;
  phase: SubscriptionPhase;
  tierStartedAt: string | null;
  tierExpiresAt: string | null;
  graceEndsAt: string | null;
  renewUrl: string | null;
  seats: { used: number; limit: number } | null;
  period: PaidPeriod | null;
  hasPassword: boolean;
  memberSince: string | null;
}

const PAID_INTERVALS = ["MONTH", "QUARTER", "YEAR"] as const;

type PaidInterval = (typeof PAID_INTERVALS)[number];

function isPaidInterval(value: unknown): value is PaidInterval {
  return typeof value === "string" && (PAID_INTERVALS as readonly string[]).includes(value);
}

function toIsoString(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function normalizeRole(role: string | null | undefined): AccountTicketData["role"] {
  if (role === "admin") return "admin";
  if (role === "teacher") return "teacher";
  return "student";
}

/**
 * Newest PAID order of `planKey`, or `null` when there is none or its
 * interval is not a recognised billing interval.
 */
export async function lastPaidPeriod(userId: string, planKey: string): Promise<PaidPeriod | null> {
  const order = await prisma.order.findFirst({
    where: { userId, planKey, status: "PAID" },
    orderBy: { createdAt: "desc" },
    select: { interval: true, amount: true },
  });

  if (!order) return null;

  const interval: unknown = order.interval;
  if (!isPaidInterval(interval)) return null;

  return { interval, amount: Number(order.amount) };
}

/** Loads every value the account ticket card renders. */
export async function getAccountTicketData(
  userId: string,
  billing: boolean,
): Promise<AccountTicketData> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      role: true,
      tier: true,
      tierStartedAt: true,
      tierExpiresAt: true,
      createdAt: true,
      isDemo: true,
    },
  });

  if (!user) throw new Error("user not found");

  const now = new Date();
  const role = normalizeRole(user.role);
  const phase = subscriptionPhase(user.tier, user.tierExpiresAt, now);
  const planKey = effectiveTier(user.tier, user.tierExpiresAt, now);
  const isFree = planKey === "free";
  const wantsSeats = role === "teacher" && billing;
  const wantsPeriod = wantsSeats && !isFree;
  const wantsOrder = billing && !isFree;

  const [credentialCount, seatStatus, latestOrderPeriod, plan] = await Promise.all([
    prisma.account.count({ where: { userId, providerId: "credential" } }),
    wantsSeats ? getSeatStatus(userId) : Promise.resolve(null),
    wantsOrder ? lastPaidPeriod(userId, planKey) : Promise.resolve(null),
    prisma.plan.findFirst({ where: { key: planKey }, select: { name: true } }),
  ]);

  const planName = plan?.name ?? planKey;
  const period = wantsPeriod ? latestOrderPeriod : null;
  const graceEnd = !isFree && !user.isDemo ? graceEndsAt(user.tierExpiresAt) : null;
  const renewUrl = wantsOrder ? renewalPath(planKey, latestOrderPeriod?.interval) : null;

  return {
    role,
    billing,
    planKey,
    planName,
    phase,
    tierStartedAt: isFree ? null : toIsoString(user.tierStartedAt),
    tierExpiresAt: isFree ? null : toIsoString(user.tierExpiresAt),
    graceEndsAt: toIsoString(graceEnd),
    renewUrl,
    seats: seatStatus ? { used: seatStatus.accountUsed, limit: seatStatus.accountLimit } : null,
    period,
    hasPassword: credentialCount > 0,
    memberSince: toIsoString(user.createdAt),
  };
}
