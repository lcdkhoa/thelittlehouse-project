"use client";

import { PersonRemoveOutlined } from "@mui/icons-material";
import { Button, IconButton, Tooltip, Typography } from "@mui/material";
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
}: {
  courseId: string;
  studentId: string;
  studentName: string;
  courseTitle: string;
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
        router.refresh();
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
      <Tooltip title={t("teach.students.remove")}>
        <IconButton size="small" color="error" onClick={() => setOpen(true)}>
          <PersonRemoveOutlined fontSize="small" />
        </IconButton>
      </Tooltip>
      <ModernDialog
        open={open}
        onClose={pending ? () => {} : () => setOpen(false)}
        title={t("teach.students.removeConfirmTitle")}
        icon={<PersonRemoveOutlined />}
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
