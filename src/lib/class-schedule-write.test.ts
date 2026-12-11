import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/entitlements", () => ({ requireFeatureForTier: vi.fn() }));

import { FEATURES } from "@/configs/features";
import { requireFeatureForTier } from "@/lib/entitlements";
import { FeatureError } from "@/lib/entitlements-core";
import { verifyModulePassword } from "@/lib/module-password";
import { getClassScheduleTree, setClassOverride, shiftClassSchedule } from "./class-schedule-write";

const klass = (over: Record<string, unknown> = {}) => ({
  id: "clsA",
  kind: "MANAGED",
  status: "ACTIVE",
  title: "Lớp sáng",
  courseId: "c1",
  course: { owner: { tier: "premium", tierExpiresAt: null } },
  ...over,
});
const F = new Date("2026-09-01T00:00:00.000Z");

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  // clearAllMocks keeps implementations: a test that makes the gate reject must not leak.
  vi.mocked(requireFeatureForTier).mockReset();
  prismaMock.class.findUnique.mockResolvedValue(klass());
  prismaMock.module.findUnique.mockResolvedValue({
    courseId: "c1",
    availableFrom: null,
    availableUntil: null,
  });
  prismaMock.classScheduleOverride.findFirst.mockResolvedValue(null);
});

describe("setClassOverride", () => {
  it("lớp OPEN ⇒ 403; lớp ENDED ⇒ 409; không ghi gì", async () => {
    prismaMock.class.findUnique.mockResolvedValueOnce(klass({ kind: "OPEN" }));
    expect(
      (
        await setClassOverride({
          classId: "clsA",
          scope: "module",
          targetId: "m1",
          actorId: "t1",
          isAdmin: false,
          window: { mode: "none" },
        }).catch((e) => e)
      ).status,
    ).toBe(403);
    prismaMock.class.findUnique.mockResolvedValueOnce(klass({ status: "ENDED" }));
    expect(
      (
        await setClassOverride({
          classId: "clsA",
          scope: "module",
          targetId: "m1",
          actorId: "t1",
          isAdmin: false,
          window: { mode: "none" },
        }).catch((e) => e)
      ).status,
    ).toBe(409);
    expect(prismaMock.classScheduleOverride.create).not.toHaveBeenCalled();
  });

  it("S4: mục thuộc khoá KHÁC ⇒ 404", async () => {
    prismaMock.module.findUnique.mockResolvedValue({
      courseId: "c2",
      availableFrom: null,
      availableUntil: null,
    });
    const err = await setClassOverride({
      classId: "clsA",
      scope: "module",
      targetId: "m9",
      actorId: "t1",
      isAdmin: false,
      window: { mode: "none" },
    }).catch((e) => e);
    expect(err).toMatchObject({ status: 404, message: "SCHEDULE_TARGET_NOT_FOUND" });
  });

  it("đặt hạn nộp cho bài KHÔNG có bài tập ⇒ 400", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue({
      availableFrom: null,
      availableUntil: null,
      module: { courseId: "c1" },
      assignment: null,
    });
    const err = await setClassOverride({
      classId: "clsA",
      scope: "lesson",
      targetId: "l1",
      actorId: "t1",
      isAdmin: false,
      due: { mode: "set", dueAt: F },
    }).catch((e) => e);
    expect(err).toMatchObject({ status: 400, message: "DUE_REQUIRES_ASSIGNMENT" });
  });

  it("đặt ngày mới (lớp đang không có ngày) ⇒ gác module_access_lock trên tier CHỦ KHOÁ rồi tạo hàng", async () => {
    await setClassOverride({
      classId: "clsA",
      scope: "module",
      targetId: "m1",
      actorId: "t1",
      isAdmin: false,
      window: { mode: "set", availableFrom: F, availableUntil: null },
    });
    expect(requireFeatureForTier).toHaveBeenCalledWith("premium", FEATURES.MODULE_ACCESS_LOCK, {
      isAdmin: false,
    });
    expect(prismaMock.classScheduleOverride.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        classId: "clsA",
        moduleId: "m1",
        windowSet: true,
        availableFrom: F,
        availableUntil: null,
      }),
    });
  });

  it("chuyển tiếp isAdmin: true tới requireFeatureForTier khi đặt khoá", async () => {
    prismaMock.class.findUnique.mockResolvedValue(
      klass({ course: { owner: { tier: "free", tierExpiresAt: null } } }),
    );
    await setClassOverride({
      classId: "clsA",
      scope: "module",
      targetId: "m1",
      actorId: "admin1",
      isAdmin: true,
      window: { mode: "set", availableFrom: F, availableUntil: null },
    });
    expect(requireFeatureForTier).toHaveBeenCalledWith("free", FEATURES.MODULE_ACCESS_LOCK, {
      isAdmin: true,
    });
  });

  it("chủ khoá hết gói ⇒ đặt ngày mới bị chặn, KHÔNG ghi", async () => {
    vi.mocked(requireFeatureForTier).mockRejectedValue(
      new FeatureError("module_access_lock", "premium"),
    );
    const err = await setClassOverride({
      classId: "clsA",
      scope: "module",
      targetId: "m1",
      actorId: "t1",
      isAdmin: false,
      window: { mode: "set", availableFrom: F },
    }).catch((e) => e);
    expect(err).toBeInstanceOf(FeatureError);
    expect(prismaMock.classScheduleOverride.create).not.toHaveBeenCalled();
  });

  it("'Bỏ' và 'Theo khoá' KHÔNG bao giờ bị gác gói", async () => {
    vi.mocked(requireFeatureForTier).mockRejectedValue(
      new FeatureError("module_access_lock", "premium"),
    );
    await setClassOverride({
      classId: "clsA",
      scope: "module",
      targetId: "m1",
      actorId: "t1",
      isAdmin: false,
      window: { mode: "none" },
      password: { mode: "none" },
    });
    expect(prismaMock.classScheduleOverride.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        windowSet: true,
        availableFrom: null,
        passwordSet: true,
        passwordHash: null,
      }),
    });
  });

  it("mật khẩu lớp được BĂM, không lưu bản rõ", async () => {
    await setClassOverride({
      classId: "clsA",
      scope: "module",
      targetId: "m1",
      actorId: "t1",
      isAdmin: false,
      password: { mode: "set", password: "lop-sang" },
    });
    const data = prismaMock.classScheduleOverride.create.mock.calls[0][0].data;
    expect(data.passwordHash).not.toBe("lop-sang");
    expect(verifyModulePassword("lop-sang", data.passwordHash)).toBe(true);
  });

  it("mọi nhóm về 'Theo khoá' ⇒ xoá hàng ghi đè", async () => {
    prismaMock.classScheduleOverride.findFirst.mockResolvedValue({
      id: "o1",
      moduleId: "m1",
      sectionId: null,
      lessonId: null,
      windowSet: true,
      availableFrom: null,
      availableUntil: null,
      dueSet: false,
      dueAt: null,
      passwordSet: false,
      passwordHash: null,
    });
    expect(
      await setClassOverride({
        classId: "clsA",
        scope: "module",
        targetId: "m1",
        actorId: "t1",
        isAdmin: false,
        window: { mode: "inherit" },
      }),
    ).toEqual({ removed: true });
    expect(prismaMock.classScheduleOverride.delete).toHaveBeenCalledWith({ where: { id: "o1" } });
  });
});

