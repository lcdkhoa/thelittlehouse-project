import { Box } from "@mui/material";
import ModernEmptyState from "@/components/ModernEmptyState";
import { CalendarIcon } from "@/components/icons";
import { OwnerEntitlementProvider } from "@/contexts/OwnerEntitlementContext";
import { getT } from "@/i18n/server";
import { getClassScheduleTree } from "@/lib/class-schedule-write";
import { getCourseOwner } from "@/lib/course-access";
import { getCatalog } from "@/lib/entitlements";
import { buildOwnerSnapshot } from "@/lib/entitlements-core";
import { requireClassroomAccess } from "../access";
import ClassScheduleView from "./ClassScheduleView";
import type { ScheduleRowDto } from "./schedule-types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Tab Lịch lớp — lịch khoá + ghi đè của lớp đang chọn (pha 3, P3-2). */
export default async function ClassroomSchedulePage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ class?: string }>;
}) {
  const { courseId } = await params;
  const { class: classId } = await searchParams;
  const { user, activeClass } = await requireClassroomAccess(courseId, classId);
  const t = await getT();

  if (!activeClass || activeClass.kind === "OPEN") {
    return (
      <Box sx={{ py: 2 }}>
        <ModernEmptyState
          icon={<CalendarIcon size={32} />}
          description={t("teach.class.schedule.openClassEmpty")}
        />
      </Box>
    );
  }

  const [tree, owner, { catalog }] = await Promise.all([
    getClassScheduleTree(activeClass.id),
    getCourseOwner(courseId),
    getCatalog(),
  ]);
  // Lock gates resolve on the course OWNER's tier, with admin bypass (D-219, D-487).
  const ownerSnapshot = buildOwnerSnapshot(catalog, owner?.ownerTier, user.role);
  const rows = JSON.parse(JSON.stringify(tree.rows)) as ScheduleRowDto[];

  return (
    <OwnerEntitlementProvider snapshot={ownerSnapshot}>
      <ClassScheduleView classId={activeClass.id} status={activeClass.status} rows={rows} />
    </OwnerEntitlementProvider>
  );
}
