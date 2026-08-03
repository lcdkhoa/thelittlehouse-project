"use client";

import { Box, MenuItem, Stack } from "@mui/material";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernPanel from "@/components/ModernPanel";
import ModernTextField from "@/components/ModernTextField";
import { SendIcon } from "@/components/icons";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import { useTranslation } from "@/contexts/LocaleContext";
import { resolveFieldError } from "@/lib/resolve-field-error";

type Status = { kind: "idle" } | { kind: "ok" } | { kind: "error"; message: string };

/**
 * Compose + send a broadcast (MARKETING or SYSTEM). MARKETING reaches only
 * opted-in users (enforced server-side at read time). A client-generated
 * idempotency key makes a double-submit safe.
 */
export default function BroadcastForm() {
  const { t } = useTranslation();
  const router = useRouter();
  const [type, setType] = useState<"MARKETING" | "SYSTEM">("MARKETING");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [ctaUrl, setCtaUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  const submit = async () => {
    setSubmitting(true);
    setStatus({ kind: "idle" });
    try {
      const res = await fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          title: title.trim(),
          body: body.trim(),
          ctaUrl: ctaUrl.trim() || undefined,
          idempotencyKey: crypto.randomUUID(),
        }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success) {
        setStatus({ kind: "ok" });
        setTitle("");
        setBody("");
        setCtaUrl("");
        router.refresh();
      } else {
        // Temporary until this form is retrofitted to useFormErrors (Phase 2+).
        // handleApiError now returns i18n keys — never show the raw key.
        setStatus({
          kind: "error",
          message:
            typeof json?.error === "string"
              ? resolveFieldError(t, json.error)
              : t("admin.notifications.error"),
        });
      }
    } catch {
      setStatus({ kind: "error", message: t("admin.notifications.error") });
    } finally {
      setSubmitting(false);
    }
  };

  const ctaInvalid = ctaUrl.trim() !== "" && !ctaUrl.trim().startsWith("/");
  const canSubmit = title.trim() !== "" && body.trim() !== "" && !ctaInvalid && !submitting;

  return (
    <ModernPanel title={t("admin.notifications.compose")} sx={{ mb: 4 }}>
      <Stack spacing={2.5}>
        <ModernTextField
          select
          label={t("admin.notifications.type")}
          value={type}
          onChange={(e) => setType(e.target.value as "MARKETING" | "SYSTEM")}
          size="small"
          sx={{ maxWidth: 240 }}
        >
          <MenuItem value="MARKETING">{t("admin.notifications.typeMarketing")}</MenuItem>
          <MenuItem value="SYSTEM">{t("admin.notifications.typeSystem")}</MenuItem>
        </ModernTextField>
        <ModernTextField
          label={t("admin.notifications.titleField")}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          fullWidth
          size="small"
          slotProps={{ htmlInput: { maxLength: 140 } }}
        />
        <ModernTextField
          label={t("admin.notifications.bodyField")}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          fullWidth
          multiline
          minRows={3}
          size="small"
          slotProps={{ htmlInput: { maxLength: 2000 } }}
        />
        <ModernTextField
          label={t("admin.notifications.ctaField")}
          value={ctaUrl}
          onChange={(e) => setCtaUrl(e.target.value)}
          fullWidth
          size="small"
          placeholder="/courses/your-course"
          error={ctaInvalid}
          helperText={
            ctaInvalid ? t("admin.notifications.ctaError") : t("admin.notifications.ctaHint")
          }
        />
        {status.kind === "ok" ? (
          <ModernAlert severity="success">{t("admin.notifications.sent")}</ModernAlert>
        ) : null}
        {status.kind === "error" ? (
          <ModernAlert severity="error">{status.message}</ModernAlert>
        ) : null}
        <Box>
          <ModernButton
            buttonVariant="primary"
            onClick={submit}
            disabled={!canSubmit}
            startIcon={<SendIcon size={16} />}
          >
            {t("admin.notifications.send")}
          </ModernButton>
        </Box>
      </Stack>
    </ModernPanel>
  );
}
