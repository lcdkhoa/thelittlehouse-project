import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import CourseProgressPanel, { type Learner, type LessonLite } from "./CourseProgressPanel";

const push = vi.fn();
const refresh = vi.fn();
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh, back: vi.fn() }),
}));

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

const lessons: LessonLite[] = [
  { id: "l1", title: "Intro", moduleTitle: "Module 1" },
  { id: "l2", title: "Advanced", moduleTitle: "Module 1" },
];

function learner(overrides: Partial<Learner> = {}): Learner {
  return {
    id: "u1",
    name: "Jane Doe",
    email: "jane@example.com",
    enrolledAt: "2026-01-01T00:00:00.000Z",
    completed: 1,
    inProgress: 1,
    lessons: {
      l1: { status: "COMPLETED", score: 90 },
      l2: { status: "IN_PROGRESS", score: null },
    },
    ...overrides,
  };
}

function renderPanel(props: Partial<Parameters<typeof CourseProgressPanel>[0]> = {}) {
  return renderWithProviders(
    withSnackbar(
      <CourseProgressPanel
        courseId="c1"
        lessons={props.lessons ?? lessons}
        learners={props.learners ?? [learner()]}
      />,
    ),
  );
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: { deleted: 2 } }),
    })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("CourseProgressPanel", () => {
  it("renders the learners tab with progress bars", () => {
    renderPanel();
    expect(screen.getByText("Jane Doe")).toBeInTheDocument();
    expect(screen.getByText("jane@example.com")).toBeInTheDocument();
    expect(screen.getByText("1/2")).toBeInTheDocument();
  });

  it("shows the empty-learners message", () => {
    renderPanel({ learners: [] });
    expect(screen.getByText("No learners in this course yet.")).toBeInTheDocument();
  });

  it("expands a learner row to show per-lesson status", async () => {
    const u = userEvent.setup();
    renderPanel();
    // Only IconButton in the first table column toggles expansion — scope to
    // the table so the ModernTabs segment buttons (rendered above it) aren't
    // picked up as button[0].
    const expandButtons = within(screen.getByRole("table")).getAllByRole("button");
    await u.click(expandButtons[0]);
    expect(await screen.findByText("Intro")).toBeInTheDocument();
    expect(screen.getByText("Advanced")).toBeInTheDocument();
    expect(screen.getByText("Completed · 90%")).toBeInTheDocument();
    expect(screen.getByText("In progress")).toBeInTheDocument();
  });

  it("resets a learner's whole-course progress via confirm dialog", async () => {
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: "Reset whole course" }));
    expect(await screen.findByText("Reset course progress?")).toBeInTheDocument();
    const dialog = screen.getByRole("dialog");
    await u.click(within(dialog).getByRole("button", { name: "Reset" }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/courses/c1/reset-progress",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ userId: "u1" }),
        }),
      );
    });
    expect(refresh).toHaveBeenCalled();
  });

  it("disables reset-course button when the learner has no progress", () => {
    renderPanel({ learners: [learner({ completed: 0, inProgress: 0, lessons: {} })] });
    expect(screen.getByRole("button", { name: "Reset whole course" })).toBeDisabled();
  });

  it("resets a single lesson for a learner from the expanded row", async () => {
    const u = userEvent.setup();
    renderPanel();
    const expandButtons = within(screen.getByRole("table")).getAllByRole("button");
    await u.click(expandButtons[0]);
    const resetButtons = await screen.findAllByRole("button", { name: "Reset" });
    await u.click(resetButtons[0]);
    expect(await screen.findByText("Reset lesson progress?")).toBeInTheDocument();
    const dialog = screen.getByRole("dialog");
    await u.click(within(dialog).getByRole("button", { name: "Reset" }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/courses/c1/reset-progress",
        expect.objectContaining({ method: "POST" }),
      );
    });
  });

  it("switches to the by-lesson tab and resets for everyone", async () => {
    const u = userEvent.setup();
    renderPanel();
    // ModernTabs is a ToggleButtonGroup, not MUI Tabs — segments are buttons.
    await u.click(screen.getByRole("button", { name: "By lesson" }));
    expect(screen.getByText("1 learner(s) have progress on this lesson.")).toBeInTheDocument();

    await u.click(screen.getByRole("button", { name: "Reset for everyone" }));
    expect(await screen.findByText("Reset for all learners?")).toBeInTheDocument();
    const dialog = screen.getByRole("dialog");
    await u.click(within(dialog).getByRole("button", { name: "Reset" }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/courses/c1/reset-progress",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ lessonId: "l1" }),
        }),
      );
    });
  });

  it("shows the empty-lessons message on the by-lesson tab when there are no lessons", async () => {
    const u = userEvent.setup();
    renderPanel({ lessons: [] });
    await u.click(screen.getByRole("button", { name: "By lesson" }));
    expect(screen.getByText("This course has no lessons yet.")).toBeInTheDocument();
  });

  it("shows an error alert when the reset request fails", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      json: async () => ({ success: false, error: "Boom" }),
    });
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: "Reset whole course" }));
    const dialog = await screen.findByRole("dialog");
    await u.click(within(dialog).getByRole("button", { name: "Reset" }));
    expect(await screen.findByText("Boom")).toBeInTheDocument();
  });
});
