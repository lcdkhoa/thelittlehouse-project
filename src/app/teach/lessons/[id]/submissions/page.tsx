import { notFound } from "next/navigation";
import { getCurrentUser, isCourseTeacher } from "@/lib/auth";
import { getTenantDb } from "@/lib/tenant/db";
import { runRequestTenant } from "@/lib/tenant/with-tenant";
import SubmissionsManager from "../../../components/SubmissionsManager";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RubricCriterion {
  title: string;
  description?: string;
  maxPoints: number;
}

async function SubmissionsPage$inner({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  const lesson = await getTenantDb().lesson.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      type: true,
      module: { select: { course: { select: { id: true, ownerId: true } } } },
      assignment: { select: { maxPoints: true, rubric: true } },
    },
  });
  if (!lesson) notFound();

  const allowed =
    user && (user.role === "admin" || (await isCourseTeacher(user.id, lesson.module.course.id)));
  if (!allowed) notFound();

  const rubric = (lesson.assignment?.rubric as { criteria: RubricCriterion[] } | null) ?? null;

  return (
    <SubmissionsManager
      lessonId={lesson.id}
      lessonTitle={lesson.title}
      maxPoints={lesson.assignment?.maxPoints ?? 100}
      rubric={rubric}
    />
  );
}

export default async function SubmissionsPage(...args: Parameters<typeof SubmissionsPage$inner>) {
  return runRequestTenant(() => SubmissionsPage$inner(...args));
}
