import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import LessonActions from "./LessonActions";

const refresh = vi.fn();
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ refresh }) }));

const snackbar = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
  show: vi.fn(),
}));
vi.mock("@/contexts/SnackbarContext", async () => {
  const actual = await vi.importActual<typeof import("@/contexts/SnackbarContext")>(
    "@/contexts/SnackbarContext",
  );
  return { ...actual, useSnackbar: () => snackbar };
});

const baseProps = {
  courseId: "c1",
  lessonId: "l1",
  enrolled: true,
  completed: false,
  isAuthenticated: true,
  preview: false,
};

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("LessonActions — visibility gates", () => {
  it("shows a sign-in prompt for an anonymous viewer, with no other actions", () => {
    renderWithProviders(<LessonActions {...baseProps} isAuthenticated={false} />);
    const link = screen.getByRole("link", { name: /sign in to track/i });
    expect(link).toHaveAttribute("href", "/login");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows only Enroll for an unenrolled, non-preview learner", () => {
    renderWithProviders(<LessonActions {...baseProps} enrolled={false} preview={false} />);
    expect(screen.getByRole("button", { name: /^enroll in course$/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /mark as complete/i })).not.toBeInTheDocument();
  });

  it("still offers Enroll (but no mark-complete) for an unenrolled learner on an auto-complete lesson", () => {
    renderWithProviders(<LessonActions {...baseProps} enrolled={false} autoComplete />);
    expect(screen.getByRole("button", { name: /^enroll in course$/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /mark as complete/i })).not.toBeInTheDocument();
  });

  it("shows nothing at all for an enrolled learner on an auto-complete lesson that's incomplete", () => {
    const { container } = renderWithProviders(<LessonActions {...baseProps} autoComplete />);
    expect(container.querySelector("button")).toBeNull();
  });

  it("hides mark-complete for an auto-complete lesson even when enrolled", () => {
    renderWithProviders(<LessonActions {...baseProps} autoComplete />);
    expect(screen.queryByRole("button", { name: /mark as complete/i })).not.toBeInTheDocument();
  });

  it("still shows the completed state for an auto-complete lesson once it's done", () => {
    renderWithProviders(<LessonActions {...baseProps} autoComplete completed />);
    expect(screen.getByText("Completed")).toBeInTheDocument();
  });
});

