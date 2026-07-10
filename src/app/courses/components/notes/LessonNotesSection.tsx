"use client";

import { Box, IconButton, Paper, Stack, Typography } from "@mui/material";
import { useState } from "react";
import ModernButton from "@/components/ModernButton";
import ModernTextField from "@/components/ModernTextField";
import { PencilIcon, StickyNoteIcon, TrashIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import type { CreateNoteInput, LessonNoteDto } from "./useLessonNotes";

/**
 * Free-standing lesson notes (no highlight, no timestamp — D-145): a compact
 * "add a note for this lesson" affordance with the existing notes listed
 * inline. Rendered above the lesson action bar for every lesson type.
 */
export default function LessonNotesSection({
  notes,
  onCreate,
  onUpdate,
  onDelete,
}: {
  notes: LessonNoteDto[];
  onCreate: (input: CreateNoteInput) => Promise<LessonNoteDto | null>;
  onUpdate: (id: string, patch: { body?: string }) => void;
  onDelete: (id: string) => void;
}) {
  const { t } = useTranslation();
  const [composing, setComposing] = useState(false);
  const [body, setBody] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState("");
  const [saving, setSaving] = useState(false);

  const freeNotes = notes.filter((n) => !n.anchor && n.timestampSec == null);

  const save = async () => {
    if (!body.trim()) return;
    setSaving(true);
    const created = await onCreate({ body: body.trim() });
    setSaving(false);
    if (created) {
      setBody("");
      setComposing(false);
    }
  };

  if (freeNotes.length === 0 && !composing) {
    return (
      <Box sx={{ mt: 4 }}>
        <ModernButton
          buttonVariant="ghost"
          size="small"
          startIcon={<StickyNoteIcon size={18} />}
          onClick={() => setComposing(true)}
          sx={{ color: "text.secondary" }}
        >
          {t("courses.notes.addLessonNote")}
        </ModernButton>
      </Box>
    );
  }

  return (
    <Box sx={{ mt: 4 }}>
      <Typography
        variant="subtitle2"
        sx={{ mb: 1.5, display: "flex", alignItems: "center", gap: 0.75 }}
      >
        <StickyNoteIcon size={18} />
        {t("courses.notes.lessonNotes")}
      </Typography>
      <Stack sx={{ gap: 1 }}>
        {freeNotes.map((note) =>
          editingId === note.id ? (
            <Paper key={note.id} variant="outlined" sx={{ p: 1.5, borderRadius: "12px" }}>
              <ModernTextField
                autoFocus
                multiline
                minRows={2}
                maxRows={8}
                size="small"
                fullWidth
                value={editBody}
                onChange={(e) => setEditBody(e.target.value)}
                slotProps={{ htmlInput: { maxLength: 4000 } }}
              />
              <Stack direction="row" sx={{ justifyContent: "flex-end", gap: 1, mt: 1 }}>
                <ModernButton buttonVariant="ghost" size="small" onClick={() => setEditingId(null)}>
                  {t("common.cancel")}
                </ModernButton>
                <ModernButton
                  size="small"
                  disabled={!editBody.trim()}
                  onClick={() => {
                    onUpdate(note.id, { body: editBody.trim() });
                    setEditingId(null);
                  }}
                >
                  {t("common.save")}
                </ModernButton>
              </Stack>
            </Paper>
          ) : (
            <Paper key={note.id} variant="outlined" sx={{ p: 1.5, borderRadius: "12px" }}>
              <Stack direction="row" sx={{ alignItems: "flex-start", gap: 1 }}>
                <Typography variant="body2" sx={{ flex: 1, whiteSpace: "pre-wrap" }}>
                  {note.body}
                </Typography>
                <Stack direction="row" sx={{ flexShrink: 0 }}>
                  <IconButton
                    size="small"
                    aria-label={t("common.edit")}
                    onClick={() => {
                      setEditingId(note.id);
                      setEditBody(note.body);
                    }}
                  >
                    <PencilIcon size={18} />
                  </IconButton>
                  <IconButton
                    size="small"
                    color="error"
                    aria-label={t("common.delete")}
                    onClick={() => onDelete(note.id)}
                  >
                    <TrashIcon size={18} />
                  </IconButton>
                </Stack>
              </Stack>
            </Paper>
          ),
        )}
        {composing ? (
          <Paper variant="outlined" sx={{ p: 1.5, borderRadius: "12px" }}>
            <ModernTextField
              autoFocus
              multiline
              minRows={2}
              maxRows={8}
              size="small"
              fullWidth
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={t("courses.notes.notePlaceholder")}
              slotProps={{ htmlInput: { maxLength: 4000 } }}
            />
            <Stack direction="row" sx={{ justifyContent: "flex-end", gap: 1, mt: 1 }}>
              <ModernButton
                buttonVariant="ghost"
                size="small"
                onClick={() => {
                  setComposing(false);
                  setBody("");
                }}
              >
                {t("common.cancel")}
              </ModernButton>
              <ModernButton
                size="small"
                disabled={!body.trim() || saving}
                onClick={() => void save()}
              >
                {t("common.save")}
              </ModernButton>
            </Stack>
          </Paper>
        ) : (
          <Box>
            <ModernButton
              buttonVariant="ghost"
              size="small"
              startIcon={<StickyNoteIcon size={18} />}
              onClick={() => setComposing(true)}
              sx={{ color: "text.secondary" }}
            >
              {t("courses.notes.addLessonNote")}
            </ModernButton>
          </Box>
        )}
      </Stack>
    </Box>
  );
}
