import type { AuthUser } from "@/lib/auth";

/** Trang hỏi vai trò. Không nằm trong PUBLIC_PATHS: vẫn cần đăng nhập. */
export const ONBOARDING_ROLE_PATH = "/onboarding/role";

/**
 * `true` khi tài khoản chưa bao giờ được hỏi vai trò — dấu hiệu của một tài
 * khoản tạo qua OAuth (D-326).
 *
 * `admin` được miễn có chủ đích: vai admin chỉ cấp qua seed/admin chứ không bao
 * giờ tự chọn, và `/api/account/role` từ chối hạ vai admin — nên chặn họ ở cổng
 * là khoá chết một tài khoản đặc quyền. Đây KHÔNG phải "admin bypass" kiểu
 * D-196; đây là tránh khoá chết.
 *
 * Không có nhánh riêng cho co-teacher: cổng chỉ đọc `roleChosenAt`, không đọc
 * quan hệ khoá học, nên một co-teacher ACCEPTED đi đúng nhánh `teacher`.
 */
export function needsRoleChoice(user: AuthUser): boolean {
  if (user.role === "admin") return false;
  return user.roleChosenAt === null;
}
