import "server-only";
import { Prisma } from "@prisma/client";
import { syncBodyMediaRefs } from "@/lib/media-body-refs";
import { collectBodyMediaUrls, collectQuestionMediaUrls } from "@/lib/media-ref-keys";
import { prisma } from "@/lib/prisma";
import { attachmentObjectSize } from "@/utils/attachment-content";
import { deleteLessonContent, writeLessonContent } from "@/utils/lesson-content";
import { lessonTypeHasBody } from "@/lib/validation";
import type { CourseBackup, CourseBackupLesson } from "@/lib/course-backup-schema";
import {
  diffCourseBackup,
  type CourseBackupDiff,
  type CurrentTree,
} from "@/lib/course-backup-diff";

/**
 * Restore a course to a backup snapshot via ID-preserving diff-sync (never
 * delete-then-recreate the whole tree) — see the "Restore mechanism" decision
 * in docs/superpowers/specs/2026-07-06-course-backup-restore-design.md.
 *
 * Module/Section/Lesson ids are always preserved (update-in-place) because
 * LessonProgress/QuizAttempt/DiscussionMessage/ModuleUnlock/LessonNote all
 * cascade off Lesson/Module — recreating with fresh ids would silently wipe
 * every learner's progress for unrelated, unchanged lessons.
 *
 * Quiz/Question/QuestionOption are upserted by the lesson's quiz (unique
 * lessonId) then delete-all + recreate questions underneath. Restore keeps
 * the pre-D-488 delete-and-recreate on purpose (a restore is a deliberate
 * overwrite), whereas live `PUT /api/lessons/[id]/quiz` now diff-updates by
 * id (D-488).
 *
 * Assignment is upserted by lessonId (never delete+recreate) because
 * `Submission.assignmentId` cascades — losing that row would delete a
 * student's actual submitted work.
 */

interface RestoreState {
  currentTree: CurrentTree;
  moduleIds: Set<string>;
  sectionIdsByModule: Map<string, Set<string>>;
  lessonIds: Set<string>;
  lessonHasQuiz: Set<string>;
  lessonHasAssignment: Set<string>;
}

async function fetchRestoreState(courseId: string): Promise<RestoreState> {
  const modules = await prisma.module.findMany({
    where: { courseId },
    select: {
      id: true,
      title: true,
      sections: { select: { id: true } },
      lessons: {
        select: {
          id: true,
          title: true,
          quiz: { select: { id: true } },
          assignment: { select: { id: true } },
        },
      },
    },
  });

  const sectionIdsByModule = new Map<string, Set<string>>();
  const lessonHasQuiz = new Set<string>();
  const lessonHasAssignment = new Set<string>();
  const lessonIds = new Set<string>();

  for (const m of modules) {
    sectionIdsByModule.set(m.id, new Set(m.sections.map((s) => s.id)));
    for (const l of m.lessons) {
      lessonIds.add(l.id);
      if (l.quiz) lessonHasQuiz.add(l.id);
      if (l.assignment) lessonHasAssignment.add(l.id);
    }
  }

  return {
    currentTree: {
      modules: modules.map((m) => ({
        id: m.id,
        title: m.title,
        lessons: m.lessons.map((l) => ({ id: l.id, title: l.title })),
      })),
    },
    moduleIds: new Set(modules.map((m) => m.id)),
    sectionIdsByModule,
    lessonIds,
    lessonHasQuiz,
    lessonHasAssignment,
  };
}

function hasReadableBody(lesson: CourseBackupLesson): boolean {
  return lessonTypeHasBody(lesson.type);
}

const ATTACHMENT_SIZE_CONCURRENCY = 8;

/**
 * Kích cỡ THẬT trên R2 cho từng tệp đính kèm (D-329) — chỉ để điền `sizeBytes`,
 * KHÔNG phải điều kiện để restore thành công. `attachmentObjectSize` chỉ trả
 * null khi 404; 403/5xx/throttle thì NÉM, nên một cú hiccup của R2 không được
 * phép làm hỏng cả lượt restore (trước đây restore không cần R2 cho tệp). Rơi
 * về null ⇒ dùng `sizeBytes` trong file, đúng như trước.
 *
 * Chạy theo lô 8: backup lớn không bắn hàng trăm HEAD song song vào R2.
 */
