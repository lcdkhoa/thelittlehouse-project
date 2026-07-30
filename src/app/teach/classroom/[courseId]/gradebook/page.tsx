import { buildGradebook } from "@/lib/gradebook";
import GradebookView from "@/app/teach/components/GradebookView";
import { requireClassroomAccess } from "../access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PAGE_SIZE = 20;

/**
 * Tab Sổ điểm — ma trận cũ, đặt trong khu quản lý.
 *
 * Khác trang cũ đúng một điểm về hành vi: ô điểm của bài TỰ LUẬN trở thành link
 * mở bài làm của em đó. Ô TRẮC NGHIỆM không link vì hệ thống chưa có màn xem lại
 * bài thi của học sinh — chip liêm chính/lượt nghe vẫn mở dialog như cũ.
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

  const page = Math.max(1, Number(pageParam) || 1);
  const gb = await buildGradebook(courseId, {
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
    ...(activeClass ? { classId: activeClass.id } : {}),
  });

  const basePath = `/teach/classroom/${courseId}/gradebook`;

  return (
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
  );
}
