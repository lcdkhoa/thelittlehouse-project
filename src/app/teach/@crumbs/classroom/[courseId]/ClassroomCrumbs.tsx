import { requireClassroomAccess } from "@/app/teach/classroom/[courseId]/access";
import { ShellCrumbs } from "@/components/AppShell/ShellCrumbs";
import { getT } from "@/i18n/server";

export default async function ClassroomCrumbs({ courseId }: { courseId: string }) {
  const { course } = await requireClassroomAccess(courseId);
  const t = await getT();

  return (
    <ShellCrumbs
      items={[
        { label: t("teach.hub.navLabel"), href: "/teach/classroom" },
        { label: course.title },
      ]}
    />
  );
}
