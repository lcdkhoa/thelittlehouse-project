// ─── Trang học bài `/courses/<slug>/learn` — MỘT vị ngữ cho cả app shell ────
// Ba nơi cùng cần biết "đây có phải trang học bài không", và trước D-392 mỗi
// nơi giữ một bản chép của cùng một regex:
//   - `Header/visibility.ts`     → ẩn thanh trên toàn cục (PlayerShell tự có chrome)
//   - `Footer/visibility.ts`     → ẩn chân trang (bề mặt tập trung, D-390)
//   - `ClientWrapper`            → trang này TỰ QUẢN chiều cao (D-392)
// Ba bản chép là ba cơ hội trôi lệch nhau. Vị ngữ nằm ở đây, ba nơi kia gọi vào.
//
// Thuần chuỗi, không đụng DB/session → dùng được ở cả server lẫn client.

/** `/courses/<slug>/learn`, kể cả route con của nó. Không khớp `/courses/<slug>`. */
export const PLAYER_ROUTE = /^\/courses\/[^/]+\/learn(\/|$)/;

/**
 * Pathname có phải trình phát khoá học không.
 *
 * Nhận **pathname**, không nhận URL đầy đủ: `usePathname()` và header
 * `x-pathname` đều trả về phần đường dẫn. Chuỗi có `?query` sẽ không khớp ở
 * đoạn cuối — đó là chủ ý, đừng truyền cả query vào.
 */
export function isPlayerRoute(pathname: string): boolean {
  return PLAYER_ROUTE.test(pathname);
}
