"use client";

import { Box, ButtonBase, Stack, Typography } from "@mui/material";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernTextField from "@/components/ModernTextField";
import { SendIcon } from "@/components/icons";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useFormErrors } from "@/hooks/useFormErrors";
import { apiFetch } from "@/lib/api-fetch";
import { safeInternalPath } from "@/utils/safe-internal-path";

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
    const cta = ctaUrl.trim();
    if (cta !== "" && safeInternalPath(cta) === null) {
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
    <Box
      sx={{
        bgcolor: "background.paper",
        border: "1px solid",
        borderColor: "divider",
        borderRadius: "var(--lh-radius-md)",
        px: 2,
        py: 1.75,
      }}
    >
      <Stack spacing={1.75}>
        <Typography
          component="h2"
          sx={{ fontWeight: 700, fontSize: "var(--lh-text-sm)", mb: 1.25 }}
        >
          {t("admin.notifications.compose")}
        </Typography>
        {/* Spec §2: the form banner sits at the TOP of the form. */}
        {formError ? (
          <ModernAlert severity="error" {...formErrorProps}>
            {formError}
          </ModernAlert>
        ) : null}
        <Box>
          <Typography
            component="div"
            aria-hidden
            sx={{
              fontSize: "var(--lh-text-xs)",
              color: "text.secondary",
              fontWeight: 600,
              mb: 0.5,
            }}
          >
            {t("admin.notifications.type")}
          </Typography>
          <Box
            role="radiogroup"
            aria-label={t("admin.notifications.type")}
            sx={{
              display: "inline-flex",
              alignSelf: "flex-start",
              border: "1px solid",
              borderColor: "divider",
              borderRadius: "var(--lh-radius-sm)",
              overflow: "hidden",
            }}
          >
            {TYPE_OPTIONS.map((option, index) => {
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
                  sx={(theme) => {
                    const p = (theme.vars || theme).palette;
                    return {
                      px: 1.25,
                      py: 0.75,
                      fontSize: "var(--lh-text-xs)",
                      ...(index > 0 ? { borderLeft: "1px solid", borderColor: "divider" } : {}),
                      ...(selected
                        ? {
                            bgcolor: `rgba(${p.primary.mainChannel} / 0.12)`,
                            color: "primary.main",
                            fontWeight: 700,
                          }
                        : {
                            bgcolor: "background.paper",
                            color: "text.secondary",
                            fontWeight: 500,
                          }),
                    };
                  }}
                >
                  {t(option.labelKey)}
                </ButtonBase>
              );
            })}
          </Box>
        </Box>
        <ModernTextField
          label={t("admin.notifications.titleField")}
          value={title}
          labelPlacement="above"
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
          labelPlacement="above"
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
          labelPlacement="above"
          {...fieldProps("ctaUrl", t("admin.notifications.ctaHint"))}
          onChange={(e) => {
            const next = e.target.value;
            setCtaUrl(next);
            if (fieldErrors.ctaUrl) {
              const cta = next.trim();
              if (cta !== "" && safeInternalPath(cta) === null) {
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
    </Box>
  );
}
