import type { Metadata } from "next";
import ModernPanel from "@/components/ModernPanel";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { computeCourseProgress } from "@/utils/course-progress";
import CourseList from "../components/CourseList";
import { getMyLearning } from "../data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("myLearning.tabs.completed");
}

/** My Learning → Completed: courses the learner has finished (cert issued). */
export default async function MyLearningCompletedPage() {
  const t = await getT();
  const { completedLessonIds, enrollments } = await getMyLearning();
  const completedSet = new Set(completedLessonIds);
  const completed = enrollments.filter((e) => {
    const p = computeCourseProgress(e.course.modules, completedSet);
    return p.total > 0 && p.percent === 100;
  });

  return (
    <PageContainer tier="wide">
      <PageHeader
        title={t("myLearning.tabs.completed")}
        subtitle={t("myLearning.completedSubtitle")}
      />
      <ModernPanel title={t("myLearning.coursesListTitle")} count={completed.length || undefined}>
        <CourseList
          enrollments={completed}
          completedLessonIds={completedLessonIds}
          emptyText={t("myLearning.emptyCompleted")}
          ctaLabel={t("myLearning.review")}
        />
      </ModernPanel>
    </PageContainer>
  );
}
