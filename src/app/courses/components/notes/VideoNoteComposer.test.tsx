import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders, userEvent } from "../../../../../test/render";
import VideoNoteComposer, { formatTimestamp } from "./VideoNoteComposer";
import type { PlayerControls } from "../VideoLessonPlayer";
import type { CreateNoteInput, LessonNoteDto } from "./useLessonNotes";

/** A playback surface whose clock the test drives. */
function makeControls(time = 0): PlayerControls & { pause: ReturnType<typeof vi.fn> } {
  return {
    getTime: vi.fn(() => time),
    getDuration: vi.fn(() => 600),
    pause: vi.fn(),
    play: vi.fn(),
    seekTo: vi.fn(),
  };
}

function note(over: Partial<LessonNoteDto> = {}): LessonNoteDto {
  return {
    id: "n1",
    lessonId: "l1",
    courseId: "c1",
    body: "Ghi chú",
    timestampSec: 65,
    color: null,
    anchor: null,
    createdAt: "2026-07-17T00:00:00.000Z",
    updatedAt: "2026-07-17T00:00:00.000Z",
    ...over,
  };
}

function renderComposer(over: Partial<React.ComponentProps<typeof VideoNoteComposer>> = {}) {
  const onCreate = vi.fn(async (input: CreateNoteInput) => note({ id: "new", ...input }));
  const onUpdate = vi.fn();
  const onDelete = vi.fn();
  const controls = makeControls(65);
  const view = renderWithProviders(
    <VideoNoteComposer
      controls={controls}
      notes={[]}
      onCreate={onCreate}
      onUpdate={onUpdate}
      onDelete={onDelete}
      {...over}
    />,
  );
  return { onCreate, onUpdate, onDelete, controls, ...view };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("formatTimestamp", () => {
  it.each([
    [0, "0:00"],
    [5, "0:05"],
    [65, "1:05"],
    [599, "9:59"],
    [600, "10:00"],
    // Past an hour the minutes zero-pad and an hours part appears.
    [3670, "1:01:10"],
    [3600, "1:00:00"],
    [7325, "2:02:05"],
  ])("formats %ss as %s", (sec, expected) => {
    expect(formatTimestamp(sec)).toBe(expected);
  });

  it("floors fractional seconds rather than rounding up", () => {
    expect(formatTimestamp(65.9)).toBe("1:05");
  });
});

describe("VideoNoteComposer — starting a draft", () => {
  it("disables the save-note button until the player hands over controls", () => {
    renderComposer({ controls: null });

    expect(screen.getByRole("button", { name: /Save a note/ })).toBeDisabled();
  });

  it("pauses playback and stamps the draft with the current time", async () => {
    const user = userEvent.setup();
    const { controls } = renderComposer();

    await user.click(screen.getByRole("button", { name: /Save a note/ }));

    expect(controls.pause).toHaveBeenCalled();
    expect(screen.getByText("1:05")).toBeInTheDocument();
    expect(screen.getByText("Note at this point in the video")).toBeInTheDocument();
  });

  it("floors a fractional playback time into the draft stamp", async () => {
    const user = userEvent.setup();
    const controls = makeControls(65.7);
    const { onCreate } = renderComposer({ controls });

    await user.click(screen.getByRole("button", { name: /Save a note/ }));
    await user.type(screen.getByPlaceholderText("Write your note…"), "x");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(onCreate).toHaveBeenCalledWith({ body: "x", timestampSec: 65 });
  });

  it("abandons the draft on Cancel and returns to the trigger button", async () => {
    const user = userEvent.setup();
    renderComposer();
    await user.click(screen.getByRole("button", { name: /Save a note/ }));

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.getByRole("button", { name: /Save a note/ })).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Write your note…")).not.toBeInTheDocument();
  });
});

describe("VideoNoteComposer — saving a draft", () => {
  it("keeps Save disabled for an empty or whitespace-only body", async () => {
    const user = userEvent.setup();
    renderComposer();
    await user.click(screen.getByRole("button", { name: /Save a note/ }));

    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();

    await user.type(screen.getByPlaceholderText("Write your note…"), "   ");

    expect(save).toBeDisabled();
  });

  it("trims the body and closes the draft once the note is created", async () => {
    const user = userEvent.setup();
    const { onCreate } = renderComposer();
    await user.click(screen.getByRole("button", { name: /Save a note/ }));
    await user.type(screen.getByPlaceholderText("Write your note…"), "  Điểm quan trọng  ");

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(onCreate).toHaveBeenCalledWith({ body: "Điểm quan trọng", timestampSec: 65 });
    expect(screen.getByRole("button", { name: /Save a note/ })).toBeInTheDocument();
  });

  it("keeps the draft open (so the text isn't lost) when creation fails", async () => {
    const user = userEvent.setup();
    const onCreate = vi.fn(async () => null);
    renderComposer({ onCreate });
    await user.click(screen.getByRole("button", { name: /Save a note/ }));
    await user.type(screen.getByPlaceholderText("Write your note…"), "Ghi chú");

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(onCreate).toHaveBeenCalled();
    expect(screen.getByPlaceholderText("Write your note…")).toHaveValue("Ghi chú");
  });
});

