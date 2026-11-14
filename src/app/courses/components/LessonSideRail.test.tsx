import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { usePathname } from "next/navigation";
import { renderWithProviders } from "../../../../test/render";
import LessonSideRail from "./LessonSideRail";
import type { LessonNoteDto } from "./notes/useLessonNotes";

beforeEach(() => {
  vi.mocked(usePathname).mockReturnValue("/courses/demo/learn");
});

function note(partial: Partial<LessonNoteDto>): LessonNoteDto {
  return {
    id: "n1",
    lessonId: "l1",
    courseId: "c1",
    body: "A note",
    anchor: null,
    color: null,
    timestampSec: null,
    createdAt: "2026-07-21T00:00:00Z",
    updatedAt: "2026-07-21T00:00:00Z",
    ...partial,
  };
}

function setup(over: Partial<Parameters<typeof LessonSideRail>[0]> = {}) {
  const props = {
    notes: [],
    onUpdate: vi.fn(),
    onDelete: vi.fn(),
    controls: null,
    ...over,
  };
  renderWithProviders(<LessonSideRail {...props} />);
  return props;
}

/** The rail is closed by default (D-224); open it via its Notes strip icon. */
async function openNotes(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Notes" }));
}

describe("LessonSideRail", () => {
  it("is closed by default — the panel content is hidden until a strip icon is clicked", () => {
    setup({ notes: [note({ body: "Remember Bayes' theorem" })] });
    // The panel (note body + View all link) is not rendered while collapsed.
    expect(screen.queryByText("Remember Bayes' theorem")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /View all notes/ })).not.toBeInTheDocument();
    // The icon strip is still present so it can be reopened.
    expect(screen.getByRole("button", { name: "Notes" })).toBeInTheDocument();
  });

  it("opens the panel when the Notes strip icon is clicked", async () => {
    const user = userEvent.setup();
    setup({ notes: [note({ body: "Remember Bayes' theorem" })] });
    await openNotes(user);
    expect(screen.getByText("Remember Bayes' theorem")).toBeInTheDocument();
  });

  it("shows the empty state when there are no notes", async () => {
    const user = userEvent.setup();
    setup();
    await openNotes(user);
    expect(
      screen.getByText("Tap “Save note” to add — your notes appear here."),
    ).toBeInTheDocument();
  });

  it("lists existing notes", async () => {
    const user = userEvent.setup();
    setup({ notes: [note({ body: "Remember Bayes' theorem" })] });
    await openNotes(user);
    expect(screen.getByText("Remember Bayes' theorem")).toBeInTheDocument();
  });

  it("links through to the full notes view for this course", async () => {
    const user = userEvent.setup();
    setup();
    await openNotes(user);
    expect(screen.getByRole("link", { name: /View all notes/ })).toHaveAttribute(
      "href",
      "/courses/demo/learn?view=notes",
    );
  });

  it("seeks in-player when a timestamped note's chip is clicked", async () => {
    const user = userEvent.setup();
    const controls = { pause: vi.fn(), getTime: () => 0, seekTo: vi.fn(), play: vi.fn() };
    setup({ notes: [note({ timestampSec: 90, body: "midpoint" })], controls: controls as never });
    await openNotes(user);

    await user.click(screen.getByText("1:30"));
    expect(controls.seekTo).toHaveBeenCalledWith(90);
  });

  it("does not open Transcript/Files (not ready yet)", async () => {
    const user = userEvent.setup();
    setup({ notes: [note({ body: "Remember Bayes' theorem" })] });
    await openNotes(user);
    // The tab buttons exist but are disabled placeholders.
    expect(screen.getByRole("button", { name: "Transcript" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Files" })).toBeDisabled();
    // Notes panel stays put — disabled buttons don't fire a click at all.
    await user.click(screen.getByRole("button", { name: "Transcript" }));
    expect(screen.getByText("Remember Bayes' theorem")).toBeInTheDocument();
  });

  it("disables the Files tab when there are no files at all", () => {
    setup({ lessonFiles: [], courseFiles: [] });
    expect(screen.getByRole("button", { name: "Files" })).toBeDisabled();
  });

  it("enables the Files tab when the course has files even if this lesson does not", () => {
    setup({
      lessonFiles: [],
      courseFiles: [
        { id: "a1", name: "Rules", fileName: "rules.pdf", mime: "application/pdf", sizeBytes: 10 },
      ],
    });
    expect(screen.getByRole("button", { name: "Files" })).not.toBeDisabled();
  });

  it("collapses the panel down to just the icon strip on close (X), and reopens it from the strip", async () => {
    const user = userEvent.setup();
    setup({ notes: [note({ body: "Remember Bayes' theorem" })] });
    await openNotes(user);
    expect(screen.getByText("Remember Bayes' theorem")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Close" }));
    // The slide-out transition unmounts the panel once it finishes.
    await waitFor(() =>
      expect(screen.queryByText("Remember Bayes' theorem")).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole("link", { name: /View all notes/ })).not.toBeInTheDocument();
    // The strip's own tab buttons still exist and can reopen the panel.
    const notesTabButton = screen.getByRole("button", { name: "Notes" });
    expect(notesTabButton).toBeInTheDocument();

    await user.click(notesTabButton);
    expect(screen.getByText("Remember Bayes' theorem")).toBeInTheDocument();
  });

  it("toggles the panel closed when the already-open tab's strip icon is clicked again", async () => {
    const user = userEvent.setup();
    setup({ notes: [note({ body: "Remember Bayes' theorem" })] });
    const notesTabButton = screen.getByRole("button", { name: "Notes" });

    // Open, then click the same icon again to collapse.
    await user.click(notesTabButton);
    expect(screen.getByText("Remember Bayes' theorem")).toBeInTheDocument();
    await user.click(notesTabButton);
    await waitFor(() =>
      expect(screen.queryByText("Remember Bayes' theorem")).not.toBeInTheDocument(),
    );
    // ...and once more to reopen.
    await user.click(notesTabButton);
    expect(screen.getByText("Remember Bayes' theorem")).toBeInTheDocument();
  });
});

describe("LessonSideRail — khách xem qua share-link (D-443 #6/#7/#10)", () => {
  const FILE = {
    id: "a1",
    name: "Đề cương",
    fileName: "de-cuong.pdf",
    mime: "application/pdf",
    sizeBytes: 1024,
  };

  it("mở mọi tab Ghi chú/Gợi ý/Phụ đề/Tệp khi isGuest (D-443)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            available: true,
            hints: [{ questionId: "q1", sample: "Mẫu", explanation: null }],
          },
        }),
      })),
    );
    setup({
      isGuest: true,
      courseFiles: [FILE],
      hintsLessonId: "l1",
      transcript: "một đoạn phụ đề",
    });
    expect(screen.getByRole("button", { name: "Files" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Notes" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Transcript" })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Hints" })).toBeInTheDocument());
  });

  it("mở tab Tệp cho khách có shareToken thì có link tải sống mang ?share=", async () => {
    const user = userEvent.setup();
    setup({
      isGuest: true,
      shareToken: "tok-abc",
      courseFiles: [FILE],
    });
    await user.click(screen.getByRole("button", { name: "Files" }));
    expect(screen.getByText("Đề cương")).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute(
      "href",
      "/api/attachments/a1/download?share=tok-abc",
    );
  });
});
