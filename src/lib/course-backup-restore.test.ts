import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";
import type { CourseBackup } from "@/lib/course-backup-schema";

/**
 * Tests for previewCourseBackupRestore / restoreCourseBackup — the
 * ID-preserving diff-sync restore transaction (D-155). The core invariant
 * under test: existing modules/sections/lessons are always UPDATEd in place
 * by their existing id, never delete-then-recreate, because
 * LessonProgress/QuizAttempt/DiscussionMessage/ModuleUnlock/LessonNote all
 * cascade off Lesson/Module and Submission cascades off Assignment.
 */

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
vi.mock("@/utils/lesson-content", () => ({
  readLessonContent: vi.fn().mockResolvedValue(null),
  writeLessonContent: vi.fn().mockResolvedValue(undefined),
  deleteLessonContent: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/utils/attachment-content", () => ({
  attachmentObjectSize: vi.fn(),
}));

import { previewCourseBackupRestore, restoreCourseBackup } from "./course-backup-restore";
import { buildCourseBackup } from "./course-backup-export";
import { courseBackupSchema } from "./course-backup-schema";
import { attachmentObjectSize } from "@/utils/attachment-content";
import { writeLessonContent, deleteLessonContent } from "@/utils/lesson-content";

const mockedWrite = vi.mocked(writeLessonContent);
const mockedDelete = vi.mocked(deleteLessonContent);
const mockedAttachmentObjectSize = vi.mocked(attachmentObjectSize);

function lesson(overrides: Partial<CourseBackup["modules"][number]["lessons"][number]> = {}) {
  return {
    id: "l1",
    sectionId: null,
    title: "Lesson 1",
    type: "READING" as const,
    sortOrder: 0,
    optional: false,
    estimatedMinutes: null,
    videoUrl: null,
    completionRule: "VIEW" as const,
    completionThreshold: null,
    completionEnforced: false,
    ...overrides,
  };
}

function mod(overrides: Partial<CourseBackup["modules"][number]> = {}) {
  return {
    id: "m1",
    title: "Module 1",
    summary: null,
    sortOrder: 0,
    passwordHash: null,
    availableFrom: null,
    availableUntil: null,
    sections: [],
    lessons: [lesson()],
    ...overrides,
  };
}

function backup(modules: CourseBackup["modules"] = [mod()]): CourseBackup {
  return {
    version: 1,
    courseId: "c1",
    courseTitle: "Khóa A",
    exportedAt: new Date().toISOString(),
    modules,
  } as CourseBackup;
}

function mockCurrentState(modules: unknown[] = []) {
  prismaMock.module.findMany.mockResolvedValue(modules);
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedAttachmentObjectSize.mockResolvedValue(null);
  prismaMock.course.findUniqueOrThrow.mockResolvedValue({ ownerId: "owner-1" });
  // Index tham chiếu media (pha C) — `prismaMock` là proxy lười, model chưa mock
  // trả `undefined` chứ không phải `[]`, nên đây là default bắt buộc.
  prismaMock.mediaBodyRef.findMany.mockResolvedValue([]);
  prismaMock.mediaAsset.findMany.mockResolvedValue([]);
});

describe("previewCourseBackupRestore", () => {
  it("computes the diff without writing anything (read-only)", async () => {
    mockCurrentState([]);

    const diff = await previewCourseBackupRestore("c1", backup());

    expect(diff.modules.added).toHaveLength(1);
    expect(diff.lessons.added).toHaveLength(1);
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
    expect(mockedWrite).not.toHaveBeenCalled();
    expect(prismaMock.module.update).not.toHaveBeenCalled();
    expect(prismaMock.module.create).not.toHaveBeenCalled();
  });
});

