import { notFound } from "next/navigation";
import { parseQuestions } from "@/lib/assignment-questions";
import { prisma } from "@/lib/prisma";
import { getOverdueStudentsForLesson } from "@/lib/teacher-hub";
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
  searchParams: Promise<{ submission?: string; student?: string }>;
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
  const { user, course } = await requireClassroomAccess(courseId);

  const overdueList = await getOverdueStudentsForLesson(user, lesson.id, new Date());
  const overdueStudents = overdueList.map((s) => ({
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
      courseId={course.id}
      courseTitle={course.title}
      maxPoints={lesson.assignment.maxPoints}
      dueAt={lesson.assignment.dueAt ? lesson.assignment.dueAt.toISOString() : null}
      rubric={rubric}
      questions={questions}
      overdueStudents={overdueStudents}
      initialSubmissionId={sp.submission ?? null}
      initialStudentId={sp.student ?? null}
    />
  );
}
