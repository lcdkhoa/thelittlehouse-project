import { beforeEach, describe, expect, it, vi } from "vitest";
import { notFound, redirect } from "next/navigation";

const NOT_FOUND = new Error("NEXT_NOT_FOUND");
const REDIRECT = new Error("NEXT_REDIRECT");

vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw NOT_FOUND;
  }),
  redirect: vi.fn(() => {
    throw REDIRECT;
  }),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    lesson: { findUnique: vi.fn() },
  },
}));

import ClassroomLessonSubmissionsPage from "./page";
import { prisma } from "@/lib/prisma";

const prismaMock = vi.mocked(prisma);

describe("ClassroomLessonSubmissionsPage (redirect to /teach/grading/[lessonId])", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("chuyển hướng sang /teach/grading/[lessonId] giữ nguyên query submission và student", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue({
      id: "l1",
      module: { courseId: "c1" },
    } as never);

    await expect(
      ClassroomLessonSubmissionsPage({
        params: Promise.resolve({ courseId: "c1", lessonId: "l1" }),
        searchParams: Promise.resolve({ submission: "sub-123", student: "u-456" }),
      }),
    ).rejects.toThrow(REDIRECT);

    expect(redirect).toHaveBeenCalledWith("/teach/grading/l1?submission=sub-123&student=u-456");
  });

  it("chuyển hướng sang /teach/grading/[lessonId] khi không có query", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue({
      id: "l1",
      module: { courseId: "c1" },
    } as never);

    await expect(
      ClassroomLessonSubmissionsPage({
        params: Promise.resolve({ courseId: "c1", lessonId: "l1" }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow(REDIRECT);

    expect(redirect).toHaveBeenCalledWith("/teach/grading/l1");
  });

  it("trả về notFound khi bài học không tồn tại", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue(null);

    await expect(
      ClassroomLessonSubmissionsPage({
        params: Promise.resolve({ courseId: "c1", lessonId: "missing" }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow(NOT_FOUND);

    expect(notFound).toHaveBeenCalled();
  });

  it("trả về notFound khi courseId không khớp với courseId của bài học", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue({
      id: "l1",
      module: { courseId: "c-other" },
    } as never);

    await expect(
      ClassroomLessonSubmissionsPage({
        params: Promise.resolve({ courseId: "c1", lessonId: "l1" }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow(NOT_FOUND);

    expect(notFound).toHaveBeenCalled();
  });
});
