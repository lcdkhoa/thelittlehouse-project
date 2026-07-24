import { ThemeProvider } from "@mui/material/styles";
import type { ReactElement, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "@/contexts/LocaleContext";
import { CourseSettingsProvider } from "@/contexts/CourseSettingsContext";
import { appTheme } from "@/styles/theme";
import { DEFAULT_COURSE_SETTINGS, type CourseSettings } from "@/lib/course-settings";
import type { PlayerLesson, PlayerModule } from "@/utils/get-course-player";
import { act, fireEvent, render, screen, waitFor } from "../../../../test/render";
import LessonPane from "./LessonPane";

/**
 * Residual-branch coverage for LessonPane.tsx, split out from LessonPane.test.tsx
 * so the happy-path suite there stays untouched. Covers: background/carded
 * settings combos, the render-phase prevLessonId/videoRequiredQuiz reset on a
 * soft lesson switch, MIN_TIME/SCROLL_END completion gating (incl. the scroll
 * handler + scroll-to-top FAB), the download-cert no-url branch, the
 * bunny-processing video state, empty-content DISCUSSION/ASSIGNMENT bodies, the
 * generic (non-schedule) locked-module message, and the WATCH_END enforced
 * pass-through to VideoLessonPlayer.
 */

// Track the last props VideoLessonPlayer/useLessonNotes were given so we can
// assert on real pass-through behavior instead of mock-call internals.
const notesMockState = vi.hoisted(() => ({ error: null as string | null }));

vi.mock("./AssignmentSubmit", () => ({
  default: () => <div data-testid="assignment-submit" />,
}));
vi.mock("./DiscussionThread", () => ({
  default: () => <div data-testid="discussion-thread" />,
}));
vi.mock("./LessonActions", () => ({
  default: () => <div data-testid="lesson-actions" />,
}));
vi.mock("./notes/ReadingAnnotator", () => ({
  default: () => <div data-testid="reading-annotator" />,
}));
vi.mock("./LessonSideRail", () => ({
  default: () => <div data-testid="lesson-side-rail" />,
}));
vi.mock("./notes/useLessonNotes", () => ({
  useLessonNotes: () => ({
    notes: [],
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    error: notesMockState.error,
    clearError: vi.fn(),
  }),
}));
vi.mock("./QuizRunner", () => ({
  default: () => <div data-testid="quiz-runner" />,
}));
vi.mock("./UnlockForm", () => ({
  default: ({ moduleId }: { moduleId: string }) => <div data-testid="unlock-form">{moduleId}</div>,
}));
// Renders watchEnforced as visible text so the WATCH_END/enforced pass-through
// (a real prop computed by LessonPane, otherwise invisible behind the child) is
// an observable assertion rather than a mock-call check.
vi.mock("./VideoLessonPlayer", () => ({
  default: ({ watchEnforced }: { watchEnforced: boolean }) => (
    <div data-testid="video-lesson-player">{String(watchEnforced)}</div>
  ),
}));

function renderPane(ui: ReactElement, settings: CourseSettings = DEFAULT_COURSE_SETTINGS) {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <ThemeProvider theme={appTheme}>
        <LocaleProvider initialLocale="en">
          <CourseSettingsProvider courseId="course-1" initial={settings} resetDefaults={settings}>
            {children}
          </CourseSettingsProvider>
        </LocaleProvider>
      </ThemeProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

function jsonResponse(body: unknown, ok = true) {
  return { ok, json: () => Promise.resolve(body) } as Response;
}

const NO_LOCK = {
  locked: false,
  reasons: [] as string[],
  hasPassword: false,
  availableFrom: null,
  availableUntil: null,
};

function makeModule(overrides: Partial<PlayerModule> = {}): PlayerModule {
  return {
    id: "mod-1",
    title: "Module 1",
    summary: null,
    sortOrder: 0,
    lock: NO_LOCK,
    groups: [],
    lessons: [],
    ...overrides,
  };
}

function makeLesson(overrides: Partial<PlayerLesson> = {}): PlayerLesson {
  return {
    id: "lesson-1",
    title: "My Lesson",
    type: "READING",
    sortOrder: 0,
    sectionId: null,
    optional: false,
    estimatedMinutes: 5,
    videoUrl: null,
    bunnyVideoId: null,
    audioUrl: null,
    completionRule: "MANUAL",
    completionThreshold: null,
    completionEnforced: true,
    status: "NOT_STARTED",
    hasRequiredQuiz: false,
    ...overrides,
  };
}

const BASE_PROPS = {
  courseId: "course-1",
  content: {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Hi" }] }],
  },
  enrolled: true,
  isAuthenticated: true,
  isTeacher: false,
  currentUserId: "user-1",
  canModerate: false,
  preview: false,
  prevHref: null,
  nextHref: null,
};

describe("LessonPane — background + floating card branches", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ success: true, data: {} })));
    Element.prototype.scrollTo = vi.fn();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  // A teacher's custom content background is now the GROUND behind the floating
  // lesson card (D-152 re-skin), not a style on the scroll box.
  function groundOf(container: HTMLElement) {
    return container.querySelector('[data-testid="lesson-ground"]') as HTMLElement;
  }
  function cardOf(container: HTMLElement) {
    return container.querySelector('[data-testid="lesson-card"]') as HTMLElement;
  }

  it("grounds the pane with a solid color when bgType is color with a color set", () => {
    const { container } = renderPane(
      <LessonPane {...BASE_PROPS} lesson={makeLesson()} module={makeModule()} />,
      { ...DEFAULT_COURSE_SETTINGS, bgType: "color", bgColor: "rgb(10, 20, 30)" },
    );
    expect(getComputedStyle(groundOf(container)).backgroundColor).toBe("rgb(10, 20, 30)");
  });

  it("uses no ground background when bgType is color but bgColor is unset", () => {
    const { container } = renderPane(
      <LessonPane {...BASE_PROPS} lesson={makeLesson()} module={makeModule()} />,
      { ...DEFAULT_COURSE_SETTINGS, bgType: "color", bgColor: null },
    );
    expect(getComputedStyle(groundOf(container)).backgroundImage).toBe("none");
  });

  it("grounds the pane with the image when bgType is image with an image set", () => {
    const { container } = renderPane(
      <LessonPane {...BASE_PROPS} lesson={makeLesson()} module={makeModule()} />,
      { ...DEFAULT_COURSE_SETTINGS, bgType: "image", bgImage: "https://cdn.example.com/bg.jpg" },
    );
    expect(getComputedStyle(groundOf(container)).backgroundImage).toContain(
      "https://cdn.example.com/bg.jpg",
    );
  });

  it("always wraps the lesson in a shadowless card, even with no background set", () => {
    const { container } = renderPane(
      <LessonPane {...BASE_PROPS} lesson={makeLesson()} module={makeModule()} />,
      { ...DEFAULT_COURSE_SETTINGS }, // bgType: "none"
    );
    const card = cardOf(container);
    // The card is always present now (previously only when a bg image was set)…
    expect(card).not.toBeNull();
    // …and carries a border, not a drop shadow (the new flat, Coursera look).
    // jsdom reports an unset box-shadow as "" (not "none").
    const shadow = getComputedStyle(card).boxShadow;
    expect(shadow === "" || shadow === "none").toBe(true);
    // The scrollable content + the pinned prev/next footer both live INSIDE it.
    expect(card.querySelector('[data-testid="lesson-scroll"]')).not.toBeNull();
    // Prev/next render as <a> (component={Link}); their presence inside the card
    // proves the footer is pinned within the card, not a separate strip below it.
    expect(card.querySelectorAll("a").length).toBeGreaterThanOrEqual(2);
  });
});

