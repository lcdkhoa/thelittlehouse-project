import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { courseListWhere } from "@/utils/get-course";

/**
 * Dữ liệu cho một bề mặt duyệt catalog đã thu hẹp — trang môn
 * (`/courses/category/[slug]`) và trang cấp học (`/courses/level/[level]`).
 *
 * BẤT BIẾN: `courseListWhere(user)` LUÔN là vị từ thứ nhất và `extraWhere` đứng
 * CẠNH nó trong `AND`, không bao giờ thay thế. Viết tay một `where` khác ở route
 * là đường rò `DRAFT`/`PRIVATE` — mọi bề mặt duyệt phải đi qua đây.
 *
 * Hệ quả cố ý: số khoá học của một môn là **theo người xem** (giáo viên chủ khoá
 * thấy cả bản nháp của mình). Vì vậy trang gọi nó phải giữ `force-dynamic`; chỉ
 * taxonomy (`nav-categories.ts`) mới là thứ cache được.
 *
 * Cột chọn khớp `/courses` (`courses/page.tsx`) vì cùng render `CourseCard`.
 */

export type BrowseViewer = { id: string; email: string; role: string } | null;

export type BrowseCollection = {
  courses: unknown[];
  completedLessonIds: string[];
  favoritedCourseIds: string[];
};

export async function getBrowseCollection(
  user: BrowseViewer,
  extraWhere: Prisma.CourseWhereInput,
): Promise<BrowseCollection> {
  const courses = await prisma.course.findMany({
    where: { AND: [courseListWhere(user), extraWhere] },
    select: {
      id: true,
      slug: true,
      title: true,
      excerpt: true,
      coverImage: true,
      coverPosition: true,
      category: { select: { slug: true, name: true } },
      level: true,
      tags: true,
      accentKey: true,
      visibility: true,
      sortOrder: true,
      createdAt: true,
      updatedAt: true,
      owner: { select: { name: true, image: true } },
      modules: {
        orderBy: { sortOrder: "asc" },
        select: {
          id: true,
          lessons: {
            orderBy: { sortOrder: "asc" },
            select: { id: true, estimatedMinutes: true, optional: true },
          },
        },
      },
      // Khách chưa đăng nhập không có enrollment nào để kéo — `false` cắt hẳn
      // quan hệ thay vì trả mảng rỗng qua một vòng join thừa.
      enrollments: user
        ? { where: { userId: user.id }, select: { id: true, enrolledAt: true, lastLessonId: true } }
        : false,
    },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });

  const completedLessonIds = user
    ? (
        await prisma.lessonProgress.findMany({
          where: { userId: user.id, status: "COMPLETED" },
          select: { lessonId: true },
        })
      ).map((r: { lessonId: string }) => r.lessonId)
    : [];

  const favoritedCourseIds = user
    ? (
        await prisma.courseFavorite.findMany({
          where: { userId: user.id },
          select: { courseId: true },
        })
      ).map((f: { courseId: string }) => f.courseId)
    : [];

  // Date → chuỗi cho ranh giới server→client, giống `/courses` (page.tsx).
  return {
    courses: JSON.parse(JSON.stringify(courses)),
    completedLessonIds,
    favoritedCourseIds,
  };
}
