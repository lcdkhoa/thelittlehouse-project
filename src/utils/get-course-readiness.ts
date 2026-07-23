import "server-only";
import { getTenantDb } from "@/lib/tenant/db";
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
 *   DISCUSSION — always ready (no authored content needed)
 *
 * READING checks hit R2 (HEAD, parallel). The whole computation is best-effort:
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
      ? await getTenantDb().quiz.findMany({
          where: { lessonId: { in: quizLessonIds } },
          select: { lessonId: true, _count: { select: { questions: true } } },
        })
      : [];
    const quizReady = new Set(quizzes.filter((q) => q._count.questions > 0).map((q) => q.lessonId));

    // Reading bodies in R2 (parallel HEAD requests).
    const readingLessons = lessons.filter((l) => l.type === "READING");
    const readingEntries = await Promise.all(
      readingLessons.map(
        async (l) => [l.id, await objectExists(lessonContentKey(course.id, l.id))] as const,
      ),
    );
    const readingReady = new Map(readingEntries);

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
                : (readingReady.get(l.id) ?? false);
    }
    return map;
  } catch {
    return null;
  }
}
