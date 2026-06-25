"use client";

import { Box, Button, CircularProgress, Stack, Typography } from "@mui/material";
import { EditorContent, useEditor } from "@tiptap/react";
import { memo, useEffect, useState } from "react";
import LoadingOverlay from "@/components/LoadingOverlay";
import ModernAlert from "@/components/ModernAlert";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { buildExtensions } from "./extensions";
import Toolbar from "./Toolbar";

/**
 * Reading-lesson content editor. Loads the stored Tiptap document from the gated
 * content API, edits it, and saves it back. The same document is rendered in the
 * player by renderDoc. Used by the teacher lesson editor.
 */
// Memoized: the parent lesson editor re-renders on every metadata keystroke,
// and re-rendering the Tiptap editor on each keystroke causes visible typing
// lag. `lessonId` is stable, so memo skips those re-renders entirely.
function BlockEditor({
  lessonId,
  onDirtyChange,
}: {
  lessonId: string;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const snackbar = useSnackbar();
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const editor = useEditor({
    extensions: buildExtensions(t("editor.block.placeholder")),
    content: "",
    immediatelyRender: false, // required for Next SSR
    onUpdate: () => setDirty(true),
  });

  useEffect(() => {
    if (!editor) return;
    let active = true;
    (async () => {
      try {
        const res = await fetch(`/api/lessons/${lessonId}/content`);
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error(json.error ?? t("editor.block.loadError"));
        if (active && json.data?.content) editor.commands.setContent(json.data.content);
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : t("editor.block.loadErrorGeneric"));
      } finally {
        if (active) {
          setLoading(false);
          setDirty(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [editor, lessonId, t]);

  const save = async () => {
    if (!editor) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/lessons/${lessonId}/content`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: editor.getJSON() }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? t("editor.block.saveError"));
      setDirty(false);
      setSavedAt(new Date().toLocaleTimeString());
      snackbar.success(t("editor.block.saveSuccess"));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("editor.block.saveErrorGeneric"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box
      sx={{
        border: "1px solid",
        borderColor: "divider",
        borderRadius: 3,
        // No overflow:hidden here — it would create a scroll container and break
        // the toolbar's position:sticky. The toolbar/footer round their own
        // corners to match instead.
        bgcolor: "background.paper",
      }}
    >
      <LoadingOverlay open={saving} label={t("editor.block.saving")} />
      <Toolbar editor={editor} />
      {error ? (
        <ModernAlert severity="error" sx={{ m: 2 }}>
          {error}
        </ModernAlert>
      ) : null}
      <Box
        sx={{
          minHeight: 320,
          px: { xs: 2, md: 4 },
          py: 3,
          "& .ProseMirror": { outline: "none", minHeight: 280 },
          "& .ProseMirror p.is-editor-empty:first-of-type::before": {
            content: "attr(data-placeholder)",
            color: "text.disabled",
            float: "left",
            height: 0,
            pointerEvents: "none",
          },
          // Tables: without explicit borders the inserted table is invisible in
          // the editor and the teacher can't see where to type. Mirror the
          // player renderer (renderDoc) and add the ProseMirror table affordances
          // (resize handle + cell selection highlight).
          "& .ProseMirror .tableWrapper": { overflowX: "auto", my: 2 },
          "& .ProseMirror table": {
            borderCollapse: "collapse",
            tableLayout: "fixed",
            width: "100%",
            margin: 0,
            overflow: "hidden",
          },
          "& .ProseMirror td, & .ProseMirror th": {
            border: "1px solid",
            borderColor: "divider",
            p: 1,
            verticalAlign: "top",
            boxSizing: "border-box",
            position: "relative",
            minWidth: "1.5em",
            textAlign: "left",
          },
          "& .ProseMirror th": { bgcolor: "action.hover", fontWeight: 700 },
          "& .ProseMirror .selectedCell:after": {
            content: '""',
            position: "absolute",
            inset: 0,
            bgcolor: "primary.main",
            opacity: 0.12,
            pointerEvents: "none",
            zIndex: 2,
          },
          "& .ProseMirror .column-resize-handle": {
            position: "absolute",
            right: -2,
            top: 0,
            bottom: -2,
            width: 4,
            bgcolor: "primary.main",
            pointerEvents: "none",
          },
          "& .ProseMirror.resize-cursor": { cursor: "col-resize" },
        }}
      >
        {loading ? (
          <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
            <CircularProgress />
          </Box>
        ) : (
          <EditorContent editor={editor} />
        )}
      </Box>
      <Stack
        direction="row"
        sx={{
          alignItems: "center",
          gap: 2,
          p: 2,
          borderTop: "1px solid",
          borderColor: "divider",
          borderBottomLeftRadius: "inherit",
          borderBottomRightRadius: "inherit",
        }}
      >
        <Button variant="contained" onClick={save} disabled={saving || loading || !dirty}>
          {saving ? t("editor.block.saving") : t("editor.block.saveButton")}
        </Button>
        <Typography variant="caption" color="text.secondary">
          {dirty
            ? t("editor.block.unsaved")
            : savedAt
              ? t("editor.block.savedAt", { time: savedAt })
              : t("editor.block.synced")}
        </Typography>
      </Stack>
    </Box>
  );
}

export default memo(BlockEditor);
