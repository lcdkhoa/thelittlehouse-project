import { rosterFilterFromQuery } from "@/lib/classroom-filters";
import { Box, Stack } from "@mui/material";
import { getCourseProgress } from "@/lib/course-progress";
import { buildGradebook } from "@/lib/gradebook";
import { getClassMemberIds, getOpenLearners } from "@/lib/class-roster";
import { getSeatStatus } from "@/lib/class-seats";
import { getCodeMap } from "@/lib/student-code-service";
import { prisma } from "@/lib/prisma";
import { getT } from "@/i18n/server";
import ModernAlert from "@/components/ModernAlert";
import { SparkleIcon, TagIcon } from "@/components/icons";
import { requireClassroomAccess } from "../access";
import HubLinkButton from "../../components/HubLinkButton";
import AddStudentsDialog from "./AddStudentsDialog";
import StudentCodesDialog from "./StudentCodesDialog";
import RosterTable, { type RosterRow } from "./RosterTable";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Tab Học sinh — roster theo lớp đang chọn (+ panel Học tự do khi MANAGED ACTIVE). */
export default async function ClassroomStudentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ class?: string; filter?: string }>;
}) {
  const { courseId } = await params;
  const { class: requestedClassId, filter } = await searchParams;
  const { user, course, classes, activeClass } = await requireClassroomAccess(
    courseId,
    requestedClassId,
  );
  const canEditCodes =
    activeClass?.kind === "MANAGED" && (user.role === "admin" || course.ownerId === user.id);
  const t = await getT();

  const classKind = activeClass?.kind ?? "OPEN";
  const classStatus = activeClass?.status ?? "ACTIVE";
  const managedActive =
    activeClass?.kind === "MANAGED" && activeClass.status === "ACTIVE" ? activeClass : null;
  const transferTargets = managedActive
    ? classes
        .filter((c) => c.kind === "MANAGED" && c.status === "ACTIVE" && c.id !== managedActive.id)
        .map((c) => ({ id: c.id, title: c.title ?? "" }))
    : [];
  const classOpts = activeClass ? { classId: activeClass.id } : {};
  const now = new Date();

  // Orphan courses (ownerId SetNull) have no seat account — treat as 0 remaining.
  const seatsPromise = course.ownerId
    ? getSeatStatus(course.ownerId)
    : Promise.resolve({
        accountUsed: 0,
        accountLimit: 0,
        perClassLimit: 0,
        bonusSeats: 0,
        bonusExpiresAt: null,
        periodLearners: 0,
        periodFrom: new Date(0),
        periodTo: new Date(0),
      });
  const openLearnersPromise = managedActive ? getOpenLearners(courseId) : Promise.resolve([]);

  let memberIds: string[] = [];
  let rosterUsers: {
    id: string;
    name: string | null;
    email: string;
    image: string | null;
  }[] = [];

  if (activeClass?.kind === "MANAGED") {
    memberIds = await getClassMemberIds(activeClass.id);
    rosterUsers =
      memberIds.length > 0
        ? await prisma.user.findMany({
            where: { id: { in: memberIds } },
            select: { id: true, name: true, email: true, image: true },
          })
        : [];
  } else {
    const open = await getOpenLearners(courseId);
    memberIds = open.map((o) => o.id);
    rosterUsers = open.map((o) => ({
      id: o.id,
      name: o.name,
      email: o.email,
      image: o.image,
    }));
  }

  const [progress, gb, enrollments, lessons, seats, openLearners, codeMap] = await Promise.all([
    getCourseProgress(courseId, classOpts),
    buildGradebook(courseId, { ...classOpts, now }),
    memberIds.length > 0
      ? prisma.enrollment.findMany({
          where: { courseId, userId: { in: memberIds } },
          select: { userId: true, lastLessonId: true },
        })
      : Promise.resolve([] as { userId: string; lastLessonId: string | null }[]),
    prisma.lesson.findMany({
      where: { module: { courseId } },
      select: { id: true, title: true },
    }),
    seatsPromise,
    openLearnersPromise,
    activeClass?.kind === "MANAGED"
      ? getCodeMap(activeClass.id, memberIds)
      : Promise.resolve(new Map<string, string>()),
  ]);

  const titleById = new Map(lessons.map((l) => [l.id, l.title]));
  const lastByUser = new Map(enrollments.map((e) => [e.userId, e.lastLessonId]));
  const cellsByUser = new Map(gb.students.map((s) => [s.user.id, s.cells]));

  const rows: RosterRow[] = rosterUsers
    .map((u) => {
      const p = progress.byUser.get(u.id);
      const completed = p?.completed ?? 0;
      const cells = cellsByUser.get(u.id) ?? {};
      const lastLessonId = lastByUser.get(u.id) ?? null;

      const pcts = gb.items
        .map((i) => {
          const c = cells[i.lessonId];
          return c?.score != null && i.max > 0 ? (c.score / i.max) * 100 : null;
        })
        .filter((v): v is number => v != null);

      const missing = gb.items.filter((i) => cells[i.lessonId]?.missing === true).length;

      return {
        userId: u.id,
        name: u.name?.trim() || u.email,
        email: u.email,
        image: u.image,
        code: codeMap.get(u.id) ?? null,
        currentLesson: lastLessonId ? (titleById.get(lastLessonId) ?? null) : null,
        completed,
        total: progress.totalLessons,
        percent:
          progress.totalLessons > 0 ? Math.round((completed / progress.totalLessons) * 100) : 0,
        avgPercent: pcts.length ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : null,
        missing,
      };
    })
    .sort((a, b) => a.percent - b.percent || a.name.localeCompare(b.name));

  const accountRem = Math.max(0, seats.accountLimit - seats.accountUsed);
  const classRem = managedActive ? Math.max(0, seats.perClassLimit - managedActive.seatCount) : 0;
  const seatsRemaining = managedActive ? Math.min(accountRem, classRem) : 0;
  const missingCodes = rows.filter((r) => !r.code).length;
  const codesNotice =
    canEditCodes && activeClass && missingCodes > 0 ? (
      <ModernAlert severity="warning">
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={1}
          sx={{ alignItems: { sm: "center" }, justifyContent: "space-between" }}
        >
          <Box component="span">{t("teach.class.codes.missing", { n: missingCodes })}</Box>
          <HubLinkButton
            href={`?class=${activeClass.id}&codes=auto`}
            startIcon={<SparkleIcon size={16} />}
            size="small"
            buttonVariant="primary"
          >
            {t("teach.class.codes.create")}
          </HubLinkButton>
        </Stack>
      </ModernAlert>
    ) : null;

  const showCodesLink = canEditCodes && activeClass?.kind === "MANAGED";
  const showAddStudents = Boolean(managedActive);
  const showActionRow = showCodesLink || showAddStudents;

  return (
    <>
      {showActionRow ? (
        <Box sx={{ display: "flex", justifyContent: "flex-end", gap: 1.5, mb: 2 }}>
          {showCodesLink && activeClass ? (
            <HubLinkButton
              href={`?class=${activeClass.id}&codes=auto`}
              startIcon={<TagIcon size={18} />}
              buttonVariant="secondary"
            >
              {t("teach.class.codes.openDialog")}
            </HubLinkButton>
          ) : null}
          {showAddStudents && managedActive ? (
            <AddStudentsDialog
              classId={managedActive.id}
              learners={openLearners.map((l) => ({
                id: l.id,
                name: l.name,
                email: l.email,
                image: l.image,
              }))}
              seatsRemaining={seatsRemaining}
            />
          ) : null}
        </Box>
      ) : null}
      <RosterTable
        // `initialProgressFilter` chỉ được đọc lúc mount: key theo nó để đổi `?filter=`
        // (cùng route) dựng lại bảng thay vì giữ bộ lọc cũ.
        key={rosterFilterFromQuery(filter) ?? "all"}
        courseId={courseId}
        courseTitle={course.title}
        rows={rows}
        classId={activeClass?.id ?? null}
        classKind={classKind}
        classStatus={classStatus}
        initialProgressFilter={rosterFilterFromQuery(filter)}
        transferTargets={transferTargets}
        classTitle={activeClass?.title ?? null}
        canEditCodes={canEditCodes}
        codesNotice={codesNotice}
      />
      {canEditCodes && activeClass ? (
        <StudentCodesDialog
          key={activeClass.id}
          classId={activeClass.id}
          classTitle={activeClass.title ?? ""}
        />
      ) : null}
    </>
  );
}
