"use client";

import { Stack, Typography } from "@mui/material";
import { ClockIcon, LockIcon } from "@/components/icons";
import ModernChip from "@/components/ModernChip";
import ModernDateTimePicker from "@/components/ModernDateTimePicker";
import ModernPremiumFeature from "@/components/ModernPremiumFeature";
import ModernTextField from "@/components/ModernTextField";
import ModernToggle from "@/components/ModernToggle";
import { FEATURES } from "@/configs/features";
import { useAuth } from "@/contexts/AuthContext";
import { useEntitlements } from "@/contexts/EntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useOwnerFeature } from "@/contexts/OwnerEntitlementContext";

/**
 * Khối "Khoá quyền truy cập" dùng chung cho chương / nhóm / bài (D-410): mật khẩu +
 * cửa sổ lịch mở/đóng. Tách nguyên từ `ModuleDialog` để ba nơi không lệch nhau.
 *
 * Padlock theo tier CHỦ KHOÁ (`useOwnerFeature`, D-219) — co-teacher thấy đúng như
 * server sẽ xử, không theo gói của chính họ.
 */
export type AccessLockScope = "module" | "section" | "lesson";

export interface AccessLockValue {
  /** Mật khẩu MỚI giáo viên đang gõ; rỗng = không đổi. */
  password: string;
  /** Bật "Gỡ mật khẩu" — thắng ô mật khẩu. */
  clearPassword: boolean;
  from: Date | null;
  until: Date | null;
}

export function initialAccessLock(d: {
  availableFrom?: string | Date | null;
  availableUntil?: string | Date | null;
}): AccessLockValue {
  return {
    password: "",
    clearPassword: false,
    from: d.availableFrom ? new Date(d.availableFrom) : null,
    until: d.availableUntil ? new Date(d.availableUntil) : null,
  };
}

/**
 * Body gửi lên route. `password` chỉ có mặt khi giáo viên ĐỔI nó: thiếu khoá = giữ
 * nguyên hash cũ (undefined), `null` = gỡ, chuỗi = đặt mới. Gửi `password` khi không
 * đổi sẽ băm lại và làm mất mật khẩu đang dùng của học sinh.
 */
export function accessLockBody(v: AccessLockValue): {
  password?: string | null;
  availableFrom: string | null;
  availableUntil: string | null;
} {
  const body: {
    password?: string | null;
    availableFrom: string | null;
    availableUntil: string | null;
  } = {
    availableFrom: v.from ? v.from.toISOString() : null,
    availableUntil: v.until ? v.until.toISOString() : null,
  };
  if (v.clearPassword) body.password = null;
  else if (v.password) body.password = v.password;
  return body;
}

/** Cửa sổ đảo ngược (from > until) khoá cả lớp vĩnh viễn mà chủ khoá không thấy (bypass). */
export function accessLockWindowInvalid(v: AccessLockValue): boolean {
  return !!v.from && !!v.until && v.from > v.until;
}

/**
 * Đưa focus + cuộn tới ô "Tự động đóng vào" khi cửa sổ lịch sai (quy ước form-error:
 * không disable nút Lưu, mà dẫn người dùng tới ô đỏ). Ô nằm trong drawer/dialog cuộn
 * được nên chỉ đổi màu thì dễ bị khuất. Tìm theo id vì `AccessLockFields` dựng ô.
 */
export function focusAccessLockWindowError(idPrefix: string): void {
  const el = document.getElementById(`${idPrefix}-until`);
  if (!el) return;
  el.focus?.();
  // jsdom và một số trình duyệt không có scrollIntoView.
  el.scrollIntoView?.({ behavior: "smooth", block: "center" });
}

const HELPER: Record<AccessLockScope, string> = {
  module: "teach.module.passwordHelper",
  section: "teach.access.passwordHelperSection",
  lesson: "teach.access.passwordHelperLesson",
};

export default function AccessLockFields({
  scope,
  hasPassword,
  value,
  onChange,
  busy,
  showWindowError,
  idPrefix,
}: {
  scope: AccessLockScope;
  hasPassword: boolean;
  value: AccessLockValue;
  onChange: (v: AccessLockValue) => void;
  busy: boolean;
  /** true sau lần bấm Lưu đầu tiên (validate khi submit, rồi khi gõ). */
  showWindowError: boolean;
  idPrefix: string;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const canLock = useOwnerFeature(FEATURES.MODULE_ACCESS_LOCK) || user?.role === "admin";
  const { openUpgrade } = useEntitlements();
  const windowError = showWindowError && accessLockWindowInvalid(value);
  const set = (patch: Partial<AccessLockValue>) => onChange({ ...value, ...patch });

  return (
    <>
      <Stack
        direction="row"
        sx={{ alignItems: "center", gap: 0.75, cursor: canLock ? "default" : "pointer" }}
        onClick={canLock ? undefined : () => openUpgrade(FEATURES.MODULE_ACCESS_LOCK)}
      >
        <ModernPremiumFeature
          allowed={canLock}
          icon={
            <Typography variant="caption" color="text.secondary">
              {t("features.gate.moduleLock")}
            </Typography>
          }
        />
      </Stack>
      <ModernTextField
        id={`${idPrefix}-password`}
        label={hasPassword ? t("teach.module.newPassword") : t("teach.module.password")}
        kind="password"
        value={value.password}
        onChange={(e) => set({ password: e.target.value })}
        fullWidth
        disabled={value.clearPassword || !canLock}
        autoComplete="new-password"
        helperText={hasPassword ? t("teach.module.passwordHelperExisting") : t(HELPER[scope])}
      />
      {hasPassword ? (
        <ModernToggle
          checked={value.clearPassword}
          onChange={(e) => set({ clearPassword: e.target.checked })}
          disabled={busy}
          label={t("teach.module.clearPassword")}
        />
      ) : null}
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
        <ModernDateTimePicker
          id={`${idPrefix}-from`}
          mode="datetime"
          label={t("teach.module.availableFrom")}
          value={value.from}
          onChange={(v) => set({ from: (v as Date | null) ?? null })}
          fullWidth
          disabled={busy}
        />
        <ModernDateTimePicker
          id={`${idPrefix}-until`}
          mode="datetime"
          label={t("teach.module.availableUntil")}
          value={value.until}
          onChange={(v) => set({ until: (v as Date | null) ?? null })}
          minDateTime={value.from ?? undefined}
          fullWidth
          disabled={busy}
          error={windowError}
          helperText={windowError ? t("teach.module.scheduleWindowInvalid") : undefined}
        />
      </Stack>
      {scope === "section" ? (
        <Typography variant="caption" color="text.secondary">
          {t("teach.access.sectionRemovedHint")}
        </Typography>
      ) : null}
    </>
  );
}

/** Chip "Password" / "Schedule" cho hàng chương, nhóm, bài trong cây bài giảng. */
export function AccessLockChips({
  hasPassword,
  hasSchedule,
}: {
  hasPassword: boolean;
  hasSchedule: boolean;
}) {
  const { t } = useTranslation();
  if (!hasPassword && !hasSchedule) return null;
  return (
    <>
      {hasPassword ? (
        <ModernChip
          tone="warning"
          icon={<LockIcon size={14} />}
          label={t("teach.module.passwordChip")}
        />
      ) : null}
      {hasSchedule ? (
        <ModernChip
          tone="info"
          icon={<ClockIcon size={14} />}
          label={t("teach.module.scheduleChip")}
        />
      ) : null}
    </>
  );
}
