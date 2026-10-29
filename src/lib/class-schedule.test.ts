import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import {
  loadClassOverrides,
  loadViewerOverrides,
  loadViewerTargetOverride,
} from "./class-schedule";

const ov = {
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
};

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("loadViewerOverrides", () => {
  it("HỌC SINH: đọc ghi đè của lớp MANAGED em đang ghi danh trong đúng khoá", async () => {
    prismaMock.classScheduleOverride.findMany.mockResolvedValue([ov]);
    const map = await loadViewerOverrides("u1", "c1", { isStaff: false });
    expect(map.get("m1")?.windowSet).toBe(true);
    expect(prismaMock.classScheduleOverride.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          class: { courseId: "c1", kind: "MANAGED", enrollments: { some: { userId: "u1" } } },
        },
      }),
    );
  });

  it.each([
    ["NHÂN SỰ (owner / co-teacher / admin)", "t1", true],
    ["KHÁCH (không đăng nhập)", null, false],
  ])("%s ⇒ lịch khoá, không truy vấn", async (_l, userId, isStaff) => {
    const map = await loadViewerOverrides(userId, "c1", { isStaff });
    expect(map.size).toBe(0);
    expect(prismaMock.classScheduleOverride.findMany).not.toHaveBeenCalled();
  });
});

describe("loadClassOverrides", () => {
  it("đọc mọi ghi đè của một lớp", async () => {
    prismaMock.classScheduleOverride.findMany.mockResolvedValue([ov]);
    expect((await loadClassOverrides("clsA")).has("m1")).toBe(true);
    expect(prismaMock.classScheduleOverride.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { classId: "clsA" } }),
    );
  });
});

describe("loadViewerTargetOverride", () => {
  it.each([
    ["module", { moduleId: "t1" }],
    ["section", { sectionId: "t1" }],
    ["lesson", { lessonId: "t1" }],
  ] as const)("%s ⇒ lọc đúng cột đích + lớp của người xem", async (scope, column) => {
    prismaMock.classScheduleOverride.findFirst.mockResolvedValue(null);
    await loadViewerTargetOverride("u1", scope, "t1");
    expect(prismaMock.classScheduleOverride.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { ...column, class: { kind: "MANAGED", enrollments: { some: { userId: "u1" } } } },
      }),
    );
  });
});
