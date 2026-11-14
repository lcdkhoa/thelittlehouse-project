import type { PlayerLesson, PlayerModule } from "./get-course-player";

function redactLesson(lesson: PlayerLesson, trialLessonId: string): PlayerLesson {
  if (lesson.id === trialLessonId) return lesson;
  return {
    ...lesson,
    videoUrl: null,
    bunnyVideoId: null,
    audioUrl: null,
    audioTranscript: null,
    attachments: [],
  };
}

/**
 * Che nội dung đa phương tiện và tệp đính kèm của các bài khác bài học thử (D-444).
 * Áp dụng cho cả hai mảng: `module.lessons` (phẳng) và `module.groups[].lessons` (theo nhóm).
 */
export function redactForTrial(modules: PlayerModule[], trialLessonId: string): PlayerModule[] {
  return modules.map((m) => ({
    ...m,
    groups: m.groups.map((g) => ({
      ...g,
      lessons: g.lessons.map((l) => redactLesson(l, trialLessonId)),
    })),
    lessons: m.lessons.map((l) => redactLesson(l, trialLessonId)),
  }));
}

/**
 * Link dẫn khách học thử tới đăng nhập để ghi danh vào khoá học (D-444).
 * Tham số `next` trỏ về lại trang tổng quan khoá `/courses/<slug>`.
 */
export function trialEnrollHref(slug: string): string {
  return `/login?next=${encodeURIComponent(`/courses/${slug}`)}`;
}
