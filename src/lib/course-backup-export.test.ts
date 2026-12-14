import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

/**
 * Tests for buildCourseBackup — builds a full course backup snapshot
 * (structure from Prisma + every body-carrying lesson type's body from R2). R2
 * reads go through readLessonContent (mocked); prisma.course.findUniqueOrThrow
 * is mocked via prismaMock.
 */

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/utils/lesson-content", () => ({ readLessonContent: vi.fn() }));

import { buildCourseBackup } from "./course-backup-export";
import { readLessonContent } from "@/utils/lesson-content";
import { BACKUP_VERSION } from "@/lib/course-backup-schema";
import { LESSON_TYPES_WITH_BODY } from "@/lib/validation";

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

  it("reads R2 content for every body-carrying lesson type, not others", async () => {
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
              {
                id: "l-discussion",
                type: "DISCUSSION",
                title: "Discussion",
                quiz: null,
                assignment: null,
              },
              { id: "l-video", type: "VIDEO", title: "Video", quiz: null, assignment: null },
              { id: "l-audio", type: "AUDIO", title: "Audio", quiz: null, assignment: null },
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

    // LESSON_TYPES_WITH_BODY is the single source of truth (D-275): a DISCUSSION
    // intro and a VIDEO/AUDIO instructions body live in the same R2 slot as a
    // READING body, so a snapshot that skipped them lost authored content.
    expect(mockedReadContent).toHaveBeenCalledTimes(LESSON_TYPES_WITH_BODY.length);
    for (const id of ["l-reading", "l-assignment", "l-discussion", "l-video", "l-audio"]) {
      expect(mockedReadContent).toHaveBeenCalledWith("c1", id);
    }
    expect(mockedReadContent).not.toHaveBeenCalledWith("c1", "l-quiz");

    const lessons = backup.modules[0].lessons;
    for (const id of ["l-reading", "l-assignment", "l-discussion", "l-video", "l-audio"]) {
      expect(lessons.find((l) => l.id === id)).toMatchObject({ content: { lessonId: id } });
    }
    const quiz = lessons.find((l) => l.id === "l-quiz");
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

  it("xuất tệp đính kèm của bài học và tệp cấp khoá học (D-329)", async () => {
    const lessonAttachment = {
      id: "a1",
      name: "Syllabus",
      fileName: "syllabus.pdf",
      r2Key: "courses/c1/attachments/abc.pdf",
      mime: "application/pdf",
      sizeBytes: 1024,
      sortOrder: 0,
    };
    const courseAttachment = {
      id: "a2",
      name: "Nội quy",
      fileName: "nq.pdf",
      r2Key: "courses/c1/attachments/def.pdf",
      mime: "application/pdf",
      sizeBytes: 2048,
      sortOrder: 0,
    };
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
              {
                id: "l-reading",
                type: "READING",
                title: "Reading",
                quiz: null,
                assignment: null,
                attachments: [lessonAttachment],
              },
            ],
          },
        ],
      }),
    );
    mockedReadContent.mockResolvedValue(null);
    prismaMock.lessonAttachment.findMany.mockResolvedValue([courseAttachment]);

    const backup = await buildCourseBackup("c1");

    expect(backup.modules[0].lessons[0].attachments).toEqual([lessonAttachment]);
    expect(backup.courseAttachments).toEqual([courseAttachment]);
    expect(prismaMock.lessonAttachment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { courseId: "c1", lessonId: null } }),
    );
  });

  it("propagates a not-found course as a rejection (findUniqueOrThrow)", async () => {
    prismaMock.course.findUniqueOrThrow.mockRejectedValue(new Error("Course not found"));

    await expect(buildCourseBackup("missing")).rejects.toThrow("Course not found");
  });
});

