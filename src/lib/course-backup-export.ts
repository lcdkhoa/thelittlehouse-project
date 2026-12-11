import "server-only";
import { prisma } from "@/lib/prisma";
import { readLessonContent } from "@/utils/lesson-content";
import { lessonTypeHasBody } from "@/lib/validation";
import {
  BACKUP_VERSION,
  type CourseBackup,
  type CourseBackupLesson,
} from "@/lib/course-backup-schema";

/**
 * Build a full course backup: everything the teacher authored (structure +
 * content), never learner-generated data. See
 * docs/superpowers/specs/2026-07-06-course-backup-restore-design.md.
 */
export async function buildCourseBackup(courseId: string): Promise<CourseBackup> {
  const course = await prisma.course.findUniqueOrThrow({
    where: { id: courseId },
    select: {
      id: true,
      title: true,
      modules: {
        orderBy: { sortOrder: "asc" },
        select: {
          id: true,
          title: true,
          summary: true,
          sortOrder: true,
          passwordHash: true,
          availableFrom: true,
          availableUntil: true,
          sections: {
            orderBy: { sortOrder: "asc" },
            // Cột khoá của nhóm (D-410): hash đi vào file nguyên văn như của chương.
            select: {
              id: true,
              title: true,
              sortOrder: true,
              passwordHash: true,
              availableFrom: true,
              availableUntil: true,
            },
          },
          lessons: {
            orderBy: { sortOrder: "asc" },
            select: {
              id: true,
              sectionId: true,
              title: true,
              type: true,
              sortOrder: true,
              optional: true,
              estimatedMinutes: true,
              videoUrl: true,
              audioUrl: true,
              completionRule: true,
              completionThreshold: true,
              completionEnforced: true,
              passwordHash: true,
              availableFrom: true,
              availableUntil: true,
              discussionFields: true,
              quiz: {
                select: {
                  id: true,
                  passingScore: true,
                  required: true,
                  timeLimitSeconds: true,
                  shuffleQuestions: true,
                  shuffleOptions: true,
                  askRetakeReflection: true,
                  poolSize: true,
                  questions: {
                    orderBy: { sortOrder: "asc" },
                    select: {
                      id: true,
                      prompt: true,
                      type: true,
                      explanation: true,
                      points: true,
                      sortOrder: true,
                      atSeconds: true,
                      data: true,
                      mediaUrl: true,
                      mediaKind: true,
                      options: {
                        orderBy: { sortOrder: "asc" },
                        select: {
                          id: true,
                          text: true,
                          isCorrect: true,
                          sortOrder: true,
                          mediaUrl: true,
                          mediaKind: true,
                        },
                      },
                    },
                  },
                },
              },
              assignment: {
                select: {
                  id: true,
                  maxPoints: true,
                  dueAt: true,
                  allowLate: true,
                  askRevisionReason: true,
                  submissionTypes: true,
                  maxFileSizeMB: true,
                  maxFiles: true,
                  rubric: true,
                  // Explicit select: a new column does NOT ride along for free, and
                  // a snapshot missing this would wipe the questions on restore.
                  questions: true,
                },
              },
              attachments: {
                orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
                select: {
                  id: true,
                  name: true,
                  fileName: true,
                  r2Key: true,
                  mime: true,
                  sizeBytes: true,
                  sortOrder: true,
                },
              },
            },
          },
        },
      },
    },
  });

  // Tệp cấp KHOÁ HỌC (D-329) — lessonId null, không nằm trong cây modules ở trên.
  const courseAttachments = await prisma.lessonAttachment.findMany({
    where: { courseId, lessonId: null },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      name: true,
      fileName: true,
      r2Key: true,
      mime: true,
      sizeBytes: true,
      sortOrder: true,
    },
  });

  const modules = await Promise.all(
    course.modules.map(async (mod) => ({
      ...mod,
      lessons: await Promise.all(
        mod.lessons.map(async (lesson): Promise<CourseBackupLesson> => {
          // Every body-carrying type, not just READING/ASSIGNMENT: a DISCUSSION
          // intro and a VIDEO/AUDIO instructions body live in the same R2 slot
          // and were silently dropped from snapshots before this.
          const content = lessonTypeHasBody(lesson.type)
            ? await readLessonContent(courseId, lesson.id)
            : undefined;
          return {
            ...lesson,
            ...(content !== undefined ? { content } : {}),
          } as CourseBackupLesson;
        }),
      ),
    })),
  );

  return {
    version: BACKUP_VERSION,
    courseId: course.id,
    courseTitle: course.title,
    exportedAt: new Date().toISOString(),
    modules,
    courseAttachments,
  } as CourseBackup;
}
