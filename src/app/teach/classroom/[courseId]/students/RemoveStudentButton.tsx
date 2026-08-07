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
 *
 * Controlled mode (`open` + `onOpenChange` + `hideTrigger`) lets a parent menu
 * open the same confirm dialog without nesting a button inside MenuItem.
 */
export default function RemoveStudentButton({
  courseId,
  studentId,
  studentName,
  courseTitle,
  redirectTo,
  label,
  open: openProp,
  onOpenChange,
  hideTrigger = false,
}: {
  courseId: string;
  studentId: string;
  studentName: string;
  courseTitle: string;
  redirectTo?: string;
  label?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const [pending, setPending] = useState(false);

  const controlled = openProp !== undefined;
  const open = controlled ? !!openProp : uncontrolledOpen;
  const setOpen = (v: boolean) => {
    if (controlled) onOpenChange?.(v);
    else setUncontrolledOpen(v);
  };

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
      {!hideTrigger ? (
        label ? (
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
        )
      ) : null}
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
            <Button
              onClick={remove}
              loading={pending}
              loadingPosition="start"
              variant="contained"
              color="error"
            >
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
