import { headers } from "next/headers";
import { redirect } from "next/navigation";
import AuthGuard from "@/components/AuthGuard";
import { getCurrentUser } from "@/lib/auth";
import { getTrialLesson } from "@/lib/course-trial";
import { resolveShareGuest } from "@/lib/share-access";
import ShareLinkNotice from "../../components/ShareLinkNotice";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The player requires a signed-in user (any role) — the parent /courses/[slug]
 * segment is the PUBLIC overview page (D-147), so the guard lives here.
 *
 * Exception (D-233): a shared-link guest is authorized by a valid `?share=`
 * token, not a session. Layouts receive no `searchParams`, so `AuthGuard`
 * (which builds its /login redirect from `x-pathname`) can't see the token and
 * would bounce the guest to sign-in — the bug that made "anyone with link"
 * links demand a login. We resolve the token here from the `x-pathname` header
 * the middleware sets, and when it is a VALID guest for this course we skip the
 * guard; the page loader re-resolves it and still enforces module gating.
 *
 * Ba đường ra, không phải hai (sửa 2026-08-16):
 *   token hợp lệ   → player (khách vào học, D-233)
 *   token hỏng     → `ShareLinkNotice`, KHÔNG đá về /login (xem chú thích trong hàm)
 *   không có token → `AuthGuard` như cũ, nên đây không nới quyền cho khoá công
 *                    khai ra ngoài phạm vi một link chia sẻ thật.
 */
export default async function LearnLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const path = (await headers()).get("x-pathname") ?? "";
  const token = new URLSearchParams(path.split("?")[1] ?? "").get("share");
  if (token) {
    // Ngoại lệ bỏ qua guard sinh ra CHỈ để cứu khách VÔ DANH, nên nó cũng chỉ áp
    // cho họ (thu hẹp 2026-08-16). Người ĐÃ ĐĂNG NHẬP đi qua `AuthGuard` như mọi
    // trang khác: bỏ qua guard là mất `SessionSentinel` (phiên chết giữa chừng
    // không ai đá ra) và mất cổng chọn vai trò D-326 — một tài khoản Google mới
    // lặng lẽ bị coi là học sinh mà chưa bao giờ được hỏi.
    if (!(await getCurrentUser())) {
      const { slug } = await params;
      if (await resolveShareGuest(slug, token)) return <>{children}</>;
      // Token CÓ mặt nhưng không giải ra khoá nào: sai, đã tắt, đã xoay vòng,
      // hoặc slug không tồn tại. Khách vô danh phải thấy trang giải thích ngay
      // TẠI ĐÂY: layout chạy TRƯỚC page, nên rơi xuống `AuthGuard` là bị 307 về
      // /login và trang giải thích ở tầng page KHÔNG BAO GIỜ chạy tới — người
      // cầm một link đã hết hiệu lực bị đòi đăng nhập trong khi còn chẳng có tài
      // khoản. Cùng khuôn lỗi D-236 (layout không thấy `searchParams`); đo bằng
      // trình duyệt thật, unit test tầng page không thấy.
      //
      // Không làm lộ gì thêm: bốn ca trên cho ra CÙNG một trang, không đọc dữ
      // liệu khoá nào, và trang không nói khoá có tồn tại hay không.
      return <ShareLinkNotice kind="invalid" />;
    }
    // Có phiên: token được `page.tsx` xử lý (cổng ghi danh / quyền xem / trang
    // giải thích). Một token đã xoay vòng KHÔNG được cướp quyền mà họ vốn có
    // bằng đường khác — đã ghi danh, chủ khoá, trợ giảng, admin.
  }

  // Khách học thử bài đầu (D-444): không phiên, không share, có trial=1
  const search = new URLSearchParams(path.split("?")[1] ?? "");
  if (search.has("trial")) {
    if (!(await getCurrentUser())) {
      const { slug } = await params;
      const trial = await getTrialLesson({ slug });
      if (trial) return <>{children}</>;
      redirect(`/courses/${slug}`);
    }
  }

  return <AuthGuard>{children}</AuthGuard>;
}
