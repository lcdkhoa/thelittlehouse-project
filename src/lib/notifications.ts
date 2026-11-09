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
 * addressed to them (USER), an ALL broadcast they're eligible to see, or a
 * COURSE announcement under the S6 scope rules (team / enrolled-legacy / class).
 */
function visibilityWhere(
  userId: string,
  optIn: boolean,
  scope: {
    teamCourseIds: string[];
    enrolledCourseIds: string[];
    activeClassIds: string[];
    formerClassIds: string[];
  },
  now: Date,
): Prisma.NotificationWhereInput {
  const broadcastTypes = optIn ? ["MARKETING", "SYSTEM"] : ["SYSTEM"];
  const or: Prisma.NotificationWhereInput[] = [
    { audience: "USER", userId },
    { audience: "ALL", type: { in: broadcastTypes as ("MARKETING" | "SYSTEM")[] } },
  ];
  if (scope.teamCourseIds.length > 0) {
    or.push({ audience: "COURSE", courseId: { in: scope.teamCourseIds } });
  }
  if (scope.enrolledCourseIds.length > 0) {
    or.push({
      audience: "COURSE",
      courseId: { in: scope.enrolledCourseIds },
      classId: null,
    });
  }
  if (scope.activeClassIds.length > 0) {
    or.push({ audience: "COURSE", classId: { in: scope.activeClassIds } });
  }
  // A learner who left a class keeps its announcement history, but a live-session
  // reminder for that class is no longer theirs (P3-9).
  if (scope.formerClassIds.length > 0) {
    or.push({ audience: "COURSE", classId: { in: scope.formerClassIds }, liveSessionId: null });
  }
  return {
    publishAt: { lte: now },
    OR: or,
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

/**
 * Nguồn hiển thị cho nhánh COURSE của chuông. Trả BA nhóm vì luật khác nhau (S6b):
 *   `teamCourseIds` — khóa mình sở hữu / phụ giảng: thấy MỌI thông báo của khóa.
 *   `enrolledCourseIds` — khóa mình học: chỉ thấy thông báo KHÔNG có classId (cũ).
 *   `activeClassIds` — lớp mình đang ở (leftAt null): thấy mọi thông báo classId đó.
 *   `formerClassIds` — lớp mình đã rời: thấy lịch sử thông báo, KHÔNG thấy nhắc buổi live.
 */
async function getNotificationScope(userId: string): Promise<{
  teamCourseIds: string[];
  enrolledCourseIds: string[];
  activeClassIds: string[];
  formerClassIds: string[];
}> {
  const [enrollments, owned, coTaught, memberships] = await Promise.all([
    prisma.enrollment.findMany({ where: { userId }, select: { courseId: true } }),
    prisma.course.findMany({ where: { ownerId: userId }, select: { id: true } }),
    prisma.courseTeacher.findMany({
      where: { userId, status: "ACCEPTED" },
      select: { courseId: true },
    }),
    prisma.classMembership.findMany({ where: { userId }, select: { classId: true, leftAt: true } }),
  ]);
  // Rejoining a class leaves an old closed row next to an open one: any open row wins.
  const active = new Set(memberships.filter((m) => m.leftAt == null).map((m) => m.classId));
  const former = new Set(memberships.map((m) => m.classId).filter((id) => !active.has(id)));
  return {
    teamCourseIds: [...new Set([...owned.map((c) => c.id), ...coTaught.map((t) => t.courseId)])],
    enrolledCourseIds: [...new Set(enrollments.map((e) => e.courseId))],
    activeClassIds: [...active],
    formerClassIds: [...former],
  };
}

/** The signed-in user's inbox: visible (non-dismissed) items + unread count. */
export async function getInbox(
  userId: string,
  opts: { cursor?: string; limit: number; unreadOnly?: boolean },
): Promise<Inbox> {
  const now = new Date();
  const [optIn, scope] = await Promise.all([getOptIn(userId), getNotificationScope(userId)]);
  const visible = visibilityWhere(userId, optIn, scope, now);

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
  const [optIn, scope] = await Promise.all([getOptIn(userId), getNotificationScope(userId)]);
  const visible = visibilityWhere(userId, optIn, scope, now);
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
export async function createTransactionalNotification(
  input: {
    userId: string;
    title: string;
    body: string;
    ctaUrl?: string | null;
    icon?: string | null;
    data?: Prisma.InputJsonValue;
    createdBy?: string | null;
  },
  client: Pick<Prisma.TransactionClient, "notification"> = prisma,
): Promise<void> {
  await client.notification.create({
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

/**
 * Create a COURSE-audience announcement (Phase 13a). A single row fanned out on
 * read to the course's enrolled learners + owner/co-teachers (see
 * getVisibleCourseIds). Always TRANSACTIONAL (course comms aren't marketing — no
 * consent gate). `publishAt` lets a teacher schedule it. Returns the row id.
 *
 * `classId` is required for teacher-authored class announcements (S6 / Task 13).
 * Pass `null` for course-wide system notices (e.g. owner-transfer) — inbox still
 * shows `classId: null` rows to every enrolled learner.
 */
export async function createCourseAnnouncement(input: {
  courseId: string;
  /** Class-scoped announce; `null` = course-wide (legacy / system). */
  classId: string | null;
  title: string;
  body: string;
  ctaUrl?: string | null;
  icon?: string | null;
  publishAt?: Date | null;
  data?: Prisma.InputJsonValue;
  createdBy?: string | null;
}): Promise<string> {
  const row = await prisma.notification.create({
    data: {
      type: "TRANSACTIONAL",
      audience: "COURSE",
      courseId: input.courseId,
      classId: input.classId,
      title: input.title,
      body: input.body,
      ctaUrl: input.ctaUrl ?? null,
      icon: input.icon ?? null,
      ...(input.publishAt ? { publishAt: input.publishAt } : {}),
      ...(input.data !== undefined ? { data: input.data } : {}),
      createdBy: input.createdBy ?? null,
    },
    select: { id: true },
  });
  return row.id;
}

/** A course's announcement history (COURSE-audience rows), newest first. */
export async function listCourseAnnouncements(
  courseId: string,
  opts: { limit?: number; classId?: string } = {},
): Promise<
  {
    id: string;
    title: string;
    body: string;
    ctaUrl: string | null;
    publishAt: Date;
    createdAt: Date;
    data: Prisma.JsonValue;
    classId: string | null;
  }[]
> {
  const limit = opts.limit ?? 50;
  return prisma.notification.findMany({
    where: {
      audience: "COURSE",
      courseId,
      ...(opts.classId ? { classId: opts.classId } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: {
      id: true,
      title: true,
      body: true,
      ctaUrl: true,
      publishAt: true,
      createdAt: true,
      data: true,
      classId: true,
    },
  });
}

/**
 * Upsert the COURSE reminder tied to a live session (Phase 13c). Looked up by
 * `liveSessionId` column so reschedules update the same row. `classId` scopes the
 * reminder to one class (null = whole course). `publishAt` is when it appears on the
 * bell (startsAt − lead time). No new cron — publishAt gating surfaces it on time.
 */
export async function upsertLiveSessionReminder(input: {
  liveSessionId: string;
  courseId: string;
  classId: string | null;
  title: string;
  body: string;
  ctaUrl?: string | null;
  publishAt: Date;
  createdBy?: string | null;
}): Promise<void> {
  const existing = await prisma.notification.findFirst({
    where: { liveSessionId: input.liveSessionId },
    select: { id: true },
  });
  const data = {
    type: "TRANSACTIONAL" as const,
    audience: "COURSE" as const,
    courseId: input.courseId,
    classId: input.classId,
    liveSessionId: input.liveSessionId,
    title: input.title,
    body: input.body,
    ctaUrl: input.ctaUrl ?? null,
    publishAt: input.publishAt,
    data: { liveSessionId: input.liveSessionId } as Prisma.InputJsonValue,
    createdBy: input.createdBy ?? null,
  };
  if (existing) {
    await prisma.notification.update({ where: { id: existing.id }, data });
  } else {
    await prisma.notification.create({ data });
  }
}

/** Delete the reminder tied to a live session (on session delete). */
export async function deleteLiveSessionReminder(liveSessionId: string): Promise<void> {
  await prisma.notification.deleteMany({ where: { liveSessionId } });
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
