/**
 * Hằng và parser dùng chung cho khu quản lý lớp. Không `server-only`: cả
 * `RosterTable` (client) và các page (server) đều import.
 */

/** Dưới ngưỡng này (% bài đã hoàn thành) thì coi học sinh là đang tụt lại so với lớp. */
export const BEHIND_PERCENT = 40;

export function isBehind(percent: number): boolean {
  return percent < BEHIND_PERCENT;
}

const ROSTER_FILTERS = { behind: "behind", missing: "hasMissing" } as const;
const LESSON_FILTERS = { "need-grading": "needGrading" } as const;

/** `?filter=` của tab Học sinh → khóa bucket tiến độ của `RosterTable`. Giá trị lạ → undefined. */
export function rosterFilterFromQuery(
  raw: string | undefined,
): "behind" | "hasMissing" | undefined {
  return raw && Object.hasOwn(ROSTER_FILTERS, raw)
    ? ROSTER_FILTERS[raw as keyof typeof ROSTER_FILTERS]
    : undefined;
}

/** `?filter=` của tab Bài học → chế độ lọc ban đầu của `LessonStatsTable`. Giá trị lạ → undefined. */
export function lessonFilterFromQuery(raw: string | undefined): "needGrading" | undefined {
  return raw && Object.hasOwn(LESSON_FILTERS, raw)
    ? LESSON_FILTERS[raw as keyof typeof LESSON_FILTERS]
    : undefined;
}
