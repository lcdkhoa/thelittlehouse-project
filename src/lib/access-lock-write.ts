import "server-only";
import { FEATURES } from "@/configs/features";
import { DomainError } from "@/lib/domain-error";
import { requireFeatureForTier } from "@/lib/entitlements";
import { hashModulePassword } from "@/lib/module-password";

/**
 * Luật GHI cấu hình khoá truy cập, dùng chung cho chương / nhóm / bài (D-410, BR-8).
 * Tách nguyên văn từ PATCH /api/modules/[id] để các route không lệch nhau.
 *
 * Chỉ gác khi BẬT: đặt mật khẩu mới, hoặc một mốc lịch chuyển null → có giá trị.
 * Form gửi lại TOÀN BỘ trường khi lưu, nên "trong body có mốc khác null" không có
 * nghĩa là đang bật khoá — phải so với hàng hiện tại (đọc lười, chỉ khi cần).
 * Gỡ khoá không bao giờ bị gác: chủ khoá đã hạ gói phải luôn tắt được.
 */
export interface LockWriteInput {
  password?: string | null;
  availableFrom?: Date | null;
  availableUntil?: Date | null;
}

export interface LockWriteData {
  passwordHash?: string | null;
  availableFrom?: Date | null;
  availableUntil?: Date | null;
}

export async function resolveLockWrite(
  input: LockWriteInput,
  opts: {
    ownerTier: string;
    isAdmin: boolean;
    /** Hàng hiện tại; trả null khi đang TẠO mới. */
    loadCurrent: () => Promise<{ availableFrom: Date | null; availableUntil: Date | null } | null>;
  },
): Promise<LockWriteData> {
  const { password, availableFrom, availableUntil } = input;
  const settingPassword = typeof password === "string" && password.length > 0;
  const touchesFrom = availableFrom !== undefined;
  const touchesUntil = availableUntil !== undefined;

  let settingSchedule = false;
  if ((touchesFrom && availableFrom != null) || (touchesUntil && availableUntil != null)) {
    const current = await opts.loadCurrent();
    const wasFromSet = (current?.availableFrom ?? null) != null;
    const wasUntilSet = (current?.availableUntil ?? null) != null;
    settingSchedule =
      (touchesFrom && availableFrom != null && !wasFromSet) ||
      (touchesUntil && availableUntil != null && !wasUntilSet);

    // zod (`moduleWindowRefine`) chỉ thấy body. PATCH một mốc mà mốc kia đã lưu
    // trong DB có thể đảo cửa sổ mà zod không biết ⇒ so với giá trị hiệu lực.
    // Cả hai mốc cùng gửi thì zod đã kiểm rồi.
    if (touchesFrom !== touchesUntil) {
      const from = touchesFrom ? availableFrom : (current?.availableFrom ?? null);
      const until = touchesUntil ? availableUntil : (current?.availableUntil ?? null);
      if (from != null && until != null && from > until) {
        throw new DomainError("teach.module.scheduleWindowInvalid", 400, "availableUntil");
      }
    }
  }
  if (settingPassword || settingSchedule) {
    await requireFeatureForTier(opts.ownerTier, FEATURES.MODULE_ACCESS_LOCK, {
      isAdmin: opts.isAdmin,
    });
  }

  const data: LockWriteData = {};
  if (touchesFrom) data.availableFrom = availableFrom;
  if (touchesUntil) data.availableUntil = availableUntil;
  if (password !== undefined) {
    data.passwordHash = password === null ? null : hashModulePassword(password);
  }
  return data;
}
