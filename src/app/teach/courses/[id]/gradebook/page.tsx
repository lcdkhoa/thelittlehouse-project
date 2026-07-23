import { notFound } from "next/navigation";
import { getCurrentUser, isCourseTeacher } from "@/lib/auth";
import { buildGradebook } from "@/lib/gradebook";
import { getTenantDb } from "@/lib/tenant/db";
import { runRequestTenant } from "@/lib/tenant/with-tenant";
import GradebookView from "../../../components/GradebookView";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PAGE_SIZE = 20;

async function GradebookPage$inner({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { id } = await params;
  const { page: pageParam } = await searchParams;
  const user = await getCurrentUser();
  const course = await getTenantDb().course.findUnique({
    where: { id },
    select: { id: true, title: true, ownerId: true },
  });
  if (!course) notFound();

  const allowed = user && (user.role === "admin" || (await isCourseTeacher(user.id, course.id)));
  if (!allowed) notFound();

  const page = Math.max(1, Number(pageParam) || 1);
  const gb = await buildGradebook(id, { skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE });

  return (
    <GradebookView
      courseId={id}
      courseTitle={course.title}
      items={gb.items}
      students={gb.students}
      page={page}
      pageSize={PAGE_SIZE}
      total={gb.totalStudents}
    />
  );
}

export default async function GradebookPage(...args: Parameters<typeof GradebookPage$inner>) {
  return runRequestTenant(() => GradebookPage$inner(...args));
}
