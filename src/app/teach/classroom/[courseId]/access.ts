import "server-only";
import { notFound } from "next/navigation";
import { cache } from "react";
import { getCurrentUser, isCourseTeacher } from "@/lib/auth";
import {
  listClasses,
  pickDefaultClass,
  resolveClassForCourse,
  type ClassSummary,
} from "@/lib/class-roster";
import { prisma } from "@/lib/prisma";

/**
 * Guard dùng chung cho mọi trang trong khu quản lý của MỘT lớp.
 *
 * Cho qua: chủ khóa, co-teacher đã ACCEPTED, và admin. Không đạt ⇒ `notFound()`
 * chứ không phải 403 — không tiết lộ rằng khóa đó có tồn tại. Cùng khuôn với
 * `teach/courses/[id]/gradebook/page.tsx`.
 *
 * Lưu ý: co-teacher đang ở trạng thái PENDING KHÔNG vào được đây; lời mời được
 * chấp nhận ở `/teach/courses/[id]`, đó vẫn là nơi duy nhất xử lý việc đó.
 *
 * S4 — `?class=` là dữ liệu do client gửi. Phải giải qua `resolveClassForCourse`
 * (kiểm `class.courseId === courseId`), không thì giáo viên khóa A đọc được roster
 * và sổ điểm lớp của khóa B chỉ bằng cách sửa query string.
 *
 * §13.8 luật 1 — mặc định: MANAGED ACTIVE → MANAGED vừa ENDED gần nhất → OPEN
 * (thứ tự đã sort trong `listClasses` / `pickDefaultClass`).
 */
export const requireClassroomAccess = cache(async function requireClassroomAccess(
  courseId: string,
  requestedClassId?: string,
) {
  const user = await getCurrentUser();
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: { id: true, title: true, slug: true, ownerId: true },
  });
  if (!course) notFound();

  const allowed = user && (user.role === "admin" || (await isCourseTeacher(user.id, course.id)));
  if (!allowed || !user) notFound();

  const classes: ClassSummary[] = await listClasses(course.id);
  const activeClass = requestedClassId
    ? await resolveClassForCourse(requestedClassId, course.id)
    : pickDefaultClass(classes);
  if (requestedClassId && !activeClass) notFound();

  return { user, course, classes, activeClass };
});
