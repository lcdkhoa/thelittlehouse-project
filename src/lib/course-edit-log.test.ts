import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

const { mockReportError } = vi.hoisted(() => ({ mockReportError: vi.fn() }));
vi.mock("@/lib/observability", () => ({ reportError: mockReportError }));

import {
  changedFields,
  EDIT_LOG_FIELD_MAX_LEN,
  EDIT_LOG_LABEL_MAX,
  EDIT_LOG_MAX_FIELDS,
  EDIT_LOG_PAGE_SIZE,
  EDIT_LOG_PURGE_BATCH,
  EDIT_LOG_RETENTION_DAYS,
  isReorderOnly,
  listCourseEditLog,
  purgeCourseEditLog,
  recordCourseEdit,
} from "./course-edit-log";

const NOW = new Date("2026-12-08T03:00:00.000Z");

beforeEach(() => {
  resetPrismaMock();
  mockReportError.mockReset();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("recordCourseEdit", () => {
  it("creates a row and bumps course content timestamp", async () => {
    prismaMock.courseEditLog.findFirst.mockResolvedValue(null);

    await recordCourseEdit({
      courseId: "c1",
      actor: { id: "u1" },
      targetType: "COURSE",
      targetId: "c1",
      targetLabel: "Khoá A",
      action: "UPDATE",
      fields: ["title"],
    });

    expect(prismaMock.course.update).toHaveBeenCalledWith({
      where: { id: "c1" },
      data: { contentUpdatedAt: NOW, contentUpdatedById: "u1" },
    });
    expect(prismaMock.lesson.update).not.toHaveBeenCalled();
    expect(prismaMock.courseEditLog.create).toHaveBeenCalledWith({
      data: {
        courseId: "c1",
        actorId: "u1",
        impersonatorId: null,
        targetType: "COURSE",
        targetId: "c1",
        targetLabel: "Khoá A",
        action: "UPDATE",
        fields: ["title"],
        firstAt: NOW,
        lastAt: NOW,
      },
    });
  });

  it("bumps lesson lastEdited only when lessonId given", async () => {
    prismaMock.courseEditLog.findFirst.mockResolvedValue(null);

    await recordCourseEdit({
      courseId: "c1",
      actor: { id: "u1" },
      targetType: "LESSON",
      targetId: "l1",
      targetLabel: "Bài 1",
      action: "UPDATE",
      fields: ["title"],
      lessonId: "l1",
    });

    expect(prismaMock.lesson.update).toHaveBeenCalledWith({
      where: { id: "l1" },
      data: { lastEditedAt: NOW, lastEditedById: "u1" },
    });
  });

  it("coalesces into a row whose lastAt is within 10 minutes", async () => {
    prismaMock.courseEditLog.findFirst.mockResolvedValue({ id: "e1", fields: ["title"] });

    await recordCourseEdit({
      courseId: "c1",
      actor: { id: "u1" },
      targetType: "COURSE",
      targetId: "c1",
      targetLabel: "Khoá A",
      action: "UPDATE",
      fields: ["slug", "title"],
    });

    expect(prismaMock.courseEditLog.findFirst).toHaveBeenCalledWith({
      where: {
        courseId: "c1",
        actorId: "u1",
        impersonatorId: null,
        targetType: "COURSE",
        targetId: "c1",
        action: "UPDATE",
        lastAt: { gte: new Date(NOW.getTime() - 600_000) },
      },
      orderBy: { lastAt: "desc" },
      select: { id: true, fields: true },
    });
    expect(prismaMock.courseEditLog.update).toHaveBeenCalledWith({
      where: { id: "e1" },
      data: {
        lastAt: NOW,
        count: { increment: 1 },
        fields: ["title", "slug"],
      },
    });
    expect(prismaMock.courseEditLog.create).not.toHaveBeenCalled();
  });

  it("different impersonator does not coalesce", async () => {
    prismaMock.courseEditLog.findFirst.mockResolvedValue(null);

    await recordCourseEdit({
      courseId: "c1",
      actor: { id: "u1", impersonatedBy: "adm" },
      targetType: "COURSE",
      targetId: "c1",
      targetLabel: "Khoá A",
      action: "UPDATE",
      fields: ["title"],
    });

    expect(prismaMock.courseEditLog.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ impersonatorId: "adm" }),
      }),
    );
    expect(prismaMock.courseEditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ impersonatorId: "adm" }),
    });
  });

  it("caps fields at 30 names of <=64 chars and label at 200", async () => {
    prismaMock.courseEditLog.findFirst.mockResolvedValue(null);
    const longField = "x".repeat(100);
    const fields = [longField, ...Array.from({ length: 40 }, (_, i) => `f${i}`)];
    const longLabel = "L".repeat(300);

    await recordCourseEdit({
      courseId: "c1",
      actor: { id: "u1" },
      targetType: "COURSE",
      targetId: "c1",
      targetLabel: longLabel,
      action: "UPDATE",
      fields,
    });

    const created = prismaMock.courseEditLog.create.mock.calls[0][0].data;
    expect(created.fields).toHaveLength(EDIT_LOG_MAX_FIELDS);
    expect(created.fields[0]).toHaveLength(EDIT_LOG_FIELD_MAX_LEN);
    expect(created.targetLabel).toHaveLength(EDIT_LOG_LABEL_MAX);

    // Coalesce union also caps at 30.
    prismaMock.courseEditLog.findFirst.mockResolvedValue({
      id: "e1",
      fields: Array.from({ length: 25 }, (_, i) => `old${i}`),
    });
    await recordCourseEdit({
      courseId: "c1",
      actor: { id: "u1" },
      targetType: "COURSE",
      targetId: "c1",
      targetLabel: "Khoá A",
      action: "UPDATE",
      fields: Array.from({ length: 10 }, (_, i) => `new${i}`),
    });
    const updated = prismaMock.courseEditLog.update.mock.calls[0][0].data;
    expect(updated.fields).toHaveLength(EDIT_LOG_MAX_FIELDS);
  });

  it("resolves LocalizedString label to vi", async () => {
    prismaMock.courseEditLog.findFirst.mockResolvedValue(null);

    await recordCourseEdit({
      courseId: "c1",
      actor: { id: "u1" },
      targetType: "MODULE",
      targetId: "m1",
      targetLabel: { en: "Intro", vi: "Mở đầu" },
      action: "CREATE",
    });

    expect(prismaMock.courseEditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ targetLabel: "Mở đầu", fields: [] }),
    });
  });

  it("never throws when the database fails", async () => {
    const dbErr = new Error("connection lost");
    prismaMock.$transaction.mockRejectedValue(dbErr);

    await expect(
      recordCourseEdit({
        courseId: "c1",
        actor: { id: "u1" },
        targetType: "COURSE",
        targetId: "c1",
        targetLabel: "Khoá A",
        action: "UPDATE",
      }),
    ).resolves.toBeUndefined();

    expect(mockReportError).toHaveBeenCalledTimes(1);
    expect(mockReportError).toHaveBeenCalledWith(dbErr, {
      source: "api",
      route: "recordCourseEdit",
    });
  });

  it("resolves lazy targetLabel function and maps null/undefined to empty string", async () => {
    prismaMock.courseEditLog.findFirst.mockResolvedValue(null);

    await recordCourseEdit({
      courseId: "c1",
      actor: { id: "u1" },
      targetType: "LESSON_BODY",
      targetId: "l1",
      targetLabel: async () => ({ en: "Body", vi: "Thân bài" }),
      action: "UPDATE",
      lessonId: "l1",
    });

    expect(prismaMock.courseEditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ targetLabel: "Thân bài" }),
    });

    await recordCourseEdit({
      courseId: "c1",
      actor: { id: "u1" },
      targetType: "LESSON_BODY",
      targetId: "l1",
      targetLabel: async () => null,
      action: "UPDATE",
      lessonId: "l1",
    });

    expect(prismaMock.courseEditLog.create).toHaveBeenLastCalledWith({
      data: expect.objectContaining({ targetLabel: "" }),
    });
  });

  it("never throws when lazy targetLabel rejects", async () => {
    const labelErr = new Error("lookup failed");

    await expect(
      recordCourseEdit({
        courseId: "c1",
        actor: { id: "u1" },
        targetType: "QUIZ",
        targetId: "l1",
        targetLabel: async () => {
          throw labelErr;
        },
        action: "UPDATE",
        lessonId: "l1",
      }),
    ).resolves.toBeUndefined();

    expect(mockReportError).toHaveBeenCalledTimes(1);
    expect(mockReportError).toHaveBeenCalledWith(labelErr, {
      source: "api",
      route: "recordCourseEdit",
    });
  });
});

