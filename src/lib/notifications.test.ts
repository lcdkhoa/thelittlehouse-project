import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import {
  cleanupExpiredNotifications,
  createCourseAnnouncement,
  createTransactionalNotification,
  deleteLiveSessionReminder,
  dismiss,
  getInbox,
  getPreference,
  listCourseAnnouncements,
  markAllRead,
  markRead,
  setPreference,
  upsertLiveSessionReminder,
} from "./notifications";

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("getInbox", () => {
  it("builds visibility from opt-in + visible course ids, returns mapped items + unread count", async () => {
    prismaMock.notificationPreference.findUnique.mockResolvedValue({ marketingOptIn: true });
    prismaMock.enrollment.findMany.mockResolvedValue([{ courseId: "c1" }]);
    prismaMock.course.findMany.mockResolvedValue([{ id: "c2" }]);
    prismaMock.courseTeacher.findMany.mockResolvedValue([{ courseId: "c1" }]);
    prismaMock.classMembership.findMany.mockResolvedValue([]);
    prismaMock.notification.findMany.mockResolvedValue([
      {
        id: "n1",
        type: "SYSTEM",
        title: "t1",
        body: "b1",
        ctaUrl: null,
        icon: null,
        data: null,
        publishAt: new Date("2026-01-01"),
        receipts: [{ readAt: new Date("2026-01-02") }],
      },
      {
        id: "n2",
        type: "SYSTEM",
        title: "t2",
        body: "b2",
        ctaUrl: null,
        icon: null,
        data: null,
        publishAt: new Date("2026-01-01"),
        receipts: [],
      },
    ]);
    prismaMock.notification.count.mockResolvedValue(1);

    const inbox = await getInbox("u1", { limit: 10 });

    expect(inbox.items).toHaveLength(2);
    expect(inbox.items[0].read).toBe(true);
    expect(inbox.items[1].read).toBe(false);
    expect(inbox.unreadCount).toBe(1);
    expect(inbox.nextCursor).toBeNull();
  });

  it("S6b: team courses see ALL course announcements; enrolled only see classId=null", async () => {
    prismaMock.notificationPreference.findUnique.mockResolvedValue(null);
    prismaMock.enrollment.findMany.mockResolvedValue([{ courseId: "c1" }]);
    prismaMock.course.findMany.mockResolvedValue([{ id: "c1" }]);
    prismaMock.courseTeacher.findMany.mockResolvedValue([{ courseId: "c1" }, { courseId: "c3" }]);
    prismaMock.classMembership.findMany.mockResolvedValue([]);
    prismaMock.notification.findMany.mockResolvedValue([]);
    prismaMock.notification.count.mockResolvedValue(0);

    await getInbox("u1", { limit: 5 });

    const where = prismaMock.notification.findMany.mock.calls[0][0].where;
    const courseClauses = where.AND[0].OR.filter(
      (c: { audience?: string }) => c.audience === "COURSE",
    );
    const team = courseClauses.find((c: { classId?: unknown }) => c.classId === undefined);
    const legacy = courseClauses.find((c: { classId?: unknown }) => c.classId === null);
    expect(team.courseId.in.sort()).toEqual(["c1", "c3"]);
    expect(legacy.courseId.in).toEqual(["c1"]);
  });

  it("HỌC VIÊN chỉ thấy thông báo của lớp mình đang/đã ở", async () => {
    prismaMock.notificationPreference.findUnique.mockResolvedValue(null);
    prismaMock.enrollment.findMany.mockResolvedValue([{ courseId: "c1" }]);
    prismaMock.course.findMany.mockResolvedValue([]);
    prismaMock.courseTeacher.findMany.mockResolvedValue([]);
    prismaMock.classMembership.findMany.mockResolvedValue([{ classId: "cls1" }]);
    prismaMock.notification.findMany.mockResolvedValue([]);
    prismaMock.notification.count.mockResolvedValue(0);

    await getInbox("u1", { limit: 5 });

    const where = prismaMock.notification.findMany.mock.calls[0][0].where;
    const classClause = where.AND[0].OR.find(
      (c: { classId?: { in?: string[] } }) => c.classId && "in" in c.classId,
    );
    expect(classClause.classId.in).toEqual(["cls1"]);
  });

  it("HỌC VIÊN TỰ DO (chỉ ở lớp OPEN) KHÔNG nhận thông báo lớp", async () => {
    prismaMock.notificationPreference.findUnique.mockResolvedValue(null);
    prismaMock.enrollment.findMany.mockResolvedValue([{ courseId: "c1" }]);
    prismaMock.course.findMany.mockResolvedValue([]);
    prismaMock.courseTeacher.findMany.mockResolvedValue([]);
    prismaMock.classMembership.findMany.mockResolvedValue([]);
    prismaMock.notification.findMany.mockResolvedValue([]);
    prismaMock.notification.count.mockResolvedValue(0);

    await getInbox("u1", { limit: 5 });

    const where = prismaMock.notification.findMany.mock.calls[0][0].where;
    const courseClauses = where.AND[0].OR.filter(
      (c: { audience?: string }) => c.audience === "COURSE",
    );
    expect(courseClauses.every((c: { classId?: unknown }) => c.classId === null)).toBe(true);
  });

  it("S6b: CHỦ KHÓA vẫn thấy thông báo lớp dù không phải thành viên", async () => {
    prismaMock.notificationPreference.findUnique.mockResolvedValue(null);
    prismaMock.enrollment.findMany.mockResolvedValue([]);
    prismaMock.course.findMany.mockResolvedValue([{ id: "c1" }]);
    prismaMock.courseTeacher.findMany.mockResolvedValue([]);
    prismaMock.classMembership.findMany.mockResolvedValue([]);
    prismaMock.notification.findMany.mockResolvedValue([]);
    prismaMock.notification.count.mockResolvedValue(0);

    await getInbox("u1", { limit: 5 });

    const where = prismaMock.notification.findMany.mock.calls[0][0].where;
    const team = where.AND[0].OR.find(
      (c: { audience?: string; classId?: unknown }) =>
        c.audience === "COURSE" && c.classId === undefined,
    );
    expect(team.courseId.in).toEqual(["c1"]);
  });

  it("sets nextCursor and trims to limit when hasMore", async () => {
    prismaMock.notificationPreference.findUnique.mockResolvedValue(null);
    prismaMock.enrollment.findMany.mockResolvedValue([]);
    prismaMock.course.findMany.mockResolvedValue([]);
    prismaMock.courseTeacher.findMany.mockResolvedValue([]);
    prismaMock.classMembership.findMany.mockResolvedValue([]);
    const rows = Array.from({ length: 3 }, (_, i) => ({
      id: `n${i}`,
      type: "SYSTEM",
      title: "t",
      body: "b",
      ctaUrl: null,
      icon: null,
      data: null,
      publishAt: new Date(),
      receipts: [],
    }));
    prismaMock.notification.findMany.mockResolvedValue(rows);
    prismaMock.notification.count.mockResolvedValue(0);

    const inbox = await getInbox("u1", { limit: 2 });

    expect(inbox.items).toHaveLength(2);
    expect(inbox.nextCursor).toBe("n1");
  });

  it("adds unread-only clause when unreadOnly is set", async () => {
    prismaMock.notificationPreference.findUnique.mockResolvedValue(null);
    prismaMock.enrollment.findMany.mockResolvedValue([]);
    prismaMock.course.findMany.mockResolvedValue([]);
    prismaMock.courseTeacher.findMany.mockResolvedValue([]);
    prismaMock.classMembership.findMany.mockResolvedValue([]);
    prismaMock.notification.findMany.mockResolvedValue([]);
    prismaMock.notification.count.mockResolvedValue(0);

    await getInbox("u1", { limit: 5, unreadOnly: true });

    const where = prismaMock.notification.findMany.mock.calls[0][0].where;
    expect(where.AND).toHaveLength(3);
  });

  it("passes cursor/skip when a cursor is given", async () => {
    prismaMock.notificationPreference.findUnique.mockResolvedValue(null);
    prismaMock.enrollment.findMany.mockResolvedValue([]);
    prismaMock.course.findMany.mockResolvedValue([]);
    prismaMock.courseTeacher.findMany.mockResolvedValue([]);
    prismaMock.classMembership.findMany.mockResolvedValue([]);
    prismaMock.notification.findMany.mockResolvedValue([]);
    prismaMock.notification.count.mockResolvedValue(0);

    await getInbox("u1", { limit: 5, cursor: "n9" });

    const args = prismaMock.notification.findMany.mock.calls[0][0];
    expect(args.cursor).toEqual({ id: "n9" });
    expect(args.skip).toBe(1);
  });
});

