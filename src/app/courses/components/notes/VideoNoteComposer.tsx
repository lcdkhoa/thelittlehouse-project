"use client";

import {
  DeleteOutlined,
  EditOutlined,
  PlayCircleOutlined,
  StickyNote2Outlined,
} from "@mui/icons-material";
import { Box, Button, Chip, IconButton, Paper, Stack, Tooltip, Typography } from "@mui/material";
import { useState } from "react";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import type { PlayerControls } from "../VideoLessonPlayer";
import type { CreateNoteInput, LessonNoteDto } from "./useLessonNotes";

/** 65 → "1:05"; 3670 → "1:01:10". */
export function formatTimestamp(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return `${h > 0 ? `${h}:` : ""}${mm}:${String(s).padStart(2, "0")}`;
}

/**
 * Coursera-style timestamped video notes (D-145). "Save a note" captures the
 * current playback time and pauses; each saved note's timestamp chip seeks
 * back to that moment. Rendered under the video player.
 */
export default function VideoNoteComposer({
  controls,
  notes,
  onCreate,
  onUpdate,
  onDelete,
}: {
  controls: PlayerControls | null;
  notes: LessonNoteDto[];
  onCreate: (input: CreateNoteInput) => Promise<LessonNoteDto | null>;
  onUpdate: (id: string, patch: { body?: string }) => void;
  onDelete: (id: string) => void;
}) {
  const { t } = useTranslation();
  const [draftAt, setDraftAt] = useState<number | null>(null);
  const [body, setBody] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState("");
  const [saving, setSaving] = useState(false);

  const videoNotes = notes
    .filter((n) => n.timestampSec != null)
    .sort((a, b) => (a.timestampSec ?? 0) - (b.timestampSec ?? 0));

  const startDraft = () => {
    if (!controls) return;
    controls.pause();
    setDraftAt(Math.floor(controls.getTime()));
    setBody("");
  };

  const saveDraft = async () => {
    if (draftAt == null || !body.trim()) return;
    setSaving(true);
    const created = await onCreate({ body: body.trim(), timestampSec: draftAt });
    setSaving(false);
    if (created) {
      setDraftAt(null);
      setBody("");
    }
  };

  return (
    <Box sx={{ mt: 2 }}>
      {draftAt == null ? (
        <Button
          size="small"
          variant="outlined"
          startIcon={<StickyNote2Outlined />}
          disabled={!controls}
          onClick={startDraft}
          sx={{ textTransform: "none", borderRadius: "10px" }}
        >
          {t("courses.notes.saveVideoNote")}
        </Button>
      ) : (
        <Paper variant="outlined" sx={{ p: 1.5, borderRadius: "12px" }}>
          <Stack direction="row" sx={{ alignItems: "center", gap: 1, mb: 1 }}>
            <Chip size="small" label={formatTimestamp(draftAt)} />
            <Typography variant="body2" color="text.secondary">
              {t("courses.notes.videoNoteAt")}
            </Typography>
          </Stack>
          <ModernTextField
            autoFocus
            multiline
            minRows={2}
            maxRows={6}
            size="small"
            fullWidth
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={t("courses.notes.notePlaceholder")}
            slotProps={{ htmlInput: { maxLength: 4000 } }}
          />
          <Stack direction="row" sx={{ justifyContent: "flex-end", gap: 1, mt: 1 }}>
            <Button size="small" onClick={() => setDraftAt(null)} sx={{ textTransform: "none" }}>
              {t("common.cancel")}
            </Button>
            <Button
              size="small"
              variant="contained"
              disabled={!body.trim() || saving}
              onClick={() => void saveDraft()}
              sx={{ textTransform: "none" }}
            >
              {t("common.save")}
            </Button>
          </Stack>
        </Paper>
      )}

      {videoNotes.length > 0 ? (
        <Stack sx={{ mt: 2, gap: 1 }}>
          {videoNotes.map((note) => (
            <Paper key={note.id} variant="outlined" sx={{ p: 1.5, borderRadius: "12px" }}>
              <Stack direction="row" sx={{ alignItems: "flex-start", gap: 1 }}>
                <Tooltip title={t("courses.notes.seekTo")}>
                  <Chip
                    size="small"
                    icon={<PlayCircleOutlined />}
                    label={formatTimestamp(note.timestampSec ?? 0)}
                    onClick={() => controls?.seekTo(note.timestampSec ?? 0)}
                    sx={{ flexShrink: 0 }}
                  />
                </Tooltip>
                {editingId === note.id ? (
                  <Box sx={{ flex: 1 }}>
                    <ModernTextField
                      autoFocus
                      multiline
                      minRows={1}
                      maxRows={6}
                      size="small"
                      fullWidth
                      value={editBody}
                      onChange={(e) => setEditBody(e.target.value)}
                      slotProps={{ htmlInput: { maxLength: 4000 } }}
                    />
                    <Stack direction="row" sx={{ justifyContent: "flex-end", gap: 1, mt: 0.5 }}>
                      <Button
                        size="small"
                        onClick={() => setEditingId(null)}
                        sx={{ textTransform: "none" }}
                      >
                        {t("common.cancel")}
                      </Button>
                      <Button
                        size="small"
                        variant="contained"
                        disabled={!editBody.trim()}
                        onClick={() => {
                          onUpdate(note.id, { body: editBody.trim() });
                          setEditingId(null);
                        }}
                        sx={{ textTransform: "none" }}
                      >
                        {t("common.save")}
                      </Button>
                    </Stack>
                  </Box>
                ) : (
                  <Typography variant="body2" sx={{ flex: 1, whiteSpace: "pre-wrap", pt: 0.25 }}>
                    {note.body}
                  </Typography>
                )}
                {editingId !== note.id ? (
                  <Stack direction="row" sx={{ flexShrink: 0 }}>
                    <IconButton
                      size="small"
                      aria-label={t("common.edit")}
                      onClick={() => {
                        setEditingId(note.id);
                        setEditBody(note.body);
                      }}
                    >
                      <EditOutlined fontSize="small" />
                    </IconButton>
                    <IconButton
                      size="small"
                      aria-label={t("common.delete")}
                      onClick={() => onDelete(note.id)}
                    >
                      <DeleteOutlined fontSize="small" />
                    </IconButton>
                  </Stack>
                ) : null}
              </Stack>
            </Paper>
          ))}
        </Stack>
      ) : null}
    </Box>
  );
}
