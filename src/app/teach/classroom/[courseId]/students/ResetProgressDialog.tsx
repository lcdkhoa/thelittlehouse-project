"use client";

import { Stack, Typography } from "@mui/material";
import { useState } from "react";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernDialog from "@/components/ModernDialog";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import { apiFetch } from "@/lib/api-fetch";
import { useRouter } from "next/navigation";

/**
 * Destructive reset: lists what is deleted vs kept, and requires typing the
 * learner's display name (no shared typeToConfirm helper exists in the repo).
 */
export default function ResetProgressDialog({
  open,
  onClose,
  classId,
  userId,
  userName,
}: {
  open: boolean;
  onClose: () => void;
  classId: string;
  userId: string;
  userName: string;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const [pending, setPending] = useState(false);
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

  const matched = typed.trim() === userName.trim();

  const submit = async () => {
    if (!matched) return;
    setPending(true);
    try {
      const result = await submitForm(() =>
        apiFetch(`/api/classes/${classId}/reset-progress`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId }),
        }),
      );
      if (result.ok) {
        snackbar.success(t("teach.class.resetSuccess"));
        setTyped("");
        onClose();
        router.refresh();
      }
    } finally {
      setPending(false);
    }
  };

  return (
    <ModernDialog
      open={open}
      onClose={pending ? () => {} : onClose}
      title={t("teach.class.resetTitle")}
      maxWidth="sm"
      footer={
        <>
          <ModernButton buttonVariant="ghost" disabled={pending} onClick={onClose}>
            {t("common.cancel")}
          </ModernButton>
          {/* Verb + spinner (D-347/D6) — see the ClassBar dialogs. */}
          <ModernButton
            disabled={!matched}
            loading={pending}
            loadingPosition="start"
            onClick={submit}
          >
            {pending ? t("teach.class.resetting") : t("teach.class.resetConfirm")}
          </ModernButton>
        </>
      }
    >
      <Stack spacing={2}>
        {formError ? (
          <ModernAlert severity="error" onClose={reset} {...formErrorProps}>
            {formError}
          </ModernAlert>
        ) : null}
        <Typography variant="body2" color="text.secondary">
          {t("teach.class.resetIntro", { name: userName })}
        </Typography>
        <Stack spacing={0.5}>
          <Typography variant="subtitle2">{t("teach.class.resetWillDelete")}</Typography>
          <Typography variant="body2" component="ul" sx={{ pl: 2, m: 0 }}>
            <li>{t("teach.class.resetDeleteLessonProgress")}</li>
            <li>{t("teach.class.resetDeleteQuizAttempts")}</li>
            <li>{t("teach.class.resetDeleteVideoWatches")}</li>
            <li>{t("teach.class.resetDeleteLessonActivity")}</li>
            <li>{t("teach.class.resetDeleteModuleUnlocks")}</li>
            <li>{t("teach.class.resetDeleteGraduation")}</li>
          </Typography>
        </Stack>
        <Stack spacing={0.5}>
          <Typography variant="subtitle2">{t("teach.class.resetWillKeep")}</Typography>
          <Typography variant="body2" component="ul" sx={{ pl: 2, m: 0 }}>
            <li>{t("teach.class.resetKeepSubmissions")}</li>
            <li>{t("teach.class.resetKeepNotes")}</li>
            <li>{t("teach.class.resetKeepCertificates")}</li>
          </Typography>
        </Stack>
        <ModernTextField
          label={t("teach.class.resetTypeName", { name: userName })}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          fullWidth
          disabled={pending}
        />
      </Stack>
    </ModernDialog>
  );
}
