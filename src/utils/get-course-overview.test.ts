import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

// React's `cache()` memoizes per-request; outside a request boundary it would
// otherwise memoize forever across test cases sharing the same slug/user
// reference, silently masking bugs. Make it an identity wrapper for tests.
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return { ...actual, cache: <T extends (...args: never[]) => unknown>(fn: T): T => fn };
});

import { getCourseOverviewData } from "./get-course-overview";

const admin = { id: "u-admin", email: "a@x.com", role: "admin" };
const owner = { id: "owner-1", email: "o@x.com", role: "teacher" };
const student = { id: "u1", email: "u1@x.com", role: "student" };

function baseCourse(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "c1",
    slug: "course-1",
    title: "Course 1",
    excerpt: "excerpt",
    description: "desc",
    outcomes: [],
    coverImage: null,
    coverPosition: null,
    category: null,
    level: "beginner",
    tags: [],
    accentKey: null,
    visibility: "PUBLIC",
    ownerId: "owner-1",
    seriesOrder: 0,
    updatedAt: new Date("2026-01-01"),
    owner: {
      id: "owner-1",
      name: "Owner",
      image: null,
      bio: "bio",
      tier: "premium",
      tierExpiresAt: null,
      themePreset: null,
    },
    invites: [],
    enrollments: [],
    favorites: [],
    teachers: [],
    modules: [
      {
        id: "m1",
        title: "Module 1",
        summary: null,
        sections: [],
        lessons: [
          {
            id: "l1",
            title: "L1",
            type: "READING",
            estimatedMinutes: 10,
            optional: false,
            sectionId: null,
          },
        ],
      },
    ],
    series: null,
    ...overrides,
  };
}

beforeEach(() => {
  resetPrismaMock();
});

