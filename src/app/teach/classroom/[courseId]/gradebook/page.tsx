import { Box } from "@mui/material";
import { buildGradebook } from "@/lib/gradebook";
import { getCourseOwner } from "@/lib/course-access";
import { getCatalog } from "@/lib/entitlements";
import { buildSnapshot } from "@/lib/entitlements-core";
import { OwnerEntitlementProvider } from "@/contexts/OwnerEntitlementContext";
import GradebookView from "@/app/teach/components/GradebookView";
import ModernEmptyState from "@/components/ModernEmptyState";
import { getT } from "@/i18n/server";
import { ChartBarIcon } from "@/components/icons";
import { requireClassroomAccess } from "../access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PAGE_SIZE = 20;

/**
 * Tab Sổ điểm — ma trận theo lớp.
 * §13.8 luật 3: lớp OPEN không có sổ điểm — empty state, không bảng trống.
 */
export default async function ClassroomGradebookPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ page?: string; class?: string }>;
}) {
  const { courseId } = await params;
  const { page: pageParam, class: classId } = await searchParams;
  const { course, activeClass } = await requireClassroomAccess(courseId, classId);
  const t = await getT();

  if (activeClass?.kind === "OPEN") {
    return (
      <Box sx={{ py: 2 }}>
        <ModernEmptyState
          icon={<ChartBarIcon size={32} />}
          description={t("teach.class.openNoGradebook")}
        />
      </Box>
    );
  }

  const page = Math.max(1, Number(pageParam) || 1);
  const [gb, owner, { catalog }] = await Promise.all([
    buildGradebook(courseId, {
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      ...(activeClass ? { classId: activeClass.id } : {}),
    }),
    getCourseOwner(courseId),
    getCatalog(),
  ]);

  const ownerSnapshot = buildSnapshot(catalog, {
    planKey: owner?.ownerTier ?? "free",
    isAdmin: false,
  });

  const basePath = `/teach/classroom/${courseId}/gradebook`;

  return (
    <OwnerEntitlementProvider snapshot={ownerSnapshot}>
      <GradebookView
        courseId={courseId}
        courseTitle={course.title}
        items={gb.items}
        students={gb.students}
        page={page}
        pageSize={PAGE_SIZE}
        total={gb.totalStudents}
        embedded
        basePath={basePath}
        paginationParams={activeClass ? { class: activeClass.id } : undefined}
        cellLinkBase={`/teach/classroom/${courseId}/lessons`}
      />
    </OwnerEntitlementProvider>
  );
}
