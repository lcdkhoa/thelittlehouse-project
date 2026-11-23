/**
 * Canonical list of every `action` value ever written to `AdminAuditLog`
 * (via `logAdminAction()` or a direct `prisma.adminAuditLog.create` inside a
 * transaction). This is the single source of truth for the `/admin/audits`
 * filter dropdown — `logAdminAction`'s `action` param is typed as
 * `AdminAuditAction`, so adding a new audit action anywhere in the codebase
 * fails to compile until it's registered here, which keeps the filter
 * dropdown from silently drifting out of sync with what's actually logged.
 * No plain `string` fallback: a typo'd action would otherwise still "work"
 * (write successfully, just never show up in any filter).
 */
export const ADMIN_AUDIT_ACTIONS = [
  "cert.revoke",
  "cert.revoke.reject",
  // Giáo viên/trợ giảng đặt lại tiến độ một học viên trong một lớp. KHÁC
  // "course.progress.reset" (admin-only, chỉ xoá LessonProgress, có scope theo
  // lessonId) — cái này xoá thêm QuizAttempt + ModuleUnlock + dấu tốt nghiệp, nên
  // phải phân biệt được trên /admin/audits.
  "class.progress.reset",
  "course.progress.reset",
  "course.share.disable",
  "course.share.enable",
  "course.share.rotate",
  "course.transfer.accept",
  "course.transfer.cancel",
  "course.transfer.decline",
  "course.transfer.request",
  "discount.create",
  "discount.delete",
  "discount.update",
  "DOWNLOAD",
  // Trạng thái theo dõi lỗi hệ thống của admin (/admin/health)
  "error_issue.ignored",
  "error_issue.open",
  "error_issue.resolved",
  "feature.create",
  "feature.delete",
  "feature.update",
  "impersonate.start",
  "impersonate.stop",
  // "delete" = xoá vĩnh viễn (?permanent=1); "trash" = admin dùng ?force=1 để
  // bỏ vào thùng rác một tệp đang được dùng. Hai việc khác nhau về hậu quả nên
  // phải lọc được riêng trên /admin/audits.
  "media_asset.delete",
  "media_asset.trash",
  "order.activate",
  "order.auto-activate",
  "order.cancel",
  "password.reset",
  "plan.create",
  "plan.delete",
  "plan.update",
  "plan_feature.set",
  "RESTORE",
  "role.set",
  "sessions.revoke",
  "sessions.revoke_all",
  "user.ban",
  "user.create_demo_batch",
  "user.delete",
  "user.login_warning",
  "user.seats",
  "user.set_password",
  "user.tier",
  "user.unban",
  "user.update",
] as const;

export type AdminAuditAction = (typeof ADMIN_AUDIT_ACTIONS)[number];

/** Canonical `resource` discriminator values for `AdminAuditLog` (D-156). */
export const ADMIN_AUDIT_RESOURCES = [
  "certificate",
  "class",
  "course",
  "course_backup",
  "discount",
  "error_issue",
  "feature",
  "media_asset",
  "order",
  "plan",
  "plan_feature",
  "seat_grant",
  "user",
] as const;

export type AdminAuditResource = (typeof ADMIN_AUDIT_RESOURCES)[number];

/**
 * i18n key suffix for an action value — dots/hyphens aren't valid within a
 * single translation-key segment (`t()` splits on "."), so `admin.audits`
 * actions look up `actionLabels.<sanitized>` instead of the raw action string.
 * Takes `string` (not `AdminAuditAction`) so it also works on action values
 * read back from the API (already-persisted rows aren't narrowed to the
 * current union), not just the literal filter dropdown.
 */
export function actionLabelKey(action: string): string {
  return action.toLowerCase().replace(/[.-]/g, "_");
}