describe("getCourseOverviewData", () => {
  it("returns null when the course does not exist", async () => {
    prismaMock.course.findUnique.mockResolvedValue(null);
    expect(await getCourseOverviewData("missing", null)).toBeNull();
  });

  it("returns null when a PRIVATE course is not visible to the viewer", async () => {
    prismaMock.course.findUnique.mockResolvedValue(
      baseCourse({ visibility: "PRIVATE", invites: [], enrollments: [] }),
    );
    expect(await getCourseOverviewData("course-1", student)).toBeNull();
  });

  it("allows PRIVATE course when isShared is true even for anonymous viewer (D-443)", async () => {
    prismaMock.course.findUnique.mockResolvedValue(
      baseCourse({ visibility: "PRIVATE", invites: [], enrollments: [] }),
    );
    const result = await getCourseOverviewData("course-1", null, { isShared: true });
    expect(result).not.toBeNull();
    expect(result!.course.visibility).toBe("PRIVATE");
  });

  it("returns null for DRAFT viewed by a non-staff viewer", async () => {
    prismaMock.course.findUnique.mockResolvedValue(baseCourse({ visibility: "DRAFT" }));
    expect(await getCourseOverviewData("course-1", student)).toBeNull();
  });

  it("allows PUBLIC course for anonymous viewer and returns sanitized data", async () => {
    prismaMock.course.findUnique.mockResolvedValue(baseCourse());
    const result = await getCourseOverviewData("course-1", null);
    expect(result).not.toBeNull();
    expect(result!.isOwnerOrAdmin).toBe(false);
    expect(result!.enrolled).toBe(false);
    expect(result!.instructor).toEqual({
      id: "owner-1",
      name: "Owner",
      image: null,
      bio: "bio",
    });
    expect(result!.ownerTheme).toEqual({
      themePreset: null,
      tier: "premium",
      tierExpiresAt: null,
    });
    expect(result!.stats).toEqual({ moduleCount: 1, lessonCount: 1, totalMinutes: 10 });
    expect(result!.resumeLessonId).toBe("l1");
    expect(result!.progress).toBeNull();
    expect(result!.canUnenroll).toBe(false);
  });

  it("grants access via admin role even for DRAFT course", async () => {
    prismaMock.course.findUnique.mockResolvedValue(baseCourse({ visibility: "DRAFT" }));
    const result = await getCourseOverviewData("course-1", admin);
    expect(result).not.toBeNull();
    expect(result!.isOwnerOrAdmin).toBe(true);
  });

  it("grants access to the course owner even for a DRAFT course, distinct from a plain teacher", async () => {
    prismaMock.course.findUnique.mockResolvedValue(baseCourse({ visibility: "DRAFT" }));
    const result = await getCourseOverviewData("course-1", owner);
    expect(result).not.toBeNull();
    expect(result!.isOwnerOrAdmin).toBe(true);
  });

  it("denies a teacher who is neither the owner nor an accepted co-teacher on a DRAFT course", async () => {
    const otherTeacher = { id: "t-other", email: "other@x.com", role: "teacher" };
    prismaMock.course.findUnique.mockResolvedValue(baseCourse({ visibility: "DRAFT" }));
    expect(await getCourseOverviewData("course-1", otherTeacher)).toBeNull();
  });

  it("grants access to an accepted co-teacher regardless of visibility", async () => {
    prismaMock.course.findUnique.mockResolvedValue(
      baseCourse({ visibility: "DRAFT", teachers: [{ id: "t1" }] }),
    );
    const coTeacher = { id: "co-1", email: "co@x.com", role: "teacher" };
    const result = await getCourseOverviewData("course-1", coTeacher);
    expect(result).not.toBeNull();
    expect(result!.isOwnerOrAdmin).toBe(true);
  });

  it("treats a user with role 'student' as non-staff (isOwnerOrAdmin=false) even if they own the course or are a co-teacher", async () => {
    const studentOwner = { id: "owner-1", email: "o@x.com", role: "student" };
    const studentCoTeacher = { id: "co-1", email: "co@x.com", role: "student" };

    prismaMock.course.findUnique.mockResolvedValue(baseCourse({ visibility: "PUBLIC" }));
    const ownerRes = await getCourseOverviewData("course-1", studentOwner);
    expect(ownerRes).not.toBeNull();
    expect(ownerRes!.isOwnerOrAdmin).toBe(false);

    prismaMock.course.findUnique.mockResolvedValue(
      baseCourse({ visibility: "PUBLIC", teachers: [{ id: "t1" }] }),
    );
    const coRes = await getCourseOverviewData("course-1", studentCoTeacher);
    expect(coRes).not.toBeNull();
    expect(coRes!.isOwnerOrAdmin).toBe(false);
  });

  it("computes progress and canUnenroll for an enrolled, incomplete user", async () => {
    prismaMock.course.findUnique.mockResolvedValue(
      baseCourse({ enrollments: [{ lastLessonId: "l1" }] }),
    );
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);
    prismaMock.certificate.findUnique.mockResolvedValue(null);

    const result = await getCourseOverviewData("course-1", student);
    expect(result!.enrolled).toBe(true);
    expect(result!.progress).toEqual({ total: 1, completed: 0, percent: 0 });
    expect(result!.canUnenroll).toBe(true);
    expect(result!.resumeLessonId).toBe("l1");
  });

  it("sets canUnenroll=false when all required lessons are complete with no cert", async () => {
    prismaMock.course.findUnique.mockResolvedValue(
      baseCourse({ enrollments: [{ lastLessonId: "l1" }] }),
    );
    prismaMock.lessonProgress.findMany.mockResolvedValue([{ lessonId: "l1" }]);
    prismaMock.certificate.findUnique.mockResolvedValue(null);

    const result = await getCourseOverviewData("course-1", student);
    expect(result!.progress).toEqual({ total: 1, completed: 1, percent: 100 });
    expect(result!.canUnenroll).toBe(false);
  });

  it("sets canUnenroll=false when a non-revoked certificate exists", async () => {
    prismaMock.course.findUnique.mockResolvedValue(
      baseCourse({ enrollments: [{ lastLessonId: "l1" }] }),
    );
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);
    prismaMock.certificate.findUnique.mockResolvedValue({ revoked: false });

    const result = await getCourseOverviewData("course-1", student);
    expect(result!.canUnenroll).toBe(false);
  });

  it("allows unenroll when certificate is revoked and lessons incomplete", async () => {
    prismaMock.course.findUnique.mockResolvedValue(
      baseCourse({ enrollments: [{ lastLessonId: "l1" }] }),
    );
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);
    prismaMock.certificate.findUnique.mockResolvedValue({ revoked: true });

    const result = await getCourseOverviewData("course-1", student);
    expect(result!.canUnenroll).toBe(true);
  });

  it("injects the current course into its series when missing (co-teacher on PRIVATE course)", async () => {
    const seriesData = {
      id: "series-1",
      slug: "series-1",
      title: "Series",
      excerpt: null,
      courses: [],
    };
    prismaMock.course.findUnique.mockResolvedValue(
      baseCourse({ visibility: "PRIVATE", teachers: [{ id: "t1" }], series: seriesData }),
    );
    const coTeacher = { id: "co-1", email: "co@x.com", role: "teacher" };
    const result = await getCourseOverviewData("course-1", coTeacher);
    expect(result!.series).not.toBeNull();
    expect(result!.series!.courses.map((c) => c.id)).toEqual(["c1"]);
  });

  it("does not duplicate the course when it is already present in series.courses", async () => {
    const seriesData = {
      id: "series-1",
      slug: "series-1",
      title: "Series",
      excerpt: null,
      courses: [
        {
          id: "c1",
          slug: "course-1",
          title: "Course 1",
          excerpt: "excerpt",
          coverImage: null,
          coverPosition: null,
          level: "beginner",
          seriesOrder: 0,
        },
      ],
    };
    prismaMock.course.findUnique.mockResolvedValue(baseCourse({ series: seriesData }));
    const result = await getCourseOverviewData("course-1", null);
    expect(result!.series!.courses).toHaveLength(1);
  });

  it("falls back to first lesson id as resumeLessonId when not enrolled", async () => {
    prismaMock.course.findUnique.mockResolvedValue(baseCourse());
    const result = await getCourseOverviewData("course-1", null);
    expect(result!.resumeLessonId).toBe("l1");
  });

  it("returns null resumeLessonId when there are no lessons and no enrollment", async () => {
    prismaMock.course.findUnique.mockResolvedValue(baseCourse({ modules: [] }));
    const result = await getCourseOverviewData("course-1", null);
    expect(result!.resumeLessonId).toBeNull();
    expect(result!.stats).toEqual({ moduleCount: 0, lessonCount: 0, totalMinutes: 0 });
  });

  it("resolves resumeLessonId to the enrollment's last lesson, not always the first", async () => {
    prismaMock.course.findUnique.mockResolvedValue(
      baseCourse({
        modules: [
          {
            id: "m1",
            title: "Module 1",
            summary: null,
            sections: [],
            lessons: [
              {
                id: "l1",
                title: "L1",
                type: "READING",
                estimatedMinutes: 10,
                optional: false,
                sectionId: null,
              },
            ],
          },
          {
            id: "m2",
            title: "Module 2",
            summary: null,
            sections: [],
            lessons: [
              {
                id: "l2",
                title: "L2",
                type: "READING",
                estimatedMinutes: 10,
                optional: false,
                sectionId: null,
              },
            ],
          },
        ],
        enrollments: [{ lastLessonId: "l2" }],
      }),
    );
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);
    prismaMock.certificate.findUnique.mockResolvedValue(null);

    const result = await getCourseOverviewData("course-1", student);
    expect(result!.resumeLessonId).toBe("l2");
  });

  it("returns null instructor when owner is missing", async () => {
    prismaMock.course.findUnique.mockResolvedValue(baseCourse({ owner: null, ownerId: null }));
    const result = await getCourseOverviewData("course-1", null);
    expect(result!.instructor).toBeNull();
    expect(result!.ownerTheme).toEqual({ themePreset: null, tier: null, tierExpiresAt: null });
  });
});