describe("markRead / dismiss / markAllRead", () => {
  it("markRead upserts a receipt with readAt", async () => {
    prismaMock.notificationReceipt.upsert.mockResolvedValue({});
    await markRead("u1", "n1");
    expect(prismaMock.notificationReceipt.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { notificationId_userId: { notificationId: "n1", userId: "u1" } },
      }),
    );
  });

  it("dismiss upserts a receipt with dismissedAt and readAt", async () => {
    prismaMock.notificationReceipt.upsert.mockResolvedValue({});
    await dismiss("u1", "n1");
    const arg = prismaMock.notificationReceipt.upsert.mock.calls[0][0];
    expect(arg.create.dismissedAt).toBeInstanceOf(Date);
    expect(arg.update.dismissedAt).toBeInstanceOf(Date);
  });

  it("markAllRead no-ops when nothing unread", async () => {
    prismaMock.notificationPreference.findUnique.mockResolvedValue(null);
    prismaMock.enrollment.findMany.mockResolvedValue([]);
    prismaMock.course.findMany.mockResolvedValue([]);
    prismaMock.courseTeacher.findMany.mockResolvedValue([]);
    prismaMock.classMembership.findMany.mockResolvedValue([]);
    prismaMock.notification.findMany.mockResolvedValue([]);

    await markAllRead("u1");

    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it("markAllRead upserts a receipt per unread notification in a transaction", async () => {
    prismaMock.notificationPreference.findUnique.mockResolvedValue(null);
    prismaMock.enrollment.findMany.mockResolvedValue([]);
    prismaMock.course.findMany.mockResolvedValue([]);
    prismaMock.courseTeacher.findMany.mockResolvedValue([]);
    prismaMock.classMembership.findMany.mockResolvedValue([]);
    prismaMock.notification.findMany.mockResolvedValue([{ id: "n1" }, { id: "n2" }]);
    prismaMock.notificationReceipt.upsert.mockResolvedValue({});

    await markAllRead("u1");

    expect(prismaMock.$transaction).toHaveBeenCalledOnce();
    expect(prismaMock.notificationReceipt.upsert).toHaveBeenCalledTimes(2);
  });
});

