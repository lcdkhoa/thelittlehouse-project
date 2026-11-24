import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadClassOverrides } from "./class-schedule";
import { collectOverrides, type ClassOverrideRow } from "./class-schedule-core";
import type { ResearchSheetContext } from "./classroom-excel-research";
import { prisma } from "./prisma";
import { loadResearchExportContext } from "./research-export-context";

vi.mock("./prisma", () => ({
  prisma: {
    class: { findUnique: vi.fn() },
    course: { findUnique: vi.fn() },
    module: { findMany: vi.fn() },
    lesson: { findMany: vi.fn() },
  },
}));
vi.mock("./class-schedule", () => ({ loadClassOverrides: vi.fn() }));

const BASE: ResearchSheetContext = {
  courseId: "c1",
  classId: "cls1",
  memberIds: ["u1"],
  users: [{ id: "u1", name: "Nguyễn Văn A" }],
  codeByUser: new Map([["u1", "12B2-07"]]),
  k: (key: string) => key,
};

const MODULE_M1 = { id: "m1", title: "Bài 1 – Mệnh đề", sortOrder: 1, availableFrom: null };
const MODULE_M2 = {
  id: "m2",
  title: "7. Hàm số",
  sortOrder: 2,
  availableFrom: new Date("2026-02-01T00:00:00Z"),
};

const SECTION_S1 = {
  id: "s1",
  sortOrder: 1,
  availableFrom: new Date("2026-01-15T00:00:00Z"),
};

// Returned out of order on purpose: the loader must sort them itself.
const LESSONS = [
  {
    id: "l2",
    title: "KIỂM TRA NGẮN VÀ TỰ ĐÁNH GIÁ",
    type: "DISCUSSION",
    optional: true,
    sortOrder: 1,
    availableFrom: null,
    moduleId: "m1",
    module: { title: "Bài 1 – Mệnh đề", sortOrder: 1, availableFrom: null },
    section: SECTION_S1,
    quiz: null,
    assignment: null,
    discussionFields: { fields: [] },
  },
  {
    id: "l1",
    title: "1.1 Mệnh đề là gì",
    type: "QUIZ",
    optional: false,
    sortOrder: 2,
    availableFrom: new Date("2026-01-10T00:00:00Z"),
    moduleId: "m1",
    module: { title: "Bài 1 – Mệnh đề", sortOrder: 1, availableFrom: null },
    section: null,
    quiz: { required: true, maxAttempts: 3, poolSize: 10, _count: { questions: 5 } },
    assignment: {
      id: "a1",
      maxPoints: 10,
      dueAt: new Date("2026-03-01T00:00:00Z"),
      questions: null,
      askRevisionReason: true,
    },
    discussionFields: null,
  },
  {
    id: "l3",
    title: "7.2 Hàm số bậc hai",
    type: "VIDEO",
    optional: false,
    sortOrder: 1,
    availableFrom: null,
    moduleId: "m2",
    module: { title: "7. Hàm số", sortOrder: 2, availableFrom: new Date("2026-02-01T00:00:00Z") },
    section: null,
    quiz: null,
    assignment: null,
    discussionFields: null,
  },
];

function overrideRow(
  target: { moduleId?: string; sectionId?: string; lessonId?: string },
  values: { from?: Date | null; due?: Date | null },
): ClassOverrideRow {
  return {
    moduleId: target.moduleId ?? null,
    sectionId: target.sectionId ?? null,
    lessonId: target.lessonId ?? null,
    windowSet: "from" in values,
    availableFrom: values.from ?? null,
    availableUntil: null,
    dueSet: "due" in values,
    dueAt: values.due ?? null,
    passwordSet: false,
    passwordHash: null,
  };
}

function seed(rows: ClassOverrideRow[] = []) {
  vi.mocked(prisma.class.findUnique).mockResolvedValue({ title: "Lớp Toán 10A" } as never);
  vi.mocked(prisma.course.findUnique).mockResolvedValue({ title: "Toán 10" } as never);
  vi.mocked(prisma.module.findMany).mockResolvedValue([MODULE_M1, MODULE_M2] as never);
  vi.mocked(prisma.lesson.findMany).mockResolvedValue(LESSONS as never);
  vi.mocked(loadClassOverrides).mockResolvedValue(collectOverrides(rows));
}

