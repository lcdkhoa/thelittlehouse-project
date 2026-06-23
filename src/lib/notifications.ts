import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

/**
 * Notification service (Phase 8).
 *
 * The inbox is a fan-out-on-read model: USER notifications carry a `userId`;
 * MARKETING / SYSTEM broadcasts are a single row with `audience = ALL` and have
 * NO per-user rows. Read/dismiss state lives in `NotificationReceipt` (one row
 * per user once they interact). Consent (MARKETING) is filtered at read time via
 * `NotificationPreference.marketingOptIn`. See docs/notifications.md / D-43.
 */

export interface InboxItem {
  id: string;
  type: string;
  title: string;
  body: string;
  ctaUrl: string | null;
  icon: string | null;
  data: Prisma.JsonValue;
  publishAt: Date;
  read: boolean;
}

export interface Inbox {
  items: InboxItem[];
  unreadCount: number;
  nextCursor: string | null;
}

/**
 * Visibility predicate for a given user: published, unexpired, and either
 * addressed to them (USER) or an ALL broadcast they're eligible to see. MARKETING
 * broadcasts require opt-in; SYSTEM is always visible.
 */
function visibilityWhere(userId: string, optIn: boolean, now: Date): Prisma.NotificationWhereInput {
  const broadcastTypes = optIn ? ["MARKETING", "SYSTEM"] : ["SYSTEM"];
  return {
    publishAt: { lte: now },
    OR: [
      { audience: "USER", userId },
      { audience: "ALL", type: { in: broadcastTypes as ("MARKETING" | "SYSTEM")[] } },
    ],
    AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }],
  };
}

async function getOptIn(userId: string): Promise<boolean> {
  const pref = await prisma.notificationPreference.findUnique({
    where: { userId },
    select: { marketingOptIn: true },
  });
  return pref?.marketingOptIn ?? false;
}

/** The signed-in user's inbox: visible (non-dismissed) items + unread count. */
export async function getInbox(
  userId: string,
  opts: { cursor?: string; limit: number; unreadOnly?: boolean },
): Promise<Inbox> {
  const now = new Date();
  const optIn = await getOptIn(userId);
  const visible = visibilityWhere(userId, optIn, now);

  // Exclude dismissed. (Receipts are unique per (notification, user), so "no
  // dismissed receipt" == this user hasn't dismissed it.)
  const notDismissed: Prisma.NotificationWhereInput = {
    receipts: { none: { userId, dismissedAt: { not: null } } },
  };
  // Unread == no receipt that is read or dismissed.
  const unread: Prisma.NotificationWhereInput = {
    receipts: { none: { userId, OR: [{ readAt: { not: null } }, { dismissedAt: { not: null } }] } },
  };

  const listWhere: Prisma.NotificationWhereInput = {
    AND: [visible, notDismissed, ...(opts.unreadOnly ? [unread] : [])],
  };

  const rows = await prisma.notification.findMany({
    where: listWhere,
    orderBy: [{ publishAt: "desc" }, { id: "desc" }],
    take: opts.limit + 1,
    ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
    select: {
      id: true,
      type: true,
      title: true,
      body: true,
      ctaUrl: true,
      icon: true,
      data: true,
      publishAt: true,
      receipts: { where: { userId }, select: { readAt: true } },
    },
  });

  const hasMore = rows.length > opts.limit;
  const page = hasMore ? rows.slice(0, opts.limit) : rows;

  const unreadCount = await prisma.notification.count({
    where: { AND: [visible, unread] },
  });

  return {
    items: page.map((r) => ({
      id: r.id,
      type: r.type,
      title: r.title,
      body: r.body,
      ctaUrl: r.ctaUrl,
      icon: r.icon,
      data: r.data,
      publishAt: r.publishAt,
      read: r.receipts.length > 0 && r.receipts[0].readAt != null,
    })),
    unreadCount,
    nextCursor: hasMore ? page[page.length - 1].id : null,
  };
}

/** Mark one notification read (idempotent upsert of the user's receipt). */
export async function markRead(userId: string, notificationId: string): Promise<void> {
  const now = new Date();
  await prisma.notificationReceipt.upsert({
    where: { notificationId_userId: { notificationId, userId } },
    create: { notificationId, userId, readAt: now },
    update: { readAt: now },
  });
}

/** Dismiss one notification (hides it from the inbox). */
export async function dismiss(userId: string, notificationId: string): Promise<void> {
  const now = new Date();
  await prisma.notificationReceipt.upsert({
    where: { notificationId_userId: { notificationId, userId } },
    create: { notificationId, userId, dismissedAt: now, readAt: now },
    update: { dismissedAt: now, readAt: now },
  });
}

/** Mark every currently-unread visible notification as read. */
export async function markAllRead(userId: string): Promise<void> {
  const now = new Date();
  const optIn = await getOptIn(userId);
  const visible = visibilityWhere(userId, optIn, now);
  const unread: Prisma.NotificationWhereInput = {
    receipts: { none: { userId, OR: [{ readAt: { not: null } }, { dismissedAt: { not: null } }] } },
  };
  const ids = await prisma.notification.findMany({
    where: { AND: [visible, unread] },
    select: { id: true },
  });
  if (ids.length === 0) return;
  await prisma.$transaction(
    ids.map(({ id }) =>
      prisma.notificationReceipt.upsert({
        where: { notificationId_userId: { notificationId: id, userId } },
        create: { notificationId: id, userId, readAt: now },
        update: { readAt: now },
      }),
    ),
  );
}

/**
 * Create a transactional notification for a single user. Called server-side by
 * app events (e.g. a course invite). No consent gate — transactional only.
 */
export async function createTransactionalNotification(input: {
  userId: string;
  title: string;
  body: string;
  ctaUrl?: string | null;
  icon?: string | null;
  data?: Prisma.InputJsonValue;
  createdBy?: string | null;
}): Promise<void> {
  await prisma.notification.create({
    data: {
      type: "TRANSACTIONAL",
      audience: "USER",
      userId: input.userId,
      title: input.title,
      body: input.body,
      ctaUrl: input.ctaUrl ?? null,
      icon: input.icon ?? null,
      ...(input.data !== undefined ? { data: input.data } : {}),
      createdBy: input.createdBy ?? null,
    },
  });
}

/** Read the user's consent preference, defaulting to opt-out. */
export async function getPreference(userId: string): Promise<{ marketingOptIn: boolean }> {
  return { marketingOptIn: await getOptIn(userId) };
}

/** Upsert the user's consent preference. */
export async function setPreference(userId: string, marketingOptIn: boolean): Promise<void> {
  await prisma.notificationPreference.upsert({
    where: { userId },
    create: { userId, marketingOptIn },
    update: { marketingOptIn },
  });
}

/**
 * Delete notifications whose `expiresAt` has passed (their receipts cascade via
 * the FK). Keeps the table bounded; run from the cleanup cron. Returns the count.
 */
export async function cleanupExpiredNotifications(now = new Date()): Promise<number> {
  const res = await prisma.notification.deleteMany({
    where: { expiresAt: { not: null, lt: now } },
  });
  return res.count;
}
