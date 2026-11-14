"use client";

import { Box, IconButton, Paper, Popper, Stack, Tooltip } from "@mui/material";
import { useState } from "react";
import ModernButton from "@/components/ModernButton";
import ModernTextField from "@/components/ModernTextField";
import { StickyNoteIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import type { NoteColorKey } from "@/lib/validation";
import { NOTE_COLOR_KEYS, NOTE_COLORS } from "./noteColors";

/** Popper anchor built from a static viewport rect (a text selection). */
export type VirtualAnchor = { getBoundingClientRect: () => DOMRect };

/**
 * Floating toolbar over a fresh text selection (D-145): four highlighter
 * swatches (one tap = highlight) plus "add note" which expands an inline
 * composer and saves a highlight with an attached note.
 */
export default function SelectionPopover({
  anchor,
  onHighlight,
  onNote,
  onDismiss,
}: {
  anchor: VirtualAnchor | null;
  onHighlight: (color: NoteColorKey) => void;
  onNote: (color: NoteColorKey, body: string) => void;
  onDismiss: () => void;
}) {
  const { t } = useTranslation();
  const [composing, setComposing] = useState(false);
  const [color, setColor] = useState<NoteColorKey>("yellow");
  const [body, setBody] = useState("");

  // Reset the composer whenever a new selection opens the popover.
  const [prevAnchor, setPrevAnchor] = useState(anchor);
  if (anchor !== prevAnchor) {
    setPrevAnchor(anchor);
    setComposing(false);
    setColor("yellow");
    setBody("");
  }

  if (!anchor) return null;

  return (
    <Popper open anchorEl={anchor} placement="top" sx={{ zIndex: (theme) => theme.zIndex.tooltip }}>
      <Paper
        elevation={4}
        sx={{ p: composing ? 1.5 : 0.75, borderRadius: "var(--lh-radius-sm)", maxWidth: 320 }}
        // Keep the text selection alive while interacting with the toolbar.
        onMouseDown={(e) => {
          if (!composing) e.preventDefault();
        }}
      >
        <Stack direction="row" sx={{ alignItems: "center", gap: 0.5 }}>
          {NOTE_COLOR_KEYS.map((key) => (
            <Tooltip key={key} title={t(`courses.notes.colors.${key}`)}>
              <IconButton
                size="small"
                aria-label={t(`courses.notes.colors.${key}`)}
                onClick={() => (composing ? setColor(key) : onHighlight(key))}
                sx={{ p: 0.5 }}
              >
                <Box
                  sx={{
                    width: 18,
                    height: 18,
                    borderRadius: "50%",
                    bgcolor: NOTE_COLORS[key].swatch,
                    border: "2px solid",
                    borderColor: composing && color === key ? "text.primary" : "transparent",
                  }}
                />
              </IconButton>
            </Tooltip>
          ))}
          {!composing ? (
            <ModernButton
              buttonVariant="ghost"
              size="small"
              startIcon={<StickyNoteIcon size={18} />}
              onClick={() => setComposing(true)}
              sx={{ whiteSpace: "nowrap", ml: 0.5 }}
            >
              {t("courses.notes.addNote")}
            </ModernButton>
          ) : null}
        </Stack>
        {composing ? (
          <Stack sx={{ mt: 1, gap: 1 }}>
            <ModernTextField
              autoFocus
              multiline
              minRows={2}
              maxRows={6}
              size="small"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              aria-label={t("courses.notes.notePlaceholder")}
              placeholder={t("courses.notes.notePlaceholder")}
              slotProps={{ htmlInput: { maxLength: 4000 } }}
            />
            <Stack direction="row" sx={{ justifyContent: "flex-end", gap: 1 }}>
              <ModernButton buttonVariant="ghost" size="small" onClick={onDismiss}>
                {t("common.cancel")}
              </ModernButton>
              <ModernButton
                size="small"
                disabled={!body.trim()}
                onClick={() => onNote(color, body.trim())}
              >
                {t("common.save")}
              </ModernButton>
            </Stack>
          </Stack>
        ) : null}
      </Paper>
    </Popper>
  );
}
