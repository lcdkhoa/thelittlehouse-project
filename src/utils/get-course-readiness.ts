import "server-only";
import { prisma } from "@/lib/prisma";
import { objectExists } from "./cloudflare-bucket";
import { lessonContentKey } from "./lesson-content";
import type { SafeCourseDetail } from "./get-course";

/**
 * Per-lesson "has content" map for the authoring view, so the editor can show a
 * completeness bar and flag lessons that still need work. A lesson is "ready"
 * when, by type:
 *   READING    — a body document exists in R2
 *   VIDEO      — a videoUrl is set
 *   AUDIO      — an audioUrl is set
 *   QUIZ       — the quiz has at least one question
 *   ASSIGNMENT — an instructions body exists in R2 (same key as READING) OR the
 *                assignment has at least one writing question (D-256)
 *   DISCUSSION — always ready (no authored content needed)
 *
 * READING/ASSIGNMENT body checks hit R2 (HEAD, parallel). The whole computation is best-effort:
 * if anything throws (e.g. R2 misconfigured) it returns `null` and the editor
 * simply hides the completeness UI rather than breaking the page.
 */
export type LessonReadiness = Record<string, boolean>;

export async function getCourseReadiness(
  course: SafeCourseDetail,
): Promise<LessonReadiness | null> {
  try {
    const lessons = course.modules.flatMap((m) => m.lessons);

    // Quizzes with at least one question (single grouped query).
    const quizLessonIds = lessons.filter((l) => l.type === "QUIZ").map((l) => l.id);
    const quizzes = quizLessonIds.length
      ? await prisma.quiz.findMany({
          where: { lessonId: { in: quizLessonIds } },
          select: { lessonId: true, _count: { select: { questions: true } } },
        })
      : [];
    const quizReady = new Set(quizzes.filter((q) => q._count.questions > 0).map((q) => q.lessonId));

    // Assignments carrying at least one writing question (single grouped query).
    // `questions` is Json: null/[] both mean "none authored".
    const assignmentLessonIds = lessons.filter((l) => l.type === "ASSIGNMENT").map((l) => l.id);
    const assignments = assignmentLessonIds.length
      ? await prisma.assignment.findMany({
          where: { lessonId: { in: assignmentLessonIds } },
          select: { lessonId: true, questions: true },
        })
      : [];
    const assignmentHasQuestions = new Set(
      assignments
        .filter((a) => Array.isArray(a.questions) && a.questions.length > 0)
        .map((a) => a.lessonId),
    );

    // Lesson bodies in R2 (parallel HEAD requests). READING and ASSIGNMENT
    // (instructions) share the same `lessonContentKey`.
    const bodyLessons = lessons.filter((l) => l.type === "READING" || l.type === "ASSIGNMENT");
    const bodyEntries = await Promise.all(
      bodyLessons.map(
        async (l) => [l.id, await objectExists(lessonContentKey(course.id, l.id))] as const,
      ),
    );
    const bodyReady = new Map(bodyEntries);

    const map: LessonReadiness = {};
    for (const l of lessons) {
      map[l.id] =
        l.type === "DISCUSSION"
          ? true
          : l.type === "VIDEO"
            ? !!l.videoUrl
            : l.type === "AUDIO"
              ? !!l.audioUrl
              : l.type === "QUIZ"
                ? quizReady.has(l.id)
                : l.type === "ASSIGNMENT"
                  ? (bodyReady.get(l.id) ?? false) || assignmentHasQuestions.has(l.id)
                  : (bodyReady.get(l.id) ?? false);
    }
    return map;
  } catch {
    return null;
  }
}
