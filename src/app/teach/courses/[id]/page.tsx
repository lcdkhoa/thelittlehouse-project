import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser, isCourseTeacher } from "@/lib/auth";
import { pageTitleFromLabel } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import { getCourseDetailById } from "@/utils/get-course";
import { getCourseReadiness } from "@/utils/get-course-readiness";
import CourseEditor from "../../components/CourseEditor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const user = await getCurrentUser();
  const course = await getCourseDetailById(id, user);
  if (!course) return {};

  const allowed = user && (user.role === "admin" || (await isCourseTeacher(user.id, course.id)));
  if (!allowed) return {};

  return pageTitleFromLabel(course.title);
}

export default async function CourseEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  const course = await getCourseDetailById(id, user);
  if (!course) notFound();

  const allowed = user && (user.role === "admin" || (await isCourseTeacher(user.id, course.id)));
  if (!allowed) notFound();

  const readiness = await getCourseReadiness(course);

  // Controlled subject vocabulary for the category picker (grouped). See D-96.
  const categoryRows = await prisma.category.findMany({
    orderBy: [{ group: "asc" }, { sortOrder: "asc" }],
    select: { id: true, slug: true, name: true, group: true, groupName: true },
  });
  // Widen Prisma's Json `name`/`groupName` to the LocalizedString shape the editor
  // expects (the seed guarantees the { en, vi } form).
  const categories = JSON.parse(JSON.stringify(categoryRows));

  return <CourseEditor course={course} readiness={readiness} categories={categories} />;
}