describe("LessonPane — soft lesson switch (render-phase state reset)", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ success: true, data: {} })));
    Element.prototype.scrollTo = vi.fn();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("re-derives videoRequiredQuiz from the new lesson when the id changes without unmounting", () => {
    const lessonA = makeLesson({
      id: "video-a",
      type: "VIDEO",
      videoUrl: "https://cdn.example.com/a.mp4",
      completionRule: "WATCH_END",
      completionThreshold: 50,
      completionEnforced: true,
      hasRequiredQuiz: false,
    });
    const { rerender } = renderPane(
      <LessonPane {...BASE_PROPS} lesson={lessonA} module={makeModule()} />,
    );
    // hasRequiredQuiz=false -> the quiz-inclusive hint variant is not shown.
    expect(
      screen.getByText("Watch at least 50% of the video to complete this lesson."),
    ).toBeInTheDocument();

    const lessonB = makeLesson({
      id: "video-b",
      type: "VIDEO",
      videoUrl: "https://cdn.example.com/b.mp4",
      completionRule: "WATCH_END",
      completionThreshold: 50,
      completionEnforced: true,
      hasRequiredQuiz: true,
    });
    rerender(<LessonPane {...BASE_PROPS} lesson={lessonB} module={makeModule()} />);
    // A different lesson id with hasRequiredQuiz=true immediately (render phase,
    // before the id-change effect even runs) swaps in the quiz-inclusive hint.
    expect(
      screen.getByText(
        "Watch at least 50% of the video and answer the questions to complete this lesson.",
      ),
    ).toBeInTheDocument();

    const lessonC = makeLesson({
      id: "video-c",
      type: "VIDEO",
      videoUrl: "https://cdn.example.com/c.mp4",
      completionRule: "WATCH_END",
      completionThreshold: 50,
      completionEnforced: true,
      hasRequiredQuiz: undefined,
    });
    rerender(<LessonPane {...BASE_PROPS} lesson={lessonC} module={makeModule()} />);
    // hasRequiredQuiz undefined (nullish) falls back to false again.
    expect(
      screen.getByText("Watch at least 50% of the video to complete this lesson."),
    ).toBeInTheDocument();
  });
});

