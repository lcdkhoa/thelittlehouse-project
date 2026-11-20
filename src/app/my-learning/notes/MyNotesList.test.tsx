import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import MyNotesList, { type MyNoteDto } from "./MyNotesList";

function note(overrides: Partial<MyNoteDto> = {}): MyNoteDto {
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
    course: { id: "c1", slug: "course-1", title: "Algebra", coverImage: null, coverPosition: null },
    lesson: { id: "l1", title: "Lesson One", type: "READING" },
    ...overrides,
  };
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("MyNotesList — empty state", () => {
  it("shows an empty state when there are no notes at all", () => {
    renderWithProviders(<MyNotesList initialNotes={[]} />);
    expect(screen.getByText(/no notes or highlights yet/i)).toBeInTheDocument();
  });
});

describe("MyNotesList — course grid", () => {
  it("groups notes by course, showing note/lesson counts", () => {
    renderWithProviders(
      <MyNotesList
        initialNotes={[
          note(),
          note({ id: "n2", lesson: { id: "l2", title: "Lesson Two", type: "VIDEO" } }),
          note({
            id: "n3",
            course: {
              id: "c2",
              slug: "course-2",
              title: "Biology",
              coverImage: null,
              coverPosition: null,
            },
          }),
        ]}
      />,
    );
    expect(screen.getByText("Algebra")).toBeInTheDocument();
    expect(screen.getByText("Biology")).toBeInTheDocument();
    expect(screen.getByText("2 notes · 2 lessons")).toBeInTheDocument();
    expect(screen.getByText("1 notes · 1 lessons")).toBeInTheDocument();
  });

  it("opens a course's detail panel on click", async () => {
    const u = userEvent.setup();
    renderWithProviders(<MyNotesList initialNotes={[note()]} />);
    await u.click(screen.getByText("Algebra"));
    expect(screen.getByText("My note text")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /all courses/i })).toBeInTheDocument();
  });
});

describe("MyNotesList — detail panel", () => {
  it("shows a link back to the course grid and an open-in-course link", async () => {
    const u = userEvent.setup();
    renderWithProviders(<MyNotesList initialNotes={[note()]} />);
    await u.click(screen.getByText("Algebra"));

    const openLink = screen.getByRole("link", { name: /open notes in course/i });
    expect(openLink).toHaveAttribute("href", "/courses/course-1/learn?view=notes");

    await u.click(screen.getByRole("button", { name: /all courses/i }));
    expect(screen.queryByText("My note text")).not.toBeInTheDocument();
    expect(screen.getByText("Algebra")).toBeInTheDocument(); // back to the grid
  });

  it("groups a course's notes by lesson with a jump link per lesson", async () => {
    const u = userEvent.setup();
    renderWithProviders(
      <MyNotesList
        initialNotes={[
          note(),
          note({
            id: "n2",
            body: "Second lesson note",
            lesson: { id: "l2", title: "Lesson Two", type: "VIDEO" },
          }),
        ]}
      />,
    );
    await u.click(screen.getByText("Algebra"));
    expect(screen.getByText("Lesson One")).toBeInTheDocument();
    expect(screen.getByText("Lesson Two")).toBeInTheDocument();
    const jumpLinks = screen.getAllByRole("link", { name: /go to lesson/i });
    expect(jumpLinks[0]).toHaveAttribute("href", "/courses/course-1/learn?lesson=l1");
  });

  it("falls back to the grid once a course's last note is deleted", async () => {
    // Faithful jsonOk envelope: submit() reads success:true, and a 200 without
    // it (or without a JSON body at all) counts as a failure.
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, data: {} }),
    } as Response);
    const u = userEvent.setup();
    renderWithProviders(<MyNotesList initialNotes={[note()]} />);
    await u.click(screen.getByText("Algebra"));
    await u.click(screen.getByRole("button", { name: /delete/i }));

    // No notes left for this course → `selected` becomes undefined → grid renders,
    // but the grid itself is now empty too → the top-level empty state shows.
    await waitFor(() =>
      expect(screen.getByText(/no notes or highlights yet/i)).toBeInTheDocument(),
    );
  });

  it("edits a note's body inline and persists it", async () => {
    // Faithful jsonOk envelope: submit() reads success:true, and a 200 without
    // it (or without a JSON body at all) counts as a failure.
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, data: {} }),
    } as Response);
    const u = userEvent.setup();
    renderWithProviders(<MyNotesList initialNotes={[note()]} />);
    await u.click(screen.getByText("Algebra"));

    await u.click(screen.getByRole("button", { name: /edit/i }));
    const textarea = screen.getByPlaceholderText(/write your note/i);
    await u.clear(textarea);
    await u.type(textarea, "Updated");
    await u.click(screen.getByRole("button", { name: /^save$/i }));

    expect(await screen.findByText("Updated")).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(
      "/api/notes/n1",
      expect.objectContaining({ method: "PATCH" }),
    );
  });

  /**
   * D-323 + the empty-state trap: the banner is rendered AFTER the
   * `notes.length === 0` early return, so deleting a learner's only note
   * optimistically empties the list and would hide the banner — unless the
   * revert lands in the same batch as the error. This is the one note where
   * that ordering is observable.
   */
  it("shows the server's reason after a failed delete of the LAST note", async () => {
    vi.mocked(fetch).mockResolvedValue(
      Response.json({ success: false, error: "Note not found" }, { status: 404 }),
    );
    const u = userEvent.setup();
    renderWithProviders(<MyNotesList initialNotes={[note()]} />);
    await u.click(screen.getByText("Algebra"));
    await u.click(screen.getByRole("button", { name: /delete/i }));

    expect(await screen.findByText("Note not found")).toBeInTheDocument();
    // Revert restored the note, so the empty state must NOT be showing.
    expect(screen.queryByText(/no notes or highlights yet/i)).not.toBeInTheDocument();
    expect(screen.getByText("My note text")).toBeInTheDocument();
  });

  it("rolls back and shows an error toast when saving an edit fails", async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false } as Response);
    const u = userEvent.setup();
    renderWithProviders(<MyNotesList initialNotes={[note()]} />);
    await u.click(screen.getByText("Algebra"));

    await u.click(screen.getByRole("button", { name: /edit/i }));
    const textarea = screen.getByPlaceholderText(/write your note/i);
    await u.clear(textarea);
    await u.type(textarea, "Will fail");
    await u.click(screen.getByRole("button", { name: /^save$/i }));

    expect(await screen.findByText("My note text")).toBeInTheDocument();
    expect(await screen.findByText(/couldn't save your note/i)).toBeInTheDocument();
  });
});

