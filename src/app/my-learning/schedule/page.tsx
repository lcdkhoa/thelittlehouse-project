import type { Metadata } from "next";
import ModernPanel from "@/components/ModernPanel";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import { getT } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { getStudentToday } from "@/lib/student-today";
import ScheduleList from "./components/ScheduleList";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("myLearning.tabs.schedule");
}

/**
 * Trang Lịch của học sinh (/my-learning/schedule) — đợt 3 Lề vở (D-443).
 * Gom hạn nộp, bài mở và các buổi học trực tuyến trong 14 ngày tới.
 */
export default async function MyLearningSchedulePage() {
  const t = await getT();
  const now = new Date();
  const user = await getCurrentUser();

  const data = user
    ? await getStudentToday(user.id, now, { rangeDays: 14, upcomingLimit: 200 })
    : { overdue: [], overdueTotal: 0, upcoming: [], remarks: [], dueTodayCount: 0 };

  return (
    <PageContainer tier="wide">
      <PageHeader
        title={t("myLearning.schedule.title")}
        subtitle={t("myLearning.schedule.subtitle")}
      />
      <ModernPanel>
        <ScheduleList
          overdue={data.overdue}
          overdueTotal={data.overdueTotal}
          upcoming={data.upcoming}
          now={now}
        />
      </ModernPanel>
    </PageContainer>
  );
}