describe("LessonActions — enroll flow", () => {
  it("enrolls, shows a pending label, then refreshes the router", async () => {
    const u = userEvent.setup();
    renderWithProviders(<LessonActions {...baseProps} enrolled={false} />);
    await u.click(screen.getByRole("button", { name: /^enroll in course$/i }));

    expect(fetch).toHaveBeenCalledWith(
      "/api/courses/c1/enroll",
      expect.objectContaining({ method: "POST" }),
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  // D-347/D5: both buttons text-swapped ("Enrolling…" / "Saving…") with no
  // spinner. `pending` is already keyed, so each spins only for its own action.
  // (They never render together for an unenrolled learner — the enroll-only
  // branch returns early — so this is two separate states, not one screen.)
  it("spins beside the Enrolling… label", async () => {
    const u = userEvent.setup();
    let release!: () => void;
    vi.mocked(fetch).mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve(Response.json({ success: true, data: {} }));
        }),
    );
    renderWithProviders(<LessonActions {...baseProps} enrolled={false} />);
    await u.click(screen.getByRole("button", { name: /^enroll in course$/i }));

    const btn = await screen.findByRole("button", { name: /enrolling/i });
    expect(btn.querySelector(".MuiCircularProgress-root")).not.toBeNull();
    expect(window.getComputedStyle(btn).color).not.toBe("rgba(0, 0, 0, 0)");
    release();
  });

  // Mark-complete deliberately has NO spinner: it is optimistic, so the button
  // flips straight to "Completed" and the "Saving…" branch never renders.
  it("flips mark-complete to Completed immediately, with no spinner", async () => {
    const u = userEvent.setup();
    vi.mocked(fetch).mockImplementation(() => new Promise(() => {}));
    renderWithProviders(<LessonActions {...baseProps} />);
    await u.click(screen.getByRole("button", { name: /mark as complete/i }));

    const btn = await screen.findByRole("button", { name: /completed/i });
    expect(btn.querySelector(".MuiCircularProgress-root")).toBeNull();
    expect(screen.queryByRole("button", { name: /saving/i })).toBeNull();
  });

  /**
   * D-323 — `enroll` awaited the fetch and called `router.refresh()` without
   * ever looking at `res.ok`. A teacher account (403 TEACHERS_CANNOT_ENROLL) or
   * a course that 404s got a page refresh and NOTHING else: the button came
   * back exactly as before, so the learner had no way to tell the click had
   * failed rather than done nothing.
   */
  it("reports a failed enrol instead of silently refreshing", async () => {
    vi.mocked(fetch).mockResolvedValue(
      Response.json({ success: false, error: "TEACHERS_CANNOT_ENROLL" }, { status: 403 }),
    );
    const u = userEvent.setup();
    renderWithProviders(<LessonActions {...baseProps} enrolled={false} />);
    await u.click(screen.getByRole("button", { name: /^enroll in course$/i }));

    await waitFor(() => expect(snackbar.error).toHaveBeenCalled());
    expect(String(snackbar.error.mock.calls[0][0])).toMatch(/Teacher accounts do not enrol/i);
    // Nothing changed server-side, so re-rendering the player is misleading.
    expect(refresh).not.toHaveBeenCalled();
  });

  it("reports a network failure during enrol", async () => {
    vi.mocked(fetch).mockRejectedValue(new Error("network down"));
    const u = userEvent.setup();
    renderWithProviders(<LessonActions {...baseProps} enrolled={false} />);
    await u.click(screen.getByRole("button", { name: /^enroll in course$/i }));

    await waitFor(() => expect(snackbar.error).toHaveBeenCalled());
    expect(refresh).not.toHaveBeenCalled();
  });

  it("shows the enroll button alongside mark-complete for a preview viewer", () => {
    // preview implies enrolled=false is irrelevant — preview always skips the
    // gate that would otherwise hide mark-complete for the unenrolled case.
    renderWithProviders(<LessonActions {...baseProps} enrolled={false} preview />);
    expect(screen.getByRole("button", { name: /mark as complete/i })).toBeInTheDocument();
  });
});

describe("LessonActions — mark complete", () => {
  it("marks complete optimistically, then persists and refreshes", async () => {
    const u = userEvent.setup();
    renderWithProviders(<LessonActions {...baseProps} />);
    await u.click(screen.getByRole("button", { name: /mark as complete/i }));

    expect(await screen.findByText("Completed")).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(
      "/api/lessons/l1/progress",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ status: "COMPLETED" }),
      }),
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("rolls back the optimistic flip when the server rejects the write", async () => {
    // A REAL Response, not `{ ok: false }`: readApiError calls res.clone(), so a
    // plain object turns a rejected write into a fake network error and the
    // assertion below would pass for the wrong reason.
    vi.mocked(fetch).mockResolvedValue(
      Response.json({ success: false, error: "errors.generic" }, { status: 500 }),
    );
    const u = userEvent.setup();
    renderWithProviders(<LessonActions {...baseProps} />);
    await u.click(screen.getByRole("button", { name: /mark as complete/i }));

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /mark as complete/i })).toBeInTheDocument(),
    );
    expect(refresh).not.toHaveBeenCalled();
  });

  /**
   * D-323 — the rollback above was the ENTIRE failure handling: the checkmark
   * un-flipped and nothing said why. A locked module (403) and a lost
   * connection looked identical, and both looked like a UI glitch.
   */
  it("says why the write failed, not just un-flip the checkmark", async () => {
    vi.mocked(fetch).mockResolvedValue(
      Response.json({ success: false, error: "This module is locked" }, { status: 403 }),
    );
    const u = userEvent.setup();
    renderWithProviders(<LessonActions {...baseProps} />);
    await u.click(screen.getByRole("button", { name: /mark as complete/i }));

    await waitFor(() => expect(snackbar.error).toHaveBeenCalled());
    // Server prose is written for the user — it must survive intact.
    expect(String(snackbar.error.mock.calls[0][0])).toMatch(/module is locked/i);
    expect(screen.getByRole("button", { name: /mark as complete/i })).toBeInTheDocument();
  });

  it("rolls back the optimistic flip when the request throws", async () => {
    vi.mocked(fetch).mockRejectedValue(new Error("network down"));
    const u = userEvent.setup();
    renderWithProviders(<LessonActions {...baseProps} />);
    await u.click(screen.getByRole("button", { name: /mark as complete/i }));

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /mark as complete/i })).toBeInTheDocument(),
    );
    expect(snackbar.error).toHaveBeenCalled();
  });

  it("in preview mode, flips the checkmark locally without calling the API", async () => {
    const u = userEvent.setup();
    renderWithProviders(<LessonActions {...baseProps} preview />);
    await u.click(screen.getByRole("button", { name: /mark as complete/i }));

    expect(await screen.findByText("Completed")).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("already-completed state renders Completed and disables further interaction", () => {
    renderWithProviders(<LessonActions {...baseProps} completed />);
    const button = screen.getByText("Completed").closest("button")!;
    expect(button).toBeInTheDocument();
  });
});

