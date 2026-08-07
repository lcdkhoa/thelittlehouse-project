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

  it("routes a rejected request to the system snackbar", async () => {
    // Simulate a network-level rejection that isn't an Error instance at all.
    (fetch as unknown as ReturnType<typeof vi.fn>).mockRejectedValueOnce("offline");
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: "Reset whole course" }));
    const dialog = await screen.findByRole("dialog");
    await u.click(within(dialog).getByRole("button", { name: "Reset" }));
    expect(await screen.findByText("Network error. Please try again.")).toBeInTheDocument();
  });

  // Spec §9b step 4 (D-321): an unusable token falls back to THIS panel's
  // message rather than the generic "Something went wrong."
  it("routes an unparseable API error body to the system snackbar", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      json: async () => ({ success: false }),
    });
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: "Reset whole course" }));
    const dialog = await screen.findByRole("dialog");
    await u.click(within(dialog).getByRole("button", { name: "Reset" }));
    expect(await screen.findByText("Request failed.")).toBeInTheDocument();
  });

  it("routes a 500 reset response to the system snackbar", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({ success: false, error: "errors.generic" }),
    });
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: "Reset whole course" }));
    const dialog = await screen.findByRole("dialog");
    await u.click(within(dialog).getByRole("button", { name: "Reset" }));
    expect(await screen.findByText("Request failed.")).toBeInTheDocument();
  });

  it("disables all reset controls while a reset request is in flight", async () => {
    let resolveFetch: (v: unknown) => void = () => {};
    (fetch as unknown as ReturnType<typeof vi.fn>).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        }),
    );
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: "Reset whole course" }));
    const dialog = await screen.findByRole("dialog");
    await u.click(within(dialog).getByRole("button", { name: "Reset" }));

    // Still pending: the confirm dialog's own buttons are disabled.
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "Reset" })).toBeDisabled();

    // D-347/D5: and the confirm button says so. The teacher-side twin of this
    // action (ResetProgressDialog) got a spinner in Phase B; the admin one did
    // not, so the same click looked dead here. Only the confirm button runs a
    // request — the four table buttons just open this dialog — so it is the
    // only one that may spin.
    expect(
      within(dialog)
        .getByRole("button", { name: "Reset" })
        .querySelector(".MuiCircularProgress-root"),
    ).not.toBeNull();
    expect(
      within(dialog)
        .getByRole("button", { name: "Cancel" })
        .querySelector(".MuiCircularProgress-root"),
    ).toBeNull();

    resolveFetch({
      ok: true,
      json: async () => ({ success: true, data: { deleted: 1 } }),
    });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });

  it("shows a chip with no score for a completed lesson that has none recorded", async () => {
    const u = userEvent.setup();
    renderPanel({
      learners: [
        learner({
          lessons: {
            l1: { status: "COMPLETED", score: null },
            l2: { status: "IN_PROGRESS", score: null },
          },
        }),
      ],
    });
    const expandButtons = within(screen.getByRole("table")).getAllByRole("button");
    await u.click(expandButtons[0]);
    // "Completed" with no trailing score, distinct from "Completed · 90%".
    expect(await screen.findByText("Completed")).toBeInTheDocument();
  });

  it("shows the no-progress message for a learner with no lesson activity", async () => {
    const u = userEvent.setup();
    renderPanel({ learners: [learner({ lessons: {} })] });
    const expandButtons = within(screen.getByRole("table")).getAllByRole("button");
    await u.click(expandButtons[0]);
    expect(await screen.findByText("No progress yet.")).toBeInTheDocument();
  });

  it("renders a 0-based progress fraction when the course has no lessons yet", () => {
    renderPanel({ lessons: [], learners: [learner()] });
    expect(screen.getByText("1/0")).toBeInTheDocument();
  });

  it("dismisses the error alert via its close button", async () => {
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
    // The confirm dialog stays open on error (only a success clears it); MUI's
    // modal manager aria-hides the rest of the page while it's open, so close
    // it first to make the alert's own close button accessible again.
    await u.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    const alert = screen.getByText("Boom").closest('[role="alert"]') as HTMLElement;
    await u.click(within(alert).getByRole("button"));
    expect(screen.queryByText("Boom")).not.toBeInTheDocument();
  });

  it("switches the selected lesson via the by-lesson dropdown", async () => {
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: "By lesson" }));
    // Default selection is lessons[0] ("Intro"); switch to lessons[1] ("Advanced"),
    // which the fixture learner also has progress on.
    await u.click(screen.getByRole("combobox"));
    await u.click(screen.getByRole("option", { name: "Module 1 — Advanced" }));
    expect(screen.getByText("1 learner(s) have progress on this lesson.")).toBeInTheDocument();
  });

  it("resets a single learner's progress for the selected lesson from the by-lesson table", async () => {
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: "By lesson" }));
    // lessons[0] ("l1") already has the fixture learner's progress by default.
    const resetButtons = screen.getAllByRole("button", { name: "Reset" });
    await u.click(resetButtons[resetButtons.length - 1]);
    expect(await screen.findByText("Reset lesson progress?")).toBeInTheDocument();
    const dialog = screen.getByRole("dialog");
    await u.click(within(dialog).getByRole("button", { name: "Reset" }));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        "/api/admin/courses/c1/reset-progress",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ userId: "u1", lessonId: "l1" }),
        }),
      );
    });
  });

  it("collapses an expanded learner row back on a second click", async () => {
    const u = userEvent.setup();
    renderPanel();
    const expandButtons = within(screen.getByRole("table")).getAllByRole("button");
    await u.click(expandButtons[0]);
    expect(await screen.findByText("Intro")).toBeInTheDocument();
    await u.click(expandButtons[0]);
    await waitFor(() => {
      expect(screen.queryByText("Intro")).not.toBeInTheDocument();
    });
  });

  it("closes the confirm dialog on Escape without submitting a reset", async () => {
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: "Reset whole course" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    await u.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("routes a non-JSON response body to the system snackbar", async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      ok: false,
      json: async () => {
        throw new SyntaxError("Unexpected token");
      },
    });
    const u = userEvent.setup();
    renderPanel();
    await u.click(screen.getByRole("button", { name: "Reset whole course" }));
    const dialog = await screen.findByRole("dialog");
    await u.click(within(dialog).getByRole("button", { name: "Reset" }));
    expect(await screen.findByText("Request failed.")).toBeInTheDocument();
  });

  it("keeps working (no crash) when the selected lesson id no longer exists after a prop update", async () => {
    const u = userEvent.setup();
    const { rerender } = renderPanel();
    await u.click(screen.getByRole("button", { name: "By lesson" }));
    // Default-selected lesson stays "l1" even after the parent re-renders with
    // a `lessons` list that no longer contains it (e.g. the lesson was deleted
    // and `router.refresh()` passed down fresh server props).
    rerender(
      withSnackbar(
        <CourseProgressPanel courseId="c1" lessons={[lessons[1]]} learners={[learner()]} />,
      ),
    );
    await u.click(screen.getByRole("button", { name: "Reset for everyone" }));
    const dialog = await screen.findByRole("dialog");
    // No crash, and the missing lesson's title degrades to empty rather than throwing.
    expect(within(dialog).getByText(/^Progress for 1 learner\(s\) on “”/)).toBeInTheDocument();
    await u.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    // Same degrade-to-empty for the per-learner row's own reset button.
    await u.click(screen.getByRole("button", { name: "Reset" }));
    const rowDialog = await screen.findByRole("dialog");
    expect(within(rowDialog).getByText(/progress on “” will be cleared/)).toBeInTheDocument();
  });

  it("shows zero learners and disables reset-for-everyone for a lesson nobody has touched", async () => {
    const u = userEvent.setup();
    renderPanel({
      lessons,
      learners: [learner({ lessons: { l2: { status: "IN_PROGRESS", score: null } } })],
    });
    await u.click(screen.getByRole("button", { name: "By lesson" }));
    // Default-selected lesson is lessons[0] ("l1"), which nobody has progress on.
    expect(screen.getByText("0 learner(s) have progress on this lesson.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reset for everyone" })).toBeDisabled();
    expect(screen.getByText("No progress yet.")).toBeInTheDocument();
  });
});
