"use client";

import { Button, Typography } from "@mui/material";
import { useState } from "react";
import { UserMinusIcon } from "@/components/icons";
import ModernDialog from "@/components/ModernDialog";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";

/**
 * Confirm-and-execute dialog for unenrolling from a course (D-150). Calls
 * DELETE /api/courses/[id]/enroll — progress/notes are kept server-side, and the
 * body says so. A 409 (course already completed) gets its own message. Shared by
 * the course overview CTA and the My Learning card menu.
 */
export default function UnenrollDialog({
  courseId,
  courseTitle,
  open,
  onClose,
  onUnenrolled,
}: {
  courseId: string;
  courseTitle: string;
  open: boolean;
  onClose: () => void;
  /** Called after a successful unenroll (e.g. router.refresh). */
  onUnenrolled?: () => void;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const [pending, setPending] = useState(false);

  const unenroll = async () => {
    setPending(true);
    try {
      const res = await fetch(`/api/courses/${courseId}/enroll`, { method: "DELETE" });
      if (res.ok) {
        snackbar.success(t("courses.unenroll.success"));
        onClose();
        onUnenrolled?.();
        return;
      }
      snackbar.error(
        res.status === 409 ? t("courses.unenroll.completedBlock") : t("courses.unenroll.failed"),
      );
    } catch {
      snackbar.error(t("courses.unenroll.failed"));
    } finally {
      setPending(false);
    }
  };

  return (
    <ModernDialog
      open={open}
      onClose={pending ? () => {} : onClose}
      title={t("courses.unenroll.confirmTitle")}
      icon={<UserMinusIcon />}
      footer={
        <>
          <Button onClick={onClose} disabled={pending} color="inherit">
            {t("common.cancel")}
          </Button>
          <Button
            onClick={unenroll}
            loading={pending}
            loadingPosition="start"
            variant="contained"
            color="error"
          >
            {pending ? t("courses.unenroll.pending") : t("courses.unenroll.confirm")}
          </Button>
        </>
      }
    >
      <Typography variant="body2" color="text.secondary">
        {t("courses.unenroll.confirmBody", { title: courseTitle })}
      </Typography>
    </ModernDialog>
  );
}
