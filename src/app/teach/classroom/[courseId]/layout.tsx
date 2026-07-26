import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { getGradingQueueCounts } from "@/lib/teacher-hub";
import { getT } from "@/i18n/server";
import { pageTitleFromLabel } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import ModernButton from "@/components/ModernButton";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import { PencilIcon } from "@/components/icons";
import { requireClassroomAccess } from "./access";
import ClassroomTabs from "./components/ClassroomTabs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ courseId: string }>;
}): Promise<Metadata> {
  const { courseId } = await params;
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: { title: true },
  });
  return course ? pageTitleFromLabel(course.title) : {};
}

/**
 * Khung chung của khu quản lý một lớp: breadcrumb + tiêu đề + 4 tab.
 *
 * Guard nằm ở đây nên mọi tab con đều được chặn, kể cả khi ai đó gõ thẳng URL của
 * một tab. Các trang con vẫn gọi lại `requireClassroomAccess` để lấy dữ liệu khóa —
 * layout và page chạy độc lập, page không nhận được gì từ layout.
 */
export default async function ClassroomCourseLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  const { user, course } = await requireClassroomAccess(courseId);
  const t = await getT();

  const [students, modules, lessons, counts] = await Promise.all([
    prisma.enrollment.count({ where: { courseId } }),
    prisma.module.count({ where: { courseId } }),
    prisma.lesson.count({ where: { module: { courseId } } }),
    getGradingQueueCounts(user, courseId),
  ]);

  return (
    <PageContainer tier="wide">
      <PageHeader
        breadcrumbs={[
          { label: t("teach.hub.navLabel"), href: "/teach/classroom" },
          { label: course.title },
        ]}
        title={course.title}
        subtitle={t("teach.hub.courseMeta", { students, modules, lessons })}
        action={
          <ModernButton
            component={Link}
            href={`/teach/courses/${course.id}`}
            buttonVariant="secondary"
            startIcon={<PencilIcon size={18} />}
          >
            {t("teach.hub.overview.authorContent")}
          </ModernButton>
        }
        sx={{ mb: 2 }}
      />
      <ClassroomTabs courseId={courseId} pendingCount={counts.total} sx={{ mb: 3 }} />
      {children}
    </PageContainer>
  );
}