async function fetchAttachmentSizes(
  entries: readonly { r2Key: string }[],
): Promise<(number | null)[]> {
  const sizes: (number | null)[] = [];
  for (let i = 0; i < entries.length; i += ATTACHMENT_SIZE_CONCURRENCY) {
    const chunk = entries.slice(i, i + ATTACHMENT_SIZE_CONCURRENCY);
    const chunkSizes = await Promise.all(
      chunk.map((a) => attachmentObjectSize(a.r2Key).catch(() => null)),
    );
    for (const size of chunkSizes) sizes.push(size);
  }
  return sizes;
}

/** Compute the diff without writing anything — used by the preview endpoint. */
export async function previewCourseBackupRestore(
  courseId: string,
  backup: CourseBackup,
): Promise<CourseBackupDiff> {
  const state = await fetchRestoreState(courseId);
  return diffCourseBackup(state.currentTree, backup);
}

export function clampSortOrder(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(9999, Math.trunc(n)));
}

/** Execute the diff-sync restore in one transaction, then reconcile R2. */
export async function restoreCourseBackup(
  courseId: string,
  backup: CourseBackup,
): Promise<CourseBackupDiff> {
  const state = await fetchRestoreState(courseId);
  const diff = diffCourseBackup(state.currentTree, backup);
  // Quota của tệp đính kèm phục hồi luôn tính cho CHỦ KHOÁ hiện tại, không phải
  // ai đó đã upload lúc backup được tạo (D-329).
  const { ownerId } = await prisma.course.findUniqueOrThrow({
    where: { id: courseId },
    select: { ownerId: true },
  });

  // R2 writes BEFORE the DB transaction: idempotent (same key), so a failure
  // here aborts before any Postgres row is touched (fail-fast, no partial DB
  // mutation to roll back).
  for (const mod of backup.modules) {
    for (const lesson of mod.lessons) {
      if (hasReadableBody(lesson) && lesson.content !== undefined) {
        await writeLessonContent(courseId, lesson.id, lesson.content);
      }
    }
  }

  const attachmentEntries = [
    ...(backup.courseAttachments ?? []).map((a) => ({ ...a, lessonId: null as string | null })),
    ...backup.modules.flatMap((m) =>
      m.lessons.flatMap((l) => (l.attachments ?? []).map((a) => ({ ...a, lessonId: l.id }))),
    ),
  ];
  const attachmentSizes = await fetchAttachmentSizes(attachmentEntries);

  await prisma.$transaction(
    async (tx) => {
      // ── Deletions (module cascade handles most of a removed module's
      // children; the explicit lesson delete is a safety net for lessons
      // removed from a module that itself survives). ──
      if (diff.modules.removed.length) {
        await tx.module.deleteMany({
          where: { id: { in: diff.modules.removed.map((m) => m.id) } },
        });
      }
      if (diff.lessons.removed.length) {
        await tx.lesson.deleteMany({
          where: { id: { in: diff.lessons.removed.map((l) => l.id) } },
        });
      }

      // Tệp đính kèm: xoá hết của khoá rồi tạo lại từ file. Xoá trước là BẮT
      // BUỘC — `r2Key` là unique, nên tạo lại một row cùng key khi row cũ còn
      // sống sẽ P2002. Chỉ xoá ROW, KHÔNG xoá object R2: file backup trỏ lại
      // đúng object đó, xoá bits là tự phá bản restore của chính mình.
      await tx.lessonAttachment.deleteMany({ where: { courseId } });

      for (const mod of backup.modules) {
        const moduleData = {
          title: mod.title,
          summary: mod.summary,
          sortOrder: clampSortOrder(mod.sortOrder),
          passwordHash: mod.passwordHash,
          availableFrom: mod.availableFrom,
          availableUntil: mod.availableUntil,
        };
        if (state.moduleIds.has(mod.id)) {
          await tx.module.update({ where: { id: mod.id }, data: moduleData });
        } else {
          await tx.module.create({ data: { id: mod.id, courseId, ...moduleData } });
        }

        // ── Sections, scoped to this module ──
        const currentSectionIds = state.sectionIdsByModule.get(mod.id) ?? new Set<string>();
        const backupSectionIds = new Set(mod.sections.map((s) => s.id));
        const removedSectionIds = [...currentSectionIds].filter((id) => !backupSectionIds.has(id));
        if (removedSectionIds.length) {
          await tx.section.deleteMany({ where: { id: { in: removedSectionIds } } });
        }
        for (const section of mod.sections) {
          const data = {
            title: section.title,
            sortOrder: clampSortOrder(section.sortOrder),
            // Khoá truy cập (D-410). File cũ không có ⇒ null: restore đưa nhóm về đúng
            // trạng thái của bản sao, tức không khoá.
            passwordHash: section.passwordHash ?? null,
            availableFrom: section.availableFrom ?? null,
            availableUntil: section.availableUntil ?? null,
          };
          if (currentSectionIds.has(section.id)) {
            await tx.section.update({ where: { id: section.id }, data });
          } else {
            await tx.section.create({ data: { id: section.id, moduleId: mod.id, ...data } });
          }
        }

        // ── Lessons ──
        for (const lesson of mod.lessons) {
          const lessonData = {
            moduleId: mod.id,
            sectionId: lesson.sectionId,
            title: lesson.title,
            type: lesson.type,
            sortOrder: clampSortOrder(lesson.sortOrder),
            optional: lesson.optional,
            estimatedMinutes: lesson.estimatedMinutes,
            videoUrl: lesson.videoUrl,
            audioUrl: lesson.audioUrl ?? null,
            completionRule: lesson.completionRule,
            completionThreshold: lesson.completionThreshold,
            completionEnforced: lesson.completionEnforced,
            passwordHash: lesson.passwordHash ?? null,
            availableFrom: lesson.availableFrom ?? null,
            availableUntil: lesson.availableUntil ?? null,
          };
          if (state.lessonIds.has(lesson.id)) {
            await tx.lesson.update({
              where: { id: lesson.id },
              data: {
                ...lessonData,
                ...(lesson.discussionFields !== undefined
                  ? { discussionFields: lesson.discussionFields ?? Prisma.JsonNull }
                  : {}),
              },
            });
          } else {
            await tx.lesson.create({
              data: {
                id: lesson.id,
                ...lessonData,
                discussionFields: lesson.discussionFields ?? Prisma.JsonNull,
              },
            });
          }

          // Quiz: upsert by lessonId (preserves Quiz.id), then delete-all +
          // recreate questions/options underneath — identical to the live
          // PUT /api/lessons/[id]/quiz save path.
          if (lesson.quiz) {
            const q = lesson.quiz;
            const quiz = await tx.quiz.upsert({
              where: { lessonId: lesson.id },
              update: {
                passingScore: q.passingScore,
                required: q.required,
                timeLimitSeconds: q.timeLimitSeconds,
                shuffleQuestions: q.shuffleQuestions,
                shuffleOptions: q.shuffleOptions,
                askRetakeReflection: q.askRetakeReflection ?? false,
                poolSize: q.poolSize,
              },
              create: {
                lessonId: lesson.id,
                passingScore: q.passingScore,
                required: q.required,
                timeLimitSeconds: q.timeLimitSeconds,
                shuffleQuestions: q.shuffleQuestions,
                shuffleOptions: q.shuffleOptions,
                askRetakeReflection: q.askRetakeReflection ?? false,
                poolSize: q.poolSize,
              },
            });
            await tx.question.deleteMany({ where: { quizId: quiz.id } });
            for (const question of q.questions) {
              await tx.question.create({
                data: {
                  quizId: quiz.id,
                  prompt: question.prompt,
                  type: question.type,
                  explanation: question.explanation ?? null,
                  points: question.points,
                  sortOrder: question.sortOrder,
                  atSeconds: question.atSeconds ?? null,
                  data: question.data ? (question.data as Prisma.InputJsonValue) : Prisma.JsonNull,
                  mediaUrl: question.mediaUrl ?? null,
                  mediaKind: question.mediaKind ?? null,
                  options: {
                    create: question.options.map((o) => ({
                      text: o.text,
                      isCorrect: o.isCorrect,
                      sortOrder: o.sortOrder,
                      mediaUrl: o.mediaUrl ?? null,
                      mediaKind: o.mediaKind ?? null,
                    })),
                  },
                },
              });
            }
          } else if (state.lessonHasQuiz.has(lesson.id)) {
            await tx.quiz.deleteMany({ where: { lessonId: lesson.id } });
          }

          // Assignment: upsert by lessonId — NEVER delete+recreate (would
          // cascade-delete Submission rows, i.e. a student's turned-in work).
          if (lesson.assignment) {
            const a = lesson.assignment;
            const data = {
              maxPoints: a.maxPoints,
              dueAt: a.dueAt,
              allowLate: a.allowLate,
              askRevisionReason: a.askRevisionReason ?? false,
              submissionTypes: a.submissionTypes,
              maxFileSizeMB: a.maxFileSizeMB,
              maxFiles: a.maxFiles,
              rubric: a.rubric ? (a.rubric as Prisma.InputJsonValue) : Prisma.JsonNull,
              questions: a.questions ? (a.questions as Prisma.InputJsonValue) : Prisma.JsonNull,
            };
            await tx.assignment.upsert({
              where: { lessonId: lesson.id },
              update: data,
              create: { lessonId: lesson.id, ...data },
            });
          } else if (state.lessonHasAssignment.has(lesson.id)) {
            await tx.assignment.deleteMany({ where: { lessonId: lesson.id } });
          }
        }
      }

      // Tạo lại SAU khi module/lesson đã tồn tại (FK courseId/lessonId).
      const attachmentRows = attachmentEntries.map((a, index) => {
        const realSize = attachmentSizes[index];
        return {
          id: a.id,
          courseId,
          lessonId: a.lessonId,
          name: a.name,
          fileName: a.fileName,
          r2Key: a.r2Key,
          mime: a.mime,
          sizeBytes: typeof realSize === "number" ? realSize : a.sizeBytes,
          sortOrder: a.sortOrder,
          ownerId,
        };
      });
      if (attachmentRows.length > 0) {
        await tx.lessonAttachment.createMany({ data: attachmentRows });
      }
    },
    { timeout: 30_000 },
  );

  // Index tham chiếu media SAU khi transaction commit (spec 2026-08-08 §7, pha C).
  // BẮT BUỘC phải sau: `MediaBodyRef.lessonId` là FK, và bài học restore vừa TẠO
  // chưa tồn tại trước khi commit. Bài học bị xoá thì cascade tự dọn ref.
  //
  // Restore chính là chỗ ref chéo chủ sở hữu sinh ra (nó copy `mediaUrl` nguyên
  // văn), nên index đúng ở đây là điều kiện để `findUsage` liệt kê được — dưới
  // cùng cái cổng quyền của `gateCandidates`, không có đường vòng nào.
  for (const mod of backup.modules) {
    for (const lesson of mod.lessons) {
      await syncBodyMediaRefs(
        { source: "BODY", lessonId: lesson.id },
        hasReadableBody(lesson) && lesson.content !== undefined
          ? collectBodyMediaUrls(lesson.content)
          : [],
      );
      await syncBodyMediaRefs(
        { source: "QUIZ", lessonId: lesson.id },
        lesson.quiz ? collectQuestionMediaUrls(lesson.quiz.questions) : [],
      );
      // Đóng dấu SAU khi index xong, đúng thứ tự của đường lưu thường.
      await prisma.lesson.update({
        where: { id: lesson.id },
        data: { bodyIndexedAt: new Date() },
      });
    }
  }

  // R2 cleanup, best-effort, after the DB commit — an orphaned blob is wasted
  // storage, not a correctness problem, so failures here are logged only.
  await Promise.all(
    diff.lessons.removed.map((l) =>
      deleteLessonContent(courseId, l.id).catch((err) =>
        console.error("[course-backup-restore] R2 cleanup failed for lesson", l.id, err),
      ),
    ),
  );

  return diff;
}
