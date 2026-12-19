"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  MenuItem,
  Paper,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { CERT_TEMPLATES } from "@/configs/cert-templates";
import { FEATURES } from "@/configs/features";
import { useFeature } from "@/contexts/EntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useBrand } from "@/brands/BrandContext";
import dynamic from "next/dynamic";
import type { Anchor } from "./CertAnchorEditor";
// pdfjs-dist evaluates `new DOMMatrix()` at module load, which throws on the
// Node server (no DOMMatrix). CertAnchorEditor is a browser-only canvas editor,
// so load it client-only to keep it out of the server module graph.
const CertAnchorEditor = dynamic(() => import("./CertAnchorEditor"), { ssr: false });
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernToggle from "@/components/ModernToggle";
import ModernChip from "@/components/ModernChip";
import { LockIcon, MedalIcon } from "@/components/icons";
import { useFormErrors } from "@/hooks/useFormErrors";
import { apiFetch } from "@/lib/api-fetch";

interface CertConfig {
  enabled: boolean;
  language: "vi" | "en";
  mode: "builtin" | "custom";
  templateId: string | null;
  accentColor: string | null;
  logoKey: string | null;
  signatureKey: string | null;
  issuerName: string | null;
  issuerTitle: string | null;
  uploadKey: string | null;
  uploadType: "image" | "pdf" | null;
  anchors: Anchor[] | null;
}

interface IssuedCert {
  id: string;
  code: string;
  studentName: string;
  issuedAt: string;
  revoked: boolean;
  requestPending: boolean;
}

const DEFAULTS: CertConfig = {
  enabled: false,
  language: "vi",
  mode: "builtin",
  templateId: "classic",
  accentColor: "", // placeholder — the active brand primary is applied in the component
  logoKey: null,
  signatureKey: null,
  issuerName: null,
  issuerTitle: null,
  uploadKey: null,
  uploadType: null,
  anchors: null,
};

