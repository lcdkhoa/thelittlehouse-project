import { redirect } from "next/navigation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Chuyển hướng cũ → mới (D-283). Sổ điểm nay là một tab của khu quản lý lớp
 * (`/teach/classroom/[courseId]/gradebook`) — cùng `GradebookView`, cùng
 * `buildGradebook`, chỉ khác chỗ đặt và có thêm thanh tab của lớp.
 *
 * Đường cũ dùng CHÍNH `courseId` nên ánh xạ thẳng 1-1. Trang này đã không còn
 * lối vào nào trong sản phẩm từ D-257 (`CourseEditor` trỏ vào bản classroom);
 * giữ lại dưới dạng chuyển hướng cho các bookmark cũ. Chốt quyền nằm ở trang
 * đích (`requireClassroomAccess`).
 */
export default async function LegacyGradebookRedirect({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/teach/classroom/${id}/gradebook`);
}
