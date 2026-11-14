import { notFound } from "next/navigation";
import { parseQuestions } from "@/lib/assignment-questions";
import { prisma } from "@/lib/prisma";
import { getOverdueStudentsForLesson } from "@/lib/teacher-hub";
import { getClassMemberIds } from "@/lib/class-roster";
import { requireClassroomAccess } from "@/app/teach/classroom/[courseId]/access";
import GradingDesk from "@/app/teach/components/grading/GradingDesk";
import type { RubricCriterion } from "@/app/teach/components/grading/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function GradingPage({
  params,
  searchParams,
}: {
  params: Promise<{ lessonId: string }>;
  searchParams: Promise<{ submission?: string; student?: string; class?: string }>;
}) {
  const { lessonId } = await params;
  const sp = await searchParams;

  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: {
      id: true,
      title: true,
      module: {
        select: {
          courseId: true,
        },
      },
      assignment: {
        select: {
          id: true,
          maxPoints: true,
          dueAt: true,
          rubric: true,
          questions: true,
        },
      },
    },
  });

  if (!lesson || !lesson.assignment) {
    notFound();
  }

  const courseId = lesson.module.courseId;
  const { user, course, activeClass } = await requireClassroomAccess(courseId, sp.class);

  const overdueList = await getOverdueStudentsForLesson(user, lesson.id, new Date());
  // Chỉ lọc khi giáo viên chọn lớp qua ?class=; lớp mặc định của helper không được lọc.
  const filter = sp.class ? activeClass : null;
  let filteredOverdueList = overdueList;
  if (filter) {
    const classMembers = new Set(await getClassMemberIds(filter.id));
    filteredOverdueList = overdueList.filter((s) => classMembers.has(s.userId));
  }
  const overdueStudents = filteredOverdueList.map((s) => ({
    userId: s.userId,
    name: s.name,
    dueAt: s.dueAt.toISOString(),
  }));

  const rubric = (lesson.assignment.rubric as { criteria: RubricCriterion[] } | null) ?? null;
  const questions = parseQuestions(lesson.assignment.questions);

  return (
    <GradingDesk
      lessonId={lesson.id}
      lessonTitle={lesson.title}
      courseTitle={course.title}
      maxPoints={lesson.assignment.maxPoints}
      dueAt={lesson.assignment.dueAt ? lesson.assignment.dueAt.toISOString() : null}
      rubric={rubric}
      questions={questions}
      overdueStudents={overdueStudents}
      classFilter={filter ? { id: filter.id, title: filter.title } : null}
      initialSubmissionId={sp.submission ?? null}
      initialStudentId={sp.student ?? null}
    />
  );
}
