"use client";
import { useEffect, useState } from "react";
import { Box, Button, CircularProgress, Stack, TextField, Typography } from "@mui/material";
import ModernAlert from "@/components/ModernAlert";
import ModernDialog from "@/components/ModernDialog";
import { CheckIcon, GlobeIcon, LockIcon, RestoreIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { resolveFieldError, serverErrorMessage } from "@/lib/resolve-field-error";

/**
 * ShareCourseDialog (D-233) — the teacher's Google-Drive-style share panel:
 * invite by email (reusing CourseInvite) + a "General access" toggle between
 * Restricted (invited only) and Anyone-with-link (self-enrollment). Enabling the link
 * POSTs /share; disabling DELETEs it; the link can be reset (rotated).
 */
/** An API failure that carries the envelope's per-field keys (never drop the body — CLAUDE.md). */
class ApiError extends Error {
  constructor(
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

async function api(path: string, method: string, body?: unknown) {
  const res = await fetch(path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) throw new ApiError(json.error ?? "", json.fields);
  return json.data;
}

export default function ShareCourseDialog({
  open,
  onClose,
  courseId,
  courseSlug,
  courseTitle,
  initialShareToken,
  onShareTokenChange,
}: {
  open: boolean;
  onClose: () => void;
  courseId: string;
  courseSlug: string;
  courseTitle: string;
  initialShareToken: string | null;
  onShareTokenChange?: (token: string | null) => void;
}) {
  const { t } = useTranslation();
  const [invites, setInvites] = useState<{ id: string; email: string }[]>([]);
  const [email, setEmail] = useState("");
  const [token, setToken] = useState<string | null>(initialShareToken);
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [confirmingRotate, setConfirmingRotate] = useState(false);
  const [inviting, setInviting] = useState(false);
  /** Tier-1: the invite failure belongs to exactly one input, so it lives on it. */
  const [emailError, setEmailError] = useState<string | null>(null);
  const [pendingAccessKey, setPendingAccessKey] = useState<"restricted" | "anyone" | null>(null);
  const [rotating, setRotating] = useState(false);
  // Tier-2 form banner (CLAUDE.md 3-tier rule): every write here can fail for a
  // whole-dialog reason (403, 500, offline), none of which belongs to a single
  // field. Before D-347/D3 these calls had no catch at all — the spinner just
  // stopped and nothing was said.
  const [error, setError] = useState<string | null>(null);
  const anyone = token != null;

  // Load invites + derive the display URL for an already-enabled link on open.
  useEffect(() => {
    if (!open) return;
    setToken(initialShareToken);
    api(`/api/courses/${courseId}/invites`, "GET")
      .then(setInvites)
      .catch(() => setInvites([]));
    if (initialShareToken && typeof window !== "undefined") {
      setUrl(`${window.location.origin}/courses/${courseSlug}/learn?share=${initialShareToken}`);
    } else {
      setUrl("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, courseId, courseSlug]);

  const addInvite = async () => {
    const value = email.trim().toLowerCase();
    if (!value) return;
    setInviting(true);
    setError(null);
    setEmailError(null);
    try {
      const inv = await api(`/api/courses/${courseId}/invites`, "POST", { email: value });
      setInvites((prev) => [inv, ...prev]);
      setEmail("");
    } catch (err) {
      // Tier-1 when the server blamed the email box, tier-2 otherwise. Either way
      // the typed address survives so it can be corrected.
      const fieldKey = err instanceof ApiError ? err.fields?.email : undefined;
      if (fieldKey) setEmailError(resolveFieldError(t, fieldKey));
      else setError(serverErrorMessage(t, err, t("errors.generic")));
    } finally {
      setInviting(false);
    }
  };

  const enable = async () => {
    if (anyone) return; // already on — the segmented control is idempotent
    setPendingAccessKey("anyone");
    setError(null);
    try {
      const data = await api(`/api/courses/${courseId}/share`, "POST");
      setToken(data.token);
      onShareTokenChange?.(data.token);
      setUrl(data.url);
    } catch (err) {
      setError(serverErrorMessage(t, err, t("errors.generic")));
    } finally {
      setPendingAccessKey(null);
    }
  };
  const disable = async () => {
    if (!anyone) return;
    setPendingAccessKey("restricted");
    setError(null);
    try {
      await api(`/api/courses/${courseId}/share`, "DELETE");
      setToken(null);
      onShareTokenChange?.(null);
      setUrl("");
      setConfirmingRotate(false);
    } catch (err) {
      // Token untouched — the link is still live, and the UI must keep saying so.
      setError(serverErrorMessage(t, err, t("errors.generic")));
    } finally {
      setPendingAccessKey(null);
    }
  };
  // Rotation kills every existing link, so it's confirmed in-dialog (not via a
  // native window.confirm) — first press reveals the confirm row, second rotates.
  // The confirm row stays open (buttons disabled + spinner) until the request
  // settles instead of closing eagerly, so the spinner has somewhere to render.
  const rotate = async () => {
    setRotating(true);
    setError(null);
    try {
      const data = await api(`/api/courses/${courseId}/share`, "POST", { rotate: true });
      setToken(data.token);
      onShareTokenChange?.(data.token);
      setUrl(data.url);
      setConfirmingRotate(false);
    } catch (err) {
      // Collapse the confirm row rather than leave it open with a dead spinner;
      // the banner explains why, and "Reset link" is one click away again.
      setConfirmingRotate(false);
      setError(serverErrorMessage(t, err, t("errors.generic")));
    } finally {
      setRotating(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard blocked — leave the URL visible to copy manually */
    }
  };

  return (
    <ModernDialog
      open={open}
      onClose={onClose}
      title={t("teach.share.title", { title: courseTitle })}
      maxWidth="sm"
      showClose
      footer={
        <Button variant="contained" onClick={onClose}>
          {t("teach.share.done")}
        </Button>
      }
    >
      <Stack spacing={2}>
        <Typography variant="body2" color="text.secondary">
          {t("teach.share.subtitle")}
        </Typography>

        {error ? (
          <ModernAlert severity="error" onClose={() => setError(null)}>
            {error}
          </ModernAlert>
        ) : null}

        <Stack direction="row" spacing={1}>
          <TextField
            fullWidth
            size="small"
            id="share-invite-email"
            placeholder={t("teach.share.invitePlaceholder")}
            aria-label={t("teach.share.invitePlaceholder")}
            value={email}
            error={emailError !== null}
            helperText={emailError ?? undefined}
            onChange={(e) => {
              setEmail(e.target.value);
              if (emailError !== null) setEmailError(null); // re-validate once the box is red
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void addInvite();
              }
            }}
          />
          <Button
            variant="contained"
            onClick={addInvite}
            disabled={inviting}
            startIcon={inviting ? <CircularProgress size={16} color="inherit" /> : undefined}
          >
            {t("teach.share.invite")}
          </Button>
        </Stack>
        {invites.map((i) => (
          <Typography key={i.id} variant="caption" color="text.secondary">
            {i.email}
          </Typography>
        ))}

        <Box sx={{ borderTop: 1, borderColor: "divider", pt: 2 }}>
          <Typography variant="overline" color="text.secondary">
            {t("teach.share.generalAccess")}
          </Typography>

          {/* Google-Drive-style access row: a circular status icon + a segmented
              "Restricted ↔ Anyone with link" selector (spec §7.2). */}
          <Stack direction="row" spacing={1.5} sx={{ mt: 1, alignItems: "center" }}>
            <Box
              sx={(theme) => {
                const p = (theme.vars || theme).palette;
                return {
                  width: 40,
                  height: 40,
                  flexShrink: 0,
                  borderRadius: "50%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: anyone ? p.primary.main : p.text.secondary,
                  bgcolor: anyone ? `rgba(${p.primary.mainChannel} / 0.12)` : p.action.hover,
                };
              }}
            >
              {anyone ? <GlobeIcon size={20} /> : <LockIcon size={20} />}
            </Box>

            <Box
              role="radiogroup"
              aria-label={t("teach.share.generalAccess")}
              sx={{
                display: "flex",
                flex: 1,
                p: 0.5,
                gap: 0.5,
                borderRadius: 999,
                bgcolor: "action.hover",
                border: 1,
                borderColor: "divider",
              }}
            >
              {(
                [
                  { key: "restricted", label: t("teach.share.restricted"), active: !anyone },
                  { key: "anyone", label: t("teach.share.anyone"), active: anyone },
                ] as const
              ).map((opt) => (
                <Box
                  key={opt.key}
                  role="radio"
                  aria-checked={opt.active}
                  aria-disabled={pendingAccessKey !== null}
                  tabIndex={0}
                  onClick={() => {
                    if (pendingAccessKey !== null) return;
                    void (opt.key === "anyone" ? enable() : disable());
                  }}
                  onKeyDown={(e) => {
                    if (pendingAccessKey !== null) return;
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      void (opt.key === "anyone" ? enable() : disable());
                    }
                  }}
                  sx={{
                    flex: 1,
                    textAlign: "center",
                    py: 0.75,
                    px: 1,
                    borderRadius: 999,
                    cursor: pendingAccessKey !== null ? "default" : "pointer",
                    fontSize: 13.5,
                    fontWeight: 700,
                    userSelect: "none",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: opt.active ? "primary.contrastText" : "text.secondary",
                    bgcolor: opt.active ? "primary.main" : "transparent",
                    transition: "background-color .15s, color .15s",
                    "&:hover": {
                      bgcolor:
                        pendingAccessKey !== null
                          ? opt.active
                            ? "primary.main"
                            : "transparent"
                          : opt.active
                            ? "primary.main"
                            : "action.selected",
                    },
                  }}
                >
                  {pendingAccessKey === opt.key ? (
                    <CircularProgress size={14} color="inherit" />
                  ) : (
                    opt.label
                  )}
                </Box>
              ))}
            </Box>
          </Stack>

          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
            {anyone ? t("teach.share.anyoneNote") : t("teach.share.restrictedNote")}
          </Typography>

          {anyone ? (
            <Stack spacing={1} sx={{ mt: 1.5 }}>
              <Box
                sx={{
                  fontFamily: "var(--font-mono)",
                  fontSize: "var(--lh-text-xs)",
                  color: "text.secondary",
                  p: 1.25,
                  border: 1,
                  borderColor: "divider",
                  borderRadius: 2,
                  bgcolor: "action.hover",
                  wordBreak: "break-all",
                }}
              >
                {url}
              </Box>
              {confirmingRotate ? (
                <Stack
                  direction="row"
                  spacing={1}
                  sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 1 }}
                >
                  <Typography
                    variant="caption"
                    color="warning.main"
                    sx={{ flex: 1, minWidth: 160 }}
                  >
                    {t("teach.share.rotateConfirm")}
                  </Typography>
                  <Button
                    size="small"
                    variant="contained"
                    color="warning"
                    onClick={rotate}
                    disabled={rotating}
                    startIcon={
                      rotating ? <CircularProgress size={14} color="inherit" /> : undefined
                    }
                  >
                    {t("teach.share.rotateYes")}
                  </Button>
                  <Button
                    size="small"
                    variant="text"
                    disabled={rotating}
                    onClick={() => setConfirmingRotate(false)}
                  >
                    {t("common.cancel")}
                  </Button>
                </Stack>
              ) : (
                <Stack direction="row" spacing={1}>
                  <Button
                    variant="outlined"
                    size="small"
                    startIcon={copied ? <CheckIcon size={16} /> : undefined}
                    onClick={copy}
                  >
                    {copied ? t("teach.share.copied") : t("teach.share.copy")}
                  </Button>
                  <Button
                    variant="text"
                    size="small"
                    color="warning"
                    startIcon={<RestoreIcon size={16} />}
                    onClick={() => setConfirmingRotate(true)}
                  >
                    {t("teach.share.rotate")}
                  </Button>
                </Stack>
              )}
            </Stack>
          ) : null}
        </Box>
      </Stack>
    </ModernDialog>
  );
}
