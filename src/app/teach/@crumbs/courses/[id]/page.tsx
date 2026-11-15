import { RailCrumb, ShellCrumbs } from "@/components/AppShell/ShellCrumbs";
import { getT } from "@/i18n/server";
import { getCurrentUser, isCourseTeacher } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function CourseEditorCrumbsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return <RailCrumb />;

  let allowed = user.role === "admin" || (await isCourseTeacher(user.id, id));
  if (!allowed) {
    const invite = await prisma.courseTeacher.findUnique({
      where: { courseId_userId: { courseId: id, userId: user.id } },
      select: { status: true },
    });
    allowed = invite?.status === "PENDING";
  }

  if (!allowed) return <RailCrumb />;

  const course = await prisma.course.findUnique({
    where: { id },
    select: { title: true },
  });
  if (!course) return <RailCrumb />;

  const t = await getT();
  return (
    <ShellCrumbs
      items={[{ label: t("teach.nav.courses"), href: "/teach/courses" }, { label: course.title }]}
    />
  );
}
