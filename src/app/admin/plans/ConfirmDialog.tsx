"use client";

import { Button, Typography } from "@mui/material";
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
          <Button onClick={onCancel} color="inherit" disabled={busy}>
            {t("admin.plans.cancel")}
          </Button>
          <Button onClick={onConfirm} color="error" variant="contained" disabled={busy}>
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