describe("shiftClassSchedule", () => {
  beforeEach(() => {
    prismaMock.module.findMany.mockResolvedValue([
      {
        id: "m1",
        availableFrom: F,
        availableUntil: null,
        sections: [],
        lessons: [
          { id: "l1", availableFrom: null, availableUntil: null, assignment: { dueAt: F } },
          { id: "l2", availableFrom: null, availableUntil: null, assignment: null },
        ],
      },
    ]);
    prismaMock.classScheduleOverride.findMany.mockResolvedValue([]);
  });

  it("ghi ngày khoá + N cho mọi mục có ngày; bỏ qua mục không ngày", async () => {
    expect(
      await shiftClassSchedule({ classId: "clsA", days: 30, actorId: "t1", isAdmin: false }),
    ).toEqual({
      updated: 2,
    });
    const datas = prismaMock.classScheduleOverride.create.mock.calls.map(
      (c: unknown[]) => (c[0] as { data: Record<string, unknown> }).data,
    );
    expect(datas).toContainEqual(
      expect.objectContaining({
        moduleId: "m1",
        windowSet: true,
        availableFrom: new Date("2026-10-01T00:00:00.000Z"),
      }),
    );
    expect(datas).toContainEqual(
      expect.objectContaining({
        lessonId: "l1",
        dueSet: true,
        dueAt: new Date("2026-10-01T00:00:00.000Z"),
      }),
    );
    expect(datas.some((d) => "passwordSet" in d)).toBe(false);
  });

  it("shiftClassSchedule chuyển tiếp isAdmin tới requireFeatureForTier khi bật khoá", async () => {
    prismaMock.class.findUnique.mockResolvedValue(
      klass({ course: { owner: { tier: "free", tierExpiresAt: null } } }),
    );
    prismaMock.classScheduleOverride.findMany.mockResolvedValue([
      {
        moduleId: "m1",
        sectionId: null,
        lessonId: null,
        windowSet: true,
        availableFrom: null,
        availableUntil: null,
        dueSet: false,
        dueAt: null,
        passwordSet: false,
        passwordHash: null,
      },
    ]);
    await shiftClassSchedule({ classId: "clsA", days: 30, actorId: "admin1", isAdmin: true });
    expect(requireFeatureForTier).toHaveBeenCalledWith("free", FEATURES.MODULE_ACCESS_LOCK, {
      isAdmin: true,
    });
    vi.mocked(requireFeatureForTier).mockClear();
    await shiftClassSchedule({ classId: "clsA", days: 30, actorId: "t1", isAdmin: false });
    expect(requireFeatureForTier).toHaveBeenCalledWith("free", FEATURES.MODULE_ACCESS_LOCK, {
      isAdmin: false,
    });
  });

  it("lớp ENDED ⇒ 409", async () => {
    prismaMock.class.findUnique.mockResolvedValue(klass({ status: "ENDED" }));
    expect(
      (
        await shiftClassSchedule({
          classId: "clsA",
          days: 30,
          actorId: "t1",
          isAdmin: false,
        }).catch((e) => e)
      ).status,
    ).toBe(409);
  });
});

