import { notFound } from "next/navigation";
import { parseQuestions } from "@/lib/assignment-questions";
import { prisma } from "@/lib/prisma";
import SubmissionsManager from "@/app/teach/components/SubmissionsManager";
import { requireClassroomAccess } from "../../access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RubricCriterion {
  title: string;
  description?: string;
  maxPoints: number;
}

/**
 * Màn chấm bài của một bài học, đặt trong khu quản lý lớp.
 *
 * Dùng lại nguyên `SubmissionsManager` của trang cũ — phần chấm theo từng câu và
 * so với đáp án mẫu (D-256) đã chạy tốt, không viết lại. Ở đây chỉ thêm ngữ cảnh:
 * breadcrumb đủ đường về lớp, và mở sẵn đúng bài mà lối vào chỉ tới.
 */
export default async function ClassroomLessonSubmissionsPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string; lessonId: string }>;
  searchParams: Promise<{ submission?: string; student?: string }>;
}) {
  const { courseId, lessonId } = await params;
  await requireClassroomAccess(courseId);
  const sp = await searchParams;

  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: {
      id: true,
      title: true,
      module: { select: { courseId: true } },
      assignment: { select: { maxPoints: true, rubric: true, questions: true } },
    },
  });
  // Bài phải thuộc đúng khóa đang mở. Thiếu bước này thì đổi courseId trên URL sẽ
  // vẽ breadcrumb của lớp A quanh bài của lớp B — và người xem tin vào breadcrumb.
  if (!lesson || lesson.module.courseId !== courseId) notFound();

  const enrolledCount = await prisma.enrollment.count({ where: { courseId } });

  const rubric = (lesson.assignment?.rubric as { criteria: RubricCriterion[] } | null) ?? null;
  // Phía giáo viên nên đáp án mẫu vẫn giữ: đó là thứ dùng để đối chiếu khi chấm.
  const questions = parseQuestions(lesson.assignment?.questions);

  return (
    <SubmissionsManager
      lessonId={lesson.id}
      lessonTitle={lesson.title}
      maxPoints={lesson.assignment?.maxPoints ?? 100}
      rubric={rubric}
      questions={questions}
      enrolledCount={enrolledCount}
      initialSubmissionId={sp.submission ?? null}
      initialStudentId={sp.student ?? null}
      embedded
      heading={lesson.title}
    />
  );
}