describe("changedFields", () => {
  it("treats Date and ISO string, matching arrays/objects, and null/undefined as equal", () => {
    expect(
      changedFields(
        { title: "a", tags: ["x"], at: new Date(0) },
        { title: "a", tags: ["x"], at: new Date(0).toISOString() },
      ),
    ).toEqual([]);
    expect(changedFields({ description: null }, { description: undefined })).toEqual([]);
    expect(changedFields({ meta: { a: 1 } }, { meta: { a: 1 } })).toEqual([]);
  });

  it("returns keys whose values differ or are newly added", () => {
    expect(changedFields({ title: "a" }, { title: "b", slug: "s" })).toEqual(["title", "slug"]);
    expect(changedFields({ tags: ["a"] }, { tags: ["b"] })).toEqual(["tags"]);
  });

  it("ignores object key order in JSON columns and nested objects while preserving array order", () => {
    expect(
      changedFields(
        { discussionFields: [{ id: "a", kind: "TEXT", label: "x" }] },
        { discussionFields: [{ id: "a", label: "x", kind: "TEXT" }] },
      ),
    ).toEqual([]);
    expect(
      changedFields(
        { meta: { outer: { b: 2, a: 1 }, at: new Date(0) } },
        { meta: { at: new Date(0).toISOString(), outer: { a: 1, b: 2 } } },
      ),
    ).toEqual([]);
    expect(
      changedFields(
        { discussionFields: [{ id: "a", kind: "TEXT", label: "x" }] },
        { discussionFields: [{ id: "a", label: "y", kind: "TEXT" }] },
      ),
    ).toEqual(["discussionFields"]);
    expect(
      changedFields(
        { discussionFields: [{ id: "a" }, { id: "b" }] },
        { discussionFields: [{ id: "b" }, { id: "a" }] },
      ),
    ).toEqual(["discussionFields"]);
  });
});

