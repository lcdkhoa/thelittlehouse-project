import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Chuyển hướng route cũ `/teach/classroom/[courseId]/lessons/[lessonId]`
 * sang màn chấm bài toàn trang mới tại `/teach/grading/[lessonId]` (D-433),
 * giữ nguyên query parameters (`submission`, `student`).
 */
export default async function ClassroomLessonSubmissionsPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string; lessonId: string }>;
  searchParams: Promise<{ submission?: string; student?: string }>;
}) {
  const { courseId, lessonId } = await params;
  const sp = await searchParams;

  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: {
      id: true,
      module: { select: { courseId: true } },
    },
  });
  if (!lesson || lesson.module.courseId !== courseId) notFound();

  const qs = new URLSearchParams();
  if (sp.submission) qs.set("submission", sp.submission);
  if (sp.student) qs.set("student", sp.student);
  const qStr = qs.toString();

  redirect(`/teach/grading/${lesson.id}${qStr ? `?${qStr}` : ""}`);
}
