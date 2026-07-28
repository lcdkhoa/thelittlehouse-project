import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Chuyển hướng cũ → mới (D-283). Màn chấm bài nay sống trong khu quản lý lớp,
 * tại `/teach/classroom/[courseId]/lessons/[lessonId]`, vốn dùng lại ĐÚNG cùng
 * một `SubmissionsManager` nhưng còn nhận thêm `?submission=` để hàng đợi chấm
 * bấm thẳng vào một bài — tức là bản mới bao trùm bản cũ.
 *
 * Trang này không còn lối vào nào trong sản phẩm từ D-257, nhưng vẫn giữ lại
 * dưới dạng chuyển hướng vì giáo viên có thể đã đánh dấu (bookmark) đường cũ.
 * KHÔNG kiểm tra quyền ở đây: trang đích `requireClassroomAccess` mới là chốt,
 * và chuyển hướng không tiết lộ gì hơn ngoài việc bài học có tồn tại hay không.
 */
export default async function LegacySubmissionsRedirect({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const lesson = await prisma.lesson.findUnique({
    where: { id },
    select: { id: true, module: { select: { courseId: true } } },
  });
  if (!lesson) notFound();

  redirect(`/teach/classroom/${lesson.module.courseId}/lessons/${lesson.id}`);
}