describe("VideoNoteComposer — the saved note list", () => {
  it("shows nothing but the trigger when there are no video notes", () => {
    renderComposer({ notes: [] });

    expect(screen.queryByLabelText("Edit")).not.toBeInTheDocument();
  });

  it("ignores lesson notes that carry no timestamp", () => {
    renderComposer({ notes: [note({ id: "plain", timestampSec: null, body: "Không có mốc" })] });

    expect(screen.queryByText("Không có mốc")).not.toBeInTheDocument();
  });

  it("orders notes by their timestamp, not by creation order", () => {
    renderComposer({
      notes: [
        note({ id: "b", timestampSec: 130, body: "Sau" }),
        note({ id: "a", timestampSec: 20, body: "Trước" }),
      ],
    });

    const stamps = screen.getAllByText(/^\d+:\d{2}$/).map((el) => el.textContent);
    expect(stamps).toEqual(["0:20", "2:10"]);
  });

  it("seeks playback to a note's moment when its timestamp chip is clicked", async () => {
    const user = userEvent.setup();
    const { controls } = renderComposer({ notes: [note({ timestampSec: 130 })] });

    await user.click(screen.getByText("2:10"));

    expect(controls.seekTo).toHaveBeenCalledWith(130);
  });

  it("deletes a note through its delete button", async () => {
    const user = userEvent.setup();
    const { onDelete } = renderComposer({ notes: [note({ id: "n9" })] });

    await user.click(screen.getByLabelText("Delete"));

    expect(onDelete).toHaveBeenCalledWith("n9");
  });
});

describe("VideoNoteComposer — editing a saved note", () => {
  it("opens the editor seeded with the note's current body", async () => {
    const user = userEvent.setup();
    renderComposer({ notes: [note({ body: "Bản gốc" })] });

    await user.click(screen.getByLabelText("Edit"));

    expect(screen.getByRole("textbox")).toHaveValue("Bản gốc");
    // The edit/delete controls give way to the inline editor.
    expect(screen.queryByLabelText("Edit")).not.toBeInTheDocument();
  });

  it("saves a trimmed edit and closes the editor", async () => {
    const user = userEvent.setup();
    const { onUpdate } = renderComposer({ notes: [note({ id: "n5", body: "Cũ" })] });
    await user.click(screen.getByLabelText("Edit"));

    const box = screen.getByRole("textbox");
    await user.clear(box);
    await user.type(box, "  Mới  ");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(onUpdate).toHaveBeenCalledWith("n5", { body: "Mới" });
    expect(screen.getByLabelText("Edit")).toBeInTheDocument();
  });

  it("blocks saving an edit that empties the note", async () => {
    const user = userEvent.setup();
    const { onUpdate } = renderComposer({ notes: [note({ body: "Cũ" })] });
    await user.click(screen.getByLabelText("Edit"));

    await user.clear(screen.getByRole("textbox"));

    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it("discards an edit on Cancel without calling onUpdate", async () => {
    const user = userEvent.setup();
    const { onUpdate } = renderComposer({ notes: [note({ body: "Bản gốc" })] });
    await user.click(screen.getByLabelText("Edit"));
    await user.type(screen.getByRole("textbox"), " thêm");

    await user.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onUpdate).not.toHaveBeenCalled();
    expect(screen.getByText("Bản gốc")).toBeInTheDocument();
  });

  it("edits only the note whose pencil was clicked", async () => {
    const user = userEvent.setup();
    renderComposer({
      notes: [
        note({ id: "a", timestampSec: 20, body: "Note A" }),
        note({ id: "b", timestampSec: 40, body: "Note B" }),
      ],
    });

    await user.click(screen.getAllByLabelText("Edit")[1]);

    expect(screen.getByRole("textbox")).toHaveValue("Note B");
    expect(screen.getByText("Note A")).toBeInTheDocument();
  });
});