// ── Index tham chiếu media (spec 2026-08-08 §7, pha C) ───────────────────────
describe("restoreCourseBackup — index tham chiếu media", () => {
  it("đánh index thân bài và đóng dấu cầu chì, SAU khi transaction commit", async () => {
    // Phải sau commit: `MediaBodyRef.lessonId` là FK, bài học restore vừa TẠO
    // chưa tồn tại trước đó.
    mockCurrentState([]);
    const withBody = backup([
      mod({
        lessons: [
          lesson({
            content: {
              type: "doc",
              content: [{ type: "contentImage", attrs: { src: "https://cdn/a.png" } }],
            },
          }),
        ],
      }),
    ]);

    await restoreCourseBackup("c1", withBody);

    expect(prismaMock.mediaBodyRef.createMany).toHaveBeenCalledWith({
      data: [{ lessonId: "l1", source: "BODY", usageKey: "https://cdn/a.png", assetId: null }],
    });
    expect(prismaMock.lesson.update).toHaveBeenCalledWith({
      where: { id: "l1" },
      data: { bodyIndexedAt: expect.any(Date) },
    });
  });

  it("bài học không có thân vẫn được đóng dấu — restore không được để cầu chì mở", async () => {
    mockCurrentState([]);
    await restoreCourseBackup("c1", backup());
    expect(prismaMock.lesson.update).toHaveBeenCalledWith({
      where: { id: "l1" },
      data: { bodyIndexedAt: expect.any(Date) },
    });
  });
});

