"use client";

import { forwardRef, memo, useImperativeHandle, useMemo, useRef } from "react";
import CodeMirror, { type ReactCodeMirrorRef, type BasicSetupOptions } from "@uiw/react-codemirror";
import { markdown } from "@codemirror/lang-markdown";
import { EditorView } from "@codemirror/view";
import type { Extension } from "@codemirror/state";
import { Box, useTheme } from "@mui/material";
import { inkMistEditorTheme } from "./utils/codemirrorTheme";

// Static editor config — defined once at module scope so its identity never
// changes (passing a fresh object to CodeMirror forces a full reconfigure).
const BASIC_SETUP: BasicSetupOptions = {
  lineNumbers: true,
  foldGutter: false,
  highlightActiveLine: true,
  highlightSelectionMatches: true,
  autocompletion: false,
  searchKeymap: true,
};

// ─── Public Handle ────────────────────────────────────────────────────────────
export interface EditorCanvasHandle {
  /**
   * Insert text at the current cursor position.
   * If there's a selection, it wraps the selected text with `before` and `after`.
   */
  insertText: (before: string, after?: string) => void;
  /** Get the raw EditorView (for advanced use) */
  getView: () => EditorView | null;
}

// ─── Props ───────────────────────────────────────────────────────────────────
interface EditorCanvasProps {
  value: string;
  onChange: (value: string) => void;
  minHeight?: string;
}

// ─── Component ───────────────────────────────────────────────────────────────

/**
 * EditorCanvas — CodeMirror-based MDX editing surface.
 *
 * Exposes `EditorCanvasHandle` via forwardRef so the parent toolbar can:
 *   - `insertText(before, after)` — insert/wrap text at cursor
 *   - `getView()` — access the raw CodeMirror EditorView
 */
const EditorCanvas = forwardRef<EditorCanvasHandle, EditorCanvasProps>(
  ({ value, onChange, minHeight = "100%" }, ref) => {
    const cmRef = useRef<ReactCodeMirrorRef>(null);
    const muiTheme = useTheme();
    const mode = muiTheme.palette.mode;

    // Memoize the extension set so CodeMirror only reconfigures when the theme
    // mode (or layout) actually changes — NOT on every keystroke. Rebuilding
    // these on each render is what made typing lag.
    const extensions = useMemo<Extension[]>(
      () => [
        markdown(),
        EditorView.lineWrapping,
        // Ink & Mist editor theme (synced to the app palette)
        inkMistEditorTheme(mode),
        // Layout overrides
        EditorView.theme({
          "&": { height: minHeight },
          ".cm-content": { minHeight: "calc(100vh - 200px)" },
        }),
      ],
      [mode, minHeight],
    );

    useImperativeHandle(
      ref,
      () => ({
        insertText(before: string, after = "") {
          const view = cmRef.current?.view;
          if (!view) return;

          const { from, to } = view.state.selection.main;
          const selectedText = view.state.doc.sliceString(from, to);
          const newText = before + selectedText + after;

          view.dispatch({
            changes: { from, to, insert: newText },
            // Place cursor after `before` (or at end if no selection)
            selection: {
              anchor: selectedText.length > 0 ? from + newText.length : from + before.length,
            },
          });
          view.focus();
        },

        getView() {
          return cmRef.current?.view ?? null;
        },
      }),
      [],
    );

    return (
      <Box
        sx={{
          height: "100%",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          // Style the CodeMirror editor to fill its container
          "& .cm-editor": {
            flex: 1,
            height: "100%",
            fontSize: "13.5px",
            fontFamily: '"JetBrains Mono", "Fira Code", "Cascadia Code", "Consolas", monospace',
            lineHeight: "1.7",
          },
          "& .cm-scroller": {
            overflowY: "auto",
          },
          "& .cm-focused": {
            outline: "none",
          },
        }}
      >
        <CodeMirror
          ref={cmRef}
          value={value}
          onChange={onChange}
          extensions={extensions}
          theme={mode === "dark" ? "dark" : "light"}
          basicSetup={BASIC_SETUP}
          style={{ height: "100%" }}
        />
      </Box>
    );
  },
);

EditorCanvas.displayName = "EditorCanvas";

// Memoized: the editor only re-renders when its own props (value/onChange/
// minHeight) change — not when unrelated parent state (drawer, viewMode,
// metadata) updates.
export default memo(EditorCanvas);
