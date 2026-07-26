import "server-only";
import { notFound } from "next/navigation";
import { getCurrentUser, isCourseTeacher } from "@/lib/auth";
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
 */
export async function requireClassroomAccess(courseId: string) {
  const user = await getCurrentUser();
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: { id: true, title: true, slug: true, ownerId: true },
  });
  if (!course) notFound();

  const allowed = user && (user.role === "admin" || (await isCourseTeacher(user.id, course.id)));
  if (!allowed || !user) notFound();

  return { user, course };
}
