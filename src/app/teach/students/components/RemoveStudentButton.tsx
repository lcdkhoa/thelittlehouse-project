"use client";

import { Button, IconButton, Tooltip, Typography } from "@mui/material";
import { UserMinusIcon } from "@/components/icons";
import { useState } from "react";
import { useRouter } from "next/navigation";
import ModernDialog from "@/components/ModernDialog";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";

/**
 * Roster action (admin / course teaching team): unenroll a specific student from
 * a course. Calls DELETE /api/courses/[courseId]/enroll?userId=<studentId> — the
 * enrollment row is removed but progress/grades are kept (Coursera-style, D-150).
 * The server enforces the permission (admin or course owner/co-teacher).
 */
export default function RemoveStudentButton({
  courseId,
  studentId,
  studentName,
  courseTitle,
  redirectTo,
  label,
}: {
  courseId: string;
  studentId: string;
  studentName: string;
  courseTitle: string;
  /**
   * Where to go after a successful removal. Omit on a roster (the default
   * `router.refresh()` just drops the row); pass the roster URL when the button
   * lives on the student's OWN page, which would 404 on refresh.
   */
  redirectTo?: string;
  /** Render as a labelled text button instead of the compact icon-only one. */
  label?: string;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);

  const remove = async () => {
    setPending(true);
    try {
      const res = await fetch(
        `/api/courses/${courseId}/enroll?userId=${encodeURIComponent(studentId)}`,
        { method: "DELETE" },
      );
      if (res.ok) {
        snackbar.success(t("teach.students.removeSuccess"));
        setOpen(false);
        if (redirectTo) router.push(redirectTo);
        else router.refresh();
        return;
      }
      snackbar.error(t("teach.students.removeFailed"));
    } catch {
      snackbar.error(t("teach.students.removeFailed"));
    } finally {
      setPending(false);
    }
  };

  return (
    <>
      {label ? (
        <Button
          size="small"
          color="error"
          startIcon={<UserMinusIcon size={18} />}
          onClick={() => setOpen(true)}
        >
          {label}
        </Button>
      ) : (
        <Tooltip title={t("teach.students.remove")}>
          <IconButton size="small" color="error" onClick={() => setOpen(true)}>
            <UserMinusIcon size={18} />
          </IconButton>
        </Tooltip>
      )}
      <ModernDialog
        open={open}
        onClose={pending ? () => {} : () => setOpen(false)}
        title={t("teach.students.removeConfirmTitle")}
        icon={<UserMinusIcon size={20} />}
        footer={
          <>
            <Button onClick={() => setOpen(false)} disabled={pending} color="inherit">
              {t("common.cancel")}
            </Button>
            <Button onClick={remove} disabled={pending} variant="contained" color="error">
              {pending ? t("teach.students.removePending") : t("teach.students.remove")}
            </Button>
          </>
        }
      >
        <Typography variant="body2" color="text.secondary">
          {t("teach.students.removeConfirmBody", { name: studentName, course: courseTitle })}
        </Typography>
      </ModernDialog>
    </>
  );
}