describe("restoreCourseBackup — diff-sync invariants", () => {
  it("clamps module sortOrder -5 to 0 and lesson sortOrder 123456 to 9999", async () => {
    mockCurrentState([]);
    const testBackup = backup([
      mod({
        id: "m-clamp",
        sortOrder: -5,
        lessons: [
          lesson({
            id: "l-clamp",
            sortOrder: 123456,
          }),
        ],
      }),
    ]);

    await restoreCourseBackup("c1", testBackup);

    expect(prismaMock.module.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          id: "m-clamp",
          sortOrder: 0,
        }),
      }),
    );
    expect(prismaMock.lesson.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          id: "l-clamp",
          sortOrder: 9999,
        }),
      }),
    );
  });

  it("UPDATEs an existing module/lesson in place (never delete+recreate)", async () => {
    mockCurrentState([
      {
        id: "m1",
        title: "Old title",
        sections: [],
        lessons: [{ id: "l1", title: "Old lesson", quiz: null, assignment: null }],
      },
    ]);

    const diff = await restoreCourseBackup("c1", backup());

    expect(prismaMock.module.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "m1" } }),
    );
    expect(prismaMock.module.create).not.toHaveBeenCalled();
    expect(prismaMock.module.deleteMany).not.toHaveBeenCalled();

    expect(prismaMock.lesson.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "l1" } }),
    );
    expect(prismaMock.lesson.create).not.toHaveBeenCalled();
    expect(prismaMock.lesson.deleteMany).not.toHaveBeenCalled();

    expect(diff.modules.updated).toHaveLength(1);
    expect(diff.lessons.updated).toHaveLength(1);
  });

  it("CREATEs modules/lessons that don't exist yet, preserving the backup's id", async () => {
    mockCurrentState([]);

    await restoreCourseBackup("c1", backup());

    expect(prismaMock.module.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ id: "m1", courseId: "c1" }) }),
    );
    expect(prismaMock.module.update).not.toHaveBeenCalled();

    expect(prismaMock.lesson.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ id: "l1" }) }),
    );
    // Bài học vừa TẠO không được đi thêm đường update của diff-sync. Chốt này
    // trước đây là `not.toHaveBeenCalled()` trơn; từ pha C restore còn một
    // `lesson.update` nữa để đóng dấu cầu chì `bodyIndexedAt` — nó KHÔNG phải
    // diff-sync, nên chốt được thu hẹp về đúng ý ban đầu thay vì bỏ đi.
    const diffSyncUpdates = prismaMock.lesson.update.mock.calls.filter(
      (c: [{ data?: Record<string, unknown> }]) =>
        Object.keys(c[0]?.data ?? {}).some((k) => k !== "bodyIndexedAt"),
    );
    expect(diffSyncUpdates).toHaveLength(0);
  });

  it("DELETEs modules/lessons present in current state but absent from the backup", async () => {
    mockCurrentState([
      {
        id: "m-gone",
        title: "Gone module",
        sections: [],
        lessons: [{ id: "l-gone", title: "Gone lesson", quiz: null, assignment: null }],
      },
      {
        id: "m1",
        title: "Module 1",
        sections: [],
        lessons: [{ id: "l1", title: "Lesson 1", quiz: null, assignment: null }],
      },
    ]);

    const diff = await restoreCourseBackup("c1", backup());

    expect(prismaMock.module.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ["m-gone"] } },
    });
    // m1's lesson stays untouched — still an update, not caught by the
    // "removed" lesson deleteMany (which is scoped to l-gone via the module
    // cascade / explicit lesson removal list).
    expect(diff.modules.removed.map((m) => m.id)).toEqual(["m-gone"]);
    expect(diff.lessons.removed.map((l) => l.id)).toEqual(["l-gone"]);
    expect(mockedDelete).toHaveBeenCalledWith("c1", "l-gone");
  });

  it("syncs sections scoped to their module: update existing, create new, delete removed", async () => {
    mockCurrentState([
      {
        id: "m1",
        title: "Module 1",
        sections: [{ id: "s-old" }, { id: "s-keep" }],
        lessons: [],
      },
    ]);

    const backupWithSections = backup([
      mod({
        lessons: [],
        sections: [
          { id: "s-keep", title: "Kept section", sortOrder: 0 },
          { id: "s-new", title: "New section", sortOrder: 1 },
        ],
      }),
    ]);

    await restoreCourseBackup("c1", backupWithSections);

    expect(prismaMock.section.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ["s-old"] } },
    });
    expect(prismaMock.section.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "s-keep" } }),
    );
    expect(prismaMock.section.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ id: "s-new", moduleId: "m1" }) }),
    );
  });

  it("upserts a quiz by lessonId and replaces its questions (delete-all + recreate, not lesson-level)", async () => {
    mockCurrentState([
      {
        id: "m1",
        title: "Module 1",
        sections: [],
        lessons: [{ id: "l1", title: "Lesson 1", quiz: { id: "q1" }, assignment: null }],
      },
    ]);
    prismaMock.quiz.upsert.mockResolvedValue({ id: "q1" });

    const backupWithQuiz = backup([
      mod({
        lessons: [
          lesson({
            type: "QUIZ",
            quiz: {
              id: "q1",
              passingScore: 70,
              required: true,
              timeLimitSeconds: null,
              shuffleQuestions: false,
              shuffleOptions: false,
              poolSize: null,
              questions: [
                {
                  id: "ques1",
                  prompt: "2+2?",
                  type: "MCQ",
                  explanation: null,
                  points: 1,
                  sortOrder: 0,
                  atSeconds: null,
                  data: null,
                  mediaUrl: null,
                  mediaKind: null,
                  options: [
                    { id: "o1", text: "4", isCorrect: true, sortOrder: 0 },
                    { id: "o2", text: "5", isCorrect: false, sortOrder: 1 },
                  ],
                },
              ],
            },
          }),
        ],
      }),
    ]);

    await restoreCourseBackup("c1", backupWithQuiz);

    expect(prismaMock.quiz.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { lessonId: "l1" } }),
    );
    expect(prismaMock.question.deleteMany).toHaveBeenCalledWith({ where: { quizId: "q1" } });
    expect(prismaMock.question.create).toHaveBeenCalledTimes(1);
    expect(prismaMock.question.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          quizId: "q1",
          options: { create: expect.any(Array) },
        }),
      }),
    );
  });

  it("removes the quiz when the backup drops it for a lesson that currently has one", async () => {
    mockCurrentState([
      {
        id: "m1",
        title: "Module 1",
        sections: [],
        lessons: [{ id: "l1", title: "Lesson 1", quiz: { id: "q1" }, assignment: null }],
      },
    ]);

    // Backup lesson has no quiz field (undefined) -> should delete.
    await restoreCourseBackup("c1", backup([mod({ lessons: [lesson({ quiz: undefined })] })]));

    expect(prismaMock.quiz.deleteMany).toHaveBeenCalledWith({ where: { lessonId: "l1" } });
  });

  it("upserts an assignment by lessonId and NEVER delete+recreates it (Submission cascade guard)", async () => {
    mockCurrentState([
      {
        id: "m1",
        title: "Module 1",
        sections: [],
        lessons: [{ id: "l1", title: "Lesson 1", quiz: null, assignment: { id: "a1" } }],
      },
    ]);

    const backupWithAssignment = backup([
      mod({
        lessons: [
          lesson({
            type: "ASSIGNMENT",
            assignment: {
              id: "a1",
              maxPoints: 100,
              dueAt: null,
              allowLate: true,
              submissionTypes: ["TEXT"],
              maxFileSizeMB: 10,
              maxFiles: 1,
              rubric: null,
            },
          }),
        ],
      }),
    ]);

    await restoreCourseBackup("c1", backupWithAssignment);

    expect(prismaMock.assignment.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { lessonId: "l1" } }),
    );
    // Critically: no delete call for assignment at all, ever.
    expect(prismaMock.assignment.deleteMany).not.toHaveBeenCalled();
  });

  it("deletes the assignment when the backup drops it for a lesson that currently has one", async () => {
    mockCurrentState([
      {
        id: "m1",
        title: "Module 1",
        sections: [],
        lessons: [{ id: "l1", title: "Lesson 1", quiz: null, assignment: { id: "a1" } }],
      },
    ]);

    await restoreCourseBackup(
      "c1",
      backup([mod({ lessons: [lesson({ assignment: undefined })] })]),
    );

    expect(prismaMock.assignment.deleteMany).toHaveBeenCalledWith({ where: { lessonId: "l1" } });
    expect(prismaMock.assignment.upsert).not.toHaveBeenCalled();
  });

  it("khôi phục quiz: askRetakeReflection: true khi có, false khi thiếu key", async () => {
    mockCurrentState([]);
    prismaMock.quiz.upsert.mockResolvedValue({ id: "q1" });

    // 1. Có askRetakeReflection: true
    const backupWithFlag = backup([
      mod({
        lessons: [
          lesson({
            type: "QUIZ",
            quiz: {
              id: "q1",
              passingScore: 70,
              required: true,
              timeLimitSeconds: null,
              shuffleQuestions: false,
              shuffleOptions: false,
              askRetakeReflection: true,
              poolSize: null,
              questions: [],
            },
          }),
        ],
      }),
    ]);

    await restoreCourseBackup("c1", backupWithFlag);

    const callWithFlag = prismaMock.quiz.upsert.mock.calls[0][0];
    expect(callWithFlag.update.askRetakeReflection).toBe(true);
    expect(callWithFlag.create.askRetakeReflection).toBe(true);

    prismaMock.quiz.upsert.mockClear();

    // 2. Thiếu key askRetakeReflection (backup cũ) ⇒ fallback false
    const backupWithoutFlag = backup([
      mod({
        lessons: [
          lesson({
            type: "QUIZ",
            quiz: {
              id: "q1",
              passingScore: 70,
              required: true,
              timeLimitSeconds: null,
              shuffleQuestions: false,
              shuffleOptions: false,
              poolSize: null,
              questions: [],
            },
          }),
        ],
      }),
    ]);

    await restoreCourseBackup("c1", backupWithoutFlag);

    const callWithoutFlag = prismaMock.quiz.upsert.mock.calls[0][0];
    expect(callWithoutFlag.update.askRetakeReflection).toBe(false);
    expect(callWithoutFlag.create.askRetakeReflection).toBe(false);
  });

  it("khôi phục assignment: askRevisionReason: true khi có, false khi thiếu key", async () => {
    mockCurrentState([]);

    // 1. Có askRevisionReason: true
    const backupWithFlag = backup([
      mod({
        lessons: [
          lesson({
            type: "ASSIGNMENT",
            assignment: {
              id: "a1",
              maxPoints: 100,
              dueAt: null,
              allowLate: true,
              askRevisionReason: true,
              submissionTypes: ["TEXT"],
              maxFileSizeMB: 10,
              maxFiles: 1,
              rubric: null,
            },
          }),
        ],
      }),
    ]);

    await restoreCourseBackup("c1", backupWithFlag);

    const callWithFlag = prismaMock.assignment.upsert.mock.calls[0][0];
    expect(callWithFlag.update.askRevisionReason).toBe(true);
    expect(callWithFlag.create.askRevisionReason).toBe(true);

    prismaMock.assignment.upsert.mockClear();

    // 2. Thiếu key askRevisionReason (backup cũ) ⇒ fallback false
    const backupWithoutFlag = backup([
      mod({
        lessons: [
          lesson({
            type: "ASSIGNMENT",
            assignment: {
              id: "a1",
              maxPoints: 100,
              dueAt: null,
              allowLate: true,
              submissionTypes: ["TEXT"],
              maxFileSizeMB: 10,
              maxFiles: 1,
              rubric: null,
            },
          }),
        ],
      }),
    ]);

    await restoreCourseBackup("c1", backupWithoutFlag);

    const callWithoutFlag = prismaMock.assignment.upsert.mock.calls[0][0];
    expect(callWithoutFlag.update.askRevisionReason).toBe(false);
    expect(callWithoutFlag.create.askRevisionReason).toBe(false);
  });

  it("writes R2 content for READING/ASSIGNMENT lessons before opening the DB transaction", async () => {
    mockCurrentState([]);
    const callOrder: string[] = [];
    mockedWrite.mockImplementation(async () => {
      callOrder.push("r2-write");
    });
    prismaMock.$transaction.mockImplementation(async (cb: unknown) => {
      callOrder.push("db-transaction");
      if (typeof cb === "function") return (cb as (c: unknown) => unknown)(prismaMock);
      return undefined;
    });

    await restoreCourseBackup(
      "c1",
      backup([mod({ lessons: [lesson({ type: "READING", content: { foo: "bar" } })] })]),
    );

    expect(mockedWrite).toHaveBeenCalledWith("c1", "l1", { foo: "bar" });
    expect(callOrder).toEqual(["r2-write", "db-transaction"]);
  });

  it("does not write R2 content for non-readable lesson types (e.g. VIDEO/QUIZ)", async () => {
    mockCurrentState([]);

    await restoreCourseBackup("c1", backup([mod({ lessons: [lesson({ type: "VIDEO" })] })]));

    expect(mockedWrite).not.toHaveBeenCalled();
  });

  it("cleans up R2 content for removed lessons after the DB commit (best-effort)", async () => {
    mockCurrentState([
      {
        id: "m1",
        title: "Module 1",
        sections: [],
        lessons: [{ id: "l-gone", title: "Gone", quiz: null, assignment: null }],
      },
    ]);

    await restoreCourseBackup("c1", backup([mod({ id: "m1", lessons: [] })]));

    expect(mockedDelete).toHaveBeenCalledWith("c1", "l-gone");
  });

  it("does not blow up the restore when R2 cleanup for a removed lesson fails", async () => {
    mockCurrentState([
      {
        id: "m1",
        title: "Module 1",
        sections: [],
        lessons: [{ id: "l-gone", title: "Gone", quiz: null, assignment: null }],
      },
    ]);
    mockedDelete.mockRejectedValue(new Error("R2 down"));
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      restoreCourseBackup("c1", backup([mod({ id: "m1", lessons: [] })])),
    ).resolves.toBeDefined();

    expect(consoleErrorSpy).toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
  });

  it("khôi phục tệp đính kèm của bài học và của khoá học (D-329)", async () => {
    mockCurrentState([
      {
        id: "m1",
        title: "Module 1",
        sections: [],
        lessons: [{ id: "l1", title: "Lesson 1", quiz: null, assignment: null }],
      },
    ]);

    const backupWithAttachments = backup([
      mod({
        lessons: [
          lesson({
            attachments: [
              {
                id: "a1",
                name: "Syllabus",
                fileName: "syllabus.pdf",
                r2Key: "courses/c1/attachments/abc.pdf",
                mime: "application/pdf",
                sizeBytes: 1024,
                sortOrder: 0,
              },
            ],
          }),
        ],
      }),
    ]);
    (backupWithAttachments as Record<string, unknown>).courseAttachments = [
      {
        id: "a2",
        name: "Nội quy",
        fileName: "nq.pdf",
        r2Key: "courses/c1/attachments/def.pdf",
        mime: "application/pdf",
        sizeBytes: 2048,
        sortOrder: 0,
      },
    ];

    await restoreCourseBackup("c1", backupWithAttachments);

    expect(prismaMock.lessonAttachment.createMany).toHaveBeenCalledWith({
      data: expect.arrayContaining([
        expect.objectContaining({ id: "a1", lessonId: "l1", courseId: "c1", ownerId: "owner-1" }),
        expect.objectContaining({ id: "a2", lessonId: null, courseId: "c1", ownerId: "owner-1" }),
      ]),
    });
  });

  it("dùng kích cỡ THẬT trên R2 khi có, thay cho sizeBytes trong file", async () => {
    mockCurrentState([]);
    mockedAttachmentObjectSize.mockResolvedValue(1234);

    const backupWithAttachment = backup([
      mod({
        lessons: [
          lesson({
            attachments: [
              {
                id: "a1",
                name: "Syllabus",
                fileName: "syllabus.pdf",
                r2Key: "courses/c1/attachments/abc.pdf",
                mime: "application/pdf",
                sizeBytes: 0,
                sortOrder: 0,
              },
            ],
          }),
        ],
      }),
    ]);

    await restoreCourseBackup("c1", backupWithAttachment);

    expect(mockedAttachmentObjectSize).toHaveBeenCalledWith("courses/c1/attachments/abc.pdf");
    expect(prismaMock.lessonAttachment.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ id: "a1", sizeBytes: 1234 })],
    });
  });

  it("giữ sizeBytes trong file khi R2 không trả về kích cỡ", async () => {
    mockCurrentState([]);
    mockedAttachmentObjectSize.mockResolvedValue(null);

    const backupWithAttachment = backup([
      mod({
        lessons: [
          lesson({
            attachments: [
              {
                id: "a1",
                name: "Syllabus",
                fileName: "syllabus.pdf",
                r2Key: "courses/c1/attachments/abc.pdf",
                mime: "application/pdf",
                sizeBytes: 2048,
                sortOrder: 0,
              },
            ],
          }),
        ],
      }),
    ]);

    await restoreCourseBackup("c1", backupWithAttachment);

    expect(prismaMock.lessonAttachment.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ id: "a1", sizeBytes: 2048 })],
    });
  });

  it("R2 lỗi (403/5xx/throttle) cho MỘT tệp không làm hỏng cả lượt restore — rơi về sizeBytes trong file", async () => {
    mockCurrentState([]);
    mockedAttachmentObjectSize.mockImplementation(async (r2Key: string) => {
      if (r2Key === "courses/c1/attachments/boom.pdf") throw new Error("403 Forbidden");
      return 1234;
    });

    const backupWithAttachments = backup([
      mod({
        lessons: [
          lesson({
            attachments: [
              {
                id: "a1",
                name: "Boom",
                fileName: "boom.pdf",
                r2Key: "courses/c1/attachments/boom.pdf",
                mime: "application/pdf",
                sizeBytes: 4096,
                sortOrder: 0,
              },
              {
                id: "a2",
                name: "Ok",
                fileName: "ok.pdf",
                r2Key: "courses/c1/attachments/ok.pdf",
                mime: "application/pdf",
                sizeBytes: 0,
                sortOrder: 1,
              },
            ],
          }),
        ],
      }),
    ]);

    await expect(restoreCourseBackup("c1", backupWithAttachments)).resolves.toBeDefined();

    expect(prismaMock.lessonAttachment.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({ id: "a1", sizeBytes: 4096 }),
        expect.objectContaining({ id: "a2", sizeBytes: 1234 }),
      ],
    });
  });

  it("chặn số HEAD song song: 20 tệp nhưng tối đa 8 lần gọi R2 cùng lúc", async () => {
    mockCurrentState([]);
    let inFlight = 0;
    let peak = 0;
    mockedAttachmentObjectSize.mockImplementation(async () => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      // Trì hoãn ngắn để các lô chồng lên nhau thật nếu code không giới hạn.
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight -= 1;
      return 1024;
    });

    const attachments: NonNullable<
      CourseBackup["modules"][number]["lessons"][number]["attachments"]
    > = Array.from({ length: 20 }, (_, i) => ({
      id: `a${i}`,
      name: `Tệp ${i}`,
      fileName: `f${i}.pdf`,
      r2Key: `courses/c1/attachments/f${i}.pdf`,
      mime: "application/pdf",
      sizeBytes: 100,
      sortOrder: i,
    }));

    await restoreCourseBackup("c1", backup([mod({ lessons: [lesson({ attachments })] })]));

    expect(mockedAttachmentObjectSize).toHaveBeenCalledTimes(20);
    expect(peak).toBeLessThanOrEqual(8);
    expect(peak).toBeGreaterThan(1);
  });

  it("xoá tệp cũ của khoá trước khi tạo lại — tránh vi phạm unique r2Key", async () => {
    mockCurrentState([]);

    await restoreCourseBackup("c1", backup());

    expect(prismaMock.lessonAttachment.deleteMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ courseId: "c1" }) }),
    );
  });

  it("không gọi createMany khi backup không có tệp đính kèm nào", async () => {
    mockCurrentState([]);

    await restoreCourseBackup("c1", backup());

    expect(prismaMock.lessonAttachment.createMany).not.toHaveBeenCalled();
  });

  it("runs all DB writes inside a single $transaction call", async () => {
    mockCurrentState([]);

    await restoreCourseBackup("c1", backup());

    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
    expect(prismaMock.$transaction).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({ timeout: 30_000 }),
    );
  });
});

