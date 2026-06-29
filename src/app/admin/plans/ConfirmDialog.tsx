"use client";

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
} from "@mui/material";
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
    <Dialog open={open} onClose={onCancel} maxWidth="xs" fullWidth>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <DialogContentText>{message}</DialogContentText>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCancel} color="inherit" disabled={busy}>
          {t("admin.plans.cancel")}
        </Button>
        <Button onClick={onConfirm} color="error" variant="contained" disabled={busy}>
          {t("admin.plans.delete")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
