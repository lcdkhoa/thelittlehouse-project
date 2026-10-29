"use client";

import { MenuItem, Stack, Typography } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import { apiFetch } from "@/lib/api-fetch";

export interface TransferTarget {
  id: string;
  title: string;
}

/**
 * Move one learner from the class being viewed into another ACTIVE MANAGED class of
 * the same course. The request carries `transfer: true`; without it the members
 * route keeps learners in their current class (P3-8).
 */
export default function TransferClassDialog({
  open,
  onClose,
  userId,
  userName,
  fromTitle,
  targets,
}: {
  open: boolean;
  onClose: () => void;
  userId: string;
  userName: string;
  fromTitle: string;
  targets: TransferTarget[];
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();
  const [targetId, setTargetId] = useState(targets[0]?.id ?? "");
  const [pending, setPending] = useState(false);
  const [notMoved, setNotMoved] = useState(false);
  const {
    formError,
    formErrorProps,
    submit: submitForm,
    reset,
  } = useFormErrors({
    t,
    onSystemError: (message) => snackbar.error(message),
    fallbacks: { form: t("teach.class.requestFailed"), system: t("teach.class.requestFailed") },
  });

  const submit = async () => {
    if (!targetId) return;
    setPending(true);
    setNotMoved(false);
    try {
      const result = await submitForm<{ admitted: string[]; skipped: string[] }>(() =>
        apiFetch(`/api/classes/${targetId}/members`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userIds: [userId], transfer: true }),
        }),
      );
      if (!result.ok) return;
      const moved = result.data?.admitted.includes(userId) || result.data?.skipped.includes(userId);
      if (!moved) {
        setNotMoved(true);
        return;
      }
      snackbar.success(t("teach.class.transferSuccess"));
      onClose();
      router.refresh();
    } finally {
      setPending(false);
    }
  };

  const banner = formError ?? (notMoved ? t("teach.class.requestFailed") : null);

  return (
    <ModernDialog
      open={open}
      onClose={pending ? () => {} : onClose}
      title={t("teach.class.transferTitle")}
      maxWidth="sm"
      footer={
        <>
          <ModernButton buttonVariant="ghost" disabled={pending} onClick={onClose}>
            {t("common.cancel")}
          </ModernButton>
          <ModernButton loading={pending} loadingPosition="start" onClick={submit}>
            {pending ? t("teach.class.transferring") : t("teach.class.transferConfirm")}
          </ModernButton>
        </>
      }
    >
      <Stack spacing={2}>
        {banner ? (
          <ModernAlert
            severity="error"
            onClose={() => {
              reset();
              setNotMoved(false);
            }}
            {...formErrorProps}
          >
            {banner}
          </ModernAlert>
        ) : null}
        <Typography variant="body2" color="text.secondary">
          {t("teach.class.transferIntro", { name: userName, from: fromTitle })}
        </Typography>
        <ModernTextField
          select
          id="transfer-target"
          label={t("teach.class.transferTarget")}
          value={targetId}
          onChange={(e) => setTargetId(e.target.value)}
          fullWidth
          disabled={pending}
        >
          {targets.map((c) => (
            <MenuItem key={c.id} value={c.id}>
              {c.title}
            </MenuItem>
          ))}
        </ModernTextField>
      </Stack>
    </ModernDialog>
  );
}