describe("loadResearchExportContext", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sắp xếp module → section (null trước) → sortOrder", async () => {
    seed();
    const ctx = await loadResearchExportContext(BASE);
    expect(ctx.lessons.map((lesson) => lesson.id)).toEqual(["l1", "l2", "l3"]);
    expect(ctx.classTitle).toBe("Lớp Toán 10A");
    expect(ctx.courseTitle).toBe("Toán 10");
    expect(ctx.memberIds).toEqual(["u1"]);
    expect(ctx.codeByUser.get("u1")).toBe("12B2-07");
  });

  it("unit = unitNumber(module, course, chỉ số module 1-based)", async () => {
    seed();
    const ctx = await loadResearchExportContext(BASE);
    expect(ctx.lessons.map((lesson) => lesson.unit)).toEqual([1, 1, 7]);
    expect(ctx.lessons[0].moduleTitle).toBe("Bài 1 – Mệnh đề");
    expect(ctx.lessons[2].moduleId).toBe("m2");
  });

  it("code/name tách từ tiêu đề bài", async () => {
    seed();
    const ctx = await loadResearchExportContext(BASE);
    expect(ctx.lessons.map((lesson) => [lesson.code, lesson.name])).toEqual([
      ["1.1", "Mệnh đề là gì"],
      ["", "KIỂM TRA NGẮN VÀ TỰ ĐÁNH GIÁ"],
      ["7.2", "Hàm số bậc hai"],
    ]);
  });

  it("availableFrom: lesson > section > module", async () => {
    seed();
    const ctx = await loadResearchExportContext(BASE);
    expect(ctx.lessons[0].availableFrom).toEqual(new Date("2026-01-10T00:00:00Z"));
    expect(ctx.lessons[1].availableFrom).toEqual(new Date("2026-01-15T00:00:00Z"));
    expect(ctx.lessons[2].availableFrom).toEqual(new Date("2026-02-01T00:00:00Z"));
  });

  it("cửa sổ của lớp thắng cửa sổ của khoá", async () => {
    seed([
      overrideRow({ lessonId: "l2" }, { from: new Date("2026-01-20T00:00:00Z") }),
      overrideRow({ moduleId: "m2" }, { from: new Date("2026-01-25T00:00:00Z") }),
    ]);
    const ctx = await loadResearchExportContext(BASE);
    expect(ctx.lessons[1].availableFrom).toEqual(new Date("2026-01-20T00:00:00Z"));
    expect(ctx.lessons[2].availableFrom).toEqual(new Date("2026-01-25T00:00:00Z"));
    // A lesson date still wins over a module override.
    expect(ctx.lessons[0].availableFrom).toEqual(new Date("2026-01-10T00:00:00Z"));
  });

  it("dueAt lấy từ override dueSet của lớp", async () => {
    seed([overrideRow({ lessonId: "l1" }, { due: new Date("2026-03-05T00:00:00Z") })]);
    const ctx = await loadResearchExportContext(BASE);
    expect(ctx.lessons[0].dueAt).toEqual(new Date("2026-03-05T00:00:00Z"));
    expect(ctx.lessons[1].dueAt).toBeNull();
    expect(ctx.lessons[2].dueAt).toBeNull();
  });

  it("dueAt mặc định là hạn nộp của assignment", async () => {
    seed();
    const ctx = await loadResearchExportContext(BASE);
    expect(ctx.lessons[0].dueAt).toEqual(new Date("2026-03-01T00:00:00Z"));
  });

  it("quiz đọc questionCount từ _count; assignment giữ questions", async () => {
    seed();
    const ctx = await loadResearchExportContext(BASE);
    expect(ctx.lessons[0].quiz).toEqual({
      required: true,
      maxAttempts: 3,
      poolSize: 10,
      questionCount: 5,
    });
    expect(ctx.lessons[0].assignment).toEqual({
      id: "a1",
      maxPoints: 10,
      questions: null,
      askRevisionReason: true,
    });
    expect(ctx.lessons[1].quiz).toBeNull();
    expect(ctx.lessons[1].assignment).toBeNull();
    expect(ctx.lessons[1].discussionFields).toEqual({ fields: [] });
  });
});