describe("isReorderOnly", () => {
  it("returns true only when sortOrder is the sole key", () => {
    expect(isReorderOnly({ sortOrder: 1 })).toBe(true);
    expect(isReorderOnly({ sortOrder: 1, title: "x" })).toBe(false);
    expect(isReorderOnly({})).toBe(false);
  });
});

describe("listCourseEditLog", () => {
  it("queries with pagination, tiebreaker orderBy, and no email in select", async () => {
    const firstAt = new Date("2026-12-08T01:00:00.000Z");
    const lastAt = new Date("2026-12-08T01:05:00.000Z");
    prismaMock.courseEditLog.findMany.mockResolvedValue([
      {
        id: "log1",
        lastAt,
        firstAt,
        count: 2,
        action: "UPDATE",
        targetType: "COURSE",
        targetLabel: "Khoá A",
        fields: ["title"],
        impersonatorId: null,
        actor: { id: "u1", name: "Lan" },
        impersonator: null,
      },
    ] as never);
    prismaMock.courseEditLog.count.mockResolvedValue(25);

    const res = await listCourseEditLog("c1", 2, { viewerIsAdmin: true });

    expect(prismaMock.courseEditLog.findMany).toHaveBeenCalledWith({
      where: { courseId: "c1" },
      orderBy: [{ lastAt: "desc" }, { id: "asc" }],
      take: EDIT_LOG_PAGE_SIZE,
      skip: EDIT_LOG_PAGE_SIZE,
      select: {
        id: true,
        lastAt: true,
        firstAt: true,
        count: true,
        action: true,
        targetType: true,
        targetLabel: true,
        fields: true,
        impersonatorId: true,
        actor: { select: { id: true, name: true } },
        impersonator: { select: { id: true, name: true } },
      },
    });
    expect(prismaMock.courseEditLog.count).toHaveBeenCalledWith({ where: { courseId: "c1" } });
    const selectStr = JSON.stringify(prismaMock.courseEditLog.findMany.mock.calls[0][0].select);
    expect(selectStr).not.toContain("email");
    expect(res).toEqual({
      items: [
        {
          id: "log1",
          at: lastAt.toISOString(),
          firstAt: firstAt.toISOString(),
          count: 2,
          action: "UPDATE",
          targetType: "COURSE",
          targetLabel: "Khoá A",
          fields: ["title"],
          actor: { id: "u1", name: "Lan" },
          impersonated: false,
          impersonator: null,
        },
      ],
      total: 25,
      page: 2,
      pageSize: EDIT_LOG_PAGE_SIZE,
    });
  });

  it("hides impersonator identity for non-admin while keeping impersonated=true", async () => {
    const t = new Date("2026-12-08T01:00:00.000Z");
    prismaMock.courseEditLog.findMany.mockResolvedValue([
      {
        id: "log2",
        lastAt: t,
        firstAt: t,
        count: 1,
        action: "UPDATE",
        targetType: "LESSON",
        targetLabel: "Bài 1",
        fields: ["title"],
        impersonatorId: "adm1",
        actor: { id: "u1", name: "Lan" },
        impersonator: { id: "adm1", name: "Admin A" },
      },
    ] as never);
    prismaMock.courseEditLog.count.mockResolvedValue(1);

    const ownerView = await listCourseEditLog("c1", 1, { viewerIsAdmin: false });
    expect(ownerView.items[0].impersonated).toBe(true);
    expect(ownerView.items[0].impersonator).toBeNull();

    const adminView = await listCourseEditLog("c1", 1, { viewerIsAdmin: true });
    expect(adminView.items[0].impersonated).toBe(true);
    expect(adminView.items[0].impersonator).toEqual({ id: "adm1", name: "Admin A" });
  });
});