describe("LessonPane — MIN_TIME completion + scroll handling", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ success: true, data: {} })));
    Element.prototype.scrollTo = vi.fn();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("satisfies MIN_TIME after dwelling for the threshold, hiding the requirement hint", () => {
    vi.useFakeTimers();
    try {
      renderPane(
        <LessonPane
          {...BASE_PROPS}
          lesson={makeLesson({
            completionRule: "MIN_TIME",
            completionThreshold: 1,
            completionEnforced: true,
          })}
          module={makeModule()}
        />,
      );
      expect(
        screen.getByText("Spend about 1s more on this lesson to complete it."),
      ).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(
        screen.queryByText("Spend about 1s more on this lesson to complete it."),
      ).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("hides the requirement hint for a gated rule once the lesson is already COMPLETED", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson({
          type: "READING",
          completionRule: "SCROLL_END",
          completionEnforced: true,
          status: "COMPLETED",
        })}
        module={makeModule()}
      />,
    );
    expect(
      screen.queryByText("Read through to the end of the lesson to complete it."),
    ).not.toBeInTheDocument();
  });

  it("shows/hides the scroll-to-top FAB as scrollTop crosses the 400px threshold", () => {
    const { container } = renderPane(
      <LessonPane {...BASE_PROPS} lesson={makeLesson()} module={makeModule()} />,
    );
    const scrollBox = container.querySelector('[data-testid="lesson-scroll"]') as HTMLElement;
    Object.defineProperty(scrollBox, "scrollTop", { value: 500, configurable: true });
    fireEvent.scroll(scrollBox);
    const fabShown = screen.getByRole("button", { name: "scroll back to top" });
    expect(getComputedStyle(fabShown).transform).not.toBe("scale(0)");

    Object.defineProperty(scrollBox, "scrollTop", { value: 100, configurable: true });
    fireEvent.scroll(scrollBox);
    // Zoom keeps the Fab mounted while transitioning out (no unmountOnExit) —
    // the observable difference is the transform Zoom drives to scale(0) for
    // `in=false` (Zoom animates transform, not opacity).
    const fabHidden = screen.getByRole("button", { name: "scroll back to top" });
    expect(getComputedStyle(fabHidden).transform).toBe("scale(0)");
  });

  it("scrolls the pane back to the top when the FAB is clicked", () => {
    const { container } = renderPane(
      <LessonPane {...BASE_PROPS} lesson={makeLesson()} module={makeModule()} />,
    );
    const scrollBox = container.querySelector('[data-testid="lesson-scroll"]') as HTMLElement;
    Object.defineProperty(scrollBox, "scrollTop", { value: 500, configurable: true });
    fireEvent.scroll(scrollBox);
    const scrollToMock = Element.prototype.scrollTo as ReturnType<typeof vi.fn>;
    scrollToMock.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "scroll back to top" }));
    expect(scrollToMock).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
  });

  it("marks SCROLL_END criteria met once scrolled to the bottom, and not before", () => {
    const { container } = renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson({ type: "READING", completionRule: "SCROLL_END" })}
        module={makeModule()}
      />,
    );
    const scrollBox = container.querySelector('[data-testid="lesson-scroll"]') as HTMLElement;
    Object.defineProperty(scrollBox, "scrollTop", { value: 0, configurable: true });
    Object.defineProperty(scrollBox, "clientHeight", { value: 100, configurable: true });
    Object.defineProperty(scrollBox, "scrollHeight", { value: 1000, configurable: true });
    fireEvent.scroll(scrollBox);
    expect(
      screen.getByText("Read through to the end of the lesson to complete it."),
    ).toBeInTheDocument();

    Object.defineProperty(scrollBox, "scrollTop", { value: 900, configurable: true });
    fireEvent.scroll(scrollBox);
    expect(
      screen.queryByText("Read through to the end of the lesson to complete it."),
    ).not.toBeInTheDocument();
  });
});

