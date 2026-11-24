import { ThemeProvider } from "@mui/material/styles";
import type { ReactElement, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "@/contexts/LocaleContext";
import { CourseSettingsProvider } from "@/contexts/CourseSettingsContext";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import { appTheme } from "@/styles/theme";
import { DEFAULT_COURSE_SETTINGS, type CourseSettings } from "@/lib/course-settings";
import type { PlayerLesson, PlayerModule } from "@/utils/get-course-player";
import { render } from "../../../../test/render";
import LessonPane from "./LessonPane";

const activityMock = vi.hoisted(() => vi.fn());

vi.mock("./useLessonActivity", () => ({ useLessonActivity: activityMock }));
vi.mock("./SimulationToggle", () => ({ default: () => null }));
vi.mock("./AssignmentSubmit", () => ({
  default: () => <div data-testid="assignment-submit" />,
}));
vi.mock("./DiscussionThread", () => ({
  default: () => <div data-testid="discussion-thread" />,
}));
const notesMockState = vi.hoisted(() => ({ error: null as string | null }));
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
            <SnackbarProvider>{children}</SnackbarProvider>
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

function lastActivityArg() {
  const call = activityMock.mock.calls[activityMock.mock.calls.length - 1];
  return call?.[0] as { lessonId: string | null; enabled: boolean };
}

describe("LessonPane — lesson activity", () => {
  beforeEach(() => {
    activityMock.mockClear();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ success: true, data: {} })));
    Element.prototype.scrollTo = vi.fn();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("học sinh đã ghi danh ⇒ enabled true, lessonId = id bài", () => {
    renderPane(<LessonPane {...BASE_PROPS} lesson={makeLesson()} module={makeModule()} />);

    expect(lastActivityArg()).toEqual({ lessonId: "lesson-1", enabled: true });
  });

  it("giáo viên ⇒ enabled false", () => {
    renderPane(
      <LessonPane {...BASE_PROPS} isTeacher lesson={makeLesson()} module={makeModule()} />,
    );

    expect(lastActivityArg().enabled).toBe(false);
  });

  it("xem trước ⇒ enabled false", () => {
    renderPane(<LessonPane {...BASE_PROPS} preview lesson={makeLesson()} module={makeModule()} />);

    expect(lastActivityArg().enabled).toBe(false);
  });

  it("mô phỏng học sinh ⇒ enabled false", () => {
    renderPane(<LessonPane {...BASE_PROPS} simulate lesson={makeLesson()} module={makeModule()} />);

    expect(lastActivityArg().enabled).toBe(false);
  });

  it("chưa ghi danh ⇒ enabled false", () => {
    renderPane(
      <LessonPane {...BASE_PROPS} enrolled={false} lesson={makeLesson()} module={makeModule()} />,
    );

    expect(lastActivityArg().enabled).toBe(false);
  });

  it("chưa đăng nhập ⇒ enabled false", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        isAuthenticated={false}
        lesson={makeLesson()}
        module={makeModule()}
      />,
    );

    expect(lastActivityArg().enabled).toBe(false);
  });

  it("bài bị khoá ⇒ enabled false", () => {
    const lockedLesson = makeLesson({ lock: { ...makeLesson().lock, locked: true } });
    renderPane(<LessonPane {...BASE_PROPS} lesson={lockedLesson} module={makeModule()} />);

    expect(lastActivityArg().enabled).toBe(false);
  });

  it("không có bài (lesson null) ⇒ lessonId null, enabled false", () => {
    renderPane(
      <LessonPane {...BASE_PROPS} lesson={null as unknown as PlayerLesson} module={makeModule()} />,
    );

    expect(lastActivityArg()).toEqual({ lessonId: null, enabled: false });
  });
});