describe("restoreCourseBackup — khoá nhóm / bài (D-410)", () => {
  const from = new Date("2026-10-10T00:00:00Z");

  it("TẠO nhóm + bài kèm ba cột khoá từ file", async () => {
    mockCurrentState([]);
    await restoreCourseBackup(
      "c1",
      backup([
        mod({
          sections: [
            {
              id: "s-new",
              title: "S",
              sortOrder: 0,
              passwordHash: "salt:hash-nhom",
              availableFrom: from,
              availableUntil: null,
            },
          ],
          lessons: [
            lesson({
              id: "l-new",
              sectionId: "s-new",
              passwordHash: "salt:hash-bai",
              availableFrom: null,
              availableUntil: from,
            }),
          ],
        }),
      ]),
    );
    expect(prismaMock.section.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          passwordHash: "salt:hash-nhom",
          availableFrom: from,
          availableUntil: null,
        }),
      }),
    );
    expect(prismaMock.lesson.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ passwordHash: "salt:hash-bai", availableUntil: from }),
      }),
    );
  });

  it("CẬP NHẬT nhóm + bài đang có bằng cột khoá trong file", async () => {
    mockCurrentState([
      { id: "m1", title: "M", sections: [{ id: "s-old" }], lessons: [{ id: "l-old" }] },
    ]);
    await restoreCourseBackup(
      "c1",
      backup([
        mod({
          sections: [
            { id: "s-old", title: "S", sortOrder: 0, passwordHash: "h", availableFrom: from },
          ],
          lessons: [lesson({ id: "l-old", passwordHash: "h2" })],
        }),
      ]),
    );
    expect(prismaMock.section.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "s-old" },
        data: expect.objectContaining({ passwordHash: "h", availableFrom: from }),
      }),
    );
    const lessonUpdate = prismaMock.lesson.update.mock.calls.find(
      (c: [{ where: { id: string }; data: Record<string, unknown> }]) =>
        c[0].where.id === "l-old" && "passwordHash" in c[0].data,
    );
    expect(lessonUpdate?.[0].data.passwordHash).toBe("h2");
  });

  it("file backup CŨ (nhóm/bài không có cột khoá) ⇒ ghi null — restore GỠ khoá đang có (đúng nghĩa 'về lại bản sao')", async () => {
    mockCurrentState([]);
    await restoreCourseBackup(
      "c1",
      backup([
        mod({
          sections: [{ id: "s1", title: "S", sortOrder: 0 }],
          lessons: [lesson({ id: "l1" })],
        }),
      ]),
    );
    expect(prismaMock.section.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          passwordHash: null,
          availableFrom: null,
          availableUntil: null,
        }),
      }),
    );
    expect(prismaMock.lesson.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          passwordHash: null,
          availableFrom: null,
          availableUntil: null,
        }),
      }),
    );
  });

  it("writes discussionFields on create and update, and restores Prisma.JsonNull when omitted", async () => {
    const fields = [{ id: "topic", label: "Topic", kind: "TEXT" as const }];
    mockCurrentState([{ id: "m1", sections: [], lessons: [{ id: "l-upd" }] }]);

    await restoreCourseBackup(
      "c1",
      backup([
        mod({
          lessons: [
            lesson({ id: "l-upd", type: "DISCUSSION", discussionFields: fields }),
            lesson({ id: "l-new", type: "DISCUSSION", discussionFields: fields }),
            lesson({ id: "l-old", type: "DISCUSSION" }),
          ],
        }),
      ]),
    );

    expect(prismaMock.lesson.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "l-upd" },
        data: expect.objectContaining({ discussionFields: fields }),
      }),
    );
    expect(prismaMock.lesson.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ id: "l-new", discussionFields: fields }),
      }),
    );
    const oldCreate = prismaMock.lesson.create.mock.calls.find(
      (c: [{ data: { id: string; discussionFields: unknown } }]) => c[0].data.id === "l-old",
    );
    expect(oldCreate?.[0].data.discussionFields).toBe(Prisma.JsonNull);
  });

  it("leaves discussionFields untouched when updating from an old backup, and writes JsonNull when explicitly null", async () => {
    mockCurrentState([
      { id: "m1", sections: [], lessons: [{ id: "l-old-upd" }, { id: "l-null-upd" }] },
    ]);

    await restoreCourseBackup(
      "c1",
      backup([
        mod({
          lessons: [
            lesson({ id: "l-old-upd", type: "DISCUSSION" }),
            lesson({ id: "l-null-upd", type: "DISCUSSION", discussionFields: null }),
          ],
        }),
      ]),
    );

    const oldUpdate = prismaMock.lesson.update.mock.calls.find(
      (c: [{ where: { id: string }; data: Record<string, unknown> }]) =>
        c[0].where.id === "l-old-upd" && "title" in c[0].data,
    );
    expect(oldUpdate).toBeDefined();
    expect("discussionFields" in oldUpdate![0].data).toBe(false);

    const nullUpdate = prismaMock.lesson.update.mock.calls.find(
      (c: [{ where: { id: string }; data: Record<string, unknown> }]) =>
        c[0].where.id === "l-null-upd" && "title" in c[0].data,
    );
    expect(nullUpdate).toBeDefined();
    expect(nullUpdate![0].data.discussionFields).toBe(Prisma.JsonNull);
  });

  it("round-trips discussionFields through export -> schema parse -> restore", async () => {
    const fields = [{ id: "topic", label: "Topic", kind: "TEXT" as const }];
    prismaMock.course.findUniqueOrThrow.mockResolvedValue({
      id: "c1",
      title: "Course",
      ownerId: "owner-1",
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
    });
    prismaMock.lessonAttachment.findMany.mockResolvedValue([]);

    const exported = await buildCourseBackup("c1");
    const parsed = courseBackupSchema.parse(JSON.parse(JSON.stringify(exported)));

    mockCurrentState([]);
    await restoreCourseBackup("c1", parsed);

    expect(prismaMock.lesson.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ id: "l-disc", discussionFields: fields }),
      }),
    );
  });
});
