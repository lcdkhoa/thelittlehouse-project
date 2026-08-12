import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRef } from "react";
import { cleanup } from "@testing-library/react";
import { fireEvent } from "@testing-library/dom";
import { renderWithProviders, screen, userEvent, waitFor } from "../../../../../test/render";
import ReadingAnnotator from "./ReadingAnnotator";
import { highlightName } from "./noteColors";
import type { LessonNoteDto } from "./useLessonNotes";

function noteFixture(overrides: Partial<LessonNoteDto> = {}): LessonNoteDto {
  return {
    id: "note-1",
    lessonId: "lesson-1",
    courseId: "course-1",
    body: "A note",
    anchor: { exact: "world", prefix: "Hello ", suffix: "" } as never,
    color: "yellow",
    timestampSec: null,
    createdAt: "2026-07-15T00:00:00.000Z",
    updatedAt: "2026-07-15T00:00:00.000Z",
    ...overrides,
  };
}

/** Selects "world" inside a `<p>Hello world</p>` container and fires pointerup. */
function selectWorld(container: HTMLDivElement) {
  const p = container.querySelector("p")!;
  const textNode = p.firstChild as Text;
  const range = document.createRange();
  range.setStart(textNode, 6);
  range.setEnd(textNode, 11);
  const sel = document.getSelection()!;
  sel.removeAllRanges();
  sel.addRange(range);
  fireEvent.pointerUp(container);
}