describe("buildCourseBackup — khoá nhóm / bài (D-410)", () => {
  it("select lấy ba cột khoá của nhóm và của bài", async () => {
    prismaMock.course.findUniqueOrThrow.mockResolvedValue(baseCourse());
    await buildCourseBackup("c1");
    const mods = prismaMock.course.findUniqueOrThrow.mock.calls[0][0].select.modules.select;
    for (const sel of [mods.sections.select, mods.lessons.select]) {
      expect(sel.passwordHash).toBe(true);
      expect(sel.availableFrom).toBe(true);
      expect(sel.availableUntil).toBe(true);
    }
  });

  it("đưa passwordHash + lịch của nhóm và bài vào file NGUYÊN VĂN (không băm lại)", async () => {
    const from = new Date("2026-10-10T00:00:00Z");
    prismaMock.course.findUniqueOrThrow.mockResolvedValue(
      baseCourse({
        modules: [
          {
            id: "m1",
            title: "M",
            summary: null,
            sortOrder: 0,
            passwordHash: null,
            availableFrom: null,
            availableUntil: null,
            sections: [
              {
                id: "s1",
                title: "S",
                sortOrder: 0,
                passwordHash: "salt:hash-nhom",
                availableFrom: from,
                availableUntil: null,
              },
            ],
            lessons: [
              {
                id: "l1",
                type: "VIDEO",
                title: "L",
                quiz: null,
                assignment: null,
                passwordHash: "salt:hash-bai",
                availableFrom: null,
                availableUntil: from,
              },
            ],
          },
        ],
      }),
    );
    const backup = await buildCourseBackup("c1");
    expect(backup.modules[0].sections[0]).toMatchObject({
      passwordHash: "salt:hash-nhom",
      availableFrom: from,
    });
    expect(backup.modules[0].lessons[0]).toMatchObject({
      passwordHash: "salt:hash-bai",
      availableUntil: from,
    });
  });

  it("does not export edit-tracking metadata", async () => {
    const courseFixture: Record<string, unknown> = {
      id: "c1",
      title: "Khóa A",
      contentUpdatedAt: new Date("2026-12-07T00:00:00Z"),
      contentUpdatedById: "u1",
    };
    const lessonFixture: Record<string, unknown> = {
      id: "l1",
      sectionId: null,
      title: "Lesson 1",
      type: "READING",
      sortOrder: 0,
      optional: false,
      estimatedMinutes: null,
      videoUrl: null,
      audioUrl: null,
      completionRule: "MANUAL",
      completionThreshold: null,
      completionEnforced: true,
      passwordHash: null,
      availableFrom: null,
      availableUntil: null,
      lastEditedAt: new Date("2026-12-07T00:00:00Z"),
      lastEditedById: "u1",
      quiz: null,
      assignment: null,
      attachments: [],
    };
    const pick = (src: Record<string, unknown>, sel: Record<string, unknown>) =>
      Object.fromEntries(
        Object.keys(sel)
          .filter((k) => sel[k] === true && k in src)
          .map((k) => [k, src[k]]),
      );

    prismaMock.course.findUniqueOrThrow.mockImplementation(
      async (args: { select: Record<string, unknown> }) => {
        const modSel = (args.select.modules as { select: Record<string, unknown> }).select;
        const lessonSel = (modSel.lessons as { select: Record<string, unknown> }).select;
        return {
          ...pick(courseFixture, args.select),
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
                {
                  ...pick(lessonFixture, lessonSel),
                  quiz: null,
                  assignment: null,
                  attachments: [],
                },
              ],
            },
          ],
        };
      },
    );
    mockedReadContent.mockResolvedValue(null);
    prismaMock.lessonAttachment.findMany.mockResolvedValue([]);

    const result = await buildCourseBackup("c1");
    const serialized = JSON.stringify(result);

    expect(serialized).not.toContain("contentUpdatedAt");
    expect(serialized).not.toContain("contentUpdatedById");
    expect(serialized).not.toContain("lastEditedAt");
    expect(serialized).not.toContain("lastEditedById");

    const courseSelect = prismaMock.course.findUniqueOrThrow.mock.calls[0][0].select;
    const lessonSelect = courseSelect.modules.select.lessons.select;
    expect(courseSelect).not.toHaveProperty("contentUpdatedAt");
    expect(courseSelect).not.toHaveProperty("contentUpdatedById");
    expect(lessonSelect).not.toHaveProperty("lastEditedAt");
    expect(lessonSelect).not.toHaveProperty("lastEditedById");
  });

  it("selects and includes discussionFields for a DISCUSSION lesson", async () => {
    const fields = [{ id: "topic", label: "Topic", kind: "TEXT" as const }];
    prismaMock.course.findUniqueOrThrow.mockResolvedValue(
      baseCourse({
        modules: [
          {
            id: "m1",
            title: "M1",
            summary: null,
            sortOrder: 0,
            passwordHash: null,
            availableFrom: null,
            availableUntil: null,
            sections: [],
            lessons: [
              {
                id: "l-disc",
                sectionId: null,
                title: "Discuss",
                type: "DISCUSSION",
                sortOrder: 0,
                optional: false,
                estimatedMinutes: null,
                videoUrl: null,
                audioUrl: null,
                completionRule: "MANUAL",
                completionThreshold: null,
                completionEnforced: false,
                passwordHash: null,
                availableFrom: null,
                availableUntil: null,
                discussionFields: fields,
                quiz: null,
                assignment: null,
                attachments: [],
              },
            ],
          },
        ],
      }),
    );
    mockedReadContent.mockResolvedValue(null);
    prismaMock.lessonAttachment.findMany.mockResolvedValue([]);

    const backup = await buildCourseBackup("c1");
    const lessonSelect =
      prismaMock.course.findUniqueOrThrow.mock.calls[0][0].select.modules.select.lessons.select;

    expect(lessonSelect.discussionFields).toBe(true);
    expect(backup.modules[0].lessons[0].discussionFields).toEqual(fields);
  });
});
