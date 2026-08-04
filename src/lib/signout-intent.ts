/**
 * Cờ "người dùng đang CHỦ ĐỘNG đăng xuất", dùng để `SessionSentinel`
 * (`src/components/AuthGuard/SessionSentinel.tsx`) không giành đường điều hướng
 * với chính luồng đăng xuất.
 *
 * Vì sao cần: sentinel đá về `/login` ngay khi thấy session biến mất. Nhưng bấm
 * "Đăng xuất" cũng làm session biến mất, và luồng đó có đích riêng — trang chủ
 * (`HeaderAuth`, và trang cổng chọn vai trò D-326). Không có cờ này thì hai bên
 * cùng điều hướng và người dùng rơi vào `/login` một cách ngẫu nhiên tuỳ ai
 * thắng.
 *
 * Cố ý là biến ở tầng module (không phải React state): sentinel chỉ cần đọc nó
 * TRONG effect, không cần render lại khi cờ đổi. Cờ được xoá ngay khi sentinel
 * thấy có session trở lại (đăng nhập lại trong cùng tab), nếu không nó sẽ tắt
 * sentinel vĩnh viễn cho phần còn lại của phiên tab.
 */
let intentional = false;

export function beginIntentionalSignOut(): void {
  intentional = true;
}

export function clearIntentionalSignOut(): void {
  intentional = false;
}

export function isIntentionalSignOut(): boolean {
  return intentional;
}
