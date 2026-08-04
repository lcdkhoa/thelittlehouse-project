"use client";

import { useRouter } from "nextjs-toploader/app";
import { useEffect, useRef } from "react";
import { AUTH } from "@/configs/constants";
import { authClient } from "@/lib/auth-client";
import { clearIntentionalSignOut, isIntentionalSignOut } from "@/lib/signout-intent";

/**
 * Chốt chặn phía CLIENT cho mọi segment đã bọc `AuthGuard`.
 *
 * `AuthGuard` là chốt chặn **server** và chỉ chạy lúc render một request. Nếu
 * session mất đi KHI người dùng đang đứng trên trang — đăng xuất ở tab khác,
 * session hết hạn, hoặc bị đuổi bởi trần thiết bị mỗi tier
 * (`databaseHooks.session.create.after`) — thì không có gì đá họ ra: trang vẫn
 * hiển thị dữ liệu cũ và mọi hành động sau đó lặng lẽ 401. Sentinel này đưa họ
 * về `/login`.
 *
 * Ba điều kiện, thiếu một là đuổi oan người đang đăng nhập:
 * - `!isPending` — lúc mới mount `data` là `null` vì CHƯA hỏi xong.
 * - `error == null` — Better Auth **giữ nguyên `data` cũ khi fetch lỗi** và chỉ
 *   set `error` (`client/session-atom.mjs`, nhánh catch). Nên `data === null`
 *   kèm `error !== null` chỉ có nghĩa "lần hỏi đầu tiên thất bại" (mất mạng),
 *   KHÔNG phải "server nói không có session".
 * - `!isIntentionalSignOut()` — bấm "Đăng xuất" cũng làm session biến mất, nhưng
 *   luồng đó tự điều hướng về trang chủ; xem `src/lib/signout-intent.ts`.
 *
 * Session atom của Better Auth tự hỏi lại khi focus/visibilitychange/online và
 * broadcast giữa các tab (`client/session-refresh.mjs`), nên sentinel thấy được
 * cả ba tình huống trên mà không cần tự đặt hẹn giờ.
 */
export default function SessionSentinel() {
  const router = useRouter();
  const { data, error, isPending } = authClient.useSession();
  // Đá đúng MỘT lần: `router.replace` không làm component unmount ngay, nên nếu
  // không chốt lại thì mỗi lần render lại sẽ đá thêm một lần nữa.
  const kicked = useRef(false);

  useEffect(() => {
    if (data) {
      // Đăng nhập lại trong cùng tab: mở lại sentinel cho lần sau.
      clearIntentionalSignOut();
      kicked.current = false;
      return;
    }
    if (isPending || error || isIntentionalSignOut() || kicked.current) return;
    kicked.current = true;
    // `replace` chứ không `push`: trang vừa mất quyền không nên nằm lại trong
    // lịch sử để bấm Back quay về một màn hình rỗng.
    router.replace(AUTH.routes.signIn);
  }, [data, error, isPending, router]);

  return null;
}
