import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

/**
 * Tests for buildCourseBackup — builds a full course backup snapshot
 * (structure from Prisma + reading/assignment bodies from R2). R2 reads go
 * through readLessonContent (mocked); prisma.course.findUniqueOrThrow is
 * mocked via prismaMock.
 */

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/utils/lesson-content", () => ({ readLessonContent: vi.fn() }));

import { buildCourseBackup } from "./course-backup-export";
import { readLessonContent } from "@/utils/lesson-content";
import { BACKUP_VERSION } from "@/lib/course-backup-schema";

const mockedReadContent = vi.mocked(readLessonContent);

function baseCourse(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "c1",
    title: "Khóa A",
    modules: [],
    ...overrides,
  };
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("buildCourseBackup", () => {
  it("builds a backup envelope with version/course metadata", async () => {
    prismaMock.course.findUniqueOrThrow.mockResolvedValue(baseCourse());

    const backup = await buildCourseBackup("c1");

    expect(backup.version).toBe(BACKUP_VERSION);
    expect(backup.courseId).toBe("c1");
    expect(backup.courseTitle).toBe("Khóa A");
    expect(typeof backup.exportedAt).toBe("string");
    expect(backup.modules).toEqual([]);
  });

  it("reads R2 content for READING and ASSIGNMENT lessons, not others", async () => {
    prismaMock.course.findUniqueOrThrow.mockResolvedValue(
      baseCourse({
        modules: [
          {
            id: "m1",
            title: "Module 1",
            summary: null,
            sortOrder: 0,
            passwordHash: null,
            availableFrom: null,
            availableUntil: null,
            sections: [],
            lessons: [
              { id: "l-reading", type: "READING", title: "Reading", quiz: null, assignment: null },
              {
                id: "l-assignment",
                type: "ASSIGNMENT",
                title: "Assignment",
                quiz: null,
                assignment: null,
              },
              { id: "l-video", type: "VIDEO", title: "Video", quiz: null, assignment: null },
              { id: "l-quiz", type: "QUIZ", title: "Quiz", quiz: null, assignment: null },
            ],
          },
        ],
      }),
    );
    mockedReadContent.mockImplementation(async (_courseId, lessonId) => ({
      lessonId,
    }));

    const backup = await buildCourseBackup("c1");

    expect(mockedReadContent).toHaveBeenCalledTimes(2);
    expect(mockedReadContent).toHaveBeenCalledWith("c1", "l-reading");
    expect(mockedReadContent).toHaveBeenCalledWith("c1", "l-assignment");

    const lessons = backup.modules[0].lessons;
    const reading = lessons.find((l) => l.id === "l-reading");
    const assignment = lessons.find((l) => l.id === "l-assignment");
    const video = lessons.find((l) => l.id === "l-video");
    const quiz = lessons.find((l) => l.id === "l-quiz");

    expect(reading).toMatchObject({ content: { lessonId: "l-reading" } });
    expect(assignment).toMatchObject({ content: { lessonId: "l-assignment" } });
    expect(video && "content" in video).toBe(false);
    expect(quiz && "content" in quiz).toBe(false);
  });

  it("omits the content key entirely when R2 read returns undefined-like null content is still included as null", async () => {
    prismaMock.course.findUniqueOrThrow.mockResolvedValue(
      baseCourse({
        modules: [
          {
            id: "m1",
            title: "Module 1",
            summary: null,
            sortOrder: 0,
            passwordHash: null,
            availableFrom: null,
            availableUntil: null,
            sections: [],
            lessons: [
              { id: "l-reading", type: "READING", title: "Reading", quiz: null, assignment: null },
            ],
          },
        ],
      }),
    );
    // readLessonContent resolves null when the R2 object doesn't exist.
    mockedReadContent.mockResolvedValue(null);

    const backup = await buildCourseBackup("c1");
    const reading = backup.modules[0].lessons[0];

    // null !== undefined, so the content key IS present with value null.
    expect(reading).toHaveProperty("content", null);
  });

  it("propagates a not-found course as a rejection (findUniqueOrThrow)", async () => {
    prismaMock.course.findUniqueOrThrow.mockRejectedValue(new Error("Course not found"));

    await expect(buildCourseBackup("missing")).rejects.toThrow("Course not found");
  });
});
