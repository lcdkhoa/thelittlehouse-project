"use client";

import { Button, CircularProgress, Typography } from "@mui/material";
import ModernButton from "@/components/ModernButton";
import ModernDialog from "@/components/ModernDialog";
import { useTranslation } from "@/contexts/LocaleContext";

/** Reusable confirm-delete dialog for the admin plans page. */
export default function ConfirmDialog({
  open,
  title,
  message,
  busy,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  return (
    <ModernDialog
      open={open}
      onClose={onCancel}
      title={title}
      footer={
        <>
          <ModernButton buttonVariant="ghost" onClick={onCancel} disabled={busy}>
            {t("admin.plans.cancel")}
          </ModernButton>
          <Button
            onClick={onConfirm}
            color="error"
            variant="contained"
            disabled={busy}
            startIcon={busy ? <CircularProgress size={16} color="inherit" /> : undefined}
          >
            {t("admin.plans.delete")}
          </Button>
        </>
      }
    >
      <Typography variant="body2" color="text.secondary">
        {message}
      </Typography>
    </ModernDialog>
  );
}
