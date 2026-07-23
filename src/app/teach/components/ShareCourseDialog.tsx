"use client";
import { useEffect, useState } from "react";
import { Box, Button, Stack, TextField, Typography } from "@mui/material";
import ModernDialog from "@/components/ModernDialog";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * ShareCourseDialog (D-233) — the teacher's Google-Drive-style share panel:
 * invite by email (reusing CourseInvite) + a "General access" toggle between
 * Restricted (invited only) and Anyone-with-link (guest mode). Enabling the link
 * POSTs /share; disabling DELETEs it; the link can be reset (rotated).
 */
async function api(path: string, method: string, body?: unknown) {
  const res = await fetch(path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) throw new Error(json.error ?? "");
  return json.data;
}

export default function ShareCourseDialog({
  open,
  onClose,
  courseId,
  courseSlug,
  courseTitle,
  initialShareToken,
}: {
  open: boolean;
  onClose: () => void;
  courseId: string;
  courseSlug: string;
  courseTitle: string;
  initialShareToken: string | null;
}) {
  const { t } = useTranslation();
  const [invites, setInvites] = useState<{ id: string; email: string }[]>([]);
  const [email, setEmail] = useState("");
  const [token, setToken] = useState<string | null>(initialShareToken);
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const anyone = token != null;

  // Load invites + derive the display URL for an already-enabled link on open.
  useEffect(() => {
    if (!open) return;
    api(`/api/courses/${courseId}/invites`, "GET")
      .then(setInvites)
      .catch(() => setInvites([]));
    if (token && !url && typeof window !== "undefined") {
      setUrl(`${window.location.origin}/courses/${courseSlug}/learn?share=${token}`);
    }
  }, [open, courseId, courseSlug, token, url]);

  const addInvite = async () => {
    const value = email.trim().toLowerCase();
    if (!value) return;
    try {
      const inv = await api(`/api/courses/${courseId}/invites`, "POST", { email: value });
      setInvites((prev) => [inv, ...prev]);
      setEmail("");
    } catch {
      /* surfaced by the disabled state / no-op on failure */
    }
  };

  const enable = async () => {
    const data = await api(`/api/courses/${courseId}/share`, "POST");
    setToken(data.token);
    setUrl(data.url);
  };
  const disable = async () => {
    await api(`/api/courses/${courseId}/share`, "DELETE");
    setToken(null);
    setUrl("");
  };
  const rotate = async () => {
    if (typeof window !== "undefined" && !window.confirm(t("teach.share.rotateConfirm"))) return;
    const data = await api(`/api/courses/${courseId}/share`, "POST", { rotate: true });
    setToken(data.token);
    setUrl(data.url);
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

        <Stack direction="row" spacing={1}>
          <TextField
            fullWidth
            size="small"
            placeholder={t("teach.share.invitePlaceholder")}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void addInvite();
              }
            }}
          />
          <Button variant="contained" onClick={addInvite}>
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
          <Stack spacing={1} sx={{ mt: 1 }}>
            <Button variant={anyone ? "outlined" : "contained"} onClick={disable}>
              {t("teach.share.restricted")}
            </Button>
            <Button variant={anyone ? "contained" : "outlined"} onClick={enable}>
              {t("teach.share.anyone")}
            </Button>
          </Stack>
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
            {anyone ? t("teach.share.anyoneNote") : t("teach.share.restrictedNote")}
          </Typography>

          {anyone ? (
            <Stack spacing={1} sx={{ mt: 1.5 }}>
              <Box
                sx={{
                  fontFamily: "var(--font-mono)",
                  fontSize: 12,
                  p: 1,
                  border: 1,
                  borderColor: "divider",
                  borderRadius: 1,
                  wordBreak: "break-all",
                }}
              >
                {url}
              </Box>
              <Stack direction="row" spacing={1}>
                <Button variant="outlined" size="small" onClick={copy}>
                  {copied ? t("teach.share.copied") : t("teach.share.copy")}
                </Button>
                <Button variant="text" size="small" color="warning" onClick={rotate}>
                  {t("teach.share.rotate")}
                </Button>
              </Stack>
            </Stack>
          ) : null}
        </Box>
      </Stack>
    </ModernDialog>
  );
}
