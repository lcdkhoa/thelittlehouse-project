import { headers } from "next/headers";
import AuthGuard from "@/components/AuthGuard";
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
    const { slug } = await params;
    if (await resolveShareGuest(slug, token)) return <>{children}</>;
    // Token CÓ mặt nhưng không giải ra khoá nào: sai, đã tắt, đã xoay vòng, hoặc
    // slug không tồn tại. Trả trang giải thích ngay TẠI ĐÂY (2026-08-16).
    //
    // Đo bằng trình duyệt thật, unit test tầng page không thấy: layout chạy
    // TRƯỚC page, nên nếu rơi xuống `AuthGuard` thì khách VÔ DANH bị 307 về
    // /login và trang giải thích ở tầng page KHÔNG BAO GIỜ chạy tới — người cầm
    // một link đã hết hiệu lực bị đòi đăng nhập trong khi họ còn chẳng có tài
    // khoản. Cùng khuôn lỗi D-236 (layout không thấy searchParams).
    //
    // Không làm lộ gì thêm: bốn ca trên cho ra CÙNG một trang, không có dữ liệu
    // khoá nào được đọc, và trang không nói khoá có tồn tại hay không.
    return <ShareLinkNotice kind="invalid" slug={slug} />;
  }
  return <AuthGuard>{children}</AuthGuard>;
}
