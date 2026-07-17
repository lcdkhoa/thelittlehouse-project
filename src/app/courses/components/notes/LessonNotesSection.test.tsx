import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders, userEvent } from "../../../../../test/render";
import LessonNotesSection from "./LessonNotesSection";
import type { CreateNoteInput, LessonNoteDto } from "./useLessonNotes";

function note(over: Partial<LessonNoteDto> = {}): LessonNoteDto {
  return {
    id: "n1",
    lessonId: "l1",
    courseId: "c1",
    body: "Ghi chú tự do",
    timestampSec: null,
    color: null,
    anchor: null,
    createdAt: "2026-07-17T00:00:00.000Z",
    updatedAt: "2026-07-17T00:00:00.000Z",
    ...over,
  };
}

function renderSection(over: Partial<React.ComponentProps<typeof LessonNotesSection>> = {}) {
  const onCreate = vi.fn(async (input: CreateNoteInput) => note({ id: "new", ...input }));
  const onUpdate = vi.fn();
  const onDelete = vi.fn();
  const view = renderWithProviders(
    <LessonNotesSection
      notes={[]}
      onCreate={onCreate}
      onUpdate={onUpdate}
      onDelete={onDelete}
      {...over}
    />,
  );
  return { onCreate, onUpdate, onDelete, ...view };
}

const addBtn = () => screen.getByRole("button", { name: /Add a note for this lesson/ });
const composer = () => screen.getByPlaceholderText("Write your note…");

beforeEach(() => {
  vi.clearAllMocks();
});

describe("LessonNotesSection — the empty state", () => {
  it("collapses to a single add affordance when there are no free notes", () => {
    renderSection();

    expect(addBtn()).toBeInTheDocument();
    expect(screen.queryByText("Lesson notes")).not.toBeInTheDocument();
  });

  it("opens the composer from the collapsed state", async () => {
    const user = userEvent.setup();
    renderSection();

    await user.click(addBtn());

    expect(composer()).toBeInTheDocument();
    expect(screen.getByText("Lesson notes")).toBeInTheDocument();
  });

  it("collapses again when the composer is cancelled with nothing saved", async () => {
    const user = userEvent.setup();
    renderSection();
    await user.click(addBtn());

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.queryByPlaceholderText("Write your note…")).not.toBeInTheDocument();
    expect(screen.queryByText("Lesson notes")).not.toBeInTheDocument();
  });
});

/**
 * This section owns ONLY free-standing notes. Highlight notes (which carry an
 * anchor) and video notes (which carry a timestamp) belong to other surfaces —
 * showing them here would duplicate them across the page.
 */
describe("LessonNotesSection — which notes it owns", () => {
  it("ignores a highlight note", () => {
    renderSection({
      notes: [note({ id: "h", body: "Từ highlight", anchor: { from: 1, to: 2 } as never })],
    });

    expect(screen.queryByText("Từ highlight")).not.toBeInTheDocument();
    expect(addBtn()).toBeInTheDocument();
  });

  it("ignores a timestamped video note", () => {
    renderSection({ notes: [note({ id: "v", body: "Từ video", timestampSec: 65 })] });

    expect(screen.queryByText("Từ video")).not.toBeInTheDocument();
  });

  it("lists free-standing notes alongside the add button", () => {
    renderSection({ notes: [note({ body: "Ghi chú A" }), note({ id: "n2", body: "Ghi chú B" })] });

    expect(screen.getByText("Ghi chú A")).toBeInTheDocument();
    expect(screen.getByText("Ghi chú B")).toBeInTheDocument();
    expect(addBtn()).toBeInTheDocument();
  });
});

describe("LessonNotesSection — creating a note", () => {
  it("keeps Save disabled for a whitespace-only body", async () => {
    const user = userEvent.setup();
    renderSection();
    await user.click(addBtn());

    await user.type(composer(), "   ");

    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("creates a trimmed note and closes the composer", async () => {
    const user = userEvent.setup();
    const { onCreate } = renderSection();
    await user.click(addBtn());
    await user.type(composer(), "  Cần ôn lại  ");

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(onCreate).toHaveBeenCalledWith({ body: "Cần ôn lại" });
    expect(screen.queryByPlaceholderText("Write your note…")).not.toBeInTheDocument();
  });

  it("keeps the draft when creation fails so the text isn't lost", async () => {
    const user = userEvent.setup();
    const onCreate = vi.fn(async () => null);
    renderSection({ onCreate });
    await user.click(addBtn());
    await user.type(composer(), "Ghi chú");

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(composer()).toHaveValue("Ghi chú");
  });

  it("discards the draft text on cancel", async () => {
    const user = userEvent.setup();
    renderSection({ notes: [note()] });
    await user.click(addBtn());
    await user.type(composer(), "Bỏ đi");

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(addBtn());

    expect(composer()).toHaveValue("");
  });
});

describe("LessonNotesSection — editing and deleting", () => {
  it("opens the editor seeded with the note body", async () => {
    const user = userEvent.setup();
    renderSection({ notes: [note({ body: "Bản gốc" })] });

    await user.click(screen.getByLabelText("Edit"));

    expect(screen.getByRole("textbox")).toHaveValue("Bản gốc");
  });

  it("saves a trimmed edit and closes the editor", async () => {
    const user = userEvent.setup();
    const { onUpdate } = renderSection({ notes: [note({ id: "n7", body: "Cũ" })] });
    await user.click(screen.getByLabelText("Edit"));

    const box = screen.getByRole("textbox");
    await user.clear(box);
    await user.type(box, "  Mới  ");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(onUpdate).toHaveBeenCalledWith("n7", { body: "Mới" });
    // The list is prop-driven: the new body only appears once the parent refetches,
    // so all this component owes is closing the editor.
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("blocks saving an edit that empties the note", async () => {
    const user = userEvent.setup();
    const { onUpdate } = renderSection({ notes: [note({ body: "Cũ" })] });
    await user.click(screen.getByLabelText("Edit"));

    await user.clear(screen.getByRole("textbox"));

    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it("discards an edit on cancel", async () => {
    const user = userEvent.setup();
    const { onUpdate } = renderSection({ notes: [note({ body: "Bản gốc" })] });
    await user.click(screen.getByLabelText("Edit"));
    await user.type(screen.getByRole("textbox"), " thêm");

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onUpdate).not.toHaveBeenCalled();
    expect(screen.getByText("Bản gốc")).toBeInTheDocument();
  });

  it("edits only the note whose pencil was clicked", async () => {
    const user = userEvent.setup();
    renderSection({
      notes: [note({ id: "a", body: "Note A" }), note({ id: "b", body: "Note B" })],
    });

    await user.click(screen.getAllByLabelText("Edit")[1]);

    expect(screen.getByRole("textbox")).toHaveValue("Note B");
    expect(screen.getByText("Note A")).toBeInTheDocument();
  });

  it("deletes a note by id", async () => {
    const user = userEvent.setup();
    const { onDelete } = renderSection({ notes: [note({ id: "n9" })] });

    await user.click(screen.getByLabelText("Delete"));

    expect(onDelete).toHaveBeenCalledWith("n9");
  });
});
