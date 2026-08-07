"use client";

import { useEffect, useState } from "react";
import {
  Box,
  Checkbox,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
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

interface AnnouncementClass {
  id: string;
  kind: "OPEN" | "MANAGED";
  status: "ACTIVE" | "ENDED";
  title: string | null;
  seatCount: number;
}

interface AnnouncementsPayload {
  items: Announcement[];
  canAnnounce: boolean;
  classes: AnnouncementClass[];
}

function pickDefaultClassId(managed: AnnouncementClass[]): string | null {
  const active = managed.find((c) => c.status === "ACTIVE");
  if (active) return active.id;
  return managed[0]?.id ?? null;
}

/**
 * Compose + history for per-course announcements (Phase 13a). Posting creates a
 * COURSE-audience notification fanned out to learners in ONE managed class.
 * The "also email" toggle is an Ultra add-on (announcement_email) — server
 * enforces on the owner's tier; here we just lock the checkbox for non-entitled
 * composers.
 */
export default function AnnouncementsManager({ courseId }: { courseId: string }) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const { allowed: emailAllowed } = useFeature(FEATURES.ANNOUNCEMENT_EMAIL);

  const [items, setItems] = useState<Announcement[] | null>(null);
  const [canAnnounce, setCanAnnounce] = useState(false);
  const [classes, setClasses] = useState<AnnouncementClass[]>([]);
  const [classId, setClassId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [ctaUrl, setCtaUrl] = useState("");
  const [publishAt, setPublishAt] = useState<Date | null>(null);
  const [alsoEmail, setAlsoEmail] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const managedClasses = classes.filter((c) => c.kind === "MANAGED");

  const load = async () => {
    try {
      const payload = await apiClient<AnnouncementsPayload>(
        `/api/courses/${courseId}/announcements`,
      );
      setItems(payload.items);
      setCanAnnounce(payload.canAnnounce);
      setClasses(payload.classes);
      const managed = payload.classes.filter((c) => c.kind === "MANAGED");
      setClassId(pickDefaultClassId(managed));
    } catch {
      setItems([]);
      setCanAnnounce(false);
      setClasses([]);
      setClassId(null);
    }
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId]);

  const send = async () => {
    if (!title.trim() || !body.trim()) return;
    if (!classId) return;
    setBusy(true);
    setErr(null);
    try {
      await apiClient(`/api/courses/${courseId}/announcements`, "POST", {
        title: title.trim(),
        body: body.trim(),
        ctaUrl: ctaUrl.trim() || undefined,
        publishAt: publishAt ? publishAt.toISOString() : undefined,
        sendEmail: alsoEmail && emailAllowed,
        classId,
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

      <FormControl fullWidth size="small">
        <InputLabel id="announce-class-label">
          {t("teach.classroom.announcements.classLabel")}
        </InputLabel>
        <Select
          labelId="announce-class-label"
          label={t("teach.classroom.announcements.classLabel")}
          value={classId ?? ""}
          onChange={(e) => setClassId(String(e.target.value) || null)}
          disabled={managedClasses.length === 0}
        >
          {managedClasses.map((c) => (
            <MenuItem key={c.id} value={c.id}>
              {c.title ?? c.id}
              {c.status === "ENDED" ? ` · ${t("teach.class.ended")}` : ""}
            </MenuItem>
          ))}
        </Select>
      </FormControl>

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

      {!canAnnounce ? (
        <ModernAlert severity="info">
          {t("teach.classroom.announcements.noManagedClass")}
        </ModernAlert>
      ) : null}

      <ModernButton
        buttonVariant="primary"
        startIcon={<MegaphoneIcon size={18} />}
        onClick={send}
        disabled={!title.trim() || !body.trim() || !canAnnounce || !classId}
        loading={busy}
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
