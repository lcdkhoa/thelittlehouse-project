"use client";

import { Box, ButtonBase, Stack } from "@mui/material";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernPanel from "@/components/ModernPanel";
import ModernTextField from "@/components/ModernTextField";
import { SendIcon } from "@/components/icons";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import { apiFetch } from "@/lib/api-fetch";

type Status = { kind: "idle" } | { kind: "ok" };

type BroadcastType = "MARKETING" | "SYSTEM";

const TYPE_OPTIONS: { value: BroadcastType; labelKey: string }[] = [
  { value: "MARKETING", labelKey: "admin.notifications.typeMarketing" },
  { value: "SYSTEM", labelKey: "admin.notifications.typeSystem" },
];

/**
 * Compose + send a broadcast (MARKETING or SYSTEM). MARKETING reaches only
 * opted-in users (enforced server-side at read time). A client-generated
 * idempotency key makes a double-submit safe.
 */
export default function BroadcastForm() {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const router = useRouter();
  const [type, setType] = useState<"MARKETING" | "SYSTEM">("MARKETING");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [ctaUrl, setCtaUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const {
    fieldProps,
    formError,
    formErrorProps,
    fieldErrors,
    submit: submitForm,
    clearField,
    setFieldError,
    applyError,
  } = useFormErrors({
    t,
    onSystemError: (message) => snackbar.error(message),
    // Spec §9b step 4 — an untranslatable token becomes THIS form's message,
    // not a generic "Invalid data.".
    fallbacks: {
      form: t("admin.notifications.error"),
      system: t("admin.notifications.error"),
    },
  });

  const validateClient = () => {
    const fields: Record<string, string> = {};
    if (!title.trim()) fields.title = "errors.field.broadcastTitleRequired";
    if (!body.trim()) fields.body = "errors.field.broadcastBodyRequired";
    if (ctaUrl.trim() !== "" && !ctaUrl.trim().startsWith("/")) {
      fields.ctaUrl = "admin.notifications.ctaError";
    }
    if (Object.keys(fields).length === 0) return true;
    applyError({ success: false, error: "errors.validation", fields }, 400);
    return false;
  };

  const submit = async () => {
    // Clear the previous "Broadcast sent." FIRST. The send button is never
    // disabled, so a second press on the just-cleared form fails validation —
    // and the old order left red boxes sitting under a green success banner.
    setStatus({ kind: "idle" });
    if (!validateClient()) return;
    setSubmitting(true);
    try {
      const result = await submitForm(() =>
        apiFetch("/api/notifications", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type,
            title: title.trim(),
            body: body.trim(),
            ctaUrl: ctaUrl.trim() || undefined,
            idempotencyKey: crypto.randomUUID(),
          }),
        }),
      );
      if (result.ok) {
        setStatus({ kind: "ok" });
        setTitle("");
        setBody("");
        setCtaUrl("");
        router.refresh();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModernPanel
      title={t("admin.notifications.compose")}
      sx={{
        bgcolor: "background.paper",
        border: "1px solid",
        borderColor: "divider",
        borderRadius: "var(--lh-radius-md)",
        p: 2,
      }}
    >
      <Stack spacing={2.5}>
        {/* Spec §2: the form banner sits at the TOP of the form. */}
        {formError ? (
          <ModernAlert severity="error" {...formErrorProps}>
            {formError}
          </ModernAlert>
        ) : null}
        <Box
          role="radiogroup"
          aria-label={t("admin.notifications.type")}
          sx={{ display: "inline-flex", flexWrap: "wrap", gap: 0.5, maxWidth: 320 }}
        >
          {TYPE_OPTIONS.map((option) => {
            const selected = type === option.value;
            return (
              <ButtonBase
                key={option.value}
                role="radio"
                aria-checked={selected}
                onClick={() => {
                  setType(option.value);
                  clearField("type");
                }}
                sx={{
                  px: 2,
                  py: 0.75,
                  borderRadius: "var(--lh-radius-pill)",
                  border: "1px solid",
                  borderColor: selected ? "primary.main" : "divider",
                  bgcolor: selected ? "primary.light" : "transparent",
                  color: selected ? "primary.main" : "text.secondary",
                  fontSize: "var(--lh-text-sm)",
                  fontWeight: selected ? 700 : 500,
                }}
              >
                {t(option.labelKey)}
              </ButtonBase>
            );
          })}
        </Box>
        <ModernTextField
          label={t("admin.notifications.titleField")}
          value={title}
          {...fieldProps("title")}
          onChange={(e) => {
            const next = e.target.value;
            setTitle(next);
            if (fieldErrors.title) {
              if (!next.trim()) {
                setFieldError("title", "errors.field.broadcastTitleRequired");
              } else {
                clearField("title");
              }
            }
          }}
          fullWidth
          size="small"
          slotProps={{ htmlInput: { maxLength: 140 } }}
        />
        <ModernTextField
          label={t("admin.notifications.bodyField")}
          value={body}
          {...fieldProps("body")}
          onChange={(e) => {
            const next = e.target.value;
            setBody(next);
            if (fieldErrors.body) {
              if (!next.trim()) {
                setFieldError("body", "errors.field.broadcastBodyRequired");
              } else {
                clearField("body");
              }
            }
          }}
          fullWidth
          multiline
          minRows={3}
          size="small"
          slotProps={{ htmlInput: { maxLength: 2000 } }}
        />
        <ModernTextField
          label={t("admin.notifications.ctaField")}
          value={ctaUrl}
          {...fieldProps("ctaUrl", t("admin.notifications.ctaHint"))}
          onChange={(e) => {
            const next = e.target.value;
            setCtaUrl(next);
            if (fieldErrors.ctaUrl) {
              if (next.trim() !== "" && !next.trim().startsWith("/")) {
                setFieldError("ctaUrl", "admin.notifications.ctaError");
              } else {
                clearField("ctaUrl");
              }
            }
          }}
          fullWidth
          size="small"
          placeholder="/courses/your-course"
        />
        {status.kind === "ok" ? (
          <ModernAlert severity="success">{t("admin.notifications.sent")}</ModernAlert>
        ) : null}
        <Box>
          <ModernButton
            buttonVariant="primary"
            onClick={submit}
            loading={submitting}
            startIcon={<SendIcon size={16} />}
          >
            {t("admin.notifications.send")}
          </ModernButton>
        </Box>
      </Stack>
    </ModernPanel>
  );
}
