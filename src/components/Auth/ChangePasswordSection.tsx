"use client";

import { Box, Stack, Typography } from "@mui/material";
import { useState } from "react";
import ModernMarginRow from "@/components/ModernMarginRow";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernPanel from "@/components/ModernPanel";
import ModernTextField from "@/components/ModernTextField";
import { KeyIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";

const MIN_PASSWORD_LENGTH = 8;

/**
 * Change-password section on the /account page.
 * Validates confirm-match client-side; delegates verification + update to
 * POST /api/account/password → Better Auth changePassword.
 *
 * Three-tier errors: a wrong current password / too-short new password paint the
 * offending box (the route turns Better Auth's `code` into a `DomainError` with
 * a `field`), an account-level refusal shows the banner, and only 5xx/network
 * reach the toast. The old build sniffed `json.error.includes("current")` to
 * spot a wrong password — a heuristic that matched NOTHING once D-317 made the
 * zod branch return `errors.validation`, because Better Auth's own wording is
 * "Invalid password". A Vietnamese user simply read that English sentence.
 */
export default function ChangePasswordSection({
  hasPassword = true,
  onChanged,
  description,
}: {
  /**
   * false = tài khoản không có hàng `credential` nào (đăng nhập bằng Google
   * thuần), nên không có mật khẩu để đổi (D-326). Mặc định `true` để mọi chỗ gọi
   * cũ không đổi hành vi. Server đã trả lỗi đúng
   * (`CREDENTIAL_ACCOUNT_NOT_FOUND`, di sản D-317) nhưng hiện một cái form chỉ để
   * nó báo lỗi là UX tồi — ẩn hẳn.
   */
  hasPassword?: boolean;
  /** Callback chạy sau khi đổi mật khẩu thành công (sau snackbar) — dùng ở cổng /onboarding/password. */
  onChanged?: () => void;
  /** Ghi đè mô tả mặc định của panel khi dùng lại ở ngữ cảnh khác. */
  description?: string;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();

  const [form, setForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirm: "",
  });
  const [changing, setChanging] = useState(false);
  const {
    fieldProps,
    formError,
    formErrorProps,
    fieldErrors,
    submit,
    clearField,
    setFieldError,
    applyError,
    reset,
  } = useFormErrors({
    t,
    idPrefix: "password",
    onSystemError: (message) => snackbar.error(message),
    fallbacks: {
      form: t("account.password.changeFailed"),
      system: t("account.password.changeFailed"),
    },
  });

  /**
   * The one place each rule lives, so the submit check and the re-validate-while-
   * typing check can never disagree. Returns an i18n key, or null when fine.
   */
  const ruleFor = (field: keyof typeof form, value: string, next = form.newPassword) => {
    if (!value) return "errors.field.required";
    if (field === "newPassword" && value.length < MIN_PASSWORD_LENGTH) {
      return "errors.field.passwordMin";
    }
    if (field === "confirm" && value !== next) return "account.password.mismatch";
    return null;
  };

  const validateClient = () => {
    const fields: Record<string, string> = {};
    for (const key of ["currentPassword", "newPassword", "confirm"] as const) {
      const message = ruleFor(key, form[key]);
      if (message) fields[key] = message;
    }
    if (Object.keys(fields).length === 0) return true;
    // Routed through applyError (not setFieldError) so the shared hook focuses
    // and scrolls to the first offending box, and raises the banner for anything
    // it cannot locate — the §9b invariant, for client-side errors too.
    applyError({ success: false, error: "errors.validation", fields }, 400);
    return false;
  };

  /** Re-validate a box that is ALREADY red as the user types (spec §7.2). */
  const handleField = (field: keyof typeof form, value: string) => {
    setForm((f) => ({ ...f, [field]: value }));
    const nextPassword = field === "newPassword" ? value : form.newPassword;
    // Editing the NEW password also decides whether the confirmation still
    // matches. Re-checking only the edited box would leave `confirm` red after
    // the two boxes were made to agree — the class of bug Phase 2 closed.
    const recheck =
      field === "newPassword" ? (["newPassword", "confirm"] as const) : ([field] as const);
    for (const key of recheck) {
      if (!fieldErrors[key]) continue;
      const message = ruleFor(key, key === field ? value : form[key], nextPassword);
      if (message) setFieldError(key, message);
      else clearField(key);
    }
  };

  const handleChange = async () => {
    if (!validateClient()) return;
    setChanging(true);
    try {
      const result = await submit(() =>
        fetch("/api/account/password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            currentPassword: form.currentPassword,
            newPassword: form.newPassword,
          }),
        }),
      );
      if (result.ok) {
        snackbar.success(t("account.password.changed"));
        setForm({ currentPassword: "", newPassword: "", confirm: "" });
        onChanged?.();
      }
    } finally {
      setChanging(false);
    }
  };

  // Nhánh sớm đặt SAU tất cả hook (useState/useFormErrors ở trên) — đảo lên trước
  // là đổi số lượng hook giữa hai lần render và React đổ lỗi thứ tự hook.
  if (!hasPassword) {
    return (
      <ModernPanel title={t("account.password.title")}>
        <Typography variant="body2" color="text.secondary">
          {t("account.password.oauthOnly")}
        </Typography>
      </ModernPanel>
    );
  }

  return (
    <ModernPanel
      title={t("account.password.title")}
      description={description ?? t("account.password.hint")}
      bodyPadding={false}
    >
      {/* Its own <form>, separate from the profile form above, so Chrome cannot
          treat a profile text input as the "username" half of a login pair.
          All three fields declare new-password: `off` does not stop Chrome
          filling a saved password, and `current-password` actively invites it.
          Deliberate trade-off — the owner wants no autofill at all here, so a
          password manager can no longer offer to fill the current password. */}
      <Box
        component="form"
        autoComplete="off"
        onSubmit={(e: React.FormEvent) => e.preventDefault()}
      >
        <Box sx={{ p: { xs: 2, sm: 2.5 } }}>
          {formError && (
            <Box sx={{ mb: 2 }}>
              <ModernAlert severity="error" onClose={reset} {...formErrorProps}>
                {formError}
              </ModernAlert>
            </Box>
          )}
          <ModernMarginRow
            component="div"
            margin={
              <Box component="label" htmlFor={fieldProps("currentPassword").id}>
                {t("account.password.current")}
              </Box>
            }
          >
            <ModernTextField
              kind="password"
              value={form.currentPassword}
              {...fieldProps("currentPassword")}
              onChange={(e) => handleField("currentPassword", e.target.value)}
              required
              autoComplete="new-password"
              fullWidth
              size="small"
              slotProps={{ htmlInput: { "aria-label": t("account.password.current") } }}
            />
          </ModernMarginRow>
          <ModernMarginRow
            component="div"
            margin={
              <Box component="label" htmlFor={fieldProps("newPassword").id}>
                {t("account.password.newPassword")}
              </Box>
            }
          >
            <ModernTextField
              kind="password"
              value={form.newPassword}
              {...fieldProps("newPassword")}
              onChange={(e) => handleField("newPassword", e.target.value)}
              required
              autoComplete="new-password"
              fullWidth
              size="small"
              slotProps={{ htmlInput: { "aria-label": t("account.password.newPassword") } }}
            />
          </ModernMarginRow>
          <ModernMarginRow
            component="div"
            margin={
              <Box component="label" htmlFor={fieldProps("confirm").id}>
                {t("account.password.confirm")}
              </Box>
            }
          >
            <ModernTextField
              kind="password"
              value={form.confirm}
              {...fieldProps("confirm")}
              onChange={(e) => handleField("confirm", e.target.value)}
              required
              autoComplete="new-password"
              fullWidth
              size="small"
              slotProps={{ htmlInput: { "aria-label": t("account.password.confirm") } }}
            />
          </ModernMarginRow>
        </Box>

        <Stack
          direction="row"
          sx={{
            justifyContent: "flex-end",
            px: { xs: 2, sm: 2.5 },
            py: 1.75,
            bgcolor: "background.body",
            borderTop: "1px solid",
            borderColor: "divider",
          }}
        >
          {/* Never disabled on "form incomplete" (spec §7.1): a grey button says
              nothing about WHICH box is wrong. Submit always works; the empty
              boxes go red and the first one takes focus. `changing` still
              disables — that is in-flight, not validation, and `loading`
              implies `disabled` (Button.js:578). The spinner sits BESIDE the
              verb (loadingPosition="start") so "Updating…" stays readable. */}
          <ModernButton
            buttonVariant="primary"
            onClick={handleChange}
            loading={changing}
            loadingPosition="start"
            startIcon={changing ? undefined : <KeyIcon size={16} />}
          >
            {changing ? t("account.password.changing") : t("account.password.title")}
          </ModernButton>
        </Stack>
      </Box>
    </ModernPanel>
  );
}
