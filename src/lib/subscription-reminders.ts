import "server-only";
import { getBrand } from "@/brands/registry";
import { FEATURES } from "@/configs/features";
import { countSeatsByOwner } from "@/lib/class-seats";
import { sendEmail } from "@/lib/email";
import { subscriptionExpiryEmail } from "@/lib/email/templates";
import { getLimitForTier } from "@/lib/entitlements";
import { reportError } from "@/lib/observability";
import { prisma } from "@/lib/prisma";
import {
  addDays,
  graceCutoff,
  graceEndsAt,
  reminderStageFor,
  renewalPath,
  shouldSendReminder,
} from "@/lib/subscription-core";
import {
  buildExpiryNotification,
  type ExpiryNoticeStage,
  type ExpiryUsage,
} from "@/lib/subscription-reminder-copy";

export const EXPIRY_RECIPIENT_SELECT = {
  id: true,
  tier: true,
  tierExpiresAt: true,
  email: true,
  name: true,
  role: true,
  brandId: true,
  isDemo: true,
  emailVerified: true,
  banned: true,
} as const;

export interface ExpiryRecipient {
  id: string;
  tier: string | null;
  tierExpiresAt: Date | null;
  email: string;
  name: string;
  role: string | null;
  brandId: string | null;
  isDemo: boolean;
  emailVerified: boolean;
  banned?: boolean | null;
}

export interface ExpiryContext {
  renewPath: string;
  usage: ExpiryUsage | null;
}

/** Decide whether a user should receive expiry notifications and emails (never blocks DB downgrade). */
export function shouldNotifyExpiry(
  user: Pick<ExpiryRecipient, "banned" | "role" | "brandId">,
): boolean {
  return !user.banned && user.role !== "admin" && getBrand(user.brandId).flags.billing;
}

