"use client";

import { useEffect, useState } from "react";
import {
  Box,
  Button,
  CircularProgress,
  IconButton,
  MenuItem,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import ModernDialog from "@/components/ModernDialog";
import { VideoIcon, LockIcon, PencilIcon, TrashIcon } from "@/components/icons";
import ModernDateTimePicker from "@/components/ModernDateTimePicker";
import ModernTextField from "@/components/ModernTextField";
import { FEATURES } from "@/configs/features";
import { useAuth } from "@/contexts/AuthContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useOwnerFeature } from "@/contexts/OwnerEntitlementContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { apiClient } from "@/utils/api-client";
import { safeHref } from "@/utils/safe-href";

interface LiveSession {
  id: string;
  title: string;
  url: string | null;
  note: string | null;
  classId?: string | null;
  startsAt: string;
  durationMinutes: number;
  createdAt: string;
}

export interface LiveSessionClassOption {
  id: string;
  title: string | null;
  status: "ACTIVE" | "ENDED";
}

// MUI Select shows no label for an empty-string value without `displayEmpty`, so the
// whole-course choice uses its own sentinel instead of an empty string.
const WHOLE_COURSE = "__whole_course__";

type SessionStatus = "joinable" | "upcoming" | "past";

function getStatus(s: LiveSession, now: number): SessionStatus {
  const startMs = new Date(s.startsAt).getTime();
  const endMs = startMs + s.durationMinutes * 60_000;
  if (now >= startMs - s.durationMinutes * 60_000 && now <= endMs) return "joinable";
  if (now < startMs) return "upcoming";
  return "past";
}

/**
 * Live session schedule panel (Phase 13c). Teachers create/edit/delete;
 * students see the list + join button within the session window. The
 * `live_sessions` feature gate is resolved on the course OWNER's tier.
 */
export default function LiveSessionsPanel({
  courseId,
  isTeacher,
  classes = [],
}: {
  courseId: string;
  isTeacher: boolean;
  classes?: LiveSessionClassOption[];
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  // The route gates on the course OWNER's tier and skips the gate for admin (D-219):
  // a co-teacher's own plan must not decide the padlock.
  const { user } = useAuth();
  const ownerCanCreate = useOwnerFeature(FEATURES.LIVE_SESSIONS);
  const canCreate = user?.role === "admin" || ownerCanCreate;

  const [items, setItems] = useState<LiveSession[] | null>(null);
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [audience, setAudience] = useState(WHOLE_COURSE);
  const [startsAt, setStartsAt] = useState<Date | null>(null);
  const [duration, setDuration] = useState("60");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<LiveSession | null>(null);
  const [removing, setRemoving] = useState(false);

  const load = async () => {
    try {
      setItems(await apiClient<LiveSession[]>(`/api/courses/${courseId}/sessions`));
    } catch {
      setItems([]);
    }
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId]);

  const resetForm = () => {
    setTitle("");
    setUrl("");
    setNote("");
    setAudience(WHOLE_COURSE);
    setStartsAt(null);
    setDuration("60");
    setEditingId(null);
  };

  const save = async () => {
    if (!title.trim() || !url.trim() || !startsAt) return;
    setBusy(true);
    setErr(null);
    try {
      const body = {
        title: title.trim(),
        url: url.trim(),
        note: note.trim() || null,
        classId: audience === WHOLE_COURSE ? null : audience,
        startsAt: startsAt.toISOString(),
        durationMinutes: parseInt(duration, 10) || 60,
      };
      if (editingId) {
        await apiClient(`/api/sessions/${editingId}`, "PATCH", body);
      } else {
        await apiClient(`/api/courses/${courseId}/sessions`, "POST", body);
      }
      resetForm();
      snackbar.success(
        editingId
          ? t("teach.classroom.liveSessions.save")
          : t("teach.classroom.liveSessions.added"),
      );
      await load();
    } catch (e) {
      const code =
        typeof (e as { code?: unknown })?.code === "string"
          ? (e as { code: string }).code
          : undefined;
      const msg = e instanceof Error ? e.message : "";
      if (code === "FEATURE_LOCKED") {
        setErr(t("teach.classroom.liveSessions.lockedError"));
      } else if (msg.includes("STARTS_AT_FUTURE")) {
        setErr(t("teach.classroom.liveSessions.futureError"));
      } else {
        setErr(msg || t("teach.common.requestFailed"));
      }
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!confirmTarget) return;
    setRemoving(true);
    try {
      await apiClient(`/api/sessions/${confirmTarget.id}`, "DELETE");
      snackbar.success(t("teach.classroom.liveSessions.remove"));
      setConfirmTarget(null);
      await load();
    } catch {
      snackbar.error(t("teach.common.requestFailed"));
    } finally {
      setRemoving(false);
    }
  };

  const startEdit = (s: LiveSession) => {
    setEditingId(s.id);
    setTitle(s.title);
    setUrl(s.url ?? "");
    setNote(s.note ?? "");
    setAudience(s.classId ?? WHOLE_COURSE);
    setStartsAt(new Date(s.startsAt));
    setDuration(String(s.durationMinutes));
  };

  // A session may only be (re)assigned to a running class; the class it already
  // belongs to stays selectable while editing, even if that class has ended.
  const audienceOptions = classes.filter((c) => c.status === "ACTIVE" || c.id === audience);
  const classTitle = (id: string) => classes.find((c) => c.id === id)?.title ?? "—";

  const now = Date.now();
  const statusChip = (status: SessionStatus) => {
    const label = t(`teach.classroom.liveSessions.${status}`);
    const tone = status === "joinable" ? "success" : status === "upcoming" ? "info" : "neutral";
    return <ModernChip label={label} tone={tone} size="small" />;
  };

  return (
    <Stack spacing={2}>
      <Typography variant="caption" color="text.secondary">
        {t("teach.classroom.liveSessions.help")}
      </Typography>

      {/* Create/Edit form — teachers only */}
      {isTeacher ? (
        <>
          <ModernTextField
            label={t("teach.classroom.liveSessions.titleLabel")}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            fullWidth
            size="small"
            disabled={!canCreate}
          />
          <ModernTextField
            label={t("teach.classroom.liveSessions.urlLabel")}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            fullWidth
            size="small"
            disabled={!canCreate}
          />
          <Stack direction="row" spacing={1}>
            <ModernDateTimePicker
              mode="datetime"
              label={t("teach.classroom.liveSessions.startsAtLabel")}
              value={startsAt}
              onChange={(v) => setStartsAt((v as Date | null) ?? null)}
              fullWidth
              size="small"
              disabled={!canCreate}
            />
            <ModernTextField
              label={t("teach.classroom.liveSessions.durationLabel")}
              type="number"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              size="small"
              sx={{ width: 120 }}
              disabled={!canCreate}
            />
          </Stack>
          <ModernTextField
            label={t("teach.classroom.liveSessions.noteLabel")}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            fullWidth
            size="small"
            disabled={!canCreate}
          />

          {classes.length > 0 ? (
            <ModernTextField
              select
              id="live-session-audience"
              label={t("teach.classroom.liveSessions.audienceLabel")}
              value={audience}
              onChange={(e) => setAudience(e.target.value)}
              fullWidth
              size="small"
              disabled={!canCreate}
            >
              <MenuItem value={WHOLE_COURSE}>
                {t("teach.classroom.liveSessions.wholeCourse")}
              </MenuItem>
              {audienceOptions.map((c) => (
                <MenuItem key={c.id} value={c.id}>
                  {c.title ?? "—"}
                </MenuItem>
              ))}
            </ModernTextField>
          ) : null}

          {err ? (
            <ModernAlert severity="error" onClose={() => setErr(null)}>
              {err}
            </ModernAlert>
          ) : null}

          <ModernButton
            buttonVariant="primary"
            startIcon={canCreate ? <VideoIcon size={18} /> : <LockIcon size={18} />}
            onClick={save}
            disabled={!title.trim() || !url.trim() || !startsAt || !canCreate}
            loading={busy}
            sx={{ alignSelf: "flex-start" }}
          >
            {editingId
              ? t("teach.classroom.liveSessions.save")
              : t("teach.classroom.liveSessions.add")}
          </ModernButton>
          {editingId ? (
            <ModernButton
              buttonVariant="ghost"
              size="small"
              onClick={resetForm}
              sx={{ alignSelf: "flex-start" }}
            >
              {t("common.cancel")}
            </ModernButton>
          ) : null}
        </>
      ) : null}

      {/* Session list */}
      <Box>
        <Stack spacing={1}>
          {items === null ? (
            <Typography variant="caption" color="text.secondary">
              {t("common.loading")}
            </Typography>
          ) : items.length === 0 ? (
            <Typography variant="caption" color="text.secondary">
              {t("teach.classroom.liveSessions.empty")}
            </Typography>
          ) : (
            items.map((s) => {
              const status = getStatus(s, now);
              const href = safeHref(s.url);
              const safe = href !== "#";
              return (
                <Box
                  key={s.id}
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 1.5,
                    p: 1.25,
                    border: "1px solid",
                    borderColor: "divider",
                    borderRadius: 2,
                  }}
                >
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                      <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                        {s.title}
                      </Typography>
                      {statusChip(status)}
                      {s.classId ? (
                        <ModernChip label={classTitle(s.classId)} tone="neutral" size="small" />
                      ) : null}
                    </Stack>
                    <Typography variant="caption" color="text.secondary">
                      {new Date(s.startsAt).toLocaleString()} · {s.durationMinutes}{" "}
                      {t("teach.classroom.liveSessions.durationLabel").toLowerCase()}
                    </Typography>
                    {s.note ? (
                      <Typography variant="caption" color="text.disabled" sx={{ display: "block" }}>
                        {s.note}
                      </Typography>
                    ) : null}
                  </Box>

                  {/* Join button for students within window, or always for teachers */}
                  {(status === "joinable" || isTeacher) && s.url ? (
                    safe ? (
                      <ModernButton
                        size="small"
                        buttonVariant={status === "joinable" ? "primary" : "secondary"}
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        startIcon={<VideoIcon size={18} />}
                      >
                        {t("teach.classroom.liveSessions.join")}
                      </ModernButton>
                    ) : (
                      <ModernButton
                        size="small"
                        buttonVariant={status === "joinable" ? "primary" : "secondary"}
                        startIcon={<VideoIcon size={18} />}
                        disabled
                      >
                        {t("teach.classroom.liveSessions.join")}
                      </ModernButton>
                    )
                  ) : null}

                  {isTeacher ? (
                    <>
                      <Tooltip title={t("teach.classroom.liveSessions.edit")}>
                        <IconButton size="small" onClick={() => startEdit(s)}>
                          <PencilIcon size={18} />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title={t("teach.classroom.liveSessions.remove")}>
                        <IconButton size="small" color="error" onClick={() => setConfirmTarget(s)}>
                          <TrashIcon size={18} />
                        </IconButton>
                      </Tooltip>
                    </>
                  ) : null}
                </Box>
              );
            })
          )}
        </Stack>
      </Box>

      <ModernDialog
        open={confirmTarget !== null}
        onClose={removing ? () => {} : () => setConfirmTarget(null)}
        title={t("teach.confirmDelete.title")}
        icon={<TrashIcon size={20} />}
        footer={
          <>
            <Button onClick={() => setConfirmTarget(null)} disabled={removing} color="inherit">
              {t("common.cancel")}
            </Button>
            <Button
              onClick={remove}
              disabled={removing}
              variant="contained"
              color="error"
              startIcon={removing ? <CircularProgress size={16} color="inherit" /> : undefined}
            >
              {t("teach.classroom.liveSessions.remove")}
            </Button>
          </>
        }
      >
        <Typography variant="body2" color="text.secondary">
          {confirmTarget
            ? t("teach.classroom.liveSessions.removeConfirm", { title: confirmTarget.title })
            : ""}
        </Typography>
      </ModernDialog>
    </Stack>
  );
}
