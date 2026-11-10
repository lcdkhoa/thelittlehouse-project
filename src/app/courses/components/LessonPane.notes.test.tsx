import { ThemeProvider } from "@mui/material/styles";
import type { ReactElement, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "@/contexts/LocaleContext";
import { CourseSettingsProvider } from "@/contexts/CourseSettingsContext";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import { appTheme } from "@/styles/theme";
import { DEFAULT_COURSE_SETTINGS } from "@/lib/course-settings";
import type { PlayerLesson, PlayerModule } from "@/utils/get-course-player";
import { act, render, screen, userEvent, within } from "../../../../test/render";
import LessonPane from "./LessonPane";

/**
 * "Save note" trigger relocation (D-222): the button + dialog now live next to
 * the lesson content title in LessonPane, not inside LessonSideRail — which is
 * mocked out here (its own list/collapse behavior is covered by
 * LessonSideRail.test.tsx).
 */

const notesMock = vi.hoisted(() => ({
  create: vi.fn().mockResolvedValue({ id: "new-note" }),
}));
const controllerReady = vi.hoisted(() => ({
  fire: null as ((c: unknown) => void) | null,
}));

vi.mock("./AssignmentSubmit", () => ({ default: () => <div data-testid="assignment-submit" /> }));
vi.mock("./DiscussionThread", () => ({ default: () => <div data-testid="discussion-thread" /> }));
vi.mock("./LessonActions", () => ({ default: () => <div data-testid="lesson-actions" /> }));
vi.mock("./notes/ReadingAnnotator", () => ({
  default: () => <div data-testid="reading-annotator" />,
}));
vi.mock("./LessonSideRail", () => ({ default: () => <div data-testid="lesson-side-rail" /> }));
vi.mock("./notes/useLessonNotes", () => ({
  useLessonNotes: () => ({
    notes: [],
    create: notesMock.create,
    update: vi.fn(),
    remove: vi.fn(),
    error: null,
    clearError: vi.fn(),
  }),
}));
vi.mock("./QuizRunner", () => ({ default: () => <div data-testid="quiz-runner" /> }));
vi.mock("./UnlockForm", () => ({ default: () => <div data-testid="unlock-form" /> }));
// Captures the onControllerReady callback so a test can simulate the real
// player announcing playback controls (pause/getTime), without depending on
// VideoLessonPlayer's own internals.
vi.mock("./VideoLessonPlayer", () => ({
  default: ({ onControllerReady }: { onControllerReady?: (c: unknown) => void }) => {
    controllerReady.fire = onControllerReady ?? null;
    return <div data-testid="video-lesson-player" />;
  },
}));

function renderPane(ui: ReactElement) {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <ThemeProvider theme={appTheme}>
        <LocaleProvider initialLocale="en">
          <CourseSettingsProvider
            courseId="course-1"
            initial={DEFAULT_COURSE_SETTINGS}
            resetDefaults={DEFAULT_COURSE_SETTINGS}
          >
            <SnackbarProvider>{children}</SnackbarProvider>
          </CourseSettingsProvider>
        </LocaleProvider>
      </ThemeProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

function makeModule(overrides: Partial<PlayerModule> = {}): PlayerModule {
  return {
    id: "mod-1",
    title: "Module 1",
    summary: null,
    sortOrder: 0,
    lock: { locked: false, reasons: [], availableFrom: null, availableUntil: null } as never,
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
    // Khoá hiệu lực của bài (D-410): loader luôn cấp; mặc định là bài mở.
    lock: {
      locked: false,
      reasons: [],
      hasPassword: false,
      availableFrom: null,
      availableUntil: null,
      scope: null,
      targetId: null,
    },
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

describe("LessonPane — Save note trigger (D-222)", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue({ ok: true, json: () => Promise.resolve({ success: true, data: {} }) }),
    );
    Element.prototype.scrollTo = vi.fn();
    controllerReady.fire = null;
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("renders the trigger next to the lesson title when notes are enabled", () => {
    renderPane(<LessonPane {...BASE_PROPS} lesson={makeLesson()} module={makeModule()} />);
    expect(screen.getByRole("button", { name: "Save note" })).toBeInTheDocument();
  });

  it("hides the trigger for a guest viewer (notes disabled)", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        isAuthenticated={false}
        lesson={makeLesson()}
        module={makeModule()}
      />,
    );
    expect(screen.queryByRole("button", { name: "Save note" })).not.toBeInTheDocument();
  });

  it("saves a plain note (no timestamp) for a non-media lesson", async () => {
    const user = userEvent.setup();
    renderPane(<LessonPane {...BASE_PROPS} lesson={makeLesson()} module={makeModule()} />);

    await user.click(screen.getByRole("button", { name: "Save note" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByPlaceholderText("Write your note…"), "Free note");
    await user.click(within(dialog).getByRole("button", { name: "Save note" }));

    expect(notesMock.create).toHaveBeenCalledWith({ body: "Free note" });
  });

  it("pauses playback and captures the current timestamp for a video lesson", async () => {
    const user = userEvent.setup();
    const controls = { pause: vi.fn(), getTime: () => 42, seekTo: vi.fn(), play: vi.fn() };
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson({ type: "VIDEO", videoUrl: "https://cdn.example.com/v.mp4" })}
        module={makeModule()}
      />,
    );
    act(() => controllerReady.fire?.(controls));

    await user.click(screen.getByRole("button", { name: "Save note" }));
    expect(controls.pause).toHaveBeenCalled();
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("0:42")).toBeInTheDocument();
    await user.type(within(dialog).getByPlaceholderText("Write your note…"), "At the cut");
    await user.click(within(dialog).getByRole("button", { name: "Save note" }));

    expect(notesMock.create).toHaveBeenCalledWith({ body: "At the cut", timestampSec: 42 });
  });

  it("shows a spinner on the dialog's Save note button while the create request is in flight", async () => {
    const user = userEvent.setup();
    let resolveCreate!: (v: unknown) => void;
    notesMock.create.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        }),
    );
    renderPane(<LessonPane {...BASE_PROPS} lesson={makeLesson()} module={makeModule()} />);

    await user.click(screen.getByRole("button", { name: "Save note" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByPlaceholderText("Write your note…"), "Free note");
    await user.click(within(dialog).getByRole("button", { name: "Save note" }));

    expect(within(dialog).getByRole("progressbar")).toBeInTheDocument();
    resolveCreate({ id: "new-note" });
    await screen.findByRole("button", { name: "Save note" });
  });
});
