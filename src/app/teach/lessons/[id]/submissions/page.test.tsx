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

import LegacySubmissionsRedirect from "./page";
import { prisma } from "@/lib/prisma";

const prismaMock = vi.mocked(prisma);

describe("LegacySubmissionsRedirect (/teach/lessons/[id]/submissions)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("chuyển hướng thẳng sang /teach/grading/[id] giữ nguyên query submission và student", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue({ id: "les-99" } as never);

    await expect(
      LegacySubmissionsRedirect({
        params: Promise.resolve({ id: "les-99" }),
        searchParams: Promise.resolve({ submission: "s-1", student: "u-2" }),
      }),
    ).rejects.toThrow(REDIRECT);

    expect(redirect).toHaveBeenCalledWith("/teach/grading/les-99?submission=s-1&student=u-2");
  });

  it("chuyển hướng sang /teach/grading/[id] khi không có query", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue({ id: "les-99" } as never);

    await expect(
      LegacySubmissionsRedirect({
        params: Promise.resolve({ id: "les-99" }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow(REDIRECT);

    expect(redirect).toHaveBeenCalledWith("/teach/grading/les-99");
  });

  it("trả về notFound khi bài học không tồn tại", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue(null);

    await expect(
      LegacySubmissionsRedirect({
        params: Promise.resolve({ id: "missing" }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow(NOT_FOUND);

    expect(notFound).toHaveBeenCalled();
  });
});
