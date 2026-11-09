/**
 * Dựng "chương trình" của khoá học từ các module đã được server sắp xếp sẵn.
 * Hàm thuần, không phụ thuộc React để dùng lại ở server lẫn client.
 */
export interface OutlineLesson {
  id: string;
  title: string;
  type: string;
  number: number;
  hasContent: boolean;
}

export interface OutlineGroup {
  id: string | null;
  title: string | null;
  lessons: OutlineLesson[];
}

export interface OutlineChapter {
  id: string;
  title: string;
  number: number;
  lessonCount: number;
  groups: OutlineGroup[];
}

/** Bài học thô từ API: chưa có số thứ tự hiển thị và trạng thái nội dung. */
type RawLesson = { id: string; title: string; type: string; sectionId: string | null };

export function buildCourseOutline(
  modules: {
    id: string;
    title: string;
    lessons: { id: string; title: string; type: string; sectionId: string | null }[];
    sections: { id: string; title: string }[];
  }[],
  readiness: Record<string, boolean> | null,
): OutlineChapter[] {
  return modules.map((mod, index) => {
    const sectionIds = new Set(mod.sections.map((section) => section.id));

    // Bài chưa gắn chương — hoặc trỏ tới chương không còn tồn tại — rơi vào nhóm đầu.
    const unsectioned: RawLesson[] = [];
    const bySection = new Map<string, RawLesson[]>();
    for (const lesson of mod.lessons) {
      if (lesson.sectionId === null || !sectionIds.has(lesson.sectionId)) {
        unsectioned.push(lesson);
        continue;
      }
      const bucket = bySection.get(lesson.sectionId);
      if (bucket) bucket.push(lesson);
      else bySection.set(lesson.sectionId, [lesson]);
    }

    let number = 0;
    const toOutlineLesson = (lesson: RawLesson): OutlineLesson => {
      number += 1;
      return {
        id: lesson.id,
        title: lesson.title,
        type: lesson.type,
        number,
        // Chưa có dữ liệu "đã soạn nội dung" thì mặc định coi như đã có.
        hasContent: readiness ? readiness[lesson.id] !== false : true,
      };
    };

    const groups: OutlineGroup[] = [];
    if (unsectioned.length > 0) {
      groups.push({ id: null, title: null, lessons: unsectioned.map(toOutlineLesson) });
    }
    for (const section of mod.sections) {
      const lessons = bySection.get(section.id) ?? [];
      // Nhóm rỗng vẫn giữ lại để giáo viên thấy và thêm bài vào.
      groups.push({
        id: section.id,
        title: section.title,
        lessons: lessons.map(toOutlineLesson),
      });
    }

    return {
      id: mod.id,
      title: mod.title,
      number: index + 1,
      lessonCount: mod.lessons.length,
      groups,
    };
  });
}
