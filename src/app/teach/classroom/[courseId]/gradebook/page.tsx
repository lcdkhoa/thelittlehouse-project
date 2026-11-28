import { Box } from "@mui/material";
import { buildGradebook, getClassPendingGrading } from "@/lib/gradebook";
import { getCourseProgress } from "@/lib/course-progress";
import { getClassMemberIds } from "@/lib/class-roster";
import { getCodeMap } from "@/lib/student-code-service";
import { getCourseOwner } from "@/lib/course-access";
import { getCatalog } from "@/lib/entitlements";
import { buildSnapshot } from "@/lib/entitlements-core";
import { OwnerEntitlementProvider } from "@/contexts/OwnerEntitlementContext";
import GradebookView from "@/app/teach/components/GradebookView";
import ModernEmptyState from "@/components/ModernEmptyState";
import { getT } from "@/i18n/server";
import { ChartBarIcon } from "@/components/icons";
import { prisma } from "@/lib/prisma";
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
  const { user, course, activeClass } = await requireClassroomAccess(courseId, classId);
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
  const memberIdsPromise = activeClass
    ? getClassMemberIds(activeClass.id)
    : Promise.resolve([] as string[]);
  const [gb, owner, { catalog }, courseProgress, pending, codeMap, modules] = await Promise.all([
    buildGradebook(courseId, {
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      now: new Date(),
      ...(activeClass ? { classId: activeClass.id } : {}),
    }),
    getCourseOwner(courseId),
    getCatalog(),
    activeClass ? getCourseProgress(courseId, { classId: activeClass.id }) : Promise.resolve(null),
    activeClass ? getClassPendingGrading(courseId, activeClass.id) : Promise.resolve(null),
    activeClass
      ? memberIdsPromise.then((ids) => getCodeMap(activeClass.id, ids))
      : Promise.resolve(new Map<string, string>()),
    prisma.module.findMany({
      where: { courseId },
      select: { id: true, title: true },
      orderBy: { sortOrder: "asc" },
    }),
  ]);
  const memberIds = await memberIdsPromise;

  const progress: Record<string, number> = {};
  if (courseProgress) {
    for (const student of gb.students) {
      const completed = courseProgress.byUser.get(student.user.id)?.completed ?? 0;
      progress[student.user.id] =
        courseProgress.totalLessons > 0
          ? Math.round((completed / courseProgress.totalLessons) * 100)
          : 0;
    }
  }

  const gradeTarget =
    pending && pending.count > 0 && pending.firstLessonId
      ? { count: pending.count, href: `/teach/grading/${pending.firstLessonId}` }
      : null;

  const missingCodeCount = activeClass ? memberIds.filter((id) => !codeMap.has(id)).length : 0;

  const createCodesHref =
    activeClass && (user.role === "admin" || course.ownerId === user.id)
      ? `/teach/classroom/${courseId}/students?class=${activeClass.id}&codes=auto`
      : null;

  const ownerSnapshot = buildSnapshot(catalog, {
    planKey: owner?.ownerTier ?? "free",
    isAdmin: false,
  });

  const basePath = `/teach/classroom/${courseId}/gradebook`;

  return (
    <OwnerEntitlementProvider snapshot={ownerSnapshot}>
      <GradebookView
        courseId={courseId}
        items={gb.items}
        students={gb.students}
        page={page}
        pageSize={PAGE_SIZE}
        total={gb.totalStudents}
        basePath={basePath}
        paginationParams={activeClass ? { class: activeClass.id } : undefined}
        cellLinkBase="/teach/grading"
        studentLinkBase={`/teach/classroom/${courseId}/students`}
        progress={progress}
        gradeTarget={gradeTarget}
        missingCodeCount={missingCodeCount}
        createCodesHref={createCodesHref}
        modules={modules}
      />
    </OwnerEntitlementProvider>
  );
}