describe("getClassScheduleTree", () => {
  it("không bao giờ trả hash; xếp chương → bài không nhóm → nhóm → bài trong nhóm", async () => {
    prismaMock.module.findMany.mockResolvedValue([
      {
        id: "m1",
        title: "Chương 1",
        availableFrom: null,
        availableUntil: null,
        passwordHash: "h",
        sections: [
          {
            id: "s1",
            title: "Nhóm A",
            availableFrom: null,
            availableUntil: null,
            passwordHash: null,
          },
        ],
        lessons: [
          {
            id: "l2",
            title: "Trong nhóm",
            sectionId: "s1",
            availableFrom: null,
            availableUntil: null,
            passwordHash: null,
            assignment: null,
          },
          {
            id: "l1",
            title: "Không nhóm",
            sectionId: null,
            availableFrom: null,
            availableUntil: null,
            passwordHash: null,
            assignment: { dueAt: F },
          },
        ],
      },
    ]);
    prismaMock.classScheduleOverride.findMany.mockResolvedValue([
      {
        moduleId: "m1",
        sectionId: null,
        lessonId: null,
        windowSet: false,
        availableFrom: null,
        availableUntil: null,
        dueSet: false,
        dueAt: null,
        passwordSet: true,
        passwordHash: "class-hash",
      },
    ]);

    const tree = await getClassScheduleTree("clsA");

    expect(tree.rows.map((r) => r.id)).toEqual(["m1", "l1", "s1", "l2"]);
    expect(JSON.stringify(tree)).not.toContain("class-hash");
    expect(JSON.stringify(tree)).not.toContain('"h"');
    expect(tree.rows[0]).toMatchObject({
      course: { hasPassword: true },
      override: { passwordSet: true, hasPassword: true },
    });
    expect(tree.rows[1]).toMatchObject({ isAssignment: true, depth: 1 });
  });
});
