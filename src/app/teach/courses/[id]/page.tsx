import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getCourseDetailById } from "@/utils/get-course";
import CourseEditor from "../../components/CourseEditor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function CourseEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  const course = await getCourseDetailById(id);
  if (!course) notFound();

  const allowed = user && (user.role === "admin" || user.id === course.ownerId);
  if (!allowed) notFound();

  return <CourseEditor course={course} />;
}
