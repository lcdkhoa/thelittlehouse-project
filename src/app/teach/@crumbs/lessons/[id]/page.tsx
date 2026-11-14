import { RailCrumb, ShellCrumbs } from "@/components/AppShell/ShellCrumbs";
import { getT } from "@/i18n/server";
import { getCurrentUser, isCourseTeacher } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function LessonEditorCrumbsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return <RailCrumb />;

  const lesson = await prisma.lesson.findUnique({
    where: { id },
    select: {
      title: true,
      module: {
        select: {
          course: {
            select: { id: true, title: true },
          },
        },
      },
    },
  });
  if (!lesson) return <RailCrumb />;

  const courseId = lesson.module.course.id;
  const allowed = user.role === "admin" || (await isCourseTeacher(user.id, courseId));
  if (!allowed) return <RailCrumb />;

  const t = await getT();
  return (
    <ShellCrumbs
      items={[
        { label: t("teach.nav.courses"), href: "/teach/courses" },
        { label: lesson.module.course.title, href: `/teach/courses/${courseId}` },
        { label: lesson.title },
      ]}
    />
  );
}