export default function CertificateSettings({ courseId }: { courseId: string }) {
  const { t, locale } = useTranslation();
  const snackbar = useSnackbar();
  const { allowed } = useFeature(FEATURES.COURSE_CERTIFICATE);

  const { ramps } = useBrand();
  // Default accent for new certs = the active brand's primary (real hex — persisted).
  const brandDefaults = useMemo(() => ({ ...DEFAULTS, accentColor: ramps.primary[600] }), [ramps]);
  const [cfg, setCfg] = useState<CertConfig>(brandDefaults);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [uploading, setUploading] = useState<"logo" | "signature" | null>(null);

  const [issued, setIssued] = useState<IssuedCert[]>([]);
  const [revokeTarget, setRevokeTarget] = useState<IssuedCert | null>(null);
  const [revokeReason, setRevokeReason] = useState("");
  const [revoking, setRevoking] = useState(false);

  // The config form and the revoke dialog are two independent forms: saving the
  // config must not wipe a red reason box, and vice versa. Distinct `idPrefix`
  // keeps their DOM ids apart while both are mounted.
  const config = useFormErrors({
    t,
    idPrefix: "cert",
    onSystemError: (message) => snackbar.error(message),
    fallbacks: { form: t("certs.saveError"), system: t("certs.saveError") },
  });
  const revokeForm = useFormErrors({
    t,
    idPrefix: "cert-revoke",
    onSystemError: (message) => snackbar.error(message),
    fallbacks: { form: t("certs.saveError"), system: t("certs.saveError") },
  });

  const loadIssued = useCallback(() => {
    fetch(`/api/courses/${courseId}/certificate/issued`)
      .then((r) => r.json())
      .then((j) => {
        if (Array.isArray(j.data)) setIssued(j.data);
      })
      .catch(() => {});
  }, [courseId]);

  useEffect(() => {
    if (!allowed) return;
    fetch(`/api/courses/${courseId}/certificate`)
      .then((r) => r.json())
      .then((j) => {
        if (j.data) setCfg({ ...brandDefaults, ...j.data });
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
    loadIssued();
  }, [allowed, courseId, loadIssued, brandDefaults]);

  const patch = (p: Partial<CertConfig>) => setCfg((c) => ({ ...c, ...p }));

  async function save() {
    setSaving(true);
    try {
      const result = await config.submit(() =>
        apiFetch(`/api/courses/${courseId}/certificate`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(cfg),
        }),
      );
      if (result.ok) snackbar.success(t("certs.saved"));
    } finally {
      setSaving(false);
    }
  }

  async function preview() {
    setPreviewing(true);
    try {
      const res = await fetch(`/api/courses/${courseId}/certificate/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cfg),
      });
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      setPreviewUrl((old) => {
        if (old) URL.revokeObjectURL(old);
        return URL.createObjectURL(blob);
      });
    } catch {
      snackbar.error(t("certs.saveError"));
    } finally {
      setPreviewing(false);
    }
  }

  async function uploadAsset(kind: "logo" | "signature", file: File) {
    setUploading(kind);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("kind", kind);
      const res = await fetch(`/api/courses/${courseId}/certificate/upload`, {
        method: "POST",
        body: fd,
      });
      const j = await res.json();
      if (!res.ok || !j.data?.key) throw new Error();
      patch(kind === "logo" ? { logoKey: j.data.key } : { signatureKey: j.data.key });
    } catch {
      snackbar.error(t("certs.saveError"));
    } finally {
      setUploading(null);
    }
  }

  async function uploadTemplate(file: File) {
    setUploading("logo"); // reuse busy flag
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("kind", "template");
      const res = await fetch(`/api/courses/${courseId}/certificate/upload`, {
        method: "POST",
        body: fd,
      });
      const j = await res.json();
      if (!res.ok || !j.data?.key) throw new Error();
      patch({ uploadKey: j.data.key, uploadType: j.data.type });
    } catch {
      snackbar.error(t("certs.saveError"));
    } finally {
      setUploading(null);
    }
  }

  async function submitRevoke() {
    /* v8 ignore next -- `!revokeTarget` is unreachable via the UI: the only
       caller is the dialog's submit button, and the dialog itself is only
       open (`open={Boolean(revokeTarget)}`) while revokeTarget is set. */
    if (!revokeTarget) return;
    // The submit button is never disabled (spec §7.1), so the length rule is
    // enforced here and shown ON the reason box.
    const length = revokeReason.trim().length;
    if (length < 3 || length > 1000) {
      revokeForm.applyError(
        {
          success: false,
          error: "errors.validation",
          fields: { reason: "errors.field.revokeReasonLength" },
        },
        400,
      );
      return;
    }
    setRevoking(true);
    try {
      const result = await revokeForm.submit(() =>
        apiFetch(`/api/courses/${courseId}/certificate/revoke-request`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ certificateId: revokeTarget.id, reason: revokeReason.trim() }),
        }),
      );
      if (result.ok) {
        snackbar.success(t("certs.revokeSent"));
        setRevokeTarget(null);
        setRevokeReason("");
        loadIssued();
      }
    } finally {
      setRevoking(false);
    }
  }

  // ── Locked (not entitled) ──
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
          {t("certs.lockedTitle")}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1, mb: 2 }}>
          {t("certs.lockedBody")}
        </Typography>
        <ModernButton buttonVariant="primary" component={Link} href="/pricing">
          {t("certs.upgradeCta")}
        </ModernButton>
      </Paper>
    );
  }

  if (!loaded) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
        <CircularProgress size={28} />
      </Box>
    );
  }

  return (
    <Stack spacing={2.5}>
      <Box>
        <Typography variant="h6" sx={{ fontWeight: 700 }}>
          {t("certs.sectionTitle")}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {t("certs.sectionDesc")}
        </Typography>
      </Box>

      {config.formError ? (
        <ModernAlert severity="error" onClose={config.reset} {...config.formErrorProps}>
          {config.formError}
        </ModernAlert>
      ) : null}

      <ModernToggle
        checked={cfg.enabled}
        onChange={(e) => patch({ enabled: e.target.checked })}
        label={t("certs.enable")}
      />

      {/* Mode toggle */}
      <ToggleButtonGroup
        exclusive
        size="small"
        value={cfg.mode}
        onChange={(_, v) => v && patch({ mode: v as "builtin" | "custom" })}
      >
        <ToggleButton value="builtin">{t("certs.modeBuiltin")}</ToggleButton>
        <ToggleButton value="custom">{t("certs.modeCustom")}</ToggleButton>
      </ToggleButtonGroup>

      {/* Built-in: template picker */}
      {cfg.mode === "builtin" && (
        <Box>
          <Typography variant="subtitle2" sx={{ mb: 1 }}>
            {t("certs.templatePick")}
          </Typography>
          <Stack direction="row" spacing={1.5} sx={{ flexWrap: "wrap", gap: 1.5 }}>
            {CERT_TEMPLATES.map((tpl) => {
              const selected = cfg.templateId === tpl.id;
              return (
                <Box
                  key={tpl.id}
                  onClick={() => patch({ templateId: tpl.id })}
                  sx={{
                    cursor: "pointer",
                    borderRadius: "var(--lh-radius-xs)",
                    overflow: "hidden",
                    border: "2px solid",
                    borderColor: selected ? "primary.main" : "divider",
                    boxShadow: selected ? 3 : 0,
                    width: 150,
                  }}
                >
                  <Box
                    component="img"
                    src={tpl.thumb}
                    alt={t(tpl.labelKey)}
                    sx={{ display: "block", width: "100%", height: "auto" }}
                  />
                  <Typography
                    variant="caption"
                    sx={{ display: "block", textAlign: "center", py: 0.5, fontWeight: 600 }}
                  >
                    {t(tpl.labelKey)}
                  </Typography>
                </Box>
              );
            })}
          </Stack>
        </Box>
      )}

      {/* Custom: upload template + anchor editor */}
      {cfg.mode === "custom" && (
        <Stack spacing={2}>
          <Box>
            <ModernButton
              buttonVariant="secondary"
              component="label"
              disabled={uploading === "logo"}
            >
              {uploading === "logo" ? <CircularProgress size={16} /> : t("certs.uploadTemplate")}
              <input
                hidden
                type="file"
                accept="image/png,image/jpeg,application/pdf"
                onChange={(e) => e.target.files?.[0] && uploadTemplate(e.target.files[0])}
              />
            </ModernButton>
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
              {t("certs.templateHint")}
            </Typography>
          </Box>
          {cfg.uploadKey && cfg.uploadType && (
            <CertAnchorEditor
              courseId={courseId}
              uploadKey={cfg.uploadKey}
              uploadType={cfg.uploadType}
              anchors={cfg.anchors ?? []}
              onChange={(a) => patch({ anchors: a })}
            />
          )}
        </Stack>
      )}

      {/* Language + accent */}
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
        <TextField
          select
          label={t("certs.language")}
          value={cfg.language}
          onChange={(e) => patch({ language: e.target.value as "vi" | "en" })}
          size="small"
          sx={{ minWidth: 160 }}
        >
          <MenuItem value="vi">Tiếng Việt</MenuItem>
          <MenuItem value="en">English</MenuItem>
        </TextField>
        {cfg.mode === "builtin" && (
          <Box>
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 0.5 }}>
              {t("certs.accentColor")}
            </Typography>
            <input
              type="color"
              aria-label={t("certs.accentColor")}
              value={cfg.accentColor || ramps.primary[600]}
              onChange={(e) => patch({ accentColor: e.target.value })}
              style={{
                width: 56,
                height: 36,
                border: "none",
                background: "none",
                cursor: "pointer",
              }}
            />
          </Box>
        )}
      </Stack>

      {/* Issuer (built-in templates only) */}
      {cfg.mode === "builtin" && (
        <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
          <TextField
            label={t("certs.issuerName")}
            value={cfg.issuerName ?? ""}
            {...config.fieldProps("issuerName")}
            onChange={(e) => {
              const next = e.target.value;
              patch({ issuerName: next || null });
              if (!config.fieldErrors.issuerName) return;
              if (next.trim().length > 120)
                config.setFieldError("issuerName", "errors.field.issuerTooLong");
              else config.clearField("issuerName");
            }}
            size="small"
            fullWidth
          />
          <TextField
            label={t("certs.issuerTitle")}
            value={cfg.issuerTitle ?? ""}
            {...config.fieldProps("issuerTitle")}
            onChange={(e) => {
              const next = e.target.value;
              patch({ issuerTitle: next || null });
              if (!config.fieldErrors.issuerTitle) return;
              if (next.trim().length > 120)
                config.setFieldError("issuerTitle", "errors.field.issuerTooLong");
              else config.clearField("issuerTitle");
            }}
            size="small"
            fullWidth
          />
        </Stack>
      )}

      {/* Branding uploads (built-in templates only) */}
      {cfg.mode === "builtin" && (
        <Stack direction="row" spacing={2}>
          <ModernButton buttonVariant="secondary" component="label" disabled={uploading === "logo"}>
            {uploading === "logo" ? <CircularProgress size={16} /> : t("certs.logo")}
            <input
              hidden
              type="file"
              accept="image/png"
              onChange={(e) => e.target.files?.[0] && uploadAsset("logo", e.target.files[0])}
            />
          </ModernButton>
          {cfg.logoKey && <ModernChip tone="success" size="small" label="✓" />}
          <ModernButton
            buttonVariant="secondary"
            component="label"
            disabled={uploading === "signature"}
          >
            {uploading === "signature" ? <CircularProgress size={16} /> : t("certs.signature")}
            <input
              hidden
              type="file"
              accept="image/png"
              onChange={(e) => e.target.files?.[0] && uploadAsset("signature", e.target.files[0])}
            />
          </ModernButton>
          {cfg.signatureKey && <ModernChip tone="success" size="small" label="✓" />}
        </Stack>
      )}

      {/* Actions */}
      <Stack direction="row" spacing={2}>
        <ModernButton buttonVariant="secondary" onClick={preview} disabled={previewing}>
          {previewing ? <CircularProgress size={16} /> : t("certs.preview")}
        </ModernButton>
        <ModernButton buttonVariant="primary" onClick={save} disabled={saving}>
          {saving ? <CircularProgress size={16} color="inherit" /> : t("certs.save")}
        </ModernButton>
      </Stack>

      {previewUrl && (
        <Box
          component="iframe"
          src={previewUrl}
          title={t("certs.preview")}
          sx={{
            width: "100%",
            height: 420,
            border: "1px solid",
            borderColor: "divider",
            borderRadius: "var(--lh-radius-xs)",
          }}
        />
      )}

      {/* Issued certificates + revoke requests */}
      <Divider />
      <Box>
        <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1 }}>
          {t("certs.issued")}
        </Typography>
        {issued.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            {t("certs.issuedEmpty")}
          </Typography>
        ) : (
          <Stack
            divider={<Divider />}
            sx={{
              border: "1px solid",
              borderColor: "divider",
              borderRadius: "var(--lh-radius-xs)",
            }}
          >
            {issued.map((c) => (
              <Stack
                key={c.id}
                direction="row"
                sx={{ alignItems: "center", gap: 1.5, px: 2, py: 1.25 }}
              >
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                    {c.studentName}
                  </Typography>
                  <Link href={`/verify/${c.code}`} target="_blank" rel="noopener noreferrer">
                    <Typography
                      variant="caption"
                      sx={{ fontFamily: "var(--font-mono)", color: "primary.main" }}
                    >
                      {c.code}
                    </Typography>
                  </Link>
                </Box>
                <Typography variant="caption" color="text.secondary">
                  {new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "en-US", {
                    dateStyle: "medium",
                  }).format(new Date(c.issuedAt))}
                </Typography>
                {c.revoked ? (
                  <ModernChip size="small" tone="error" label={t("certs.revoked")} />
                ) : c.requestPending ? (
                  <ModernChip size="small" tone="warning" label={t("certs.requestPending")} />
                ) : (
                  <Button size="small" color="error" onClick={() => setRevokeTarget(c)}>
                    {t("certs.requestRevoke")}
                  </Button>
                )}
              </Stack>
            ))}
          </Stack>
        )}
      </Box>

      {/* Revoke request dialog */}
      <Dialog
        open={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>
          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <MedalIcon size={24} sx={{ color: "error.main" }} />
            <span>{t("certs.requestRevoke")}</span>
          </Stack>
        </DialogTitle>
        <DialogContent>
          {revokeForm.formError ? (
            <ModernAlert
              severity="error"
              sx={{ mb: 2 }}
              onClose={revokeForm.reset}
              {...revokeForm.formErrorProps}
            >
              {revokeForm.formError}
            </ModernAlert>
          ) : null}
          <TextField
            autoFocus
            label={t("certs.revokeReason")}
            value={revokeReason}
            {...revokeForm.fieldProps("reason")}
            onChange={(e) => {
              const next = e.target.value;
              setRevokeReason(next);
              if (!revokeForm.fieldErrors.reason) return;
              const length = next.trim().length;
              if (length < 3 || length > 1000)
                revokeForm.setFieldError("reason", "errors.field.revokeReasonLength");
              else revokeForm.clearField("reason");
            }}
            fullWidth
            multiline
            rows={3}
            sx={{ mt: 1 }}
          />
        </DialogContent>
        <DialogActions>
          <ModernButton buttonVariant="ghost" onClick={() => setRevokeTarget(null)}>
            {t("common.cancel")}
          </ModernButton>
          {/* Never disabled on a bad reason (spec §7.1): pressing it is what
              explains which box is wrong. `revoking` is a request in flight. */}
          <Button variant="contained" color="error" onClick={submitRevoke} loading={revoking}>
            {t("certs.revokeSubmit")}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
