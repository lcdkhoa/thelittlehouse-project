import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { pageTitleFromLabel } from "@/lib/page-metadata";
import { getCourseDetailById } from "@/utils/get-course";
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
  const course = await getCourseDetailById(id);
  if (!course) return {};

  const allowed = user && (user.role === "admin" || user.id === course.ownerId);
  if (!allowed) return {};

  return pageTitleFromLabel(course.title);
}

export default async function CourseEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  const course = await getCourseDetailById(id);
  if (!course) notFound();

  const allowed = user && (user.role === "admin" || user.id === course.ownerId);
  if (!allowed) notFound();

  return <CourseEditor course={course} />;
}
