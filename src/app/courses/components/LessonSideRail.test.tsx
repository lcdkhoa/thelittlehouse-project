import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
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

describe("LessonSideRail", () => {
  it("shows the empty state when there are no notes", () => {
    setup();
    expect(
      screen.getByText("Tap “Save note” to add — your notes appear here."),
    ).toBeInTheDocument();
  });

  it("lists existing notes", () => {
    setup({ notes: [note({ body: "Remember Bayes' theorem" })] });
    expect(screen.getByText("Remember Bayes' theorem")).toBeInTheDocument();
  });

  it("links through to the full notes view for this course", () => {
    setup();
    expect(screen.getByRole("link", { name: /View all notes/ })).toHaveAttribute(
      "href",
      "/courses/demo/learn?view=notes",
    );
  });

  it("seeks in-player when a timestamped note's chip is clicked", async () => {
    const user = userEvent.setup();
    const controls = { pause: vi.fn(), getTime: () => 0, seekTo: vi.fn(), play: vi.fn() };
    setup({ notes: [note({ timestampSec: 90, body: "midpoint" })], controls: controls as never });

    await user.click(screen.getByText("1:30"));
    expect(controls.seekTo).toHaveBeenCalledWith(90);
  });

  it("does not open Transcript/Files (not ready yet)", async () => {
    const user = userEvent.setup();
    setup({ notes: [note({ body: "Remember Bayes' theorem" })] });
    // The tab buttons exist but are disabled placeholders.
    expect(screen.getByRole("button", { name: "Transcript" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Files" })).toBeDisabled();
    // Notes panel stays put — disabled buttons don't fire a click at all.
    await user.click(screen.getByRole("button", { name: "Transcript" }));
    expect(screen.getByText("Remember Bayes' theorem")).toBeInTheDocument();
  });

  it("collapses the panel down to just the icon strip on close, and reopens it from the strip", async () => {
    const user = userEvent.setup();
    setup({ notes: [note({ body: "Remember Bayes' theorem" })] });
    expect(screen.getByText("Remember Bayes' theorem")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByText("Remember Bayes' theorem")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /View all notes/ })).not.toBeInTheDocument();
    // The strip's own tab buttons still exist and can reopen the panel.
    const notesTabButton = screen.getByRole("button", { name: "Notes" });
    expect(notesTabButton).toBeInTheDocument();

    await user.click(notesTabButton);
    expect(screen.getByText("Remember Bayes' theorem")).toBeInTheDocument();
  });
});
