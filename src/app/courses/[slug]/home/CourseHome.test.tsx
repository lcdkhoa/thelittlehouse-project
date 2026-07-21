import { describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import { renderWithProviders } from "../../../../../test/render";
import CourseHome from "./CourseHome";
import type { PlayerModule } from "@/utils/get-course-player";

function lesson(over: Record<string, unknown>) {
  return {
    id: "l",
    title: "Lesson",
    type: "VIDEO",
    sortOrder: 0,
    sectionId: null,
    optional: false,
    estimatedMinutes: 5,
    videoUrl: null,
    bunnyVideoId: null,
    audioUrl: null,
    completionRule: "MANUAL",
    completionThreshold: null,
    completionEnforced: false,
    status: "NOT_STARTED",
    ...over,
  };
}

function makeModules(): PlayerModule[] {
  const m1Lessons = [
    lesson({ id: "l1", title: "Intro video", type: "VIDEO", status: "COMPLETED" }),
    lesson({ id: "l2", title: "Sample space", type: "VIDEO" }),
    lesson({ id: "l3", title: "Chapter quiz", type: "QUIZ", estimatedMinutes: 15 }),
  ];
  const m3Lessons = [lesson({ id: "l5", title: "Fresh lesson", type: "VIDEO" })];
  return [
    {
      id: "m1",
      title: "Getting to know probability",
      summary: "Foundations of randomness.",
      sortOrder: 0,
      lock: { locked: false, reasons: [] } as never,
      groups: [{ id: null, title: null, lessons: m1Lessons }],
      lessons: m1Lessons,
    },
    {
      id: "m2",
      title: "Random variables",
      summary: null,
      sortOrder: 1,
      lock: { locked: true, reasons: ["schedule_before"] } as never,
      groups: [{ id: null, title: null, lessons: [lesson({ id: "l4", title: "Locked lesson" })] }],
      lessons: [lesson({ id: "l4", title: "Locked lesson" })],
    },
    {
      id: "m3",
      title: "Bar charts",
      summary: null,
      sortOrder: 2,
      lock: { locked: false, reasons: [] } as never,
      groups: [{ id: null, title: null, lessons: m3Lessons }],
      lessons: m3Lessons,
    },
  ];
}

function setup(over: Partial<Parameters<typeof CourseHome>[0]> = {}) {
  renderWithProviders(
    <CourseHome slug="prob-stats" modules={makeModules()} activeModuleId="m1" {...over} />,
  );
}

const main = () => screen.getByTestId("home-main");

describe("CourseHome (pane)", () => {
  it("renders the active module's header and lessons in the centered main column", () => {
    setup();
    expect(within(main()).getByText("Getting to know probability")).toBeInTheDocument();
    expect(within(main()).getByText("Intro video")).toBeInTheDocument();
    expect(within(main()).getByText("Sample space")).toBeInTheDocument();
    expect(within(main()).getByText("Chapter quiz")).toBeInTheDocument();
  });

  it("links a lesson row into the player", () => {
    setup();
    const row = within(main()).getByRole("link", { name: /Sample space/ });
    expect(row).toHaveAttribute("href", "/courses/prob-stats/learn?lesson=l2");
  });

  it("carries preview mode onto the lesson links", () => {
    setup({ preview: true });
    const row = within(main()).getByRole("link", { name: /Sample space/ });
    expect(row).toHaveAttribute("href", "/courses/prob-stats/learn?lesson=l2&preview=1");
  });

  it("shows a module progress bar reflecting completed/total", () => {
    setup();
    // m1 = 1 of 3 lessons complete → 33%.
    expect(within(main()).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "33");
  });

  it("labels the resume CTA 'Continue' when the module has been started", () => {
    // m1's first lesson is COMPLETED, so l2 is the resume target and the module
    // is already in progress.
    setup();
    const row = within(main()).getByRole("link", { name: /Sample space/ });
    expect(within(row).getByText("Continue")).toBeInTheDocument();
    expect(within(main()).queryByText("Get started")).not.toBeInTheDocument();
  });

  it("labels the resume CTA 'Get started' when nothing in the module is started", () => {
    setup({ activeModuleId: "m3" });
    const row = within(main()).getByRole("link", { name: /Fresh lesson/ });
    expect(within(row).getByText("Get started")).toBeInTheDocument();
    expect(within(main()).queryByText("Continue")).not.toBeInTheDocument();
  });

  it("shows a 'còn lại' breakdown counting only not-yet-completed lessons", () => {
    setup();
    // m1: l1 (video) is COMPLETED and must be excluded; l2 (video) remains, and
    // l3 (quiz) is a remaining graded assessment.
    expect(within(main()).getByText(/of videos left/i)).toBeInTheDocument();
    expect(within(main()).getByText(/graded assessments left/i)).toBeInTheDocument();
  });

  it("drops a breakdown type once every lesson of that type is complete", () => {
    const doneVideo = [
      lesson({ id: "a", title: "Watched", type: "VIDEO", status: "COMPLETED" }),
      lesson({ id: "b", title: "Exam", type: "QUIZ", estimatedMinutes: 20 }),
    ];
    setup({
      activeModuleId: "only",
      modules: [
        {
          id: "only",
          title: "Solo module",
          summary: null,
          sortOrder: 0,
          lock: { locked: false, reasons: [] } as never,
          groups: [{ id: null, title: null, lessons: doneVideo }],
          lessons: doneVideo,
        },
      ],
    });
    // The only video is complete → no "videos left"; the quiz remains.
    expect(within(main()).queryByText(/of videos left/i)).not.toBeInTheDocument();
    expect(within(main()).getByText(/graded assessments left/i)).toBeInTheDocument();
  });

  it("shows a locked notice and no lesson rows for a locked module", () => {
    setup({ activeModuleId: "m2" });
    expect(within(main()).getByText("This module is locked.")).toBeInTheDocument();
    expect(within(main()).queryByText("Locked lesson")).not.toBeInTheDocument();
    // Locked modules hide the progress bar + breakdown too.
    expect(within(main()).queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("falls back to an empty message when there are no modules", () => {
    setup({ modules: [], activeModuleId: "" });
    expect(within(main()).getByText("This course has no modules yet.")).toBeInTheDocument();
  });
});