describe("LessonPane — download certificate without a url", () => {
  beforeEach(() => {
    Element.prototype.scrollTo = vi.fn();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("does not open a window when the cert endpoint returns no url", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ success: true, data: {} })),
    );
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        progressCompleted={3}
        progressTotal={3}
        lesson={makeLesson()}
        module={makeModule()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Download certificate" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/account/certs/course-1"));
    expect(openSpy).not.toHaveBeenCalled();
  });
});

describe("LessonPane — video processing state and empty DISCUSSION/ASSIGNMENT bodies", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ success: true, data: {} })));
    Element.prototype.scrollTo = vi.fn();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("shows a processing note for a VIDEO lesson uploaded to Bunny but not yet transcoded", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson({ type: "VIDEO", videoUrl: null, bunnyVideoId: "bunny-123" })}
        module={makeModule()}
      />,
    );
    expect(
      screen.getByText("This video is being processed, please check back shortly."),
    ).toBeInTheDocument();
  });

  it("renders the DiscussionThread with no intro body when content is empty", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        content={null}
        lesson={makeLesson({ type: "DISCUSSION" })}
        module={makeModule()}
      />,
    );
    expect(screen.getByTestId("discussion-thread")).toBeInTheDocument();
    expect(screen.queryByText("Hi")).not.toBeInTheDocument();
  });

  it("renders the AssignmentSubmit form with no instructions body when content is empty", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        content={null}
        lesson={makeLesson({ type: "ASSIGNMENT" })}
        module={makeModule()}
      />,
    );
    expect(screen.getByTestId("assignment-submit")).toBeInTheDocument();
    expect(screen.queryByText("Hi")).not.toBeInTheDocument();
  });
});

describe("LessonPane — generic locked-module message (no schedule/password reason)", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ success: true, data: {} })));
    Element.prototype.scrollTo = vi.fn();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("shows the generic locked message when locked with no schedule/password reason", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson()}
        module={makeModule({ lock: { ...NO_LOCK, locked: true, reasons: [] } })}
      />,
    );
    expect(screen.getByText("This module is currently locked.")).toBeInTheDocument();
  });
});

describe("LessonPane — WATCH_END enforced pass-through", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ success: true, data: {} })));
    Element.prototype.scrollTo = vi.fn();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("passes watchEnforced=true to the video player when the rule is WATCH_END and enforced", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson({
          type: "VIDEO",
          videoUrl: "https://cdn.example.com/v.mp4",
          completionRule: "WATCH_END",
          completionEnforced: true,
        })}
        module={makeModule()}
      />,
    );
    expect(screen.getByTestId("video-lesson-player")).toHaveTextContent("true");
  });

  it("passes watchEnforced=false when WATCH_END is not enforced", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson({
          type: "VIDEO",
          videoUrl: "https://cdn.example.com/v.mp4",
          completionRule: "WATCH_END",
          completionEnforced: false,
        })}
        module={makeModule()}
      />,
    );
    expect(screen.getByTestId("video-lesson-player")).toHaveTextContent("false");
  });
});

describe("LessonPane — notes save-error snackbar (limit reached)", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ success: true, data: {} })));
    Element.prototype.scrollTo = vi.fn();
    notesMockState.error = "limit";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    notesMockState.error = null;
  });

  it("shows the notes-limit-reached message rather than the generic save error", () => {
    renderPane(<LessonPane {...BASE_PROPS} lesson={makeLesson()} module={makeModule()} />);
    expect(screen.getByText(/reached the maximum|limit/i)).toBeInTheDocument();
  });
});
