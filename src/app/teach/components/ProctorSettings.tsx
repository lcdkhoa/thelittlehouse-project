"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CircularProgress,
  Divider,
  FormControlLabel,
  Paper,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import { FEATURES } from "@/configs/features";
import { useFeature } from "@/contexts/EntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import { LockIcon } from "@/components/icons";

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
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    // GET is never feature-gated — a downgraded owner must still see their config.
    fetch(`/api/courses/${courseId}/proctor`)
      .then((r) => r.json())
      .then((j) => {
        if (j.data) setCfg({ ...DEFAULTS, ...j.data });
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, [courseId]);

  const patch = (p: Partial<ProctorConfig>) => setCfg((c) => ({ ...c, ...p }));

  const save = useCallback(
    async (override?: Partial<ProctorConfig>) => {
      const body = { ...cfg, ...override };
      setSaving(true);
      try {
        const res = await fetch(`/api/courses/${courseId}/proctor`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!res.ok) throw new Error();
        setCfg(body);
        snackbar.success(t("proctor.saved"));
      } catch {
        snackbar.error(t("proctor.saveError"));
      } finally {
        setSaving(false);
      }
    },
    [cfg, courseId, snackbar, t],
  );

  if (!loaded) {
    return (
      <Paper variant="outlined" sx={{ p: 4, borderRadius: "16px", textAlign: "center" }}>
        <CircularProgress size={24} />
      </Paper>
    );
  }

  // ── Downgraded, but the course is still proctored: offer the way out. ──
  if (!allowed && cfg.enabled) {
    return (
      <Paper variant="outlined" sx={{ p: 3, borderRadius: "16px" }}>
        <Stack spacing={2}>
          <Typography variant="h6" sx={{ fontWeight: 700 }}>
            {t("proctor.downgradedTitle")}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t("proctor.downgradedBody")}
          </Typography>
          <ModernButton
            buttonVariant="secondary"
            disabled={saving}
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
        sx={{ p: 4, borderRadius: "16px", textAlign: "center", borderStyle: "dashed" }}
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
    <Paper variant="outlined" sx={{ p: 3, borderRadius: "16px" }}>
      <Stack spacing={2}>
        <Typography variant="h6" sx={{ fontWeight: 700 }}>
          {t("proctor.title")}
        </Typography>

        {/* The teacher must not be sold a false sense of security. */}
        <ModernAlert severity="info">{t("proctor.limits")}</ModernAlert>

        <FormControlLabel
          control={
            <Switch checked={cfg.enabled} onChange={(e) => patch({ enabled: e.target.checked })} />
          }
          label={t("proctor.enable")}
        />

        {cfg.enabled ? (
          <>
            <Divider />
            <TextField
              type="number"
              label={t("proctor.grace")}
              value={cfg.awayGraceSeconds}
              onChange={(e) => patch({ awayGraceSeconds: Number(e.target.value) })}
              slotProps={{ htmlInput: { min: 5, max: 600 } }}
              helperText={t("proctor.graceHelp")}
              sx={{ maxWidth: 320 }}
            />
            <TextField
              label={t("proctor.pledge")}
              value={cfg.pledgeText}
              onChange={(e) => patch({ pledgeText: e.target.value })}
              slotProps={{ htmlInput: { maxLength: 120 } }}
              helperText={t("proctor.pledgeHelp")}
              fullWidth
            />
          </>
        ) : null}

        <ModernButton
          buttonVariant="primary"
          disabled={saving}
          onClick={() => save()}
          sx={{ alignSelf: "flex-start" }}
        >
          {t("proctor.save")}
        </ModernButton>
      </Stack>
    </Paper>
  );
}
