// Shared, isomorphic course-progress math (no "server-only" — used by both the
// server pages that fetch progress and the client components that render it).

export interface CourseProgress {
  total: number;
  completed: number;
  percent: number;
}

/**
 * Compute a course's completion from its flattened lessons and the set of the
 * user's completed lesson ids. `percent` is rounded 0–100; an empty course is 0%.
 */
export function computeCourseProgress(
  modules: { lessons: { id: string }[] }[],
  completedLessonIds: Set<string>,
): CourseProgress {
  const lessons = modules.flatMap((m) => m.lessons);
  const total = lessons.length;
  if (total === 0) return { total: 0, completed: 0, percent: 0 };
  const completed = lessons.filter((l) => completedLessonIds.has(l.id)).length;
  const percent = Math.round((completed / total) * 100);
  return { total, completed, percent };
}
