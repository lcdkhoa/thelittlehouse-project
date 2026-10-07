import "server-only";
import { cookies } from "next/headers";

/**
 * Mở khoá mật khẩu khi MÔ PHỎNG học sinh (D-349).
 *
 * Ở chế độ mô phỏng chặt, giáo viên gõ mật khẩu module đúng như học sinh — nhờ
 * vậy họ kiểm chứng được mật khẩu mình đặt có đúng không — nhưng chế độ này
 * KHÔNG được ghi gì cả, nên không thể tạo `ModuleUnlock`. Danh sách module đã mở
 * nằm trong một cookie PHIÊN theo từng khóa (không `maxAge` ⇒ tắt trình duyệt là
 * mất), và loader đọc lại ở lần render server kế tiếp.
 *
 * **Cố ý KHÔNG ký cookie.** Cookie giả mạo chỉ giúp người vốn đã vượt được mọi
 * khoá module trong preview thường (chủ khóa / trợ giảng ACCEPTED / admin — xem
 * `isOwnerOrAdmin` ở course-access.ts) bỏ qua một mật khẩu. Điều đó chỉ đúng
 * khi NƠI ĐỌC tự kiểm nhân sự: `getLessonGate` và loader player đều gác
 * `simulate && isOwnerOrAdmin` trước khi đọc (sửa sau review D-410 — trước đó đọc
 * cho mọi người, học sinh giả cookie là vượt khoá mật khẩu).
 */
// Một cookie gom id của CẢ ba tầng (chương + nhóm + bài). 100 id cuid (~25 ký tự)
// ≈ 2,6KB, còn dưới trần ~4KB của một cookie.
export const SIM_UNLOCK_MAX = 100;

export function simUnlockCookieName(courseId: string): string {
  return `lh-sim-unlock-${courseId}`;
}

export function parseSimUnlock(raw: string | undefined | null): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Khử trùng lặp (giữ thứ tự xuất hiện đầu) và chặn trần độ dài để cookie không
 * phình header. Cắt phần ĐẦU — id mới mở phải luôn còn lại, nếu cắt đuôi thì
 * chính lần mở khoá vừa xong bị rơi mất.
 */
export function serializeSimUnlock(ids: string[]): string {
  return [...new Set(ids)].slice(-SIM_UNLOCK_MAX).join(",");
}

export async function readSimUnlockedModuleIds(courseId: string): Promise<Set<string>> {
  const raw = (await cookies()).get(simUnlockCookieName(courseId))?.value;
  return new Set(parseSimUnlock(raw));
}
