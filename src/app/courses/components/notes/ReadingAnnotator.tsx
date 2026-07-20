"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { NoteColorKey } from "@/lib/validation";
import { describeRange, resolveAnchor } from "./anchoring";
import HighlightEditPopover from "./HighlightEditPopover";
import {
  HIGHLIGHT_CSS,
  highlightName,
  NOTE_COLOR_KEYS,
  supportsCustomHighlights,
} from "./noteColors";
import SelectionPopover, { type VirtualAnchor } from "./SelectionPopover";
import type { CreateNoteInput, LessonNoteDto } from "./useLessonNotes";

/** Freeze a DOMRect so the Popper anchor survives selection changes. */
function virtualAnchorFromRect(rect: DOMRect): VirtualAnchor {
  const frozen = DOMRect.fromRect(rect);
  return { getBoundingClientRect: () => frozen };
}

/**
 * Text highlighting over the rendered reading body (D-145). Renderless: paints
 * stored highlights with the CSS Custom Highlight API (no DOM mutation under
 * React's server-rendered tree), shows a swatch toolbar over new selections,
 * and opens an edit popover when a painted range is clicked (hit-tested via
 * caretPositionFromPoint — ::highlight pseudo-elements receive no events).
 * On browsers without the API, painting is skipped but notes still save and
 * appear in the notes panels.
 */
export default function ReadingAnnotator({
  containerRef,
  notes,
  onCreate,
  onUpdate,
  onDelete,
}: {
  containerRef: React.RefObject<HTMLDivElement | null>;
  notes: LessonNoteDto[];
  onCreate: (input: CreateNoteInput) => Promise<LessonNoteDto | null>;
  onUpdate: (id: string, patch: { body?: string; color?: NoteColorKey }) => void;
  onDelete: (id: string) => void;
}) {
  // Live ranges of successfully re-anchored highlights, for click hit-testing.
  const rangesRef = useRef<Map<string, Range>>(new Map());

  const [selection, setSelection] = useState<{
    anchor: VirtualAnchor;
    range: Range;
  } | null>(null);
  const [editing, setEditing] = useState<{ noteId: string; anchor: VirtualAnchor } | null>(null);

  // ── Paint stored highlights ─────────────────────────────────────────────────
  useEffect(() => {
    if (!supportsCustomHighlights()) return;
    const container = containerRef.current;
    if (!container) return;

    const ranges = new Map<string, Range>();
    const byColor = new Map<NoteColorKey, Range[]>(NOTE_COLOR_KEYS.map((k) => [k, []]));
    for (const note of notes) {
      if (!note.anchor) continue;
      const range = resolveAnchor(container, note.anchor);
      if (!range) continue; // orphaned — content changed; listed, never painted
      ranges.set(note.id, range);
      byColor.get(note.color ?? "yellow")?.push(range);
    }
    rangesRef.current = ranges;
    for (const key of NOTE_COLOR_KEYS) {
      /* v8 ignore next -- byColor is pre-seeded with every NOTE_COLOR_KEYS entry (line 60) and we iterate the same keys, so .get(key) is never undefined; the ?? [] fallback is unreachable */
      CSS.highlights.set(highlightName(key), new Highlight(...(byColor.get(key) ?? [])));
    }
    return () => {
      rangesRef.current = new Map();
      for (const key of NOTE_COLOR_KEYS) CSS.highlights.delete(highlightName(key));
    };
  }, [notes, containerRef]);

  // ── New-selection toolbar ───────────────────────────────────────────────────
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const onPointerUp = () => {
      // Defer so the browser finalizes the selection first.
      setTimeout(() => {
        const sel = document.getSelection();
        if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
        const range = sel.getRangeAt(0);
        if (!container.contains(range.commonAncestorContainer) || !describeRange(container, range))
          return;
        setEditing(null);
        setSelection({
          anchor: virtualAnchorFromRect(range.getBoundingClientRect()),
          range: range.cloneRange(),
        });
      }, 0);
    };
    container.addEventListener("pointerup", onPointerUp);
    return () => container.removeEventListener("pointerup", onPointerUp);
  }, [containerRef]);

  // ── Click on a painted highlight → edit popover ─────────────────────────────
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const onClick = (e: MouseEvent) => {
      // A drag-selection also ends in a click; keep the selection toolbar.
      const sel = document.getSelection();
      if (sel && !sel.isCollapsed) return;
      const pos = caretFromPoint(e.clientX, e.clientY);
      if (!pos) return;
      for (const [noteId, range] of rangesRef.current) {
        if (rangeContains(range, pos.node, pos.offset)) {
          setSelection(null);
          setEditing({
            noteId,
            anchor: virtualAnchorFromRect(new DOMRect(e.clientX, e.clientY, 1, 1)),
          });
          return;
        }
      }
      setEditing(null);
    };
    container.addEventListener("click", onClick);
    return () => container.removeEventListener("click", onClick);
  }, [containerRef]);

  // Popovers anchor to fixed viewport rects — close them when the lesson
  // scrolls out from under them (scroll doesn't bubble; capture it).
  useEffect(() => {
    if (!selection && !editing) return;
    const onScroll = () => {
      setSelection(null);
      setEditing(null);
    };
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => document.removeEventListener("scroll", onScroll, { capture: true });
  }, [selection, editing]);

  const dismiss = useCallback(() => {
    setSelection(null);
    setEditing(null);
    document.getSelection()?.removeAllRanges();
  }, []);

  const createFromSelection = useCallback(
    (color: NoteColorKey, body?: string) => {
      const container = containerRef.current;
      if (!container || !selection) return;
      const anchor = describeRange(container, selection.range);
      dismiss();
      if (!anchor) return;
      void onCreate({ anchor, color, body });
    },
    [containerRef, selection, onCreate, dismiss],
  );

  const editingNote = editing ? (notes.find((n) => n.id === editing.noteId) ?? null) : null;

  return (
    <>
      {/* ::highlight() can only be styled via a real stylesheet. */}
      <style dangerouslySetInnerHTML={{ __html: HIGHLIGHT_CSS }} />
      <SelectionPopover
        anchor={selection?.anchor ?? null}
        onHighlight={(color) => createFromSelection(color)}
        onNote={(color, body) => createFromSelection(color, body)}
        onDismiss={dismiss}
      />
      <HighlightEditPopover
        note={editingNote}
        anchor={editing?.anchor ?? null}
        onSave={(id, patch) => {
          onUpdate(id, patch);
          if (patch.body !== undefined) dismiss();
        }}
        onDelete={(id) => {
          onDelete(id);
          dismiss();
        }}
        onDismiss={dismiss}
      />
    </>
  );
}

/** Cross-browser caret-position-from-point (Safari ships the WebKit range form). */
function caretFromPoint(x: number, y: number): { node: Node; offset: number } | null {
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  if (doc.caretPositionFromPoint) {
    const p = doc.caretPositionFromPoint(x, y);
    return p ? { node: p.offsetNode, offset: p.offset } : null;
  }
  if (doc.caretRangeFromPoint) {
    const r = doc.caretRangeFromPoint(x, y);
    return r ? { node: r.startContainer, offset: r.startOffset } : null;
  }
  return null;
}

function rangeContains(range: Range, node: Node, offset: number): boolean {
  try {
    return (
      range.comparePoint(node, offset) === 0 ||
      // comparePoint is exclusive of the end boundary; treat it as inclusive.
      (range.endContainer === node && range.endOffset === offset)
    );
  } catch {
    return false;
  }
}