/** userId → interval of newest PAID order matching current tier (P2). Single query. */
export async function latestRenewIntervals(
  users: { id: string; tier: string | null }[],
): Promise<Map<string, string>> {
  const pairs = users.filter((u): u is { id: string; tier: string } =>
    Boolean(u.tier && u.tier !== "free"),
  );
  if (pairs.length === 0) return new Map();

  const orders = await prisma.order.findMany({
    where: {
      status: "PAID",
      OR: pairs.map((u) => ({ userId: u.id, planKey: u.tier })),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    distinct: ["userId"],
    select: { userId: true, interval: true },
  });
  return new Map(orders.map((o) => [o.userId, o.interval]));
}

/** At most 4 queries for the whole batch regardless of user count; usage is teachers-only. */
export async function loadExpiryContext(
  users: ExpiryRecipient[],
): Promise<Map<string, ExpiryContext>> {
  if (users.length === 0) return new Map();

  try {
    const teacherIds = [...new Set(users.filter((u) => u.role === "teacher").map((u) => u.id))];
    const hasTeachers = teacherIds.length > 0;

    const [intervals, seatsByOwner, privateCounts, freeSeatLimit] = await Promise.all([
      latestRenewIntervals(users),
      hasTeachers ? countSeatsByOwner(teacherIds) : Promise.resolve(new Map<string, number>()),
      hasTeachers
        ? prisma.course.groupBy({
            by: ["ownerId"],
            where: { visibility: "PRIVATE", ownerId: { in: teacherIds } },
            _count: { _all: true },
          })
        : Promise.resolve([]),
      hasTeachers ? getLimitForTier("free", FEATURES.MAX_ACTIVE_STUDENTS) : Promise.resolve(0),
    ]);

    const privateByOwner = new Map<string, number>();
    for (const row of privateCounts) {
      if (row.ownerId) privateByOwner.set(row.ownerId, row._count._all);
    }

    const out = new Map<string, ExpiryContext>();
    for (const u of users) {
      const planKey = u.tier ?? "free";
      out.set(u.id, {
        renewPath: renewalPath(planKey, intervals.get(u.id)),
        usage:
          u.role === "teacher"
            ? {
                seatsUsed: seatsByOwner.get(u.id) ?? 0,
                freeSeatLimit,
                privateCourses: privateByOwner.get(u.id) ?? 0,
              }
            : null,
      });
    }
    return out;
  } catch (err) {
    reportError(err, { source: "cron", route: "GET /api/cron/subscriptions" });
    return new Map();
  }
}

/** Send transactional expiry email; returns false for demo/unverified/excluded users or send failure (logs user.id only). */
export async function deliverExpiryEmail(
  user: ExpiryRecipient,
  stage: ExpiryNoticeStage,
  ctx: ExpiryContext,
): Promise<boolean> {
  if (user.isDemo || !user.emailVerified || !shouldNotifyExpiry(user) || !user.tierExpiresAt) {
    return false;
  }

  const graceEnd = graceEndsAt(user.tierExpiresAt);
  if (!graceEnd) return false;

  const brand = getBrand(user.brandId);
  const origin = brand.hostnames[0]
    ? `https://${brand.hostnames[0]}`
    : (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const path = stage === "EXPIRED" ? "/account/subscription" : ctx.renewPath;
  const msg = subscriptionExpiryEmail(
    user.email,
    {
      stage,
      tierName: (user.tier ?? "free").toUpperCase(),
      expiresAt: user.tierExpiresAt,
      graceEndsAt: graceEnd,
      usage: ctx.usage,
      name: user.name,
      url: `${origin}${path}`,
    },
    brand,
  );

  try {
    await sendEmail(msg);
    return true;
  } catch (err) {
    reportError(err, { source: "cron", route: "GET /api/cron/subscriptions", userId: user.id });
    return false;
  }
}

/** Send staged in-app + email reminders for paid users in (-7d, +7d] expiry window. */
export async function sendExpiryReminders(
  now: Date,
): Promise<{ reminderCount: number; reminderEmailCount: number }> {
  const candidates = await prisma.user.findMany({
    where: {
      tier: { not: "free" },
      OR: [{ banned: false }, { banned: null }],
      tierExpiresAt: { gte: graceCutoff(now), lte: addDays(now, 7) },
    },
    select: {
      ...EXPIRY_RECIPIENT_SELECT,
      expiryReminderFor: true,
      expiryReminderStage: true,
    },
  });

  const due = candidates.flatMap((u) => {
    if (!u.tierExpiresAt || !shouldNotifyExpiry(u)) return [];
    const stage = reminderStageFor(u.tierExpiresAt, now);
    if (!stage) return [];
    if (u.isDemo && (stage === "GRACE_START" || stage === "GRACE_LAST")) return [];
    if (
      !shouldSendReminder(stage, u.tierExpiresAt, {
        for: u.expiryReminderFor,
        stage: u.expiryReminderStage,
      })
    ) {
      return [];
    }
    return [{ user: u, stage }];
  });

  if (due.length === 0) return { reminderCount: 0, reminderEmailCount: 0 };

  const ctxMap = await loadExpiryContext(due.map((d) => d.user));
  let reminderCount = 0;
  let reminderEmailCount = 0;

  for (const { user: u, stage } of due) {
    const expiresAt = u.tierExpiresAt!;
    const graceEnd = graceEndsAt(expiresAt)!;
    const ctx = ctxMap.get(u.id) ?? {
      renewPath: renewalPath(u.tier ?? "free", null),
      usage: null,
    };
    const note = buildExpiryNotification({
      stage,
      tierName: (u.tier ?? "free").toUpperCase(),
      expiresAt,
      graceEndsAt: graceEnd,
      usage: ctx.usage,
    });

    try {
      const claimed = await prisma.$transaction(async (tx) => {
        // Compare-and-set before creating the notification so overlapping cron runs or mid-flight renewals never duplicate.
        const { count } = await tx.user.updateMany({
          where: {
            id: u.id,
            tierExpiresAt: expiresAt,
            expiryReminderFor: u.expiryReminderFor,
            expiryReminderStage: u.expiryReminderStage,
          },
          data: {
            expiryReminderFor: expiresAt,
            expiryReminderStage: stage,
          },
        });
        if (count === 0) return false;
        await tx.notification.create({
          data: {
            type: "TRANSACTIONAL",
            audience: "USER",
            userId: u.id,
            title: note.title,
            body: note.body,
            ctaUrl: ctx.renewPath,
          },
        });
        return true;
      });
      if (!claimed) continue;

      reminderCount++;
      if (await deliverExpiryEmail(u, stage, ctx)) {
        reminderEmailCount++;
      }
    } catch (err) {
      reportError(err, { source: "cron", route: "GET /api/cron/subscriptions", userId: u.id });
    }
  }

  return { reminderCount, reminderEmailCount };
}