describe("createTransactionalNotification / createCourseAnnouncement", () => {
  it("creates a USER/TRANSACTIONAL row with optional fields defaulted", async () => {
    prismaMock.notification.create.mockResolvedValue({});
    await createTransactionalNotification({ userId: "u1", title: "t", body: "b" });
    const data = prismaMock.notification.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      type: "TRANSACTIONAL",
      audience: "USER",
      userId: "u1",
      ctaUrl: null,
      icon: null,
      createdBy: null,
    });
    expect(data.data).toBeUndefined();
  });

  it("includes data when provided", async () => {
    prismaMock.notification.create.mockResolvedValue({});
    await createTransactionalNotification({
      userId: "u1",
      title: "t",
      body: "b",
      data: { foo: "bar" },
    });
    expect(prismaMock.notification.create.mock.calls[0][0].data.data).toEqual({ foo: "bar" });
  });

  it("creates a COURSE-audience announcement and returns its id", async () => {
    prismaMock.notification.create.mockResolvedValue({ id: "n1" });
    const id = await createCourseAnnouncement({
      courseId: "c1",
      classId: "cls1",
      title: "t",
      body: "b",
    });
    expect(id).toBe("n1");
    expect(prismaMock.notification.create.mock.calls[0][0].data).toMatchObject({
      type: "TRANSACTIONAL",
      audience: "COURSE",
      courseId: "c1",
      classId: "cls1",
    });
  });

  it("includes publishAt when given", async () => {
    prismaMock.notification.create.mockResolvedValue({ id: "n1" });
    const publishAt = new Date("2026-02-01");
    await createCourseAnnouncement({
      courseId: "c1",
      classId: "cls1",
      title: "t",
      body: "b",
      publishAt,
    });
    expect(prismaMock.notification.create.mock.calls[0][0].data.publishAt).toBe(publishAt);
  });
});