describe("purgeCourseEditLog", () => {
  it("deletes logs older than 365 days in batches of 5000", async () => {
    const batch1 = Array.from({ length: EDIT_LOG_PURGE_BATCH }, (_, i) => ({ id: `b1_${i}` }));
    const batch2 = [{ id: "b2_0" }, { id: "b2_1" }, { id: "b2_2" }];
    prismaMock.courseEditLog.findMany
      .mockResolvedValueOnce(batch1 as never)
      .mockResolvedValueOnce(batch2 as never);
    prismaMock.courseEditLog.deleteMany
      .mockResolvedValueOnce({ count: EDIT_LOG_PURGE_BATCH })
      .mockResolvedValueOnce({ count: 3 });

    const deleted = await purgeCourseEditLog(NOW);

    const expectedCutoff = new Date(NOW.getTime() - EDIT_LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000);
    expect(prismaMock.courseEditLog.findMany).toHaveBeenCalledTimes(2);
    expect(prismaMock.courseEditLog.findMany).toHaveBeenNthCalledWith(1, {
      where: { lastAt: { lt: expectedCutoff } },
      select: { id: true },
      take: EDIT_LOG_PURGE_BATCH,
    });
    expect(prismaMock.courseEditLog.deleteMany).toHaveBeenNthCalledWith(1, {
      where: { id: { in: batch1.map((r) => r.id) } },
    });
    expect(prismaMock.courseEditLog.deleteMany).toHaveBeenNthCalledWith(2, {
      where: { id: { in: ["b2_0", "b2_1", "b2_2"] } },
    });
    expect(deleted).toBe(5003);
  });
});
