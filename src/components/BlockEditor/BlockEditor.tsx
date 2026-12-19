"use client";

import { Box, Button, CircularProgress, Stack, Tooltip } from "@mui/material";
import { EditorContent, useEditor } from "@tiptap/react";
import { memo, useEffect, useRef, useState, type MutableRefObject } from "react";
import { createPortal } from "react-dom";
import ModernAlert from "@/components/ModernAlert";
import ModernSaveStatus from "@/components/ModernSaveStatus";
import { TrashedMediaProvider } from "@/components/content/TrashedMediaContext";
import { useSnackbar } from "@/contexts/SnackbarContext";
import { useTranslation } from "@/contexts/LocaleContext";
import { AUTOSAVE_DEFAULT_INTERVAL, clampInterval } from "@/lib/autosave-pref";
import { countWords } from "@/lib/reading-time";
import { serverErrorMessage } from "@/lib/resolve-field-error";
import { buildExtensions } from "./extensions";
import Toolbar from "./Toolbar";

export interface BlockSaveState {
  dirty: boolean;
  saving: boolean;
  savedAt: string | null;
  error: boolean;
}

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
  onStats,
  autosaveEnabled = true,
  autosaveIntervalSec = AUTOSAVE_DEFAULT_INTERVAL,
  hideSaveBar = false,
  toolbarContainer,
  onSaveStateChange,
  saveRef,
}: {
  lessonId: string;
  onDirtyChange?: (dirty: boolean) => void;
  /** Reports content stats (word + image count) on load and on every edit. */
  onStats?: (stats: { words: number; images: number }) => void;
  /** Per-user autosave preference (see D-90). Off → manual save only. */
  autosaveEnabled?: boolean;
  autosaveIntervalSec?: number;
  hideSaveBar?: boolean;
  toolbarContainer?: HTMLElement | null;
  onSaveStateChange?: (s: BlockSaveState) => void;
  saveRef?: MutableRefObject<(() => Promise<boolean>) | null>;
}) {
  const snackbar = useSnackbar();
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  // Sidecar thùng rác từ chính lượt nạp nội dung. Doc giữ nguyên URL gốc — đây
  // chỉ là danh sách để renderer dán nhãn (spec 2026-08-08 §5.4).
  const [trashedMedia, setTrashedMedia] = useState<string[]>([]);
  // Autosave plumbing: `ready` gates out the initial setContent update, the
  // timer debounces edits, and `saveFnRef` always points at the latest save().
  const ready = useRef(false);
  const versionRef = useRef(0);
  const autosaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveFnRef = useRef<(silent?: boolean) => Promise<boolean>>(async () => false);
  // Latest autosave preference, read inside the (editor-only) update handler so
  // it isn't re-bound on every settings change.
  const enabledRef = useRef(autosaveEnabled);
  enabledRef.current = autosaveEnabled;
  const intervalRef = useRef(autosaveIntervalSec);
  intervalRef.current = autosaveIntervalSec;

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  // Callback đọc qua ref: effect chỉ chạy khi trạng thái lưu ĐỔI, không chạy khi
  // cha truyền hàm mới. Nếu để callback trong deps, cha set state bằng object mới
  // → render lại → hàm mới → effect chạy lại → lặp vô hạn (React #185, 2026-12-08).
  const onSaveStateChangeRef = useRef(onSaveStateChange);
  onSaveStateChangeRef.current = onSaveStateChange;

  useEffect(() => {
    onSaveStateChangeRef.current?.({
      dirty,
      saving,
      savedAt,
      error: error !== null,
    });
  }, [dirty, saving, savedAt, error]);

  useEffect(() => {
    if (!saveRef) return;
    saveRef.current = () => saveFnRef.current(false);
    return () => {
      saveRef.current = null;
    };
  }, [saveRef]);

  const editor = useEditor({
    extensions: buildExtensions(t("editor.block.placeholder")),
    content: "",
    immediatelyRender: false, // required for Next SSR
  });

  useEffect(() => {
    if (!editor) return;
    let active = true;
    ready.current = false;
    (async () => {
      try {
        const res = await fetch(`/api/lessons/${lessonId}/content`);
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error(json.error ?? t("editor.block.loadError"));
        if (active && json.data?.content) editor.commands.setContent(json.data.content);
        if (active) setTrashedMedia(json.data?.trashedMedia ?? []);
      } catch (e) {
        if (active) setError(serverErrorMessage(t, e, t("editor.block.loadErrorGeneric")));
      } finally {
        if (active) {
          setLoading(false);
          setDirty(false);
          // Only after the initial content is in place do edits count as real.
          ready.current = true;
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [editor, lessonId, t]);

  // Report word + image count on load and on every edit so the parent can show
  // stats and estimate reading time. `loading` re-runs this once content loads.
  useEffect(() => {
    if (!editor || !onStats) return;
    const report = () => {
      let images = 0;
      editor.state.doc.descendants((node) => {
        if (node.type.name === "contentImage") images += 1;
      });
      onStats({ words: countWords(editor.getText()), images });
    };
    report();
    editor.on("update", report);
    return () => {
      editor.off("update", report);
    };
  }, [editor, loading, onStats]);

  const save = async (silent = false): Promise<boolean> => {
    /* v8 ignore next -- defensive: save() is only reachable via the Save
       button, Ctrl+S, or the autosave timer, all of which require `editor` to
       already be mounted (the button/shortcut are inert until content loads,
       which itself depends on `editor` existing) */
    if (!editor) return false;
    const sentVersion = versionRef.current;
    // Silent autosave stays unobtrusive: no blocking overlay, no success toast.
    if (!silent) setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/lessons/${lessonId}/content`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: editor.getJSON() }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? t("editor.block.saveError"));
      if (versionRef.current === sentVersion) {
        setDirty(false);
      }
      setSavedAt(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
      if (!silent) snackbar.success(t("editor.block.saveSuccess"));
      return true;
    } catch (e) {
      setError(serverErrorMessage(t, e, t("editor.block.saveErrorGeneric")));
      return false;
    } finally {
      if (!silent) setSaving(false);
    }
  };
  saveFnRef.current = save;

  // Debounced autosave: each edit (after the initial load) resets a timer sized
  // by the per-user interval; when it fires we save silently. Disabled when the
  // teacher turns autosave off — the manual save button stays available.
  useEffect(() => {
    if (!editor) return;
    const onUpdate = () => {
      versionRef.current += 1;
      setDirty(true);
      if (!ready.current) return;
      if (!enabledRef.current) return;
      if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
      autosaveTimer.current = setTimeout(
        () => void saveFnRef.current(true),
        clampInterval(intervalRef.current) * 1000,
      );
    };
    editor.on("update", onUpdate);
    return () => {
      editor.off("update", onUpdate);
      if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    };
  }, [editor]);

  // Ctrl+S key binding to save content
  const saveStateRef = useRef({ saving, loading, dirty });
  useEffect(() => {
    saveStateRef.current = { saving, loading, dirty };
  }, [saving, loading, dirty]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        const { saving: curSaving, loading: curLoading, dirty: curDirty } = saveStateRef.current;
        if (!curSaving && !curLoading && curDirty) {
          void saveFnRef.current(false);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  return (
    <Box
      sx={{
        border: "1px solid",
        borderColor: "divider",
        borderRadius: 1,
        // No overflow:hidden here — it would create a scroll container and break
        // the toolbar's position:sticky. The toolbar/footer round their own
        // corners to match instead.
        bgcolor: "background.paper",
      }}
    >
      {toolbarContainer ? (
        createPortal(<Toolbar editor={editor} />, toolbarContainer)
      ) : (
        <Toolbar editor={editor} />
      )}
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
          // `flow-root` makes the content a block-formatting context so a tall
          // left/right-floated image (ImageNode) is contained instead of
          // spilling past the editor box. See ImageNode / imageFrameSx (floats).
          "& .ProseMirror": { outline: "none", minHeight: 280, display: "flow-root" },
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
          // `badge` chứ không phải `hide`: giáo viên phải THẤY ảnh mình sắp mất
          // để còn thay, trong khi học viên đã không thấy gì nữa. Mode chọn theo
          // BỀ MẶT, không theo vai (D-349).
          <TrashedMediaProvider urls={trashedMedia} mode="badge">
            <EditorContent editor={editor} />
          </TrashedMediaProvider>
        )}
      </Box>
      {!hideSaveBar && (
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
          <Tooltip title={t("editor.block.saveTooltip")} arrow>
            <span style={{ display: "inline-flex" }}>
              <Button
                variant="contained"
                onClick={() => save(false)}
                disabled={saving || loading || !dirty}
              >
                {saving ? t("editor.block.saving") : t("editor.block.saveButton")}
              </Button>
            </span>
          </Tooltip>
          <ModernSaveStatus dirty={dirty} savedAt={savedAt} />
        </Stack>
      )}
    </Box>
  );
}

export default memo(BlockEditor);
