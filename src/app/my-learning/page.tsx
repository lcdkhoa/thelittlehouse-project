import type { Metadata } from "next";
import { Box } from "@mui/material";
import PageContainer from "@/components/PageContainer";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { getStudentToday } from "@/lib/student-today";
import { computeCourseProgress } from "@/utils/course-progress";
import ClassInvitesPanel from "./components/ClassInvitesPanel";
import ResumeHero from "./components/ResumeHero";
import MomentumMini from "./components/today/MomentumMini";
import RemarksList from "./components/today/RemarksList";
import SideCourses, { type SideCourseItem } from "./components/today/SideCourses";
import StudentTodayHeader from "./components/today/StudentTodayHeader";
import StudentStarterCard from "./components/today/StudentStarterCard";
import UpcomingList from "./components/today/UpcomingList";
import { getMyLearning } from "./data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("myLearning.tabs.inProgress");
}

/**
 * Trang Hôm nay của học sinh (/my-learning) — đợt 3 Lề vở (D-443).
 * Desktop 2 cột (chính + cột phụ), điện thoại 1 cột.
 */
export default async function MyLearningPage() {
  const now = new Date();
  const [user, myLearning] = await Promise.all([getCurrentUser(), getMyLearning()]);

  const [todayData, dbUser] = await Promise.all([
    user
      ? getStudentToday(user.id, now)
      : Promise.resolve({
          overdue: [],
          overdueTotal: 0,
          upcoming: [],
          remarks: [],
          dueTodayCount: 0,
        }),
    user
      ? prisma.user.findUnique({ where: { id: user.id }, select: { name: true } })
      : Promise.resolve(null),
  ]);

  const completedSet = new Set(myLearning.completedLessonIds);

  const inProgress = myLearning.enrollments.filter(
    (e) => computeCourseProgress(e.course.modules, completedSet).percent < 100,
  );

  const coursesCompletedCount = myLearning.enrollments.filter((e) => {
    const p = computeCourseProgress(e.course.modules, completedSet);
    return p.total > 0 && p.percent === 100;
  }).length;

  const resume = inProgress[0] ?? null;

  const sideCourses: SideCourseItem[] = inProgress.map((e) => {
    const p = computeCourseProgress(e.course.modules, completedSet);
    return {
      id: e.course.id,
      slug: e.course.slug,
      title: e.course.title,
      className: e.class?.kind === "MANAGED" ? e.class.title : null,
      percent: p.percent,
    };
  });

  return (
    <PageContainer tier="wide">
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", md: "minmax(0, 1fr) 320px" },
          gap: { xs: 4, md: 5 },
          alignItems: "flex-start",
          pt: 2,
          pb: 6,
        }}
      >
        {/* ── Cột chính ── */}
        <Box sx={{ minWidth: 0 }}>
          <StudentTodayHeader
            userName={dbUser?.name}
            dueTodayCount={todayData.dueTodayCount}
            now={now}
          />
          {myLearning.enrollments.length === 0 && <StudentStarterCard />}
          <ResumeHero enrollment={resume} completedLessonIds={myLearning.completedLessonIds} />
          <UpcomingList
            overdue={todayData.overdue}
            overdueTotal={todayData.overdueTotal}
            upcoming={todayData.upcoming}
            now={now}
          />
          <RemarksList remarks={todayData.remarks} now={now} />
        </Box>

        {/* ── Cột phụ ── */}
        <Box component="aside" sx={{ minWidth: 0 }}>
          <MomentumMini
            input={{
              completedAtISO: myLearning.completedAt,
              completedCount: myLearning.completedLessonIds.length,
              coursesCompletedCount,
              certificateCount: myLearning.certificateCount,
            }}
          />
          <ClassInvitesPanel compact />
          <SideCourses courses={sideCourses} />
        </Box>
      </Box>
    </PageContainer>
  );
}
