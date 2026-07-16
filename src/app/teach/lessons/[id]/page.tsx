import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser, isCourseTeacher } from "@/lib/auth";
import { pageTitleFromLabel } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import LessonEditor from "../../components/LessonEditor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const user = await getCurrentUser();
  const lesson = await prisma.lesson.findUnique({
    where: { id },
    select: {
      title: true,
      module: { select: { course: { select: { id: true } } } },
    },
  });
  if (!lesson) return {};

  const allowed =
    user && (user.role === "admin" || (await isCourseTeacher(user.id, lesson.module.course.id)));
  if (!allowed) return {};

  return pageTitleFromLabel(lesson.title, "teach.lesson.editTitle");
}

export default async function LessonEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  const lesson = await prisma.lesson.findUnique({
    where: { id },
    include: {
      module: {
        select: {
          title: true,
          course: { select: { id: true, slug: true, ownerId: true } },
          sections: { orderBy: { sortOrder: "asc" }, select: { id: true, title: true } },
        },
      },
    },
  });
  if (!lesson) notFound();

  const allowed =
    user && (user.role === "admin" || (await isCourseTeacher(user.id, lesson.module.course.id)));
  if (!allowed) notFound();

  return (
    <LessonEditor
      lesson={{
        id: lesson.id,
        title: lesson.title,
        type: lesson.type,
        optional: lesson.optional,
        estimatedMinutes: lesson.estimatedMinutes,
        videoUrl: lesson.videoUrl,
        bunnyVideoId: lesson.bunnyVideoId,
        audioUrl: lesson.audioUrl,
        completionRule: lesson.completionRule,
        completionThreshold: lesson.completionThreshold,
        completionEnforced: lesson.completionEnforced,
        sectionId: lesson.sectionId,
        moduleTitle: lesson.module.title,
        courseId: lesson.module.course.id,
        courseSlug: lesson.module.course.slug,
      }}
      sections={lesson.module.sections}
    />
  );
}
