import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

const { objectExists } = vi.hoisted(() => ({ objectExists: vi.fn() }));
vi.mock("./cloudflare-bucket", () => ({ objectExists }));

import { getCourseReadiness } from "./get-course-readiness";
import type { SafeCourseDetail } from "./get-course";

function lesson(overrides: Partial<Record<string, unknown>> = {}) {
  return { id: "l1", type: "READING", videoUrl: null, ...overrides };
}

function course(lessons: unknown[]): SafeCourseDetail {
  return {
    id: "c1",
    modules: [{ lessons }],
  } as unknown as SafeCourseDetail;
}

beforeEach(() => {
  resetPrismaMock();
  objectExists.mockReset();
});

describe("getCourseReadiness", () => {
  it("marks DISCUSSION lessons always ready", async () => {
    const c = course([lesson({ id: "d1", type: "DISCUSSION" })]);
    const result = await getCourseReadiness(c);
    expect(result).toEqual({ d1: true });
  });

  it("marks VIDEO lessons ready only when videoUrl is set", async () => {
    const c = course([
      lesson({ id: "v1", type: "VIDEO", videoUrl: "http://x" }),
      lesson({ id: "v2", type: "VIDEO", videoUrl: null }),
    ]);
    const result = await getCourseReadiness(c);
    expect(result).toEqual({ v1: true, v2: false });
  });

  it("marks AUDIO lessons ready only when audioUrl is set", async () => {
    const c = course([
      lesson({ id: "a1", type: "AUDIO", audioUrl: "https://cdn/x.mp3" }),
      lesson({ id: "a2", type: "AUDIO", audioUrl: null }),
    ]);
    const result = await getCourseReadiness(c);
    expect(result).toEqual({ a1: true, a2: false });
  });

  it("marks QUIZ lessons ready when the quiz has at least one question", async () => {
    const c = course([
      lesson({ id: "q1", type: "QUIZ" }),
      lesson({ id: "q2", type: "QUIZ" }),
    ]);
    prismaMock.quiz.findMany.mockResolvedValue([
      { lessonId: "q1", _count: { questions: 2 } },
      { lessonId: "q2", _count: { questions: 0 } },
    ]);
    const result = await getCourseReadiness(c);
    expect(result).toEqual({ q1: true, q2: false });
  });

  it("skips the quiz query entirely when there are no QUIZ lessons", async () => {
    const c = course([lesson({ id: "d1", type: "DISCUSSION" })]);
    await getCourseReadiness(c);
    expect(prismaMock.quiz.findMany).not.toHaveBeenCalled();
  });

  it("marks READING lessons ready based on R2 object existence", async () => {
    objectExists.mockImplementation(async (key: string) => key.includes("r1"));
    const c = course([
      lesson({ id: "r1", type: "READING" }),
      lesson({ id: "r2", type: "READING" }),
    ]);
    const result = await getCourseReadiness(c);
    expect(result).toEqual({ r1: true, r2: false });
    expect(objectExists).toHaveBeenCalledWith("courses/c1/lessons/r1.json");
  });

  it("returns null when any lookup throws (best-effort)", async () => {
    prismaMock.quiz.findMany.mockRejectedValue(new Error("db down"));
    const c = course([lesson({ id: "q1", type: "QUIZ" })]);
    expect(await getCourseReadiness(c)).toBeNull();
  });

  it("returns an empty map for a course with no lessons", async () => {
    const c = course([]);
    expect(await getCourseReadiness(c)).toEqual({});
  });
});