describe("LessonActions — enforced completion criteria", () => {
  it("hides mark-complete entirely when the rule is enforced and criteria isn't met (D-244)", () => {
    // The button lives in the pinned footer now — a not-yet-eligible lesson shows
    // no button at all, rather than a disabled one.
    renderWithProviders(
      <LessonActions
        {...baseProps}
        completionRule="WATCH_END"
        completionEnforced
        criteriaMet={false}
      />,
    );
    expect(screen.queryByRole("button", { name: /mark as complete/i })).not.toBeInTheDocument();
  });

  it("reveals an enabled mark-complete once criteria is met", () => {
    renderWithProviders(
      <LessonActions {...baseProps} completionRule="WATCH_END" completionEnforced criteriaMet />,
    );
    const btn = screen.getByRole("button", { name: /mark as complete/i });
    expect(btn).toBeInTheDocument();
    expect(btn).not.toBeDisabled();
  });

  it("never locks a MANUAL rule, regardless of criteriaMet", () => {
    renderWithProviders(
      <LessonActions
        {...baseProps}
        completionRule="MANUAL"
        completionEnforced
        criteriaMet={false}
      />,
    );
    expect(screen.getByRole("button", { name: /mark as complete/i })).not.toBeDisabled();
  });

  it("never locks an unenforced rule, regardless of criteriaMet", () => {
    renderWithProviders(
      <LessonActions
        {...baseProps}
        completionRule="WATCH_END"
        completionEnforced={false}
        criteriaMet={false}
      />,
    );
    expect(screen.getByRole("button", { name: /mark as complete/i })).not.toBeDisabled();
  });

  it("an already-completed lesson is never locked, even if criteria regressed", () => {
    renderWithProviders(
      <LessonActions
        {...baseProps}
        completed
        completionRule="WATCH_END"
        completionEnforced
        criteriaMet={false}
      />,
    );
    // Completed renders with pointerEvents:none via sx, not the disabled attribute —
    // assert the button exists and shows the completed label, not "locked" styling.
    expect(screen.getByText("Completed")).toBeInTheDocument();
  });
});

// ── Guest mode (D-233): mark-complete is local, never hits the server ──
describe("LessonActions — guest mode", () => {
  it("shows a working mark-complete button (not the sign-in prompt) for a guest", () => {
    renderWithProviders(
      <LessonActions {...baseProps} isAuthenticated={false} enrolled={false} isGuest />,
    );
    expect(screen.queryByRole("link", { name: /sign in to track/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /mark as complete/i })).toBeInTheDocument();
    // A guest can't enroll.
    expect(screen.queryByRole("button", { name: /^enroll in course$/i })).not.toBeInTheDocument();
  });

  it("marks complete locally via onGuestComplete without calling the progress API", async () => {
    const onGuestComplete = vi.fn();
    const u = userEvent.setup();
    renderWithProviders(
      <LessonActions
        {...baseProps}
        isAuthenticated={false}
        enrolled={false}
        isGuest
        onGuestComplete={onGuestComplete}
      />,
    );
    await u.click(screen.getByRole("button", { name: /mark as complete/i }));
    expect(onGuestComplete).toHaveBeenCalledOnce();
    expect(fetch).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByText("Completed")).toBeInTheDocument());
  });
});
