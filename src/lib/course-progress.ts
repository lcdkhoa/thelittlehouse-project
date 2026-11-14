import "server-only";
import { getClassMemberIds } from "./class-roster";
import { prisma } from "./prisma";

/**
 * Nguồn duy nhất cho tiến độ học tập của một khóa.
 *
 * Trước đây logic này nằm inline trong `/teach/students`; khu quản lý tập trung
 * cho giáo viên cần đúng con số đó ở bốn chỗ (card lớp ở tầng 1, "lớp đang tắc ở
 * đâu", "đường đi trong khóa" của một học sinh, và roster cũ) nên phải tách ra —
 * bốn bản sao của cùng một phép đếm là bốn cơ hội để chúng lệch nhau.
 */

export interface UserProgress {
  /** Số bài đã COMPLETED trong phạm vi khóa này. */
  completed: number;
  /** Bài học gần nhất (từ Enrollment), null nếu chưa bắt đầu. */
  lastLessonId: string | null;
}

export interface ModuleProgress {
  moduleId: string;
  title: string;
  sortOrder: number;
  totalLessons: number;
  /** Số học sinh đã hoàn thành TOÀN BỘ bài của module. */
  completedUsers: number;
}

export interface CourseProgress {
  totalLessons: number;
  lessonIds: string[];
  /** Số học sinh nằm trong phạm vi đang xét (toàn khóa, hoặc chỉ `userIds`). */
  totalStudents: number;
  byUser: Map<string, UserProgress>;
  byModule: ModuleProgress[];
}

/**
 * Tiến độ của một khóa.
 *
 * `userIds` thu hẹp phạm vi về đúng những học sinh cần tính (một trang roster,
 * hoặc một em duy nhất). Khi thu hẹp, `byModule.completedUsers` chỉ đếm trong tập
 * đó — đúng cho trang chi tiết một học sinh, nhưng đừng dùng con số ấy làm thống
 * kê toàn lớp.
 *
 * `classId` (pha 2): lấy thành viên lớp qua ClassMembership rồi lọc. Tham số thứ
 * hai vẫn nhận `string[]` cũ để tương thích ngược với caller hiện có.
 */
export async function getCourseProgress(
  courseId: string,
  userIdsOrOpts?: string[] | { classId?: string; userIds?: string[] },
): Promise<CourseProgress> {
  const opts = Array.isArray(userIdsOrOpts) ? { userIds: userIdsOrOpts } : (userIdsOrOpts ?? {});

  let userIds = opts.userIds;
  if (opts.classId) {
    const memberIds = await getClassMemberIds(opts.classId);
    userIds = opts.userIds ? memberIds.filter((id) => opts.userIds!.includes(id)) : memberIds;
  }

  const modules = await prisma.module.findMany({
    where: { courseId },
    orderBy: { sortOrder: "asc" },
    select: {
      id: true,
      title: true,
      sortOrder: true,
      lessons: { orderBy: { sortOrder: "asc" }, select: { id: true } },
    },
  });
  const lessonIds = modules.flatMap((m) => m.lessons.map((l) => l.id));

  // `userIds` rỗng nghĩa là "không ai" chứ không phải "tất cả" — findMany với
  // `in: []` trả về rỗng, đúng ý; nhưng bỏ hẳn query cho rẻ.
  const enrollments =
    userIds && userIds.length === 0
      ? []
      : await prisma.enrollment.findMany({
          where: { courseId, ...(userIds ? { userId: { in: userIds } } : {}) },
          select: { userId: true, lastLessonId: true },
        });
  // Có classId: phạm vi là thành viên lớp, không chỉ người còn Enrollment —
  // học sinh đã rời khoá vẫn còn ClassMembership để giữ hồ sơ.
  const ids = opts.classId ? (userIds ?? []) : enrollments.map((e) => e.userId);

  const rows =
    ids.length && lessonIds.length
      ? await prisma.lessonProgress.findMany({
          where: { status: "COMPLETED", userId: { in: ids }, lessonId: { in: lessonIds } },
          select: { userId: true, lessonId: true },
        })
      : [];

  const doneByUser = new Map<string, Set<string>>();
  for (const r of rows) {
    const set = doneByUser.get(r.userId) ?? new Set<string>();
    set.add(r.lessonId);
    doneByUser.set(r.userId, set);
  }

  const lastLessonByUser = new Map(enrollments.map((e) => [e.userId, e.lastLessonId] as const));
  const byUser = new Map<string, UserProgress>(
    ids.map((id) => [
      id,
      {
        completed: doneByUser.get(id)?.size ?? 0,
        lastLessonId: lastLessonByUser.get(id) ?? null,
      },
    ]),
  );

  const byModule: ModuleProgress[] = modules.map((m) => {
    const mLessonIds = m.lessons.map((l) => l.id);
    // Module rỗng KHÔNG tính là "ai cũng xong": 0 bài thì không có gì để xong, và
    // `every` trên mảng rỗng trả true nên phải chặn tay ở đây.
    const completedUsers = mLessonIds.length
      ? ids.filter((uid) => {
          const set = doneByUser.get(uid);
          return !!set && mLessonIds.every((id) => set.has(id));
        }).length
      : 0;
    return {
      moduleId: m.id,
      title: m.title,
      sortOrder: m.sortOrder,
      totalLessons: mLessonIds.length,
      completedUsers,
    };
  });

  return {
    totalLessons: lessonIds.length,
    lessonIds,
    totalStudents: opts.classId ? ids.length : enrollments.length,
    byUser,
    byModule,
  };
}

/**
 * Tóm tắt rẻ cho card lớp ở tầng 1 của khu quản lý.
 *
 * KHÔNG dùng `buildGradebook` ở đây: hàm đó là O(học sinh × hạng mục), gọi nó theo
 * vòng lặp qua các khóa sẽ làm chậm hẳn trang đầu tiên giáo viên nhìn thấy. Chi phí
 * ở đây là O(số khóa) phép đếm.
 */
export async function getCoursesProgressSummary(
  courseIds: string[],
): Promise<Map<string, { students: number; avgPercent: number }>> {
  const out = new Map<string, { students: number; avgPercent: number }>();
  if (!courseIds.length) return out;

  const modules = await prisma.module.findMany({
    where: { courseId: { in: courseIds } },
    select: { courseId: true, _count: { select: { lessons: true } } },
  });
  const lessonsByCourse = new Map<string, number>();
  for (const m of modules) {
    lessonsByCourse.set(m.courseId, (lessonsByCourse.get(m.courseId) ?? 0) + m._count.lessons);
  }

  const enrollGroups = await prisma.enrollment.groupBy({
    by: ["courseId"],
    where: { courseId: { in: courseIds } },
    _count: { _all: true },
  });
  const studentsByCourse = new Map(enrollGroups.map((g) => [g.courseId, g._count._all]));

  const completedCounts = await Promise.all(
    courseIds.map((id) =>
      prisma.lessonProgress.count({
        where: { status: "COMPLETED", lesson: { module: { courseId: id } } },
      }),
    ),
  );

  courseIds.forEach((id, i) => {
    const students = studentsByCourse.get(id) ?? 0;
    const lessons = lessonsByCourse.get(id) ?? 0;
    const denom = students * lessons;
    out.set(id, {
      students,
      // Tiến độ trung bình lớp = tổng bài đã xong / tổng bài lẽ ra phải xong.
      // Lớp chưa có học sinh hoặc khóa chưa có bài ⇒ 0%, không chia cho 0.
      avgPercent: denom > 0 ? Math.round((completedCounts[i] / denom) * 100) : 0,
    });
  });
  return out;
}
