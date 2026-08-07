"use client";

import { useState } from "react";
import { Box, MenuItem, Stack, Typography } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import { apiFetch } from "@/lib/api-fetch";

type Role = "teacher" | "student";
interface CreatedAccount {
  email: string;
  password: string;
  name: string;
}

/**
 * Tạo theo lô tài khoản demo/marketing (D-343). Mật khẩu hiện đúng 1 lần trong
 * bảng kết quả — Better Auth hash ngay lúc tạo, đóng dialog là mất vĩnh viễn
 * (dùng nút đặt lại mật khẩu ở trang chi tiết nếu lỡ mất, xem set-password).
 */
export default function CreateDemoAccountsDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();
  const [role, setRole] = useState<Role>("teacher");
  const [count, setCount] = useState("10");
  const [pending, setPending] = useState(false);
  const [results, setResults] = useState<CreatedAccount[] | null>(null);
  const {
    fieldProps,
    formError,
    formErrorProps,
    fieldErrors,
    submit: submitForm,
    clearField,
    setFieldError,
    applyError,
    reset,
  } = useFormErrors({
    t,
    onSystemError: (message) => snackbar.error(message),
    fallbacks: { form: t("admin.requestFailed"), system: t("admin.requestFailed") },
  });

  const countRangeError = (value: string) => {
    if (value.trim() === "") return "errors.field.required";
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1 || n > 50) return "errors.field.demoCountRange";
    return null;
  };

  const validateClient = () => {
    const message = countRangeError(count);
    if (!message) return true;
    applyError({ success: false, error: "errors.validation", fields: { count: message } }, 400);
    return false;
  };

  const create = async () => {
    if (!validateClient()) return;
    setPending(true);
    try {
      const result = await submitForm<{ accounts: CreatedAccount[] }>(() =>
        apiFetch("/api/admin/demo-accounts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role, count: Number(count) }),
        }),
      );
      if (result.ok) {
        setResults(result.data.accounts);
        router.refresh();
      }
    } finally {
      setPending(false);
    }
  };

  const closeAndReset = () => {
    setResults(null);
    reset();
    onClose();
  };

  const copyAll = async () => {
    if (!results) return;
    const text = results.map((a) => `${a.email}\t${a.password}`).join("\n");
    await navigator.clipboard.writeText(text);
    snackbar.success(t("common.copied"));
  };

  return (
    <ModernDialog
      open={open}
      onClose={pending ? () => {} : closeAndReset}
      title={t("admin.demoAccounts.title")}
      maxWidth="sm"
      footer={
        results ? (
          <>
            <ModernButton buttonVariant="secondary" onClick={copyAll}>
              {t("common.copy")}
            </ModernButton>
            <ModernButton buttonVariant="primary" onClick={closeAndReset}>
              {t("common.close")}
            </ModernButton>
          </>
        ) : (
          <>
            <ModernButton buttonVariant="ghost" disabled={pending} onClick={closeAndReset}>
              {t("common.cancel")}
            </ModernButton>
            <ModernButton buttonVariant="primary" disabled={pending} onClick={create}>
              {t("admin.demoAccounts.create")}
            </ModernButton>
          </>
        )
      }
    >
      <Stack spacing={2}>
        {formError && (
          <ModernAlert severity="error" onClose={reset} {...formErrorProps}>
            {formError}
          </ModernAlert>
        )}
        {results ? (
          <>
            <ModernAlert severity="warning">{t("admin.demoAccounts.oneTimeWarning")}</ModernAlert>
            <Stack spacing={1}>
              {results.map((a) => (
                <Box
                  key={a.email}
                  sx={{ display: "flex", justifyContent: "space-between", gap: 1 }}
                >
                  <Typography variant="body2" sx={{ fontFamily: "var(--font-mono)" }}>
                    {a.email}
                  </Typography>
                  <Typography variant="body2" sx={{ fontFamily: "var(--font-mono)" }}>
                    {a.password}
                  </Typography>
                </Box>
              ))}
            </Stack>
          </>
        ) : (
          <>
            <ModernTextField
              select
              label={t("admin.demoAccounts.role")}
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
              fullWidth
              disabled={pending}
            >
              <MenuItem value="teacher">{t("admin.roles.teacher")}</MenuItem>
              <MenuItem value="student">{t("admin.roles.student")}</MenuItem>
            </ModernTextField>
            <ModernTextField
              label={t("admin.demoAccounts.count")}
              type="number"
              value={count}
              {...fieldProps("count")}
              onChange={(e) => {
                const next = e.target.value;
                setCount(next);
                if (!fieldErrors.count) return;
                const message = countRangeError(next);
                if (message) setFieldError("count", message);
                else clearField("count");
              }}
              fullWidth
              required
              disabled={pending}
            />
            <Typography variant="caption" color="text.secondary">
              {t("admin.demoAccounts.hint")}
            </Typography>
          </>
        )}
      </Stack>
    </ModernDialog>
  );
}
