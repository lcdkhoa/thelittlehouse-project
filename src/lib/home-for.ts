import { DEFAULT_ROUTE } from "@/configs/constants";

/**
 * Bảng tra trang đầu theo vai trò (D-433).
 *
 * Co-teacher có role `teacher` trong hệ thống phân quyền (D-213) nên dùng chung
 * nhánh với chủ sở hữu khoá học (/teach).
 */
const ROLE_HOMES: Record<string, string> = {
  student: "/my-learning",
  teacher: "/teach",
  admin: "/admin",
};

/**
 * Nguồn duy nhất xác định trang bắt đầu cho một vai trò (D-433).
 * Client-safe (không dùng server-only).
 *
 * Vai trò rỗng, null, undefined hoặc không hợp lệ rơi về `DEFAULT_ROUTE` (/courses).
 */
export function homeFor(role: string | null | undefined): string {
  if (!role || !Object.hasOwn(ROLE_HOMES, role)) return DEFAULT_ROUTE;
  return ROLE_HOMES[role];
}
