import { notFound } from "next/navigation";
import { parseQuestions } from "@/lib/assignment-questions";
import { getCurrentUser, isCourseTeacher } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import SubmissionsManager from "../../../components/SubmissionsManager";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RubricCriterion {
  title: string;
  description?: string;
  maxPoints: number;
}

export default async function SubmissionsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  const lesson = await prisma.lesson.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      type: true,
      module: { select: { course: { select: { id: true, ownerId: true } } } },
      assignment: { select: { maxPoints: true, rubric: true, questions: true } },
    },
  });
  if (!lesson) notFound();

  const allowed =
    user && (user.role === "admin" || (await isCourseTeacher(user.id, lesson.module.course.id)));
  if (!allowed) notFound();

  const rubric = (lesson.assignment?.rubric as { criteria: RubricCriterion[] } | null) ?? null;
  // Teacher-side, so the sample answers stay on: they are the reference used
  // while grading (D-256).
  const questions = parseQuestions(lesson.assignment?.questions);

  return (
    <SubmissionsManager
      lessonId={lesson.id}
      lessonTitle={lesson.title}
      maxPoints={lesson.assignment?.maxPoints ?? 100}
      rubric={rubric}
      questions={questions}
    />
  );
}
