"use client";

import { DeleteOutlined } from "@mui/icons-material";
import { Box, Button, IconButton, Paper, Popper, Stack, Tooltip } from "@mui/material";
import { useState } from "react";
import ModernTextField from "@/components/ModernTextField";
import { useTranslation } from "@/contexts/LocaleContext";
import type { NoteColorKey } from "@/lib/validation";
import { NOTE_COLOR_KEYS, NOTE_COLORS } from "./noteColors";
import type { VirtualAnchor } from "./SelectionPopover";
import type { LessonNoteDto } from "./useLessonNotes";

/**
 * Popover for an existing highlight (opened by clicking painted text, D-145):
 * view/edit the attached note, switch the color, or delete the highlight.
 */
export default function HighlightEditPopover({
  note,
  anchor,
  onSave,
  onDelete,
  onDismiss,
}: {
  note: LessonNoteDto | null;
  anchor: VirtualAnchor | null;
  onSave: (id: string, patch: { body?: string; color?: NoteColorKey }) => void;
  onDelete: (id: string) => void;
  onDismiss: () => void;
}) {
  const { t } = useTranslation();
  const [body, setBody] = useState(note?.body ?? "");

  // Re-seed the draft when a different highlight is opened.
  const [prevId, setPrevId] = useState(note?.id);
  if (note?.id !== prevId) {
    setPrevId(note?.id);
    setBody(note?.body ?? "");
  }

  if (!note || !anchor) return null;
  const dirty = body.trim() !== note.body;

  return (
    <Popper
      open
      anchorEl={anchor}
      placement="bottom"
      sx={{ zIndex: (theme) => theme.zIndex.tooltip }}
    >
      <Paper elevation={4} sx={{ p: 1.5, borderRadius: "12px", width: 300, maxWidth: "90vw" }}>
        <Stack direction="row" sx={{ alignItems: "center", gap: 0.5, mb: 1 }}>
          {NOTE_COLOR_KEYS.map((key) => (
            <Tooltip key={key} title={t(`courses.notes.colors.${key}`)}>
              <IconButton
                size="small"
                aria-label={t(`courses.notes.colors.${key}`)}
                onClick={() => onSave(note.id, { color: key })}
                sx={{ p: 0.5 }}
              >
                <Box
                  sx={{
                    width: 18,
                    height: 18,
                    borderRadius: "50%",
                    bgcolor: NOTE_COLORS[key].swatch,
                    border: "2px solid",
                    borderColor: note.color === key ? "text.primary" : "transparent",
                  }}
                />
              </IconButton>
            </Tooltip>
          ))}
          <Box sx={{ flex: 1 }} />
          <Tooltip title={t("courses.notes.deleteHighlight")}>
            <IconButton
              size="small"
              aria-label={t("courses.notes.deleteHighlight")}
              onClick={() => onDelete(note.id)}
            >
              <DeleteOutlined fontSize="small" />
            </IconButton>
          </Tooltip>
        </Stack>
        <ModernTextField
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
          <Button size="small" onClick={onDismiss} sx={{ textTransform: "none" }}>
            {t("common.close")}
          </Button>
          <Button
            size="small"
            variant="contained"
            disabled={!dirty}
            onClick={() => onSave(note.id, { body: body.trim() })}
            sx={{ textTransform: "none" }}
          >
            {t("common.save")}
          </Button>
        </Stack>
      </Paper>
    </Popper>
  );
}
