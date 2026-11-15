import { requireClassroomAccess } from "@/app/teach/classroom/[courseId]/access";
import { RailCrumb, ShellCrumbs } from "@/components/AppShell/ShellCrumbs";
import { getT } from "@/i18n/server";
import { prisma } from "@/lib/prisma";

export default async function GradingCrumbsPage({
  params,
}: {
  params: Promise<{ lessonId: string }>;
}) {
  const { lessonId } = await params;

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
    },
  });

  if (!lesson) {
    return <RailCrumb />;
  }

  try {
    await requireClassroomAccess(lesson.module.courseId);
  } catch {
    return <RailCrumb />;
  }

  const t = await getT();

  return (
    <ShellCrumbs
      items={[{ label: t("teach.nav.today"), href: "/teach" }, { label: lesson.title }]}
    />
  );
}
