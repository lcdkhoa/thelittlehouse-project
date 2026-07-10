"use client";

import { useEffect, useState } from "react";
import { Box, Checkbox, FormControlLabel, Stack, Tooltip, Typography } from "@mui/material";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import { LockIcon, MegaphoneIcon } from "@/components/icons";
import ModernDateTimePicker from "@/components/ModernDateTimePicker";
import ModernTextField from "@/components/ModernTextField";
import { FEATURES } from "@/configs/features";
import { useFeature } from "@/contexts/EntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { apiClient } from "@/utils/api-client";

interface Announcement {
  id: string;
  title: string;
  body: string;
  ctaUrl: string | null;
  publishAt: string;
  createdAt: string;
}

/**
 * Compose + history for per-course announcements (Phase 13a). Posting creates a
 * COURSE-audience notification fanned out to enrolled learners. The "also email"
 * toggle is an Ultra add-on (announcement_email) — server enforces on the owner's
 * tier; here we just lock the checkbox for non-entitled composers.
 */
export default function AnnouncementsManager({ courseId }: { courseId: string }) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const { allowed: emailAllowed } = useFeature(FEATURES.ANNOUNCEMENT_EMAIL);

  const [items, setItems] = useState<Announcement[] | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [ctaUrl, setCtaUrl] = useState("");
  const [publishAt, setPublishAt] = useState<Date | null>(null);
  const [alsoEmail, setAlsoEmail] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = async () => {
    try {
      setItems(await apiClient<Announcement[]>(`/api/courses/${courseId}/announcements`));
    } catch {
      setItems([]);
    }
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId]);

  const send = async () => {
    if (!title.trim() || !body.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      await apiClient(`/api/courses/${courseId}/announcements`, "POST", {
        title: title.trim(),
        body: body.trim(),
        ctaUrl: ctaUrl.trim() || undefined,
        publishAt: publishAt ? publishAt.toISOString() : undefined,
        sendEmail: alsoEmail && emailAllowed,
      });
      setTitle("");
      setBody("");
      setCtaUrl("");
      setPublishAt(null);
      setAlsoEmail(false);
      snackbar.success(t("teach.classroom.announcements.sent"));
      await load();
    } catch (e) {
      setErr(e instanceof Error && e.message ? e.message : t("teach.common.requestFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack spacing={2}>
      <Typography variant="caption" color="text.secondary">
        {t("teach.classroom.announcements.help")}
      </Typography>

      <ModernTextField
        label={t("teach.classroom.announcements.titleLabel")}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        fullWidth
        size="small"
      />
      <ModernTextField
        label={t("teach.classroom.announcements.bodyLabel")}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        fullWidth
        kind="textarea"
        rows={3}
      />
      <ModernTextField
        label={t("teach.classroom.announcements.ctaLabel")}
        value={ctaUrl}
        onChange={(e) => setCtaUrl(e.target.value)}
        fullWidth
        size="small"
      />
      <ModernDateTimePicker
        mode="datetime"
        label={t("teach.classroom.announcements.publishAtLabel")}
        value={publishAt}
        onChange={(v) => setPublishAt((v as Date | null) ?? null)}
        fullWidth
        size="small"
      />

      <Tooltip title={emailAllowed ? "" : t("teach.classroom.announcements.emailLockHint")}>
        <FormControlLabel
          sx={{ alignSelf: "flex-start" }}
          control={
            <Checkbox
              checked={alsoEmail && emailAllowed}
              disabled={!emailAllowed}
              onChange={(e) => setAlsoEmail(e.target.checked)}
              size="small"
            />
          }
          label={
            <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
              <Typography variant="body2">
                {t("teach.classroom.announcements.emailToggle")}
              </Typography>
              {!emailAllowed ? <LockIcon size={14} sx={{ color: "warning.main" }} /> : null}
            </Stack>
          }
        />
      </Tooltip>

      {err ? (
        <ModernAlert severity="error" onClose={() => setErr(null)}>
          {err}
        </ModernAlert>
      ) : null}

      <ModernButton
        buttonVariant="primary"
        startIcon={<MegaphoneIcon size={18} />}
        onClick={send}
        disabled={busy || !title.trim() || !body.trim()}
        sx={{ alignSelf: "flex-start" }}
      >
        {t("teach.classroom.announcements.send")}
      </ModernButton>

      <Box>
        <Typography variant="subtitle2" sx={{ mb: 1 }}>
          {t("teach.classroom.announcements.historyTitle")}
        </Typography>
        <Stack spacing={1}>
          {items === null ? (
            <Typography variant="caption" color="text.secondary">
              {t("common.loading")}
            </Typography>
          ) : items.length === 0 ? (
            <Typography variant="caption" color="text.secondary">
              {t("teach.classroom.announcements.empty")}
            </Typography>
          ) : (
            items.map((a) => {
              const scheduled = new Date(a.publishAt).getTime() > Date.now();
              return (
                <Box
                  key={a.id}
                  sx={{ border: "1px solid", borderColor: "divider", borderRadius: 2, p: 1.25 }}
                >
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    {a.title}
                  </Typography>
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    sx={{ whiteSpace: "pre-wrap" }}
                  >
                    {a.body}
                  </Typography>
                  <Typography variant="caption" color="text.disabled">
                    {scheduled
                      ? t("teach.classroom.announcements.scheduledFor", {
                          date: new Date(a.publishAt).toLocaleString(),
                        })
                      : new Date(a.createdAt).toLocaleString()}
                  </Typography>
                </Box>
              );
            })
          )}
        </Stack>
      </Box>
    </Stack>
  );
}
