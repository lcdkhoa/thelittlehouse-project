"use client";

import {
  DeleteOutlined,
  EditOutlined,
  FormatQuoteOutlined,
  PlayCircleOutlined,
} from "@mui/icons-material";
import { Box, Button, Chip, IconButton, Paper, Stack, Typography } from "@mui/material";
import Link from "next/link";
import { useState } from "react";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";
import { NOTE_COLORS } from "./noteColors";
import type { LessonNoteDto } from "./useLessonNotes";
import { formatTimestamp } from "./VideoNoteComposer";

/**
 * One note/highlight card in a review list (course notes pane, My Learning
 * notes page — D-145): highlight quote with its color bar, video timestamp
 * chip, plain-text body, and inline edit/delete. Owns its own edit state.
 */
export default function NoteCard({
  note,
  timestampHref,
  onSave,
  onDelete,
}: {
  note: LessonNoteDto;
  /** Where the video-timestamp chip navigates (the lesson in the player). */
  timestampHref?: string;
  onSave: (id: string, body: string) => void;
  onDelete: (id: string) => void;
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [editBody, setEditBody] = useState("");

  return (
    <Paper
      variant="outlined"
      sx={{
        p: 1.75,
        borderRadius: `${tokens.radius.lg}px`,
        borderLeft: note.anchor
          ? `4px solid ${NOTE_COLORS[note.color ?? "yellow"].swatch}`
          : undefined,
      }}
    >
      {note.anchor ? (
        <Stack direction="row" sx={{ gap: 0.75, mb: note.body ? 1 : 0 }}>
          <FormatQuoteOutlined sx={{ fontSize: 18, color: "text.disabled", flexShrink: 0 }} />
          <Typography variant="body2" sx={{ color: "text.secondary", fontStyle: "italic" }}>
            {note.anchor.exact}
          </Typography>
        </Stack>
      ) : null}
      {note.timestampSec != null ? (
        <Chip
          size="small"
          icon={<PlayCircleOutlined />}
          label={formatTimestamp(note.timestampSec)}
          {...(timestampHref ? { component: Link, href: timestampHref, clickable: true } : {})}
          sx={{ mb: note.body ? 1 : 0 }}
        />
      ) : null}
      {editing ? (
        <Box>
          <ModernTextField
            autoFocus
            multiline
            minRows={2}
            maxRows={8}
            size="small"
            fullWidth
            value={editBody}
            onChange={(e) => setEditBody(e.target.value)}
            placeholder={t("courses.notes.notePlaceholder")}
            slotProps={{ htmlInput: { maxLength: 4000 } }}
          />
          <Stack direction="row" sx={{ justifyContent: "flex-end", gap: 1, mt: 1 }}>
            <Button size="small" onClick={() => setEditing(false)} sx={{ textTransform: "none" }}>
              {t("common.cancel")}
            </Button>
            <Button
              size="small"
              variant="contained"
              // Highlights may carry an empty note; other kinds must keep a body.
              disabled={!editBody.trim() && !note.anchor}
              onClick={() => {
                onSave(note.id, editBody.trim());
                setEditing(false);
              }}
              sx={{ textTransform: "none" }}
            >
              {t("common.save")}
            </Button>
          </Stack>
        </Box>
      ) : (
        <Stack direction="row" sx={{ alignItems: "flex-start", gap: 1 }}>
          {note.body ? (
            <Typography variant="body2" sx={{ flex: 1, whiteSpace: "pre-wrap" }}>
              {note.body}
            </Typography>
          ) : (
            <Typography variant="caption" sx={{ flex: 1, color: "text.disabled" }}>
              {t("courses.notes.highlightOnly")}
            </Typography>
          )}
          <Stack direction="row" sx={{ flexShrink: 0 }}>
            <IconButton
              size="small"
              aria-label={t("common.edit")}
              onClick={() => {
                setEditBody(note.body);
                setEditing(true);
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
        </Stack>
      )}
    </Paper>
  );
}
