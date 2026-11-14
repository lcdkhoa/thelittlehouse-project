import { redirect } from "next/navigation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type SearchParams = Promise<{ q?: string; course?: string }>;

/**
 * Chuyển hướng cũ → mới (D-283). Roster liên khoá đã được gộp vào tầng 1 của khu
 * quản lý lớp: ô "Tìm học viên" ở `/teach/classroom` tra cứu theo tên/email trên
 * mọi lớp giáo viên dạy, và mỗi kết quả dẫn thẳng tới trang chi tiết của em đó
 * trong đúng lớp.
 *
 * Trang cũ đã không còn lối vào từ D-257 (mục "Học viên" bị gỡ khỏi điều hướng giáo viên),
 * nhưng URL vẫn giải được nên giữ lại chuyển hướng cho bookmark. `?q=` và
 * `?course=` được mang theo — đường cũ dùng đúng hai tên tham số này nên một
 * bookmark có sẵn bộ lọc vẫn ra đúng kết quả ở trang mới.
 */
export default async function LegacyStudentsRedirect({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const sp = await searchParams;
  const params = new URLSearchParams();
  if (sp.course && sp.course !== "all") params.set("course", sp.course);
  if (sp.q?.trim()) params.set("q", sp.q.trim());
  const qs = params.toString();

  redirect(qs ? `/teach/classroom?${qs}` : "/teach/classroom");
}
