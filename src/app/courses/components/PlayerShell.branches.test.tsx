import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitForElementToBeRemoved } from "@testing-library/react";
import type { ReactElement } from "react";
import { useEffect } from "react";
import { renderWithProviders as renderBase } from "../../../../test/render";
import PlayerShell from "./PlayerShell";
import { DeviceProvider } from "@/contexts/DeviceContext";
import { useQuizTimer } from "@/contexts/QuizTimerContext";
import { DEFAULT_COURSE_SETTINGS, type CourseSettings } from "@/lib/course-settings";

/**
 * Residual-branch coverage for PlayerShell.tsx, split out from PlayerShell.test.tsx
 * so its suite stays untouched. Covers: the non-Escape keydown no-op while in
 * focus mode, the quiz-timer milestone toasts (1/4, 2/4, 3/4) + the isRed/isYellow
 * chip coloring + the mm:ss no-leading-zero digit format, and the mobile rail
 * drawer's tap-to-close-on-link delegation (vs a tap elsewhere leaving it open).
 */

function renderWithProviders(ui: ReactElement) {
  return renderBase(<DeviceProvider>{ui}</DeviceProvider>);
}

vi.mock("@/components/ModernShareButton", () => ({
  default: ({ title }: { title: string }) => <div>share:{title}</div>,
}));
vi.mock("./CourseSettingsDialog", () => ({
  default: ({ open }: { open: boolean }) => (open ? <div>settings-dialog-open</div> : null),
}));
vi.mock("@/contexts/SnackbarContext", () => ({
  useSnackbar: () => ({
    show: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  }),
}));

function stubMatchMedia(matches: boolean) {
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
        onchange: null,
      }) as unknown as MediaQueryList,
  );
}

const settings: CourseSettings = { ...DEFAULT_COURSE_SETTINGS };

const baseProps = {
  courseId: "c1",
  initialSettings: settings,
  resetDefaults: settings,
  progress: <div>progress-slot</div>,
  rail: <nav>rail-slot</nav>,
  pane: <div>pane-slot</div>,
};

describe("PlayerShell — focus mode Escape-key guard", () => {
  beforeEachSetup();

  it("ignores non-Escape keys while in focus mode (stays focused)", async () => {
    renderWithProviders(<PlayerShell {...baseProps} />);
    fireEvent.click(screen.getByRole("button", { name: /focus mode/i }));
    expect(await screen.findByRole("button", { name: /exit focus/i })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Enter" });
    // Still in focus mode: the exit-focus floating button remains, the normal
    // top-bar focus-mode button has not come back.
    expect(screen.getByRole("button", { name: /exit focus/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^focus mode$/i })).not.toBeInTheDocument();
  });
});

describe("PlayerShell — mobile rail drawer tap-to-close delegation", () => {
  beforeEachSetup();

  it("closes the drawer when a link inside the rail is tapped", async () => {
    stubMatchMedia(true);
    renderWithProviders(
      <PlayerShell
        {...baseProps}
        rail={
          <nav>
            {/* Any <a> exercises the closest("a") delegation; a hash href keeps
                Next's no-html-link-for-pages lint out of this unit test. */}
            <a href="#lesson-b">Lesson B</a>
          </nav>
        }
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /course content/i }));
    const link = await screen.findByRole("link", { name: "Lesson B" });
    fireEvent.click(link);
    // Tapping a link delegates to setRailOpen(false); MUI's Drawer keeps the
    // presentation node mounted through the close transition, so wait for the
    // rail content (the link) to actually unmount once the drawer has closed.
    await waitForElementToBeRemoved(() => screen.queryByRole("link", { name: "Lesson B" }));
  });

  it("leaves the drawer open when tapping non-link content inside the rail", async () => {
    stubMatchMedia(true);
    renderWithProviders(
      <PlayerShell
        {...baseProps}
        rail={
          <nav>
            <span>Just some text</span>
          </nav>
        }
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /course content/i }));
    await screen.findByText("Just some text");
    fireEvent.click(screen.getByText("Just some text"));
    // Still open: the rail content (and the dialog wrapper) remain in the DOM.
    expect(screen.getByText("Just some text")).toBeInTheDocument();
  });
});

describe("PlayerShell — quiz countdown milestones + isRed/isYellow coloring", () => {
  beforeEachSetup();

  function TimerStarter({ minutes }: { minutes: number }) {
    const { initTimer, startTimer, lessonId } = useQuizTimer();
    useEffect(() => {
      initTimer("l1", minutes, false);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    useEffect(() => {
      if (lessonId) startTimer();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [lessonId]);
    return <div>pane-with-timer</div>;
  }

  it("shows the 1/4 milestone toast, then transitions through yellow (1:30) and red (0:30)", async () => {
    vi.useFakeTimers();
    try {
      renderWithProviders(<PlayerShell {...baseProps} pane={<TimerStarter minutes={4} />} />);
      // RTL's render() flushes the two chained mount-time effects (initTimer
      // sets lessonId → re-render → startTimer) inside act, so the countdown is
      // already armed at 4:00. Under fake timers we must NOT use findBy* (its
      // internal polling deadlocks against the faked clock) — query synchronously.
      expect(screen.getByText("4:00")).toBeInTheDocument();
      // The wall-clock widget ALSO shows an mm:ss, so match the countdown chip by
      // its exact remaining-time label (unique) rather than a broad mm:ss regex.
      const chipColor = (label: string) =>
        getComputedStyle(screen.getByText(label).parentElement!).color;
      const startColor = chipColor("4:00"); // success zone

      // The countdown re-schedules its 1-second setTimeout from an effect keyed
      // on remainingSeconds, so a single big advanceTimersByTime only fires ONE
      // tick (React hasn't committed + re-armed the next timer yet). Drive it one
      // second at a time so React commits and re-arms between ticks.
      const tick = (seconds: number) => {
        for (let i = 0; i < seconds; i += 1) {
          act(() => {
            vi.advanceTimersByTime(1_000);
          });
        }
      };

      // 240s -> 180s (25% elapsed): the 1/4 milestone toast appears.
      tick(60);
      expect(screen.getByText("3:00")).toBeInTheDocument();
      expect(screen.getByText("Elapsed 1/4 of the quiz time")).toBeInTheDocument();

      // 180s -> 120s (50% elapsed): the toast advances to the 2/4 milestone.
      tick(60);
      expect(screen.getByText("2:00")).toBeInTheDocument();
      expect(screen.getByText("Elapsed 2/4 of the quiz time")).toBeInTheDocument();

      // 120s -> 90s: yellow zone [60,120). Seconds >= 10 → no leading zero (1:30).
      tick(30);
      expect(screen.getByText("1:30")).toBeInTheDocument();
      const yellowColor = chipColor("1:30");
      expect(yellowColor).not.toBe(startColor);

      // 90s -> 60s (75% elapsed): the 3/4 milestone; 60s is still the yellow edge.
      tick(30);
      expect(screen.getByText("1:00")).toBeInTheDocument();
      expect(screen.getByText("Elapsed 3/4 of the quiz time")).toBeInTheDocument();

      // 60s -> 30s: red zone (<25%). Seconds < 10 path also exercised at 4:00 (0).
      tick(30);
      expect(screen.getByText("0:30")).toBeInTheDocument();
      const redColor = chipColor("0:30");
      expect(redColor).not.toBe(yellowColor);
      expect(redColor).not.toBe(startColor);
    } finally {
      vi.useRealTimers();
    }
  });
});

function beforeEachSetup() {
  beforeEach(() => {
    stubMatchMedia(false);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => ({ success: true }) })),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
}
