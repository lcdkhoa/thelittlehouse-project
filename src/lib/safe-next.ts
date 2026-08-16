import { DEFAULT_ROUTE } from "@/configs/constants";

/**
 * Lọc `?next=` dùng chung cho MỌI đường đăng nhập (D-147 review B1 mở rộng).
 *
 * Trước đây luật này là hàm riêng tư `nextTarget()` bên trong `LoginForm`, nên
 * nút Google ở `SocialButtons` không với tới được và đi thẳng về `DEFAULT_ROUTE`
 * — đúng lỗi người dùng báo với link chia sẻ. Đặt ở `src/lib/` để không còn hai
 * đường đăng nhập hiểu `next` khác nhau.
 */

/**
 * Regex better-auth dùng để nhận một `callbackURL` tương đối:
 * `node_modules/better-auth/dist/auth/trusted-origins.mjs:15`. Chép nguyên si.
 * Nếu nâng cấp better-auth thì đối chiếu lại file đó — lệch một ký tự là nút
 * đăng nhập xã hội ném FORBIDDEN INVALID_CALLBACK_URL và chết hẳn, chứ không
 * lặng lẽ đi sai chỗ.
 *
 * Giới hạn đã biết: tập ký tự của PHẦN ĐƯỜNG DẪN không có `%`, nên một `next`
 * mang slug đã mã hoá phần trăm (ví dụ chữ có dấu) sẽ bị `authCallbackNext` lùi
 * về `DEFAULT_ROUTE`. Slug trong repo này là ASCII kebab (đo trên production:
 * `he-tieu-hoa`, `xac-suat-thong-ke`) nên hiện chưa chạm giới hạn đó.
 */
const BETTER_AUTH_RELATIVE = /^\/(?!\/|\\|%2f|%5c)[\w\-.+/@]*(?:\?[\w\-.+/=&%@]*)?$/;

/**
 * Có ký tự điều khiển hoặc khoảng trắng không (U+0000–U+0020 và U+007F)?
 *
 * Trình duyệt **XOÁ** tab / xuống dòng / về đầu dòng khỏi URL trước khi giải,
 * nên một chuỗi như `"/" + TAB + "/evil.com"` trở thành `"//evil.com"` — một
 * open redirect mà phép so `startsWith("//")` không bắt được. Luật cũ trong
 * `LoginForm.nextTarget()` chỉ chặn `"\\"` nên khe này vẫn mở; bịt luôn ở đây.
 *
 * Duyệt mã ký tự thay vì viết regex: một lớp ký tự điều khiển viết thẳng vào
 * nguồn là byte không nhìn thấy được trong diff.
 */
function hasControlOrSpace(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f) return true;
  }
  return false;
}

/**
 * Đường dẫn cùng gốc, an toàn để `router.push`. Phải bắt đầu bằng đúng MỘT "/"
 * và không chứa "\": trình duyệt chuẩn hoá "\" thành "/", nên "/\evil.com" trở
 * thành "//evil.com" — một open redirect.
 */
export function safeNextPath(raw: string | null | undefined): string | null {
  if (!raw) return null;
  if (!raw.startsWith("/")) return null;
  if (raw.startsWith("//")) return null;
  if (raw.includes("\\")) return null;
  if (hasControlOrSpace(raw)) return null;
  return raw;
}

/**
 * Giá trị an toàn để truyền vào `callbackURL` / `newUserCallbackURL` của
 * better-auth. Chặt hơn `safeNextPath` một bậc và **luôn** trả về một chuỗi:
 * đích không lọt cửa thì lùi về `DEFAULT_ROUTE` chứ không để better-auth ném.
 */
export function authCallbackNext(raw: string | null | undefined): string {
  const safe = safeNextPath(raw);
  if (!safe) return DEFAULT_ROUTE;
  return BETTER_AUTH_RELATIVE.test(safe) ? safe : DEFAULT_ROUTE;
}

/**
 * Đọc `next` từ một chuỗi query. Lấy giá trị **CUỐI** chứ không dùng
 * `URLSearchParams.get()` (vốn lấy giá trị ĐẦU) — nếu ai đó nối thêm `&next=`
 * vào một link đã có sẵn, ý định của người gửi link sau cùng là thứ ta theo.
 */
export function readNextParam(search: string): string | null {
  return new URLSearchParams(search).getAll("next").at(-1) ?? null;
}
