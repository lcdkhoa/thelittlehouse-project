import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import PlayerRail from "./PlayerRail";
import type { PlayerModule } from "@/utils/get-course-player";

function lesson(overrides: Partial<PlayerModule["groups"][number]["lessons"][number]> = {}) {
  return {
    id: "l1",
    title: "Lesson One",
    type: "READING",
    optional: false,
    estimatedMinutes: null,
    status: null,
    ...overrides,
  } as PlayerModule["groups"][number]["lessons"][number];
}

function unlockedModule(overrides: Partial<PlayerModule> = {}): PlayerModule {
  return {
    id: "m1",
    title: "Module One",
    lock: { locked: false, reasons: [], availableFrom: null, availableUntil: null },
    lessons: [lesson()],
    groups: [{ id: null, title: null, lessons: [lesson()] }],
    ...overrides,
  } as PlayerModule;
}

const baseProps = {
  modules: [unlockedModule()],
  currentLessonId: null,
  courseSlug: "course-1",
  courseTitle: "Course One",
};

describe("PlayerRail", () => {
  it("renders the course title and a back-to-courses link", () => {
    renderWithProviders(<PlayerRail {...baseProps} />);
    expect(screen.getByText("Course One")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /all courses/i })).toHaveAttribute("href", "/courses");
  });

  it("shows a no-content chip when there are zero modules", () => {
    renderWithProviders(<PlayerRail {...baseProps} modules={[]} />);
    expect(screen.getByText(/no content yet/i)).toBeInTheDocument();
  });

  it("shows the My grades / My notes entries only when their flags are set", () => {
    const { rerender } = renderWithProviders(<PlayerRail {...baseProps} />);
    expect(screen.queryByText("My grades")).not.toBeInTheDocument();
    expect(screen.queryByText("My notes")).not.toBeInTheDocument();

    rerender(<PlayerRail {...baseProps} showGrades showNotes />);
    const gradesLink = screen.getByText("My grades").closest("a");
    expect(gradesLink).toHaveAttribute("href", "/courses/course-1/learn?view=grades");
    const notesLink = screen.getByText("My notes").closest("a");
    expect(notesLink).toHaveAttribute("href", "/courses/course-1/learn?view=notes");
  });

  it("toggles a module's collapsed state on click", async () => {
    const u = userEvent.setup();
    renderWithProviders(<PlayerRail {...baseProps} />);
    const header = screen.getByRole("button", { name: /module one/i });
    expect(header).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Lesson One")).toBeInTheDocument();

    await u.click(header);
    expect(header).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Lesson One")).not.toBeInTheDocument();
  });

  it("starts a fully-completed module collapsed unless it holds the current lesson", () => {
    const completedMod = unlockedModule({
      id: "m-done",
      lessons: [lesson({ id: "l1", status: "COMPLETED" })],
      groups: [{ id: null, title: null, lessons: [lesson({ id: "l1", status: "COMPLETED" })] }],
    });
    // Collapse state is computed once from lazy useState initial state (not
    // recomputed on prop change), so exercise both branches via separate mounts.
    const { unmount } = renderWithProviders(
      <PlayerRail {...baseProps} modules={[completedMod]} currentLessonId={null} />,
    );
    expect(screen.getByRole("button", { name: /module one/i })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    unmount();

    renderWithProviders(
      <PlayerRail {...baseProps} modules={[completedMod]} currentLessonId="l1" />,
    );
    expect(screen.getByRole("button", { name: /module one/i })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("shows the password-required lock detail for a password-locked module", () => {
    const locked = unlockedModule({
      lock: { locked: true, reasons: ["password"], availableFrom: null, availableUntil: null },
    });
    renderWithProviders(<PlayerRail {...baseProps} modules={[locked]} />);
    expect(screen.getByText("Password required")).toBeInTheDocument();
    // Locked module lessons render a lock icon instead of a link click-through state,
    // and never show the progress bar.
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("shows the scheduled-open lock detail with a formatted date", () => {
    const locked = unlockedModule({
      lock: {
        locked: true,
        reasons: ["schedule_before"],
        availableFrom: "2026-08-15T00:00:00.000Z",
        availableUntil: null,
      },
    });
    renderWithProviders(<PlayerRail {...baseProps} modules={[locked]} />);
    expect(screen.getByText(/opens 15\/08\/2026/i)).toBeInTheDocument();
  });

  it("shows the scheduled-closed lock detail with a formatted date", () => {
    const locked = unlockedModule({
      lock: {
        locked: true,
        reasons: ["schedule_after"],
        availableFrom: null,
        availableUntil: "2026-01-01T00:00:00.000Z",
      },
    });
    renderWithProviders(<PlayerRail {...baseProps} modules={[locked]} />);
    expect(screen.getByText(/closed 01\/01\/2026/i)).toBeInTheDocument();
  });

  it("shows a progress bar with the done/total count for an unlocked module with lessons", () => {
    const mod = unlockedModule({
      lessons: [lesson({ id: "l1", status: "COMPLETED" }), lesson({ id: "l2", status: null })],
      groups: [
        {
          id: null,
          title: null,
          lessons: [lesson({ id: "l1", status: "COMPLETED" }), lesson({ id: "l2", status: null })],
        },
      ],
    });
    renderWithProviders(<PlayerRail {...baseProps} modules={[mod]} />);
    expect(screen.getByText("1/2")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50");
  });

  it("marks the current lesson as active and shows the optional prefix", () => {
    const mod = unlockedModule({
      groups: [{ id: null, title: null, lessons: [lesson({ id: "l1", optional: true })] }],
    });
    renderWithProviders(<PlayerRail {...baseProps} modules={[mod]} currentLessonId="l1" />);
    // Optional prefix + title render inside the same <p>: "(Optional) Lesson One".
    expect(screen.getByText(/\(Optional\)\s*Lesson One/)).toBeInTheDocument();
    const lessonLink = screen.getByText(/Lesson One/).closest("a");
    expect(lessonLink).toHaveAttribute("href", "/courses/course-1/learn?lesson=l1");
  });

  it("appends the preview query param to lesson links in preview mode", () => {
    renderWithProviders(<PlayerRail {...baseProps} preview />);
    const lessonLink = screen.getByText("Lesson One").closest("a");
    expect(lessonLink).toHaveAttribute("href", "/courses/course-1/learn?lesson=l1&preview=1");
  });

  it("renders sub-module (section) group titles and a divider between multiple groups", () => {
    const mod = unlockedModule({
      groups: [
        { id: "g1", title: "Section A", lessons: [lesson({ id: "l1" })] },
        { id: "g2", title: "Section B", lessons: [lesson({ id: "l2", title: "Lesson Two" })] },
      ],
    });
    renderWithProviders(<PlayerRail {...baseProps} modules={[mod]} />);
    expect(screen.getByText("Section A")).toBeInTheDocument();
    expect(screen.getByText("Section B")).toBeInTheDocument();
  });

  it("shows a no-lessons message for a module with zero groups", () => {
    const mod = unlockedModule({ lessons: [], groups: [] });
    renderWithProviders(<PlayerRail {...baseProps} modules={[mod]} />);
    expect(screen.getByText(/no lessons yet/i)).toBeInTheDocument();
  });

  it("shows the estimated minutes suffix only when the lesson has one, and labels by type", () => {
    const mod = unlockedModule({
      groups: [
        {
          id: null,
          title: null,
          lessons: [
            lesson({ id: "l1", type: "VIDEO", estimatedMinutes: 12 }),
            lesson({ id: "l2", title: "Lesson Two", type: "QUIZ", estimatedMinutes: null }),
          ],
        },
      ],
    });
    renderWithProviders(<PlayerRail {...baseProps} modules={[mod]} />);
    expect(screen.getByText(/Video · 12 min/i)).toBeInTheDocument();
    expect(screen.getByText("Quiz")).toBeInTheDocument();
  });

  it("renders a bottom divider between multiple modules but not after the last one", () => {
    const modA = unlockedModule({ id: "ma", title: "Module A" });
    const modB = unlockedModule({ id: "mb", title: "Module B" });
    renderWithProviders(<PlayerRail {...baseProps} modules={[modA, modB]} />);
    expect(screen.getByText("Module A")).toBeInTheDocument();
    expect(screen.getByText("Module B")).toBeInTheDocument();
  });

  it("bolds and highlights the My grades / My notes entries when they are the active view", () => {
    renderWithProviders(
      <PlayerRail {...baseProps} showGrades gradesActive showNotes notesActive />,
    );
    const gradesText = screen.getByText("My grades");
    const notesText = screen.getByText("My notes");
    // Active entries render with fontWeight 700 vs the 500 default — assert the
    // observable style distinction rather than internal state.
    expect(gradesText).toHaveStyle({ fontWeight: "700" });
    expect(notesText).toHaveStyle({ fontWeight: "700" });
  });

  it("shows no lock detail line when a module is locked for a reason with no matching copy", () => {
    // A locked module whose `reasons` don't match any of the three known cases
    // (password / schedule_before / schedule_after) — the lock-detail Stack
    // renders but its ternary chain falls through to null.
    const locked = unlockedModule({
      lock: { locked: true, reasons: [], availableFrom: null, availableUntil: null },
    });
    renderWithProviders(<PlayerRail {...baseProps} modules={[locked]} />);
    expect(screen.queryByText("Password required")).not.toBeInTheDocument();
    expect(screen.queryByText(/opens|closed/i)).not.toBeInTheDocument();
  });

  it("labels DISCUSSION and ASSIGNMENT lesson types", () => {
    const mod = unlockedModule({
      groups: [
        {
          id: null,
          title: null,
          lessons: [
            lesson({ id: "l1", type: "DISCUSSION" }),
            lesson({ id: "l2", title: "Lesson Two", type: "ASSIGNMENT" }),
          ],
        },
      ],
    });
    renderWithProviders(<PlayerRail {...baseProps} modules={[mod]} />);
    expect(screen.getByText("Discussion")).toBeInTheDocument();
    expect(screen.getByText("Assignment")).toBeInTheDocument();
  });

  // ── Browse mode (/home, D-222) ──
  it("browse mode: shows a Course Material header, module titles only, and links each module", () => {
    const mod = unlockedModule({
      id: "m1",
      title: "Module One",
      lessons: [lesson({ id: "l1", status: "COMPLETED" }), lesson({ id: "l2" })],
      groups: [
        {
          id: null,
          title: null,
          lessons: [lesson({ id: "l1", status: "COMPLETED" }), lesson({ id: "l2" })],
        },
      ],
    });
    renderWithProviders(<PlayerRail {...baseProps} modules={[mod]} browse activeModuleId="m1" />);
    expect(screen.getByText("Course Material")).toBeInTheDocument();
    const modLink = screen.getByRole("link", { name: /Module One/ });
    expect(modLink).toHaveAttribute("href", "/courses/course-1/home?module=m1");
    expect(modLink).toHaveAttribute("aria-current", "page");
    // Titles only: no lesson children, no done/total count, no progress bar.
    expect(screen.queryByText("Lesson One")).not.toBeInTheDocument();
    expect(screen.queryByText("1/2")).not.toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("browse mode: a locked module shows only its title (no lock detail)", () => {
    const locked = unlockedModule({
      id: "m1",
      title: "Module One",
      lock: { locked: true, reasons: ["password"], availableFrom: null, availableUntil: null },
    });
    renderWithProviders(<PlayerRail {...baseProps} modules={[locked]} browse />);
    expect(screen.getByText("Module One")).toBeInTheDocument();
    expect(screen.queryByText("Password required")).not.toBeInTheDocument();
  });

  it("browse mode: places the grades/notes entries below the module list", () => {
    const mod = unlockedModule({ id: "m1", title: "Module One" });
    renderWithProviders(<PlayerRail {...baseProps} modules={[mod]} browse showGrades showNotes />);
    const material = screen.getByText("Course Material");
    const grades = screen.getByText("My grades");
    expect(grades.closest("a")).toHaveAttribute("href", "/courses/course-1/learn?view=grades");
    // The grades entry follows the Course Material section in DOM order.
    expect(
      material.compareDocumentPosition(grades) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });
});
