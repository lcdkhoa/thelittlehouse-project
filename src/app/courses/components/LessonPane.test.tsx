import { ThemeProvider } from "@mui/material/styles";
import type { ReactElement, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "@/contexts/LocaleContext";
import { CourseSettingsProvider } from "@/contexts/CourseSettingsContext";
import { appTheme } from "@/styles/theme";
import { DEFAULT_COURSE_SETTINGS } from "@/lib/course-settings";
import type { PlayerLesson, PlayerModule } from "@/utils/get-course-player";
import { render, screen, userEvent, waitFor } from "../../../../test/render";
import LessonPane from "./LessonPane";

// Mock every child so LessonPane's own render/gating logic is under test —
// not the internals of the video player, quiz runner, discussion, etc.
vi.mock("./AssignmentSubmit", () => ({
  default: () => <div data-testid="assignment-submit" />,
}));
vi.mock("./DiscussionThread", () => ({
  default: () => <div data-testid="discussion-thread" />,
}));
vi.mock("./LessonActions", () => ({
  default: () => <div data-testid="lesson-actions" />,
}));
vi.mock("./notes/LessonNotesSection", () => ({
  default: () => <div data-testid="lesson-notes-section" />,
}));
vi.mock("./notes/ReadingAnnotator", () => ({
  default: () => <div data-testid="reading-annotator" />,
}));
vi.mock("./notes/VideoNoteComposer", () => ({
  default: () => <div data-testid="video-note-composer" />,
}));
vi.mock("./notes/useLessonNotes", () => ({
  useLessonNotes: () => ({
    notes: [],
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    error: null,
    clearError: vi.fn(),
  }),
}));
vi.mock("./QuizRunner", () => ({
  default: () => <div data-testid="quiz-runner" />,
}));
vi.mock("./UnlockForm", () => ({
  default: ({ moduleId }: { moduleId: string }) => (
    <div data-testid="unlock-form">{moduleId}</div>
  ),
}));
vi.mock("./VideoLessonPlayer", () => ({
  default: () => <div data-testid="video-lesson-player" />,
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
  content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Hi" }] }] },
  enrolled: true,
  isAuthenticated: true,
  isTeacher: false,
  currentUserId: "user-1",
  canModerate: false,
  preview: false,
  prevHref: null,
  nextHref: null,
};

describe("LessonPane", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ success: true, data: {} })));
    // jsdom doesn't implement Element.scrollTo — LessonPane calls it on lesson change.
    Element.prototype.scrollTo = vi.fn();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("shows the no-lessons empty state when lesson/module are null", () => {
    renderPane(<LessonPane {...BASE_PROPS} lesson={null} module={null} />);
    expect(screen.getByText("No lessons yet")).toBeInTheDocument();
    expect(
      screen.getByText("This course has no content yet. Please check back later."),
    ).toBeInTheDocument();
  });

  it("renders a reading lesson's title, type eyebrow, and content", () => {
    renderPane(
      <LessonPane {...BASE_PROPS} lesson={makeLesson()} module={makeModule()} />,
    );
    expect(screen.getByText("My Lesson")).toBeInTheDocument();
    expect(screen.getByText("Reading")).toBeInTheDocument();
    expect(screen.getByText("Hi")).toBeInTheDocument();
    expect(screen.getByTestId("lesson-actions")).toBeInTheDocument();
  });

  it("shows the optional chip when the lesson is optional", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson({ optional: true })}
        module={makeModule()}
      />,
    );
    expect(screen.getByText("Optional")).toBeInTheDocument();
  });

  it("shows the preview banner in preview mode and never calls resume", async () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        preview
        lesson={makeLesson()}
        module={makeModule()}
      />,
    );
    expect(
      screen.getByText("Preview mode — your learning activity won't be saved."),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(fetch).not.toHaveBeenCalledWith(
        "/api/lessons/lesson-1/resume",
        expect.anything(),
      );
    });
  });

  it("posts a resume ping for an authenticated learner on an unlocked module", async () => {
    renderPane(
      <LessonPane {...BASE_PROPS} lesson={makeLesson()} module={makeModule()} />,
    );
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/lessons/lesson-1/resume",
        expect.objectContaining({ method: "POST" }),
      ),
    );
  });

  it("shows the reading annotator and notes section for a READING lesson", () => {
    renderPane(
      <LessonPane {...BASE_PROPS} lesson={makeLesson()} module={makeModule()} />,
    );
    expect(screen.getByTestId("reading-annotator")).toBeInTheDocument();
    expect(screen.getByTestId("lesson-notes-section")).toBeInTheDocument();
    expect(screen.queryByTestId("video-note-composer")).not.toBeInTheDocument();
  });

  it("renders the video player and note composer for a VIDEO lesson with a source", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson({ type: "VIDEO", videoUrl: "https://cdn.example.com/v.mp4" })}
        module={makeModule()}
      />,
    );
    expect(screen.getByTestId("video-lesson-player")).toBeInTheDocument();
    expect(screen.getByTestId("video-note-composer")).toBeInTheDocument();
    expect(screen.queryByTestId("reading-annotator")).not.toBeInTheDocument();
  });

  it("shows a no-video-source note for a VIDEO lesson without a url", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson({ type: "VIDEO", videoUrl: null })}
        module={makeModule()}
      />,
    );
    expect(
      screen.getByText("This video lesson has no video source yet."),
    ).toBeInTheDocument();
  });

  it("renders the player and note composer for an AUDIO lesson with a source", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson({ type: "AUDIO", audioUrl: "https://media.example.com/a.mp3" })}
        module={makeModule()}
      />,
    );
    expect(screen.getByTestId("video-lesson-player")).toBeInTheDocument();
    expect(screen.getByTestId("video-note-composer")).toBeInTheDocument();
  });

  it("shows a no-audio-source note for an AUDIO lesson without a url", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson({ type: "AUDIO", audioUrl: null })}
        module={makeModule()}
      />,
    );
    expect(screen.getByText("This audio lesson has no audio source yet.")).toBeInTheDocument();
  });

  it("renders the QuizRunner and quiz completion hint for a non-completed QUIZ lesson", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson({ type: "QUIZ", status: "NOT_STARTED" })}
        module={makeModule()}
      />,
    );
    expect(screen.getByTestId("quiz-runner")).toBeInTheDocument();
    expect(
      screen.getByText("Pass the quiz and you've completed this lesson."),
    ).toBeInTheDocument();
  });

  it("hides the quiz requirement hint once the quiz lesson is completed", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson({ type: "QUIZ", status: "COMPLETED" })}
        module={makeModule()}
      />,
    );
    expect(
      screen.queryByText("Pass the quiz and you've completed this lesson."),
    ).not.toBeInTheDocument();
  });

  it("renders the discussion thread with the intro body for a DISCUSSION lesson", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson({ type: "DISCUSSION" })}
        module={makeModule()}
      />,
    );
    expect(screen.getByTestId("discussion-thread")).toBeInTheDocument();
    expect(screen.getByText("Hi")).toBeInTheDocument();
  });

  it("renders assignment instructions and the submit form for an ASSIGNMENT lesson", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson({ type: "ASSIGNMENT" })}
        module={makeModule()}
      />,
    );
    expect(screen.getByTestId("assignment-submit")).toBeInTheDocument();
    expect(screen.getByText("Hi")).toBeInTheDocument();
  });

  it("shows the empty-doc note for a reading lesson with no content", () => {
    renderPane(
      <LessonPane {...BASE_PROPS} content={null} lesson={makeLesson()} module={makeModule()} />,
    );
    expect(
      screen.getByText("Reading content will be available soon."),
    ).toBeInTheDocument();
  });

  it("shows the password unlock form for a password-locked module and hides the lesson body", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson()}
        module={makeModule({
          lock: { ...NO_LOCK, locked: true, hasPassword: true, reasons: ["password"] },
        })}
      />,
    );
    expect(screen.getByTestId("unlock-form")).toHaveTextContent("mod-1");
    expect(screen.queryByText("Hi")).not.toBeInTheDocument();
    expect(screen.queryByTestId("lesson-actions")).not.toBeInTheDocument();
  });

  it("shows a schedule-not-open message for a schedule-before locked module", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson()}
        module={makeModule({
          lock: {
            ...NO_LOCK,
            locked: true,
            reasons: ["schedule_before"],
            availableFrom: new Date("2026-08-01T10:00:00.000Z"),
          },
        })}
      />,
    );
    expect(screen.getByText("Module not open yet")).toBeInTheDocument();
  });

  it("shows a schedule-closed message for a schedule-after locked module", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson()}
        module={makeModule({
          lock: {
            ...NO_LOCK,
            locked: true,
            reasons: ["schedule_after"],
            availableUntil: new Date("2020-01-01T10:00:00.000Z"),
          },
        })}
      />,
    );
    expect(screen.getByText("Module closed")).toBeInTheDocument();
  });

  it("hides the LessonActions bar for teacher viewers outside preview", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        isTeacher
        lesson={makeLesson()}
        module={makeModule()}
      />,
    );
    expect(screen.queryByTestId("lesson-actions")).not.toBeInTheDocument();
  });

  it("shows LessonActions for a teacher in preview mode", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        isTeacher
        preview
        lesson={makeLesson()}
        module={makeModule()}
      />,
    );
    expect(screen.getByTestId("lesson-actions")).toBeInTheDocument();
  });

  it("renders the prev/next nav links using the given hrefs", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        prevHref="/courses/x/learn?lesson=a"
        nextHref="/courses/x/learn?lesson=c"
        lesson={makeLesson()}
        module={makeModule()}
      />,
    );
    expect(screen.getByRole("link", { name: "Previous item" })).toHaveAttribute(
      "href",
      "/courses/x/learn?lesson=a",
    );
    expect(screen.getByRole("link", { name: "Next item" })).toHaveAttribute(
      "href",
      "/courses/x/learn?lesson=c",
    );
  });

  it("shows the congratulations banner and downloads the certificate on click", async () => {
    const user = userEvent.setup();
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    (fetch as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
      if (String(url).includes("/api/account/certs/")) {
        return Promise.resolve(
          jsonResponse({ success: true, data: { url: "https://cdn.example.com/cert.pdf" } }),
        );
      }
      return Promise.resolve(jsonResponse({ success: true, data: {} }));
    });
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        progressCompleted={3}
        progressTotal={3}
        lesson={makeLesson()}
        module={makeModule()}
      />,
    );
    expect(
      screen.getByText("Congratulations on completing the course!"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Download certificate" }));
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith("/api/account/certs/course-1"),
    );
    await waitFor(() =>
      expect(openSpy).toHaveBeenCalledWith(
        "https://cdn.example.com/cert.pdf",
        "_blank",
        "noopener,noreferrer",
      ),
    );
  });

  it("does not show the congratulations banner in preview mode even if progress is complete", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        preview
        progressCompleted={3}
        progressTotal={3}
        lesson={makeLesson()}
        module={makeModule()}
      />,
    );
    expect(
      screen.queryByText("Congratulations on completing the course!"),
    ).not.toBeInTheDocument();
  });

  it("disables notes (no annotator) for a guest viewer", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        isAuthenticated={false}
        lesson={makeLesson()}
        module={makeModule()}
      />,
    );
    expect(screen.queryByTestId("reading-annotator")).not.toBeInTheDocument();
    expect(screen.queryByTestId("lesson-notes-section")).not.toBeInTheDocument();
  });
});
