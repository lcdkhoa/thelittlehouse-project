"use client";

import { Box, Stack, Typography } from "@mui/material";
import { useEffect, useRef, useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernDialog from "@/components/ModernDialog";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { formatDate } from "@/utils/format";

export interface TempPasswordResult {
  password: string;
  expiresAt: string | null;
}

/**
 * Hộp thoại cấp mật khẩu tạm cho admin (D-474):
 *  - Xác nhận 1 bước khi đã xác minh email hoặc là tài khoản demo;
 *  - Cảnh báo 2 bước liên tiếp khi email chưa xác minh;
 *  - Nhắc nhẹ nếu user có Google liên kết;
 *  - Kết quả hiện mật khẩu đúng 1 lần, nút sao chép, hạn dùng, khoá Esc/nền.
 */
export default function TempPasswordDialog({
  open,
  user,
  onConfirm,
  onClose,
}: {
  open: boolean;
  user: { emailVerified: boolean; isDemo: boolean; hasGoogle: boolean };
  onConfirm: () => Promise<TempPasswordResult | null>;
  onClose: () => void;
}) {
  const { t, locale } = useTranslation();
  const snackbar = useSnackbar();
  const [step, setStep] = useState<1 | 2>(1);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<TempPasswordResult | null>(null);
  const inFlightRef = useRef(false);

  const needsTwoSteps = !user.isDemo && !user.emailVerified;

  // Mọi đường đóng từ parent (vd. setTempPasswordDialog(false) khi onConfirm
  // thất bại) đều phải xoá mật khẩu tạm khỏi state và đưa wizard về bước 1.
  useEffect(() => {
    if (!open) {
      setStep(1);
      setResult(null);
    }
  }, [open]);

  const handleClose = () => {
    setStep(1);
    setResult(null);
    onClose();
  };

  const handleConfirm = async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setPending(true);
    try {
      const created = await onConfirm();
      if (created) {
        setResult(created);
      }
    } finally {
      inFlightRef.current = false;
      setPending(false);
    }
  };

  const handleCopy = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.password);
      snackbar.success(t("common.copied"));
    } catch {
      snackbar.error(t("common.copyFailed"));
    }
  };

  const renderFooter = () => {
    if (result) {
      return (
        <>
          <ModernButton buttonVariant="secondary" onClick={handleCopy}>
            {t("common.copy")}
          </ModernButton>
          <ModernButton buttonVariant="primary" onClick={handleClose}>
            {t("admin.tempPassword.done")}
          </ModernButton>
        </>
      );
    }
    if (needsTwoSteps && step === 1) {
      return (
        <>
          <ModernButton buttonVariant="ghost" onClick={handleClose} disabled={pending}>
            {t("common.cancel")}
          </ModernButton>
          <ModernButton buttonVariant="primary" onClick={() => setStep(2)} disabled={pending}>
            {t("admin.tempPassword.continue")}
          </ModernButton>
        </>
      );
    }
    return (
      <>
        <ModernButton buttonVariant="ghost" onClick={handleClose} disabled={pending}>
          {t("common.cancel")}
        </ModernButton>
        <ModernButton buttonVariant="primary" onClick={handleConfirm} loading={pending}>
          {t("admin.tempPassword.issueAction")}
        </ModernButton>
      </>
    );
  };

  return (
    <ModernDialog
      open={open}
      onClose={result || pending ? () => {} : handleClose}
      maxWidth="xs"
      title={result ? t("admin.tempPassword.resultTitle") : t("admin.tempPassword.title")}
      footer={renderFooter()}
    >
      {result ? (
        <Stack spacing={2}>
          <ModernAlert severity="warning">{t("admin.tempPassword.oneTimeWarning")}</ModernAlert>
          <Box
            sx={{
              p: 1.5,
              borderRadius: "var(--lh-radius-md)",
              bgcolor: "background.body",
              border: "1px solid",
              borderColor: "divider",
              textAlign: "center",
            }}
          >
            <Typography
              variant="h6"
              sx={{ fontFamily: "var(--font-mono)", fontWeight: 700, wordBreak: "break-all" }}
            >
              {result.password}
            </Typography>
          </Box>
          {result.expiresAt ? (
            <Typography variant="caption" color="text.secondary">
              {t("admin.tempPassword.expiresAt", { date: formatDate(result.expiresAt, locale) })}
            </Typography>
          ) : null}
        </Stack>
      ) : (
        <Stack spacing={1.5}>
          {needsTwoSteps ? (
            step === 1 ? (
              <ModernAlert severity="warning">
                {t("admin.tempPassword.unverifiedStep1Body")}
              </ModernAlert>
            ) : (
              <ModernAlert severity="warning">
                {t("admin.tempPassword.unverifiedStep2Body")}
              </ModernAlert>
            )
          ) : (
            <Typography variant="body2">
              {user.isDemo
                ? t("admin.tempPassword.demoConfirmBody")
                : t("admin.tempPassword.realConfirmBody")}
            </Typography>
          )}
          {user.hasGoogle && (!needsTwoSteps || step === 1) ? (
            <Typography variant="body2" color="text.secondary">
              {t("admin.tempPassword.googleHint")}
            </Typography>
          ) : null}
        </Stack>
      )}
    </ModernDialog>
  );
}
