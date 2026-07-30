import type { Metadata } from "next";
import ModernPanel from "@/components/ModernPanel";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { computeCourseProgress } from "@/utils/course-progress";
import ClassInvitesPanel from "./components/ClassInvitesPanel";
import CourseList from "./components/CourseList";
import MomentumPanel from "./components/MomentumPanel";
import ResumeHero from "./components/ResumeHero";
import { getMyLearning } from "./data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("myLearning.tabs.inProgress");
}

/** My Learning → In Progress (the area index): enrolled courses not yet
 *  completed, plus a "continue learning" hero for the most recent one. */
export default async function MyLearningInProgressPage() {
  const t = await getT();
  const { completedLessonIds, completedAt, certificateCount, enrollments } = await getMyLearning();
  const completedSet = new Set(completedLessonIds);
  const inProgress = enrollments.filter(
    (e) => computeCourseProgress(e.course.modules, completedSet).percent < 100,
  );
  const coursesCompletedCount = enrollments.filter((e) => {
    const p = computeCourseProgress(e.course.modules, completedSet);
    return p.total > 0 && p.percent === 100;
  }).length;
  // Enrollments come ordered by updatedAt desc, so the first is the resume target.
  const resume = inProgress[0] ?? null;

  return (
    <PageContainer tier="wide">
      <PageHeader title={t("myLearning.tabs.inProgress")} subtitle={t("myLearning.subtitle")} />
      <ClassInvitesPanel />
      <MomentumPanel
        input={{
          completedAtISO: completedAt,
          completedCount: completedLessonIds.length,
          coursesCompletedCount,
          certificateCount,
        }}
      />
      <ResumeHero enrollment={resume} completedLessonIds={completedLessonIds} />
      <ModernPanel title={t("myLearning.coursesListTitle")} count={inProgress.length || undefined}>
        <CourseList
          enrollments={inProgress}
          completedLessonIds={completedLessonIds}
          emptyText={t("myLearning.emptyInProgress")}
          ctaLabel={t("myLearning.resume")}
        />
      </ModernPanel>
    </PageContainer>
  );
}
