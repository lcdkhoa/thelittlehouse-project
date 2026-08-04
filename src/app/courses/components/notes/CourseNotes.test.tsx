import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../../test/render";
import CourseNotes from "./CourseNotes";
import type { LessonNoteDto } from "./useLessonNotes";

interface CourseNoteDto extends LessonNoteDto {
  lesson: { id: string; title: string; type: string; moduleId: string };
}

function note(overrides: Partial<CourseNoteDto> = {}): CourseNoteDto {
  return {
    id: "n1",
    lessonId: "l1",
    courseId: "c1",
    body: "My note text",
    anchor: null,
    color: null,
    timestampSec: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    lesson: { id: "l1", title: "Lesson One", type: "READING", moduleId: "m1" },
    ...overrides,
  };
}

function jsonOk(data: unknown) {
  return { ok: true, json: async () => ({ success: true, data }) } as Response;
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("CourseNotes — loading/error/empty", () => {
  it("shows a spinner while loading", () => {
    vi.mocked(fetch).mockReturnValue(new Promise(() => {}));
    renderWithProviders(<CourseNotes courseId="c1" courseSlug="course-1" />);
    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });

  it("shows an error alert when the fetch fails", async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false, json: async () => ({}) } as Response);
    renderWithProviders(<CourseNotes courseId="c1" courseSlug="course-1" />);
    expect(await screen.findByText(/couldn't load your notes/i)).toBeInTheDocument();
  });

  it("shows the empty state when there are no notes", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonOk([]));
    renderWithProviders(<CourseNotes courseId="c1" courseSlug="course-1" />);
    expect(await screen.findByText(/haven't taken any notes/i)).toBeInTheDocument();
  });
});

describe("CourseNotes — grouping + lesson filter", () => {
  it("groups notes by lesson with a jump-to-lesson link, no filter dropdown for a single lesson", async () => {
    vi.mocked(fetch).mockResolvedValue(jsonOk([note()]));
    renderWithProviders(<CourseNotes courseId="c1" courseSlug="course-1" />);
    expect(await screen.findByText("My note text")).toBeInTheDocument();
    expect(screen.queryByText("All lessons")).not.toBeInTheDocument();
    const goLink = screen.getByRole("link", { name: /go to lesson/i });
    expect(goLink).toHaveAttribute("href", "/courses/course-1/learn?lesson=l1");
  });

  it("shows a lesson filter dropdown once notes span 2+ lessons", async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonOk([
        note({ id: "n1", lessonId: "l1" }),
        note({
          id: "n2",
          lessonId: "l2",
          body: "Second lesson note",
          lesson: { id: "l2", title: "Lesson Two", type: "VIDEO", moduleId: "m1" },
        }),
      ]),
    );
    const u = userEvent.setup();
    renderWithProviders(<CourseNotes courseId="c1" courseSlug="course-1" />);
    await screen.findByText("My note text");
    expect(screen.getByText("Second lesson note")).toBeInTheDocument();

    await u.click(screen.getByRole("combobox"));
    await u.click(screen.getByRole("option", { name: "Lesson One" }));
    expect(screen.getByText("My note text")).toBeInTheDocument();
    expect(screen.queryByText("Second lesson note")).not.toBeInTheDocument();
  });
});

describe("CourseNotes — edit/delete", () => {
  it("edits a note's body, persists it, and reflects the update", async () => {
    // `success: true` matters — the route answers with jsonOk, and submit()
    // treats a 200 without it as a failure (and would revert the edit).
    vi.mocked(fetch)
      .mockResolvedValueOnce(jsonOk([note()]))
      .mockResolvedValueOnce(jsonOk({ id: "n1" }));
    const u = userEvent.setup();
    renderWithProviders(<CourseNotes courseId="c1" courseSlug="course-1" />);
    await screen.findByText("My note text");

    await u.click(screen.getByRole("button", { name: /edit/i }));
    const textarea = screen.getByPlaceholderText(/write your note/i);
    await u.clear(textarea);
    await u.type(textarea, "Updated text");
    await u.click(screen.getByRole("button", { name: /^save$/i }));

    expect(await screen.findByText("Updated text")).toBeInTheDocument();
    expect(fetch).toHaveBeenLastCalledWith(
      "/api/notes/n1",
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ body: "Updated text" }) }),
    );
  });

  it("rolls back the edit and shows an error toast when the save request fails", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(jsonOk([note()]))
      .mockResolvedValueOnce({ ok: false } as Response);
    const u = userEvent.setup();
    renderWithProviders(<CourseNotes courseId="c1" courseSlug="course-1" />);
    await screen.findByText("My note text");

    await u.click(screen.getByRole("button", { name: /edit/i }));
    const textarea = screen.getByPlaceholderText(/write your note/i);
    await u.clear(textarea);
    await u.type(textarea, "Will fail");
    await u.click(screen.getByRole("button", { name: /^save$/i }));

    expect(await screen.findByText("My note text")).toBeInTheDocument();
    expect(await screen.findByText(/couldn't save your note/i)).toBeInTheDocument();
  });

  it("deletes a note optimistically and persists the deletion", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(jsonOk([note()]))
      .mockResolvedValueOnce(jsonOk({ deleted: true }));
    const u = userEvent.setup();
    renderWithProviders(<CourseNotes courseId="c1" courseSlug="course-1" />);
    await screen.findByText("My note text");

    await u.click(screen.getByRole("button", { name: /delete/i }));
    await waitFor(() => expect(screen.queryByText("My note text")).not.toBeInTheDocument());
    expect(fetch).toHaveBeenLastCalledWith("/api/notes/n1", { method: "DELETE" });
  });

  it("rolls back a failed delete and names the DELETE action, not 'save'", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(jsonOk([note()]))
      .mockResolvedValueOnce({ ok: false } as Response);
    const u = userEvent.setup();
    renderWithProviders(<CourseNotes courseId="c1" courseSlug="course-1" />);
    await screen.findByText("My note text");

    await u.click(screen.getByRole("button", { name: /delete/i }));
    expect(await screen.findByText("My note text")).toBeInTheDocument();
    // D-323: save and delete carry their own fallback; a failed delete saying
    // "couldn't save your note" pointed the learner at the wrong action.
    expect(await screen.findByText(/couldn't delete your note/i)).toBeInTheDocument();
  });

  /**
   * D-323 — the body used to be thrown away (`if (!res.ok) throw new Error()`),
   * so a note deleted in another tab (404 "Note not found") and a 500 produced
   * the identical toast. A business failure now states its reason, in the
   * banner rather than a toast.
   */
  it("shows the server's reason in a banner for a business failure", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(jsonOk([note()]))
      .mockResolvedValueOnce(
        Response.json({ success: false, error: "Note not found" }, { status: 404 }),
      );
    const u = userEvent.setup();
    renderWithProviders(<CourseNotes courseId="c1" courseSlug="course-1" />);
    await screen.findByText("My note text");

    await u.click(screen.getByRole("button", { name: /delete/i }));

    const banner = await screen.findByText("Note not found");
    expect(banner).toBeInTheDocument();
    // Not swallowed into the generic copy.
    expect(screen.queryByText(/couldn't delete your note/i)).not.toBeInTheDocument();
    // And the optimistic removal is undone.
    expect(screen.getByText("My note text")).toBeInTheDocument();
  });
});