describe("MyNotesList — ảnh bìa không tin được (D-460 H2)", () => {
  it("quotes a hostile cover URL so it cannot inject declarations", () => {
    const { container } = renderWithProviders(
      <MyNotesList
        initialNotes={[
          note({
            course: {
              id: "c1",
              slug: "course-1",
              title: "Algebra",
              coverImage: "https://x.test/a.png);position:fixed;inset:0",
              coverPosition: null,
            },
          }),
        ]}
      />,
    );
    const cover = Array.from(container.querySelectorAll<HTMLElement>("*")).find((el) =>
      getComputedStyle(el).backgroundImage.includes("x.test"),
    );
    expect(cover).toBeDefined();
    expect(getComputedStyle(cover!).position).not.toBe("fixed");
    expect(getComputedStyle(cover!).backgroundImage).toContain(
      'url("https://x.test/a.png);position:fixed;inset:0")',
    );
  });

  it("rejects a javascript: cover URL", () => {
    const { container } = renderWithProviders(
      <MyNotesList
        initialNotes={[
          note({
            course: {
              id: "c1",
              slug: "course-1",
              title: "Algebra",
              coverImage: "javascript:alert(1)",
              coverPosition: null,
            },
          }),
        ]}
      />,
    );
    const hasJavascript = Array.from(container.querySelectorAll<HTMLElement>("*")).some((el) =>
      getComputedStyle(el).backgroundImage.includes("javascript"),
    );
    expect(hasJavascript).toBe(false);
  });

  it("không thoát khỏi rule khi coverPosition chứa ngoặc nhọn", () => {
    const { container } = renderWithProviders(
      <MyNotesList
        initialNotes={[
          note({
            course: {
              id: "c1",
              slug: "course-1",
              title: "Algebra",
              coverImage: "https://x.test/a.png",
              coverPosition: "center}body{display:none",
            },
          }),
        ]}
      />,
    );
    const cover = Array.from(container.querySelectorAll<HTMLElement>("*")).find((el) =>
      getComputedStyle(el).backgroundImage.includes("x.test"),
    );
    expect(cover).toBeDefined();
    expect(getComputedStyle(document.body).display).not.toBe("none");
    expect(getComputedStyle(cover!).backgroundPosition).not.toContain("body");
  });

  it("giữ nguyên background-position hợp lệ", () => {
    const { container } = renderWithProviders(
      <MyNotesList
        initialNotes={[
          note({
            course: {
              id: "c1",
              slug: "course-1",
              title: "Algebra",
              coverImage: "https://x.test/a.png",
              coverPosition: "48% 7%",
            },
          }),
        ]}
      />,
    );
    const cover = Array.from(container.querySelectorAll<HTMLElement>("*")).find((el) =>
      getComputedStyle(el).backgroundImage.includes("x.test"),
    );
    expect(cover).toBeDefined();
    expect(getComputedStyle(cover!).backgroundPosition).toBe("48% 7%");
  });
});
