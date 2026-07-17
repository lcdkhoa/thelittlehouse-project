// Shared, isomorphic course-progress math (no "server-only" — used by both the
// server pages that fetch progress and the client components that render it).

export interface CourseProgress {
  total: number;
  completed: number;
  percent: number;
}

/**
 * Compute a course's completion from its flattened lessons and the set of the
 * user's completed lesson ids. `percent` is rounded 0–100.
 *
 * **Only `optional: false` lessons count** — this is the platform's one
 * definition of "complete" (D-203), matching cert issuance (`isCourseComplete`
 * in `cert-service.ts`) and the unenroll guard (D-151). A course with no
 * required lessons is 0%, never 100%, exactly as `isCourseComplete` returns
 * false for it.
 *
 * `optional` is REQUIRED on the lesson shape on purpose: a call site whose query
 * forgets to select it fails the build instead of silently counting optional
 * lessons again — which is how the two definitions drifted apart in the first place.
 */
export function computeCourseProgress(
  modules: { lessons: { id: string; optional: boolean }[] }[],
  completedLessonIds: Set<string>,
): CourseProgress {
  const lessons = modules.flatMap((m) => m.lessons).filter((l) => !l.optional);
  const total = lessons.length;
  if (total === 0) return { total: 0, completed: 0, percent: 0 };
  const completed = lessons.filter((l) => completedLessonIds.has(l.id)).length;
  const percent = Math.round((completed / total) * 100);
  return { total, completed, percent };
}