describe("listCourseAnnouncements", () => {
  it("queries COURSE rows for the course, newest first, limited", async () => {
    prismaMock.notification.findMany.mockResolvedValue([]);
    await listCourseAnnouncements("c1", { limit: 10 });
    expect(prismaMock.notification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { audience: "COURSE", courseId: "c1" },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
    );
  });

  it("defaults limit to 50", async () => {
    prismaMock.notification.findMany.mockResolvedValue([]);
    await listCourseAnnouncements("c1");
    expect(prismaMock.notification.findMany.mock.calls[0][0].take).toBe(50);
  });

  it("filters by classId when provided", async () => {
    prismaMock.notification.findMany.mockResolvedValue([]);
    await listCourseAnnouncements("c1", { classId: "cls1" });
    expect(prismaMock.notification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { audience: "COURSE", courseId: "c1", classId: "cls1" },
      }),
    );
  });
});

describe("upsertLiveSessionReminder / deleteLiveSessionReminder", () => {
  it("creates a new reminder when none exists for the liveSessionId", async () => {
    prismaMock.notification.findFirst.mockResolvedValue(null);
    prismaMock.notification.create.mockResolvedValue({});
    await upsertLiveSessionReminder({
      liveSessionId: "ls1",
      courseId: "c1",
      title: "t",
      body: "b",
      publishAt: new Date(),
    });
    expect(prismaMock.notification.create).toHaveBeenCalledOnce();
    expect(prismaMock.notification.update).not.toHaveBeenCalled();
  });

  it("updates the existing reminder row when one is found by liveSessionId", async () => {
    prismaMock.notification.findFirst.mockResolvedValue({ id: "n1" });
    prismaMock.notification.update.mockResolvedValue({});
    await upsertLiveSessionReminder({
      liveSessionId: "ls1",
      courseId: "c1",
      title: "t",
      body: "b",
      publishAt: new Date(),
    });
    expect(prismaMock.notification.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "n1" } }),
    );
    expect(prismaMock.notification.create).not.toHaveBeenCalled();
  });

  it("deleteLiveSessionReminder removes rows matching courseId + liveSessionId in data", async () => {
    prismaMock.notification.deleteMany.mockResolvedValue({ count: 1 });
    await deleteLiveSessionReminder("c1", "ls1");
    expect(prismaMock.notification.deleteMany).toHaveBeenCalledWith({
      where: {
        audience: "COURSE",
        courseId: "c1",
        data: { path: ["liveSessionId"], equals: "ls1" },
      },
    });
  });
});

describe("getPreference / setPreference", () => {
  it("getPreference defaults to opt-out when no row exists", async () => {
    prismaMock.notificationPreference.findUnique.mockResolvedValue(null);
    expect(await getPreference("u1")).toEqual({ marketingOptIn: false });
  });

  it("getPreference reflects the stored opt-in", async () => {
    prismaMock.notificationPreference.findUnique.mockResolvedValue({ marketingOptIn: true });
    expect(await getPreference("u1")).toEqual({ marketingOptIn: true });
  });

  it("setPreference upserts marketingOptIn", async () => {
    prismaMock.notificationPreference.upsert.mockResolvedValue({});
    await setPreference("u1", true);
    expect(prismaMock.notificationPreference.upsert).toHaveBeenCalledWith({
      where: { userId: "u1" },
      create: { userId: "u1", marketingOptIn: true },
      update: { marketingOptIn: true },
    });
  });
});

describe("cleanupExpiredNotifications", () => {
  it("deletes notifications with a past expiresAt and returns the count", async () => {
    prismaMock.notification.deleteMany.mockResolvedValue({ count: 3 });
    const now = new Date("2026-07-15");
    const count = await cleanupExpiredNotifications(now);
    expect(count).toBe(3);
    expect(prismaMock.notification.deleteMany).toHaveBeenCalledWith({
      where: { expiresAt: { not: null, lt: now } },
    });
  });
});
