import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Suspense } from "react";
import { getGradingQueueCounts } from "@/lib/teacher-hub";
import { getT } from "@/i18n/server";
import { pageTitleFromLabel } from "@/lib/page-metadata";
import { listClasses } from "@/lib/class-roster";
import { prisma } from "@/lib/prisma";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import { PencilIcon } from "@/components/icons";
import HubLinkButton from "../components/HubLinkButton";
import { requireClassroomAccess } from "./access";
import ClassBar from "./components/ClassBar";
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
 * Khung chung của khu quản lý một lớp: breadcrumb + tiêu đề + ClassBar + 4 tab.
 *
 * Guard nằm ở đây nên mọi tab con đều được chặn, kể cả khi ai đó gõ thẳng URL của
 * một tab. Các trang con vẫn gọi lại `requireClassroomAccess` để lấy dữ liệu khóa —
 * layout và page chạy độc lập, page không nhận được gì từ layout.
 *
 * `layout` không nhận `searchParams` ⇒ ClassBar tự đọc `?class=` phía client;
 * danh sách `classes` lấy từ server ở đây.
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

  const [students, modules, lessons, counts, classes] = await Promise.all([
    // Intentional course-wide count: App Router layouts cannot read searchParams,
    // so this header cannot know the selected class. Per-class seat counts live
    // on ClassBar / roster tabs instead. Label says "in course" / "toàn khóa".
    prisma.enrollment.count({ where: { courseId } }),
    prisma.module.count({ where: { courseId } }),
    prisma.lesson.count({ where: { module: { courseId } } }),
    getGradingQueueCounts(user, courseId),
    listClasses(courseId),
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
          <HubLinkButton href={`/teach/courses/${course.id}`} startIcon={<PencilIcon size={18} />}>
            {t("teach.hub.overview.authorContent")}
          </HubLinkButton>
        }
        sx={{ mb: 2 }}
      />
      <Suspense fallback={null}>
        {/* `canManage` luôn true là ĐÚNG: chỉ chủ khóa, co-teacher ACCEPTED và admin qua
            được `requireClassroomAccess`, và cả ba đều được server cho tạo/sửa/kết thúc/
            xóa lớp (`/api/courses/[id]/classes` + `/api/classes/[id]` dùng
            `requirePermission({ courseId })`, không `requireOwner`). Ẩn menu với co-teacher
            sẽ làm UI hẹp hơn quyền thật. */}
        <ClassBar courseId={courseId} classes={classes} canManage />
      </Suspense>
      <Suspense fallback={null}>
        <ClassroomTabs courseId={courseId} pendingCount={counts.total} sx={{ mb: 3 }} />
      </Suspense>
      {children}
    </PageContainer>
  );
}
