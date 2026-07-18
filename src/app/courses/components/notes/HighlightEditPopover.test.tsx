import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../../../test/render";
import HighlightEditPopover from "./HighlightEditPopover";
import type { VirtualAnchor } from "./SelectionPopover";
import type { LessonNoteDto } from "./useLessonNotes";

/**
 * Popover for an existing highlight (D-145): recolor, edit the attached note, or
 * delete. Behaviour forks on dirty vs pristine draft (Save gating) and on which
 * highlight is opened (draft re-seeds when the note id changes).
 */

const anchor: VirtualAnchor = {
  getBoundingClientRect: () =>
    ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 }) as DOMRect,
};

function noteFixture(over: Partial<LessonNoteDto> = {}): LessonNoteDto {
  return {
    id: "n1",
    body: "existing note",
    color: "yellow",
    ...over,
  } as unknown as LessonNoteDto;
}

function setup(over: Partial<LessonNoteDto> = {}) {
  const onSave = vi.fn();
  const onDelete = vi.fn();
  const onDismiss = vi.fn();
  const utils = renderWithProviders(
    <HighlightEditPopover
      note={noteFixture(over)}
      anchor={anchor}
      onSave={onSave}
      onDelete={onDelete}
      onDismiss={onDismiss}
    />,
    { locale: "en" },
  );
  return { onSave, onDelete, onDismiss, ...utils };
}

describe("HighlightEditPopover", () => {
  it("renders nothing without a note", () => {
    const { container } = renderWithProviders(
      <HighlightEditPopover
        note={null}
        anchor={anchor}
        onSave={vi.fn()}
        onDelete={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing without an anchor", () => {
    const { container } = renderWithProviders(
      <HighlightEditPopover
        note={noteFixture()}
        anchor={null}
        onSave={vi.fn()}
        onDelete={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the note body in the editor", () => {
    setup();
    expect(screen.getByRole("textbox")).toHaveValue("existing note");
  });

  it("recolors the highlight immediately when a swatch is clicked", async () => {
    const user = userEvent.setup();
    const { onSave } = setup();
    await user.click(screen.getByRole("button", { name: "Blue" }));
    expect(onSave).toHaveBeenCalledWith("n1", { color: "blue" });
  });

  it("deletes the highlight via the trash action", async () => {
    const user = userEvent.setup();
    const { onDelete } = setup();
    await user.click(screen.getByRole("button", { name: "Remove highlight" }));
    expect(onDelete).toHaveBeenCalledWith("n1");
  });

  it("keeps Save disabled until the body actually changes", async () => {
    const user = userEvent.setup();
    const { onSave } = setup();
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();

    await user.type(screen.getByRole("textbox"), " more");
    expect(save).toBeEnabled();
    await user.click(save);
    expect(onSave).toHaveBeenCalledWith("n1", { body: "existing note more" });
  });

  it("treats a whitespace-only edit that trims back to the original as pristine", async () => {
    const user = userEvent.setup();
    setup();
    await user.type(screen.getByRole("textbox"), "   ");
    // body.trim() === note.body → not dirty.
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("dismisses on Close without saving", async () => {
    const user = userEvent.setup();
    const { onDismiss, onSave } = setup();
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onDismiss).toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("re-seeds the draft when a different highlight is opened", async () => {
    const { rerender } = setup({ id: "n1", body: "first" });
    expect(screen.getByRole("textbox")).toHaveValue("first");
    rerender(
      <HighlightEditPopover
        note={noteFixture({ id: "n2", body: "second" })}
        anchor={anchor}
        onSave={vi.fn()}
        onDelete={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    expect(screen.getByRole("textbox")).toHaveValue("second");
  });
});
