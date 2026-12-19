"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CircularProgress, Divider, Paper, Stack, TextField, Typography } from "@mui/material";
import { FEATURES } from "@/configs/features";
import { useFeature } from "@/contexts/EntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernToggle from "@/components/ModernToggle";
import { LockIcon } from "@/components/icons";
import { useFormErrors } from "@/hooks/useFormErrors";
import { apiFetch } from "@/lib/api-fetch";

interface ProctorConfig {
  enabled: boolean;
  awayGraceSeconds: number;
  pledgeText: string;
}

const DEFAULTS: ProctorConfig = {
  enabled: false,
  awayGraceSeconds: 90,
  pledgeText: "Đã hiểu và không vi phạm",
};

/**
 * Per-course quiz proctoring (D-182). Gated by `quiz_proctoring` (Premium+).
 *
 * Unlike CertificateSettings, a teacher who is NOT entitled still gets a control
 * here when the course is already proctored: they must always be able to turn it
 * OFF (the server never gates the disable path). Locking them out would strand the
 * course in a proctored state forever after a downgrade.
 */
export default function ProctorSettings({ courseId }: { courseId: string }) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const { allowed } = useFeature(FEATURES.QUIZ_PROCTORING);

  const [cfg, setCfg] = useState<ProctorConfig>(DEFAULTS);
  // The raw text of the grace box. A `type="number"` control reports "" for an
  // emptied or half-typed value, and `Number("")` is 0 — which used to pass the
  // client and come back from the server's `min(5)` as an opaque toast.
  const [graceText, setGraceText] = useState(String(DEFAULTS.awayGraceSeconds));
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const {
    fieldProps,
    formError,
    formErrorProps,
    fieldErrors,
    submit: submitForm,
    clearField,
    setFieldError,
    applyError,
    reset,
  } = useFormErrors({
    t,
    onSystemError: (message) => snackbar.error(message),
    fallbacks: { form: t("proctor.saveError"), system: t("proctor.saveError") },
  });

  useEffect(() => {
    // GET is never feature-gated — a downgraded owner must still see their config.
    fetch(`/api/courses/${courseId}/proctor`)
      .then((r) => r.json())
      .then((j) => {
        if (j.data) {
          const next = { ...DEFAULTS, ...j.data };
          setCfg(next);
          setGraceText(String(next.awayGraceSeconds));
        }
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, [courseId]);

  const patch = (p: Partial<ProctorConfig>) => setCfg((c) => ({ ...c, ...p }));

  const graceError = (value: string) => {
    if (value.trim() === "") return "errors.field.graceRange";
    const n = Number(value);
    if (!Number.isInteger(n) || n < 5 || n > 600) return "errors.field.graceRange";
    return null;
  };
  const pledgeError = (value: string) => {
    const length = value.trim().length;
    return length < 4 || length > 120 ? "errors.field.pledgeLength" : null;
  };

  const save = useCallback(
    async (override?: Partial<ProctorConfig>) => {
      const body = { ...cfg, awayGraceSeconds: Number(graceText), ...override };

      // Only the enabled config carries the detail boxes; the disable path must
      // stay reachable even when they hold junk, or a downgraded owner whose
      // grace value is out of range could never turn proctoring off.
      if (body.enabled) {
        const fields: Record<string, string> = {};
        const grace = graceError(graceText);
        const pledge = pledgeError(body.pledgeText);
        if (grace) fields.awayGraceSeconds = grace;
        if (pledge) fields.pledgeText = pledge;
        if (Object.keys(fields).length > 0) {
          applyError({ success: false, error: "errors.validation", fields }, 400);
          return;
        }
      }

      setSaving(true);
      try {
        const result = await submitForm(() =>
          apiFetch(`/api/courses/${courseId}/proctor`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }),
        );
        if (result.ok) {
          setCfg(body);
          setGraceText(String(body.awayGraceSeconds));
          snackbar.success(t("proctor.saved"));
        }
      } finally {
        setSaving(false);
      }
    },
    [applyError, cfg, courseId, graceText, snackbar, submitForm, t],
  );

  if (!loaded) {
    return (
      <Paper
        variant="outlined"
        sx={{ p: 4, borderRadius: "var(--lh-radius-md)", textAlign: "center" }}
      >
        <CircularProgress size={24} />
      </Paper>
    );
  }

  // ── Downgraded, but the course is still proctored: offer the way out. ──
  if (!allowed && cfg.enabled) {
    return (
      <Paper variant="outlined" sx={{ p: 3, borderRadius: "var(--lh-radius-md)" }}>
        <Stack spacing={2}>
          <Typography variant="h6" sx={{ fontWeight: 700 }}>
            {t("proctor.downgradedTitle")}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t("proctor.downgradedBody")}
          </Typography>
          <ModernButton
            buttonVariant="secondary"
            loading={saving}
            onClick={() => save({ enabled: false })}
            sx={{ alignSelf: "flex-start" }}
          >
            {t("proctor.disable")}
          </ModernButton>
        </Stack>
      </Paper>
    );
  }

  // ── Locked (not entitled, nothing to clean up) ──
  if (!allowed) {
    return (
      <Paper
        variant="outlined"
        sx={{
          p: 4,
          borderRadius: "var(--lh-radius-md)",
          textAlign: "center",
          borderStyle: "dashed",
        }}
      >
        <LockIcon size={44} sx={{ color: "warning.main", mb: 1.5 }} />
        <Typography variant="h6" sx={{ fontWeight: 700 }}>
          {t("proctor.lockedTitle")}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1, mb: 2 }}>
          {t("proctor.lockedBody")}
        </Typography>
        <ModernButton buttonVariant="primary" component={Link} href="/pricing">
          {t("proctor.upgradeCta")}
        </ModernButton>
      </Paper>
    );
  }

  return (
    <Paper variant="outlined" sx={{ p: 3, borderRadius: "var(--lh-radius-md)" }}>
      <Stack spacing={2}>
        <Typography variant="h6" sx={{ fontWeight: 700 }}>
          {t("proctor.title")}
        </Typography>

        {formError ? (
          <ModernAlert severity="error" onClose={reset} {...formErrorProps}>
            {formError}
          </ModernAlert>
        ) : null}

        {/* The teacher must not be sold a false sense of security. */}
        <ModernAlert severity="info">{t("proctor.limits")}</ModernAlert>

        <ModernToggle
          checked={cfg.enabled}
          onChange={(e) => patch({ enabled: e.target.checked })}
          label={t("proctor.enable")}
        />

        {cfg.enabled ? (
          <>
            <Divider />
            <TextField
              type="number"
              label={t("proctor.grace")}
              value={graceText}
              {...fieldProps("awayGraceSeconds", t("proctor.graceHelp"))}
              onChange={(e) => {
                const next = e.target.value;
                setGraceText(next);
                // Reward early, punish late: re-check only a box already red.
                if (!fieldErrors.awayGraceSeconds) return;
                const message = graceError(next);
                if (message) setFieldError("awayGraceSeconds", message);
                else clearField("awayGraceSeconds");
              }}
              slotProps={{ htmlInput: { min: 5, max: 600 } }}
              sx={{ maxWidth: 320 }}
            />
            <TextField
              label={t("proctor.pledge")}
              value={cfg.pledgeText}
              {...fieldProps("pledgeText", t("proctor.pledgeHelp"))}
              onChange={(e) => {
                const next = e.target.value;
                patch({ pledgeText: next });
                if (!fieldErrors.pledgeText) return;
                const message = pledgeError(next);
                if (message) setFieldError("pledgeText", message);
                else clearField("pledgeText");
              }}
              slotProps={{ htmlInput: { maxLength: 120 } }}
              fullWidth
            />
          </>
        ) : null}

        <ModernButton
          buttonVariant="primary"
          loading={saving}
          onClick={() => save()}
          sx={{ alignSelf: "flex-start" }}
        >
          {t("proctor.save")}
        </ModernButton>
      </Stack>
    </Paper>
  );
}
