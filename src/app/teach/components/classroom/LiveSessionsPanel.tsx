"use client";

import { useEffect, useState } from "react";
import {
  Box,
  Button,
  Chip,
  IconButton,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import {
  DeleteOutlined,
  EditOutlined,
  LockOutlined,
  VideocamOutlined,
} from "@mui/icons-material";
import ModernAlert from "@/components/ModernAlert";
import ModernTextField from "@/components/ModernTextField";
import { FEATURES } from "@/configs/features";
import { useFeature } from "@/contexts/EntitlementContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { apiClient } from "@/utils/api-client";

interface LiveSession {
  id: string;
  title: string;
  url: string | null;
  note: string | null;
  startsAt: string;
  durationMinutes: number;
  createdAt: string;
}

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
}: {
  courseId: string;
  isTeacher: boolean;
}) {
  const { t } = useTranslation();
  const snackbar = useSnackbar();
  const { allowed: canCreate } = useFeature(FEATURES.LIVE_SESSIONS);

  const [items, setItems] = useState<LiveSession[] | null>(null);
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [duration, setDuration] = useState("60");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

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
    setStartsAt("");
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
        startsAt: new Date(startsAt).toISOString(),
        durationMinutes: parseInt(duration, 10) || 60,
      };
      if (editingId) {
        await apiClient(`/api/sessions/${editingId}`, "PATCH", body);
      } else {
        await apiClient(`/api/courses/${courseId}/sessions`, "POST", body);
      }
      resetForm();
      snackbar.success(editingId ? t("teach.classroom.liveSessions.save") : t("teach.classroom.liveSessions.added"));
      await load();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (msg.includes("STARTS_AT_FUTURE")) {
        setErr(t("teach.classroom.liveSessions.futureError"));
      } else {
        setErr(msg || t("teach.common.requestFailed"));
      }
    } finally {
      setBusy(false);
    }
  };

  const remove = async (s: LiveSession) => {
    if (!confirm(t("teach.classroom.liveSessions.removeConfirm", { title: s.title }))) return;
    try {
      await apiClient(`/api/sessions/${s.id}`, "DELETE");
      snackbar.success(t("teach.classroom.liveSessions.remove"));
      await load();
    } catch {
      snackbar.error(t("teach.common.requestFailed"));
    }
  };

  const startEdit = (s: LiveSession) => {
    setEditingId(s.id);
    setTitle(s.title);
    setUrl(s.url ?? "");
    setNote(s.note ?? "");
    // Convert ISO to datetime-local format.
    const d = new Date(s.startsAt);
    const local = new Date(d.getTime() - d.getTimezoneOffset() * 60_000)
      .toISOString()
      .slice(0, 16);
    setStartsAt(local);
    setDuration(String(s.durationMinutes));
  };

  const now = Date.now();
  const statusChip = (status: SessionStatus) => {
    const label = t(`teach.classroom.liveSessions.${status}`);
    const color = status === "joinable" ? "success" : status === "upcoming" ? "info" : "default";
    return <Chip label={label} color={color} size="small" variant="outlined" />;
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
            <ModernTextField
              label={t("teach.classroom.liveSessions.startsAtLabel")}
              type="datetime-local"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
              fullWidth
              size="small"
              slotProps={{ inputLabel: { shrink: true } }}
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

          {err ? (
            <ModernAlert severity="error" onClose={() => setErr(null)}>
              {err}
            </ModernAlert>
          ) : null}

          <Button
            variant="contained"
            startIcon={canCreate ? <VideocamOutlined /> : <LockOutlined />}
            onClick={save}
            disabled={busy || !title.trim() || !url.trim() || !startsAt || !canCreate}
            sx={{ alignSelf: "flex-start" }}
          >
            {editingId
              ? t("teach.classroom.liveSessions.save")
              : t("teach.classroom.liveSessions.add")}
          </Button>
          {editingId ? (
            <Button size="small" onClick={resetForm} sx={{ alignSelf: "flex-start" }}>
              {t("common.cancel")}
            </Button>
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
                    <Button
                      size="small"
                      variant={status === "joinable" ? "contained" : "outlined"}
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      startIcon={<VideocamOutlined />}
                    >
                      {t("teach.classroom.liveSessions.join")}
                    </Button>
                  ) : null}

                  {isTeacher ? (
                    <>
                      <Tooltip title={t("teach.classroom.liveSessions.edit")}>
                        <IconButton size="small" onClick={() => startEdit(s)}>
                          <EditOutlined fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title={t("teach.classroom.liveSessions.remove")}>
                        <IconButton size="small" onClick={() => remove(s)}>
                          <DeleteOutlined fontSize="small" />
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
    </Stack>
  );
}