describe("ReadingAnnotator", () => {
  let containerRef: React.RefObject<HTMLDivElement | null>;
  let container: HTMLDivElement;

  beforeEach(() => {
    // jsdom's Range doesn't implement getBoundingClientRect — the component
    // uses it to anchor the floating toolbar to the selection.
    Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 10, 10);

    container = document.createElement("div");
    container.innerHTML = "<p>Hello world</p>";
    document.body.appendChild(container);
    containerRef = createRef<HTMLDivElement>();
    // @ts-expect-error test wiring: assign directly to the ref object.
    containerRef.current = container;
  });
  afterEach(() => {
    document.body.removeChild(container);
    document.getSelection()?.removeAllRanges();
  });

  it("renders without crashing and injects the highlight stylesheet", () => {
    renderWithProviders(
      <ReadingAnnotator
        containerRef={containerRef}
        notes={[]}
        onCreate={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    expect(document.querySelector("style")).not.toBeNull();
  });

  it("opens the selection toolbar over a fresh text selection and creates a highlight on swatch click", async () => {
    const onCreate = vi.fn().mockResolvedValue(null);
    renderWithProviders(
      <ReadingAnnotator
        containerRef={containerRef}
        notes={[]}
        onCreate={onCreate}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    selectWorld(container);

    const swatch = await screen.findByLabelText("Yellow");
    fireEvent.click(swatch);

    expect(onCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        color: "yellow",
        anchor: expect.objectContaining({ exact: "world" }),
      }),
    );
  });

  it("expands the note composer and creates a note with body text", async () => {
    const user = userEvent.setup();
    const onCreate = vi.fn().mockResolvedValue(null);
    renderWithProviders(
      <ReadingAnnotator
        containerRef={containerRef}
        notes={[]}
        onCreate={onCreate}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    selectWorld(container);

    const addNoteBtn = await screen.findByText("Add note");
    await user.click(addNoteBtn);
    const textbox = screen.getByPlaceholderText("Write your note…");
    await user.type(textbox, "My thought");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(onCreate).toHaveBeenCalledWith(
      expect.objectContaining({ color: "yellow", body: "My thought" }),
    );
  });

  it("dismisses the selection popover when the composer's Cancel is clicked", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <ReadingAnnotator
        containerRef={containerRef}
        notes={[]}
        onCreate={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    selectWorld(container);
    await user.click(await screen.findByText("Add note"));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByText("Save")).not.toBeInTheDocument());
  });

  it("closes an open popover on a captured scroll event", async () => {
    renderWithProviders(
      <ReadingAnnotator
        containerRef={containerRef}
        notes={[]}
        onCreate={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    selectWorld(container);
    await screen.findByText("Add note");
    fireEvent.scroll(document);
    await waitFor(() => expect(screen.queryByText("Add note")).not.toBeInTheDocument());
  });

  it("ignores a selection made outside the container", async () => {
    const outside = document.createElement("div");
    outside.textContent = "Outside text";
    document.body.appendChild(outside);
    const range = document.createRange();
    range.setStart(outside.firstChild!, 0);
    range.setEnd(outside.firstChild!, 3);
    const sel = document.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);

    renderWithProviders(
      <ReadingAnnotator
        containerRef={containerRef}
        notes={[]}
        onCreate={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    fireEvent.pointerUp(container);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText("Add note")).not.toBeInTheDocument();
    document.body.removeChild(outside);
  });

  it("ignores a plain click that leaves the selection collapsed", async () => {
    const p = container.querySelector("p")!;
    const textNode = p.firstChild as Text;
    const range = document.createRange();
    range.setStart(textNode, 6);
    range.setEnd(textNode, 6);
    const sel = document.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);

    renderWithProviders(
      <ReadingAnnotator
        containerRef={containerRef}
        notes={[]}
        onCreate={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    fireEvent.pointerUp(container);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText("Add note")).not.toBeInTheDocument();
  });

  it("ignores a pointerup with no active selection at all", async () => {
    document.getSelection()!.removeAllRanges();
    renderWithProviders(
      <ReadingAnnotator
        containerRef={containerRef}
        notes={[]}
        onCreate={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    fireEvent.pointerUp(container);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText("Add note")).not.toBeInTheDocument();
  });

  it("ignores a whitespace-only selection (nothing meaningful to quote)", async () => {
    container.innerHTML = "<p>Hello   world</p>";
    const textNode = container.querySelector("p")!.firstChild as Text;
    const range = document.createRange();
    range.setStart(textNode, 5);
    range.setEnd(textNode, 8);
    const sel = document.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);

    renderWithProviders(
      <ReadingAnnotator
        containerRef={containerRef}
        notes={[]}
        onCreate={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    fireEvent.pointerUp(container);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText("Add note")).not.toBeInTheDocument();
  });

  it("keeps the selection toolbar open when a click ends a drag selection", async () => {
    renderWithProviders(
      <ReadingAnnotator
        containerRef={containerRef}
        notes={[]}
        onCreate={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    selectWorld(container);
    await screen.findByText("Add note");
    // The selection is still live (non-collapsed) when the drag-ending click
    // fires — it must not be mistaken for a highlight-edit click.
    fireEvent.click(container);
    expect(screen.getByText("Add note")).toBeInTheDocument();
    expect(screen.queryByLabelText("Remove highlight")).not.toBeInTheDocument();
  });

  it("does nothing on a click when neither caret-position API is available", () => {
    renderWithProviders(
      <ReadingAnnotator
        containerRef={containerRef}
        notes={[]}
        onCreate={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    expect(() => fireEvent.click(container)).not.toThrow();
    expect(screen.queryByLabelText("Remove highlight")).not.toBeInTheDocument();
  });

  it("does nothing on a click when caretRangeFromPoint reports no position", () => {
    (document as unknown as Record<string, unknown>).caretRangeFromPoint = () => null;
    renderWithProviders(
      <ReadingAnnotator
        containerRef={containerRef}
        notes={[]}
        onCreate={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    expect(() => fireEvent.click(container)).not.toThrow();
    expect(screen.queryByLabelText("Remove highlight")).not.toBeInTheDocument();
    delete (document as unknown as Record<string, unknown>).caretRangeFromPoint;
  });

  it("drops a stale highlight action when the container ref detaches before the swatch click", async () => {
    const onCreate = vi.fn().mockResolvedValue(null);
    renderWithProviders(
      <ReadingAnnotator
        containerRef={containerRef}
        notes={[]}
        onCreate={onCreate}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    selectWorld(container);
    const swatch = await screen.findByLabelText("Yellow");
    // Simulate the reading pane detaching between opening the toolbar and
    // tapping a swatch.
    containerRef.current = null;
    fireEvent.click(swatch);
    expect(onCreate).not.toHaveBeenCalled();
  });

  it("drops a highlight action when the underlying content changed after selecting", async () => {
    const onCreate = vi.fn().mockResolvedValue(null);
    renderWithProviders(
      <ReadingAnnotator
        containerRef={containerRef}
        notes={[]}
        onCreate={onCreate}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    selectWorld(container);
    const swatch = await screen.findByLabelText("Yellow");
    // The lesson body re-rendered with different content; the cloned range
    // from the old selection is now detached from the container.
    container.innerHTML = "<p>Different content</p>";
    fireEvent.click(swatch);
    expect(onCreate).not.toHaveBeenCalled();
  });

  // Highlight painting + click-to-edit needs the CSS Custom Highlight API,
  // which jsdom doesn't implement — polyfill just enough of it here.
  describe("with the CSS Custom Highlight API available", () => {
    let originalCSS: unknown;
    let originalCaretRangeFromPoint: unknown;

    beforeEach(() => {
      originalCSS = (globalThis as Record<string, unknown>).CSS;
      (globalThis as Record<string, unknown>).CSS = { highlights: new Map() };
      (globalThis as unknown as { Highlight: unknown }).Highlight = class {
        ranges: Range[];
        constructor(...ranges: Range[]) {
          this.ranges = ranges;
        }
      };
      originalCaretRangeFromPoint = (document as unknown as Record<string, unknown>)
        .caretRangeFromPoint;
    });
    afterEach(() => {
      // Unmount (which runs the paint effect's cleanup, touching CSS.highlights)
      // before restoring the real CSS global — otherwise the global afterEach's
      // own `cleanup()` runs after this one restores CSS, so the effect cleanup
      // fires against a CSS object with no `.highlights` and throws.
      cleanup();
      (globalThis as Record<string, unknown>).CSS = originalCSS;
      (document as unknown as Record<string, unknown>).caretRangeFromPoint =
        originalCaretRangeFromPoint;
    });

    it("paints stored highlights without throwing and skips orphaned anchors", () => {
      const notes = [
        noteFixture({ id: "n1", anchor: { exact: "world" } as never }),
        noteFixture({ id: "n2", anchor: { exact: "nonexistent phrase" } as never }),
      ];
      expect(() =>
        renderWithProviders(
          <ReadingAnnotator
            containerRef={containerRef}
            notes={notes}
            onCreate={vi.fn()}
            onUpdate={vi.fn()}
            onDelete={vi.fn()}
          />,
        ),
      ).not.toThrow();
    });

    it("opens the edit popover when a painted highlight is clicked, and saves/deletes through it", async () => {
      const user = userEvent.setup();
      const p = container.querySelector("p")!;
      const textNode = p.firstChild as Text;
      // caretRangeFromPoint stands in for the browser's hit-test: report a
      // collapsed point inside the painted "world" range so the click resolves
      // to the stored highlight.
      (document as unknown as Record<string, unknown>).caretRangeFromPoint = () => {
        const r = document.createRange();
        r.setStart(textNode, 6);
        r.setEnd(textNode, 6);
        return r;
      };

      const onUpdate = vi.fn();
      const onDelete = vi.fn();
      const note = noteFixture({ id: "n1", anchor: { exact: "world" } as never });
      renderWithProviders(
        <ReadingAnnotator
          containerRef={containerRef}
          notes={[note]}
          onCreate={vi.fn()}
          onUpdate={onUpdate}
          onDelete={onDelete}
        />,
      );

      fireEvent.click(container);
      expect(await screen.findByLabelText("Remove highlight")).toBeInTheDocument();

      // Change color via a swatch in the edit popover.
      await user.click(screen.getByLabelText("Green"));
      expect(onUpdate).toHaveBeenCalledWith("n1", { color: "green" });

      // Delete.
      await user.click(screen.getByLabelText("Remove highlight"));
      expect(onDelete).toHaveBeenCalledWith("n1");
    });

    it("skips a note with no anchor when painting", () => {
      const CSSMock = (
        globalThis as unknown as { CSS: { highlights: Map<string, { ranges: Range[] }> } }
      ).CSS;
      const notes = [noteFixture({ id: "n1", anchor: null })];
      renderWithProviders(
        <ReadingAnnotator
          containerRef={containerRef}
          notes={notes}
          onCreate={vi.fn()}
          onUpdate={vi.fn()}
          onDelete={vi.fn()}
        />,
      );
      expect(CSSMock.highlights.get(highlightName("yellow"))?.ranges.length ?? 0).toBe(0);
    });

    it("buckets a note with no explicit color under yellow", () => {
      const CSSMock = (
        globalThis as unknown as { CSS: { highlights: Map<string, { ranges: Range[] }> } }
      ).CSS;
      const notes = [noteFixture({ id: "n1", anchor: { exact: "world" } as never, color: null })];
      renderWithProviders(
        <ReadingAnnotator
          containerRef={containerRef}
          notes={notes}
          onCreate={vi.fn()}
          onUpdate={vi.fn()}
          onDelete={vi.fn()}
        />,
      );
      expect(CSSMock.highlights.get(highlightName("yellow"))?.ranges.length).toBe(1);
      expect(CSSMock.highlights.get(highlightName("green"))?.ranges.length).toBe(0);
    });

    it("skips painting and listener setup when the container ref is not yet attached", () => {
      containerRef.current = null;
      expect(() =>
        renderWithProviders(
          <ReadingAnnotator
            containerRef={containerRef}
            notes={[noteFixture()]}
            onCreate={vi.fn()}
            onUpdate={vi.fn()}
            onDelete={vi.fn()}
          />,
        ),
      ).not.toThrow();
      // No listeners were attached (the ref never resolved) — interacting
      // with the detached DOM container does nothing.
      expect(() => fireEvent.pointerUp(container)).not.toThrow();
      expect(() => fireEvent.click(container)).not.toThrow();
      expect(screen.queryByText("Add note")).not.toBeInTheDocument();
    });

    it("closes without opening an editor when a click misses every stored highlight", () => {
      const p = container.querySelector("p")!;
      const textNode = p.firstChild as Text;
      (document as unknown as Record<string, unknown>).caretRangeFromPoint = () => {
        const r = document.createRange();
        r.setStart(textNode, 0);
        r.setEnd(textNode, 0);
        return r;
      };
      const note = noteFixture({ id: "n1", anchor: { exact: "world" } as never });
      renderWithProviders(
        <ReadingAnnotator
          containerRef={containerRef}
          notes={[note]}
          onCreate={vi.fn()}
          onUpdate={vi.fn()}
          onDelete={vi.fn()}
        />,
      );
      fireEvent.click(container);
      expect(screen.queryByLabelText("Remove highlight")).not.toBeInTheDocument();
    });

    it("resolves the click position via caretPositionFromPoint when available", async () => {
      const p = container.querySelector("p")!;
      const textNode = p.firstChild as Text;
      (document as unknown as Record<string, unknown>).caretPositionFromPoint = () => ({
        offsetNode: textNode,
        offset: 6,
      });
      const note = noteFixture({ id: "n1", anchor: { exact: "world" } as never });
      renderWithProviders(
        <ReadingAnnotator
          containerRef={containerRef}
          notes={[note]}
          onCreate={vi.fn()}
          onUpdate={vi.fn()}
          onDelete={vi.fn()}
        />,
      );
      fireEvent.click(container);
      expect(await screen.findByLabelText("Remove highlight")).toBeInTheDocument();
      delete (document as unknown as Record<string, unknown>).caretPositionFromPoint;
    });

    it("treats a null caretPositionFromPoint result as no caret position", () => {
      (document as unknown as Record<string, unknown>).caretPositionFromPoint = () => null;
      const note = noteFixture({ id: "n1", anchor: { exact: "world" } as never });
      renderWithProviders(
        <ReadingAnnotator
          containerRef={containerRef}
          notes={[note]}
          onCreate={vi.fn()}
          onUpdate={vi.fn()}
          onDelete={vi.fn()}
        />,
      );
      fireEvent.click(container);
      expect(screen.queryByLabelText("Remove highlight")).not.toBeInTheDocument();
      delete (document as unknown as Record<string, unknown>).caretPositionFromPoint;
    });

    it("treats a click at the exact end boundary as inside the highlight", () => {
      const p = container.querySelector("p")!;
      const textNode = p.firstChild as Text;
      (document as unknown as Record<string, unknown>).caretRangeFromPoint = () => {
        const r = document.createRange();
        r.setStart(textNode, 11);
        r.setEnd(textNode, 11);
        return r;
      };
      const originalComparePoint = Range.prototype.comparePoint;
      // comparePoint is exclusive of the end boundary in some engines;
      // rangeContains has an explicit inclusive fallback for exactly this.
      Range.prototype.comparePoint = function () {
        return 1;
      };
      try {
        const note = noteFixture({ id: "n1", anchor: { exact: "world" } as never });
        renderWithProviders(
          <ReadingAnnotator
            containerRef={containerRef}
            notes={[note]}
            onCreate={vi.fn()}
            onUpdate={vi.fn()}
            onDelete={vi.fn()}
          />,
        );
        fireEvent.click(container);
        expect(screen.getByLabelText("Remove highlight")).toBeInTheDocument();
      } finally {
        Range.prototype.comparePoint = originalComparePoint;
      }
    });

    it("treats a throwing comparePoint as a non-match instead of crashing", () => {
      const p = container.querySelector("p")!;
      const textNode = p.firstChild as Text;
      (document as unknown as Record<string, unknown>).caretRangeFromPoint = () => {
        const r = document.createRange();
        r.setStart(textNode, 6);
        r.setEnd(textNode, 6);
        return r;
      };
      const originalComparePoint = Range.prototype.comparePoint;
      Range.prototype.comparePoint = () => {
        throw new Error("boom");
      };
      try {
        const note = noteFixture({ id: "n1", anchor: { exact: "world" } as never });
        expect(() =>
          renderWithProviders(
            <ReadingAnnotator
              containerRef={containerRef}
              notes={[note]}
              onCreate={vi.fn()}
              onUpdate={vi.fn()}
              onDelete={vi.fn()}
            />,
          ),
        ).not.toThrow();
        expect(() => fireEvent.click(container)).not.toThrow();
        expect(screen.queryByLabelText("Remove highlight")).not.toBeInTheDocument();
      } finally {
        Range.prototype.comparePoint = originalComparePoint;
      }
    });

    it("closes an editor no longer backed by a note in the list", async () => {
      const p = container.querySelector("p")!;
      const textNode = p.firstChild as Text;
      (document as unknown as Record<string, unknown>).caretRangeFromPoint = () => {
        const r = document.createRange();
        r.setStart(textNode, 6);
        r.setEnd(textNode, 6);
        return r;
      };
      const note = noteFixture({ id: "n1", anchor: { exact: "world" } as never });
      const { rerender } = renderWithProviders(
        <ReadingAnnotator
          containerRef={containerRef}
          notes={[note]}
          onCreate={vi.fn()}
          onUpdate={vi.fn()}
          onDelete={vi.fn()}
        />,
      );
      fireEvent.click(container);
      expect(await screen.findByLabelText("Remove highlight")).toBeInTheDocument();

      // The note backing the open editor disappeared from the list (e.g. a
      // concurrent delete) — the editor must not keep rendering stale data.
      rerender(
        <ReadingAnnotator
          containerRef={containerRef}
          notes={[]}
          onCreate={vi.fn()}
          onUpdate={vi.fn()}
          onDelete={vi.fn()}
        />,
      );
      expect(screen.queryByLabelText("Remove highlight")).not.toBeInTheDocument();
    });

    it("edits and saves a highlight's note body, closing the popover", async () => {
      const p = container.querySelector("p")!;
      const textNode = p.firstChild as Text;
      (document as unknown as Record<string, unknown>).caretRangeFromPoint = () => {
        const r = document.createRange();
        r.setStart(textNode, 6);
        r.setEnd(textNode, 6);
        return r;
      };
      const onUpdate = vi.fn();
      const note = noteFixture({ id: "n1", anchor: { exact: "world" } as never, body: "A note" });
      renderWithProviders(
        <ReadingAnnotator
          containerRef={containerRef}
          notes={[note]}
          onCreate={vi.fn()}
          onUpdate={onUpdate}
          onDelete={vi.fn()}
        />,
      );
      fireEvent.click(container);
      expect(await screen.findByLabelText("Remove highlight")).toBeInTheDocument();

      const textbox = screen.getByDisplayValue("A note");
      fireEvent.change(textbox, { target: { value: "Updated note" } });
      fireEvent.click(screen.getByRole("button", { name: "Save" }));

      expect(onUpdate).toHaveBeenCalledWith("n1", { body: "Updated note" });
      await waitFor(() =>
        expect(screen.queryByLabelText("Remove highlight")).not.toBeInTheDocument(),
      );
    });
  });
});
