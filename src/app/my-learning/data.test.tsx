import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../test/prisma-mock";

/**
 * getMyLearning is a thin server loader: resolve the current user, then fan
 * out three Prisma reads (completed progress, non-revoked certs, enrollments)
 * and compute per-enrollment unenroll eligibility (D-151). Mock `@/lib/auth`'s
 * `getCurrentUser` and `@/lib/prisma` the same way sibling data-loader tests do
 * (see src/utils/get-instructor.test.ts).
 */

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));

import { getMyLearning } from "./data";
import { getCurrentUser } from "@/lib/auth";

const mockedGetCurrentUser = vi.mocked(getCurrentUser);

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

function course(over: Partial<Record<string, unknown>> = {}) {
  return {
    id: "c1",
    slug: "c1-slug",
    title: "Course 1",
    coverImage: null,
    owner: { name: "Owner" },
    modules: [
      {
        id: "m1",
        lessons: [
          { id: "l1", optional: false },
          { id: "l2", optional: true },
        ],
      },
    ],
    ...over,
  };
}

describe("getMyLearning", () => {
  it("returns all-empty defaults when there is no signed-in user", async () => {
    mockedGetCurrentUser.mockResolvedValue(null);

    const result = await getMyLearning();

    expect(result).toEqual({
      completedLessonIds: [],
      completedAt: [],
      certificateCount: 0,
      enrollments: [],
    });
    expect(prismaMock.enrollment.findMany).not.toHaveBeenCalled();
  });

  it("returns empty collections for a signed-in student with no enrollments", async () => {
    mockedGetCurrentUser.mockResolvedValue({ id: "u1", role: "student" } as never);
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);
    prismaMock.certificate.findMany.mockResolvedValue([]);
    prismaMock.enrollment.findMany.mockResolvedValue([]);

    const result = await getMyLearning();

    expect(result).toEqual({
      completedLessonIds: [],
      completedAt: [],
      certificateCount: 0,
      enrollments: [],
    });
  });

  it("scopes a non-admin student's course visibility to non-DRAFT OR self-owned", async () => {
    mockedGetCurrentUser.mockResolvedValue({ id: "u1", role: "student" } as never);
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);
    prismaMock.certificate.findMany.mockResolvedValue([]);
    prismaMock.enrollment.findMany.mockResolvedValue([]);

    await getMyLearning();

    const args = prismaMock.enrollment.findMany.mock.calls[0][0];
    expect(args.where.course).toEqual({
      OR: [{ visibility: { not: "DRAFT" } }, { ownerId: "u1" }],
    });
  });

  it("grants admin an unrestricted course filter", async () => {
    mockedGetCurrentUser.mockResolvedValue({ id: "admin1", role: "admin" } as never);
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);
    prismaMock.certificate.findMany.mockResolvedValue([]);
    prismaMock.enrollment.findMany.mockResolvedValue([]);

    await getMyLearning();

    const args = prismaMock.enrollment.findMany.mock.calls[0][0];
    expect(args.where.course).toEqual({});
  });

  it("computes completedLessonIds/completedAt, certificateCount, and canUnenroll=true when required lessons are incomplete", async () => {
    mockedGetCurrentUser.mockResolvedValue({ id: "u1", role: "student" } as never);
    const completedAt = new Date("2026-01-01T00:00:00.000Z");
    prismaMock.lessonProgress.findMany.mockResolvedValue([{ lessonId: "l0", completedAt }]);
    prismaMock.certificate.findMany.mockResolvedValue([]);
    prismaMock.enrollment.findMany.mockResolvedValue([
      {
        lastLessonId: "l0",
        class: { title: "Kỳ 1", kind: "MANAGED", status: "ACTIVE" },
        course: course(),
      },
    ]);

    const result = await getMyLearning();

    expect(result.completedLessonIds).toEqual(["l0"]);
    expect(result.completedAt).toEqual([completedAt.toISOString()]);
    expect(result.certificateCount).toBe(0);
    expect(result.enrollments).toHaveLength(1);
    // required lesson l1 is not done ("l0" != "l1") -> unenroll still allowed
    expect(result.enrollments[0].canUnenroll).toBe(true);
  });

  it("filters out a null completedAt from the completedAt list (a lesson can be COMPLETED with no timestamp)", async () => {
    mockedGetCurrentUser.mockResolvedValue({ id: "u1", role: "student" } as never);
    prismaMock.lessonProgress.findMany.mockResolvedValue([
      { lessonId: "l1", completedAt: null },
      { lessonId: "l2", completedAt: new Date("2026-02-02T00:00:00.000Z") },
    ]);
    prismaMock.certificate.findMany.mockResolvedValue([]);
    prismaMock.enrollment.findMany.mockResolvedValue([]);

    const result = await getMyLearning();

    expect(result.completedLessonIds).toEqual(["l1", "l2"]);
    expect(result.completedAt).toEqual(["2026-02-02T00:00:00.000Z"]);
  });

  it("blocks unenroll once every required (non-optional) lesson is complete", async () => {
    mockedGetCurrentUser.mockResolvedValue({ id: "u1", role: "student" } as never);
    prismaMock.lessonProgress.findMany.mockResolvedValue([{ lessonId: "l1", completedAt: null }]);
    prismaMock.certificate.findMany.mockResolvedValue([]);
    prismaMock.enrollment.findMany.mockResolvedValue([{ lastLessonId: "l1", course: course() }]);

    const result = await getMyLearning();

    expect(result.enrollments[0].canUnenroll).toBe(false);
  });

  it("blocks unenroll when a non-revoked certificate stands, even if required lessons aren't complete", async () => {
    mockedGetCurrentUser.mockResolvedValue({ id: "u1", role: "student" } as never);
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);
    prismaMock.certificate.findMany.mockResolvedValue([{ courseId: "c1" }]);
    prismaMock.enrollment.findMany.mockResolvedValue([{ lastLessonId: null, course: course() }]);

    const result = await getMyLearning();

    expect(result.certificateCount).toBe(1);
    expect(result.enrollments[0].canUnenroll).toBe(false);
  });

  it("allows unenroll when a course has zero required (non-optional) lessons", async () => {
    mockedGetCurrentUser.mockResolvedValue({ id: "u1", role: "student" } as never);
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);
    prismaMock.certificate.findMany.mockResolvedValue([]);
    prismaMock.enrollment.findMany.mockResolvedValue([
      {
        lastLessonId: null,
        course: course({
          modules: [{ id: "m1", lessons: [{ id: "l1", optional: true }] }],
        }),
      },
    ]);

    const result = await getMyLearning();

    expect(result.enrollments[0].canUnenroll).toBe(true);
  });
});
