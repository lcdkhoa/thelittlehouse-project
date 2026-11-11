import { ThemeProvider } from "@mui/material/styles";
import type { ReactElement, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "@/contexts/LocaleContext";
import { CourseSettingsProvider } from "@/contexts/CourseSettingsContext";
import { SimulationSessionProvider } from "@/contexts/SimulationSessionContext";
import { appTheme } from "@/styles/theme";
import { DEFAULT_COURSE_SETTINGS } from "@/lib/course-settings";
import type { PlayerLesson, PlayerModule } from "@/utils/get-course-player";
import { fireEvent, render, screen, userEvent, waitFor } from "../../../../test/render";
import { LESSON_TYPE_COLOR_VAR } from "@/styles/lesson-type-colors";
import LessonPane from "./LessonPane";

const routerMock = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  back: vi.fn(),
}));
vi.mock("next/navigation", async () => {
  const actual = await vi.importActual<typeof import("next/navigation")>("next/navigation");
  return { ...actual, useRouter: () => routerMock };
});

const snackbarMock = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}));
vi.mock("@/contexts/SnackbarContext", async () => {
  const actual = await vi.importActual<typeof import("@/contexts/SnackbarContext")>(
    "@/contexts/SnackbarContext",
  );
  return { ...actual, useSnackbar: () => snackbarMock };
});

// Mock every child so LessonPane's own render/gating logic is under test —
// not the internals of the video player, quiz runner, discussion, etc.
vi.mock("./AssignmentSubmit", () => ({
  default: (props: { onComplete?: () => void }) => (
    <button data-testid="assignment-submit" onClick={() => props.onComplete?.()}>
      Submit Assignment
    </button>
  ),
}));
vi.mock("./DiscussionThread", () => ({
  default: () => <div data-testid="discussion-thread" />,
}));
vi.mock("./notes/ReadingAnnotator", () => ({
  default: () => <div data-testid="reading-annotator" />,
}));
// Props captured so M5 (audit 2026-08-05) can assert LessonPane's OWN wiring
// decision (mount for a guest? which isGuest/loginHref/courseFiles it hands
// down) without depending on LessonSideRail's internal rendering — that is
// covered separately in LessonSideRail.test.tsx.
const lessonSideRailProps = vi.hoisted(
  () => ({ current: null }) as { current: null | Record<string, unknown> },
);
vi.mock("./LessonSideRail", () => ({
  default: (props: Record<string, unknown>) => {
    lessonSideRailProps.current = props;
    return <div data-testid="lesson-side-rail" />;
  },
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
  // A guest quiz reports its score up via onGuestScore — expose it as a clickable
  // so the guest-score wiring (→ localStorage) can be asserted without a render
  // loop (D-213 behavior).
  default: (props: {
    lessonId: string;
    onGuestScore?: (id: string, s: { score: number; total: number }) => void;
  }) => (
    <button
      data-testid="quiz-runner"
      onClick={() => props.onGuestScore?.(props.lessonId, { score: 90, total: 100 })}
    >
      quiz
    </button>
  ),
}));
// Stub PHẢI phơi prop ra DOM: một stub nuốt prop làm assert không bao giờ đỏ nổi.
vi.mock("./SimulationToggle", () => ({
  default: ({ simulate, courseSlug }: { simulate: boolean; courseSlug: string }) => (
    <div data-testid="sim-toggle" data-simulate={String(simulate)} data-slug={courseSlug} />
  ),
}));

vi.mock("./UnlockForm", () => ({
  default: ({
    scope,
    targetId,
    simulate,
    shareToken,
  }: {
    scope: string;
    targetId: string;
    simulate?: boolean;
    shareToken?: string | null;
  }) => (
    <div data-testid="unlock-form">
      {`${scope}:${targetId}:${simulate ? "sim" : "real"}${shareToken ? `:${shareToken}` : ""}`}
    </div>
  ),
}));
vi.mock("./VideoLessonPlayer", () => ({
  default: (props: { completed?: boolean }) => (
    <div data-testid="video-lesson-player" data-completed={String(props.completed)} />
  ),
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
            {/* The guest session now lives at the player level (D-237); wrap so
                LessonPane's useSimulationSessionContext reads the localStorage-backed
                store the same way it does under PlayerShell. */}
            <SimulationSessionProvider courseId="course-1" mode="guest">
              {children}
            </SimulationSessionProvider>
          </CourseSettingsProvider>
        </LocaleProvider>
      </ThemeProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

function jsonResponse(body: unknown, ok = true, status?: number) {
  const code = status ?? (ok ? 200 : 400);
  return {
    ok: code >= 200 && code < 300,
    status: code,
    json: () => Promise.resolve(body),
    clone() {
      return this;
    },
  } as unknown as Response;
}

const NO_LOCK = {
  locked: false,
  reasons: [] as string[],
  hasPassword: false,
  availableFrom: null,
  availableUntil: null,
};

/** Khoá hiệu lực của BÀI (D-410): cùng hình dạng ModuleLock + scope/targetId. */
const OPEN_LOCK = { ...NO_LOCK, scope: null, targetId: null };
const moduleLock = (over: Record<string, unknown>) =>
  ({ ...OPEN_LOCK, locked: true, scope: "module", targetId: "mod-1", ...over }) as never;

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
    lock: OPEN_LOCK,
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
  courseSlug: "course-1",
  prevHref: null,
  nextHref: null,
};

describe("LessonPane", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ success: true, data: {} })));
    // jsdom doesn't implement Element.scrollTo — LessonPane calls it on lesson change.
    Element.prototype.scrollTo = vi.fn();
    lessonSideRailProps.current = null;
    routerMock.push.mockReset();
    routerMock.replace.mockReset();
    routerMock.refresh.mockReset();
    snackbarMock.error.mockReset();
    snackbarMock.success.mockReset();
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
    renderPane(<LessonPane {...BASE_PROPS} lesson={makeLesson()} module={makeModule()} />);
    expect(screen.getByText("My Lesson")).toBeInTheDocument();
    expect(screen.getByTestId("lesson-type-eyebrow")).toHaveTextContent("Reading");
    expect(screen.getByTestId("lesson-type-eyebrow")).toHaveTextContent("5 min");
    expect(screen.getByText("Hi")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Complete course" })).toBeInTheDocument();
  });

  it("pins the type eyebrow + title outside the scrollable body (D-242)", () => {
    renderPane(<LessonPane {...BASE_PROPS} lesson={makeLesson()} module={makeModule()} />);
    const scroll = screen.getByTestId("lesson-scroll");
    // The title + eyebrow render, but NOT inside the scroll container — they sit
    // in the pinned header above it so they stay put while the body scrolls.
    expect(screen.getByText("My Lesson")).toBeInTheDocument();
    expect(scroll).not.toContainElement(screen.getByText("My Lesson"));
    expect(scroll).not.toContainElement(screen.getByTestId("lesson-type-eyebrow"));
    // The body content still lives inside the scroll area.
    expect(scroll).toContainElement(screen.getByText("Hi"));
  });

  it("renders the pinned header (type eyebrow + title) for a QUIZ lesson too (D-244)", () => {
    renderPane(
      <LessonPane {...BASE_PROPS} lesson={makeLesson({ type: "QUIZ" })} module={makeModule()} />,
    );
    // A quiz now gets the same pinned header as every other type (D-244) — it used
    // to jump straight to the start-gate banner with no header. The banner no longer
    // repeats the title.
    expect(screen.getByText("My Lesson")).toBeInTheDocument();
    expect(screen.getByTestId("lesson-type-eyebrow")).toHaveTextContent("Quiz");
  });

  it("shows the optional chip when the lesson is optional", () => {
    renderPane(
      <LessonPane {...BASE_PROPS} lesson={makeLesson({ optional: true })} module={makeModule()} />,
    );
    expect(screen.getByText("Optional")).toBeInTheDocument();
  });

  it("shows the preview banner in preview mode and never calls resume", async () => {
    renderPane(<LessonPane {...BASE_PROPS} preview lesson={makeLesson()} module={makeModule()} />);
    expect(
      screen.getByText("Preview mode — your learning activity won't be saved."),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(fetch).not.toHaveBeenCalledWith("/api/lessons/lesson-1/resume", expect.anything());
    });
  });

  // ── Mô phỏng học sinh chặt (D-349) ───────────────────────────────────────
  it("banner đổi chữ khi đang mô phỏng, và công tắc nhận đúng trạng thái", () => {
    renderPane(
      <LessonPane {...BASE_PROPS} preview simulate lesson={makeLesson()} module={makeModule()} />,
    );
    expect(
      screen.getByText("Simulating a student — every restriction applies, nothing is saved."),
    ).toBeInTheDocument();
    expect(screen.getByTestId("sim-toggle")).toHaveAttribute("data-simulate", "true");
  });

  it("công tắc CHỈ hiện trong chế độ xem thử — học sinh không bao giờ thấy nó", () => {
    renderPane(<LessonPane {...BASE_PROPS} lesson={makeLesson()} module={makeModule()} />);
    expect(screen.queryByTestId("sim-toggle")).toBeNull();
  });

  it("xem thử LỎNG vẫn giữ banner cũ và công tắc ở trạng thái tắt", () => {
    renderPane(<LessonPane {...BASE_PROPS} preview lesson={makeLesson()} module={makeModule()} />);
    expect(screen.getByTestId("sim-toggle")).toHaveAttribute("data-simulate", "false");
  });

  it("posts a resume ping for an authenticated learner on an unlocked module", async () => {
    renderPane(<LessonPane {...BASE_PROPS} lesson={makeLesson()} module={makeModule()} />);
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/lessons/lesson-1/resume",
        expect.objectContaining({ method: "POST" }),
      ),
    );
  });

  it("shows the reading annotator and the notes side rail for a READING lesson", () => {
    renderPane(<LessonPane {...BASE_PROPS} lesson={makeLesson()} module={makeModule()} />);
    expect(screen.getByTestId("reading-annotator")).toBeInTheDocument();
    // Notes moved to the side rail (D-221) — no inline note section any more.
    expect(screen.getByTestId("lesson-side-rail")).toBeInTheDocument();
  });

  it("renders the video player and the notes side rail for a VIDEO lesson with a source", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson({ type: "VIDEO", videoUrl: "https://cdn.example.com/v.mp4" })}
        module={makeModule()}
      />,
    );
    expect(screen.getByTestId("video-lesson-player")).toBeInTheDocument();
    expect(screen.getByTestId("lesson-side-rail")).toBeInTheDocument();
    // The reading annotator is reading/assignment-only.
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
    expect(screen.getByText("This video lesson has no video source yet.")).toBeInTheDocument();
  });

  it("renders the player and the notes side rail for an AUDIO lesson with a source", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson({ type: "AUDIO", audioUrl: "https://media.example.com/a.mp3" })}
        module={makeModule()}
      />,
    );
    expect(screen.getByTestId("video-lesson-player")).toBeInTheDocument();
    expect(screen.getByTestId("lesson-side-rail")).toBeInTheDocument();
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

  it("renders the QuizRunner for a QUIZ lesson with a pinned header and no inline pass-hint (D-228/244)", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson({ type: "QUIZ", status: "NOT_STARTED", title: "My Lesson" })}
        module={makeModule()}
      />,
    );
    expect(screen.getByTestId("quiz-runner")).toBeInTheDocument();
    // The "pass to complete" hint no longer sits above the player — removed (D-228).
    expect(
      screen.queryByText("Pass the quiz and you've completed this lesson."),
    ).not.toBeInTheDocument();
    // The lesson title now renders in the pinned header above the player (D-244) —
    // the quiz banner no longer repeats it.
    expect(screen.getByText("My Lesson")).toBeInTheDocument();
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
    expect(screen.getByText("Reading content will be available soon.")).toBeInTheDocument();
  });

  it("shows the password unlock form for a password-locked module and hides the lesson body", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson({
          lock: moduleLock({ hasPassword: true, reasons: ["password"] }),
        })}
        module={makeModule({
          lock: { ...NO_LOCK, locked: true, hasPassword: true, reasons: ["password"] },
        })}
      />,
    );
    expect(screen.getByTestId("unlock-form")).toHaveTextContent("module:mod-1:real");
    expect(screen.queryByText("Hi")).not.toBeInTheDocument();
    expect(screen.queryByTestId("lesson-actions")).not.toBeInTheDocument();
  });

  it("shows a schedule-not-open message for a schedule-before locked module", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson({
          lock: moduleLock({
            reasons: ["schedule_before"],
            availableFrom: new Date("2026-08-01T10:00:00.000Z"),
          }),
        })}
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
        lesson={makeLesson({
          lock: moduleLock({
            reasons: ["schedule_after"],
            availableUntil: new Date("2020-01-01T10:00:00.000Z"),
          }),
        })}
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

  // ── Khoá nhóm / bài (D-410): chương MỞ, khoá nằm trên bài ───────────────────
  it("D-410: khoá NHÓM hiện form mở NHÓM và giấu thân bài", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson({
          lock: moduleLock({
            hasPassword: true,
            reasons: ["password"],
            scope: "section",
            targetId: "sec-1",
          }),
        })}
        module={makeModule()}
      />,
    );
    expect(screen.getByTestId("unlock-form")).toHaveTextContent("section:sec-1:real");
    expect(screen.queryByText("Hi")).not.toBeInTheDocument();
    expect(screen.queryByTestId("lesson-actions")).not.toBeInTheDocument();
  });

  it("D-410: khoá mật khẩu của BÀI hiện form mở BÀI", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson({
          lock: moduleLock({
            hasPassword: true,
            reasons: ["password"],
            scope: "lesson",
            targetId: "lesson-1",
          }),
        })}
        module={makeModule()}
      />,
    );
    expect(screen.getByTestId("unlock-form")).toHaveTextContent("lesson:lesson-1:real");
  });

  it("D-410: chế độ mô phỏng truyền simulate xuống form mở khoá (bug §6.1)", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        isTeacher
        preview
        simulate
        lesson={makeLesson({
          lock: moduleLock({ hasPassword: true, reasons: ["password"] }),
        })}
        module={makeModule()}
      />,
    );
    expect(screen.getByTestId("unlock-form")).toHaveTextContent("module:mod-1:sim");
  });

  it("D-410: khoá lịch của BÀI hiện tiêu đề riêng của bài", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson({
          lock: moduleLock({
            reasons: ["schedule_before"],
            availableFrom: new Date("2999-01-01T10:00:00.000Z"),
            scope: "lesson",
            targetId: "lesson-1",
          }),
        })}
        module={makeModule()}
      />,
    );
    expect(screen.getByText("Lesson not open yet")).toBeInTheDocument();
    expect(screen.queryByText("Module not open yet")).not.toBeInTheDocument();
  });

  it("D-410: khoá lịch ĐÃ ĐÓNG của NHÓM hiện tiêu đề riêng của nhóm", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson({
          lock: moduleLock({
            reasons: ["schedule_after"],
            availableUntil: new Date("2020-01-01T10:00:00.000Z"),
            scope: "section",
            targetId: "sec-1",
          }),
        })}
        module={makeModule()}
      />,
    );
    expect(screen.getByText("Lesson group closed")).toBeInTheDocument();
  });

  it("D-410: bài mở trong chương mở thì thấy thân bài, không có form mở khoá", () => {
    renderPane(<LessonPane {...BASE_PROPS} lesson={makeLesson()} module={makeModule()} />);
    expect(screen.getByText("Hi")).toBeInTheDocument();
    expect(screen.queryByTestId("unlock-form")).not.toBeInTheDocument();
  });

  it("shows the action button for a teacher in preview mode", () => {
    renderPane(
      <LessonPane {...BASE_PROPS} isTeacher preview lesson={makeLesson()} module={makeModule()} />,
    );
    expect(screen.getByRole("link", { name: "Complete course" })).toBeInTheDocument();
  });

  it("renders the prev/next nav links using the given hrefs", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        prevHref="/courses/x/learn?lesson=a"
        nextHref="/courses/x/learn?lesson=c"
        lesson={makeLesson({ status: "COMPLETED" })}
        module={makeModule()}
      />,
    );
    expect(screen.getByRole("link", { name: "Previous item" })).toHaveAttribute(
      "href",
      "/courses/x/learn?lesson=a",
    );
    expect(screen.getByRole("link", { name: "Next lesson" })).toHaveAttribute(
      "href",
      "/courses/x/learn?lesson=c",
    );
  });

  // ── 3 trạng thái chân bài + bài cuối + lề callout reminder (D-443) ─────────
  it("chân bài trạng thái 1: bài tự đánh dấu được hiện 'Complete & next' và ghi tiến độ khi bấm", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.fn().mockResolvedValue(jsonResponse({ success: true, data: {} }));
    vi.stubGlobal("fetch", fetchSpy);

    renderPane(
      <LessonPane
        {...BASE_PROPS}
        prevHref="/courses/x/learn?lesson=a"
        nextHref="/courses/x/learn?lesson=c"
        lesson={makeLesson({ id: "les-manual", status: "NOT_STARTED", completionRule: "MANUAL" })}
        module={makeModule()}
      />,
    );

    const btn = screen.getByRole("link", { name: "Complete & next" });
    expect(btn).toBeInTheDocument();
    await user.click(btn);
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/lessons/les-manual/progress",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ status: "COMPLETED" }),
      }),
    );
    vi.unstubAllGlobals();
  });

  it("chân bài trạng thái 2: bài đã xong hiện 'Next lesson' dạng primary link", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        prevHref="/courses/x/learn?lesson=a"
        nextHref="/courses/x/learn?lesson=c"
        lesson={makeLesson({ status: "COMPLETED" })}
        module={makeModule()}
      />,
    );
    const link = screen.getByRole("link", { name: "Next lesson" });
    expect(link).toHaveAttribute("href", "/courses/x/learn?lesson=c");
    expect(link).toHaveAttribute("data-variant", "primary");
  });

  it("chân bài trạng thái 3: còn điều kiện chưa đạt hiện 'Next lesson' secondary link + dòng trạng thái", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        nextHref="/courses/x/learn?lesson=c"
        lesson={makeLesson({
          type: "QUIZ",
          status: "NOT_STARTED",
        })}
        module={makeModule()}
      />,
    );
    const link = screen.getByRole("link", { name: "Next lesson" });
    expect(link).toHaveAttribute("href", "/courses/x/learn?lesson=c");
    expect(link).toHaveAttribute("data-variant", "secondary");
    expect(screen.getByText("Pass the quiz to complete")).toBeInTheDocument();
  });

  it("chân bài bài cuối: hiện 'Complete course' chuyển về trang khoá học", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        nextHref={null}
        courseSlug="toan-9"
        lesson={makeLesson({ status: "COMPLETED" })}
        module={makeModule()}
      />,
    );
    const link = screen.getByRole("link", { name: "Complete course" });
    expect(link).toHaveAttribute("href", "/courses/toan-9");
  });

  it("thân bài đọc có thuộc tính data-callout='reminder' trên khối nhắc nhở để CSS nổi ra lề", () => {
    const reminderContent = {
      type: "doc",
      content: [
        {
          type: "callout",
          attrs: { type: "reminder" },
          content: [{ type: "paragraph", content: [{ type: "text", text: "Lưu ý quan trọng!" }] }],
        },
      ],
    };
    const { container } = renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson({ type: "READING" })}
        module={makeModule()}
        content={reminderContent}
      />,
    );
    const reminder = container.querySelector('[data-callout="reminder"]');
    expect(reminder).toBeInTheDocument();
    expect(reminder).toHaveTextContent("Lưu ý quan trọng!");
  });

  it("shows the congratulations banner and downloads the certificate on click when hasCertificate is true", async () => {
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
        hasCertificate
        requiredCompleted={3}
        requiredTotal={3}
        progressCompleted={3}
        progressTotal={3}
        lesson={makeLesson()}
        module={makeModule()}
      />,
    );
    expect(screen.getByText("Congratulations on completing the course!")).toBeInTheDocument();
    expect(
      screen.getByText(
        "You have completed all the lessons. Your certificate of completion is ready to download.",
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Download certificate" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/account/certs/course-1"));
    await waitFor(() =>
      expect(openSpy).toHaveBeenCalledWith(
        "https://cdn.example.com/cert.pdf",
        "_blank",
        "noopener,noreferrer",
      ),
    );
  });

  it("shows the congratulations banner without certificate button or download text when hasCertificate is false", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        hasCertificate={false}
        requiredCompleted={3}
        requiredTotal={3}
        progressCompleted={3}
        progressTotal={3}
        lesson={makeLesson()}
        module={makeModule()}
      />,
    );
    expect(screen.getByText("Congratulations on completing the course!")).toBeInTheDocument();
    expect(screen.getByText("You have completed all the lessons.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Download certificate" })).not.toBeInTheDocument();
  });

  it("does not show the congratulations banner in preview mode even if progress is complete", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        preview
        requiredCompleted={3}
        requiredTotal={3}
        progressCompleted={3}
        progressTotal={3}
        lesson={makeLesson()}
        module={makeModule()}
      />,
    );
    expect(screen.queryByText("Congratulations on completing the course!")).not.toBeInTheDocument();
  });

  it("(D-4) học sinh thiếu requiredTotal (undefined) ⇒ coi như 0 ⇒ KHÔNG hiện banner dù progressCompleted >= progressTotal", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        hasCertificate={false}
        progressCompleted={3}
        progressTotal={3}
        lesson={makeLesson()}
        module={makeModule()}
      />,
    );
    expect(screen.queryByText("Congratulations on completing the course!")).not.toBeInTheDocument();
  });

  it("(C-1) học sinh xong optional + thiếu bắt buộc ⇒ KHÔNG hiện banner; xong đủ bắt buộc ⇒ CÓ banner", () => {
    const { rerender } = renderPane(
      <LessonPane
        {...BASE_PROPS}
        hasCertificate
        progressCompleted={3}
        progressTotal={5}
        requiredCompleted={1}
        requiredTotal={3}
        requiredLessonIds={["req1", "req2", "req3"]}
        lesson={makeLesson()}
        module={makeModule()}
      />,
    );
    expect(
      screen.queryByText(/Congratulations on completing the course!/i),
    ).not.toBeInTheDocument();

    rerender(
      <LessonPane
        {...BASE_PROPS}
        hasCertificate
        progressCompleted={3}
        progressTotal={5}
        requiredCompleted={3}
        requiredTotal={3}
        requiredLessonIds={["req1", "req2", "req3"]}
        lesson={makeLesson()}
        module={makeModule()}
      />,
    );
    expect(screen.getByText(/Congratulations on completing the course!/i)).toBeInTheDocument();
  });

  it("(C-1) khách hoàn thành đủ các bài bắt buộc ⇒ CÓ banner chúc mừng", () => {
    localStorage.setItem(
      "guest-progress:course-1",
      JSON.stringify({ completedLessonIds: ["req1", "req2"], quizScores: {} }),
    );
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        isGuest
        requiredLessonIds={["req1", "req2"]}
        progressTotal={2}
        lesson={makeLesson()}
        module={makeModule()}
      />,
    );
    expect(screen.getByText(/Congratulations on completing the course!/i)).toBeInTheDocument();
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
    // The notes side rail is gated on the same audience — hidden for guests.
    expect(screen.queryByTestId("lesson-side-rail")).not.toBeInTheDocument();
  });

  // ── "Save note" trigger stays in the in-body action bar; mark-complete moved
  // DOWN to the pinned footer (D-244). Cover every role/mode branch (D-213).
  it("keeps Save note in the body while mark-complete moves to the footer for a learner", () => {
    renderPane(<LessonPane {...BASE_PROPS} lesson={makeLesson()} module={makeModule()} />);
    const noteBtn = screen.getByRole("button", { name: "Save note" });
    const markComplete = screen.getByRole("link", { name: "Complete course" });
    // Both render, but they are no longer siblings — mark-complete sits in the
    // pinned footer now, not in the same row as Save note (D-244).
    expect(markComplete).toBeInTheDocument();
    expect(noteBtn.parentElement).not.toContainElement(markComplete);
  });

  it("opens the quick-note dialog when the Save note button is clicked", async () => {
    const user = userEvent.setup();
    renderPane(<LessonPane {...BASE_PROPS} lesson={makeLesson()} module={makeModule()} />);
    expect(screen.queryByText("Quick note for this lesson")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save note" }));
    expect(screen.getByText("Quick note for this lesson")).toBeInTheDocument();
  });

  it("keeps the Save note button for a teacher outside preview even though mark-complete is hidden", () => {
    renderPane(
      <LessonPane {...BASE_PROPS} isTeacher lesson={makeLesson()} module={makeModule()} />,
    );
    expect(screen.queryByTestId("lesson-actions")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save note" })).toBeInTheDocument();
  });

  it("still shows the Save note button on a QUIZ lesson (which now has a type eyebrow, D-244)", () => {
    renderPane(
      <LessonPane {...BASE_PROPS} lesson={makeLesson({ type: "QUIZ" })} module={makeModule()} />,
    );
    expect(screen.getByRole("button", { name: "Save note" })).toBeInTheDocument();
  });

  it("hides the Save note button for a guest viewer", () => {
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

  // ── Guest mode (D-233) ──
  describe("guest mode", () => {
    beforeEach(() => localStorage.clear());

    it("shows the guest banner and greets a named guest", () => {
      localStorage.setItem("guest-name:course-1", "Minh Anh");
      renderPane(
        <LessonPane
          {...BASE_PROPS}
          isAuthenticated={false}
          isGuest
          shareToken="tok"
          lesson={makeLesson()}
          module={makeModule()}
        />,
      );
      expect(
        screen.getByText("Guest Mode — your progress and scores won't be saved."),
      ).toBeInTheDocument();
      expect(screen.getByText("👋 Minh Anh")).toBeInTheDocument();
    });

    it("mở form mật khẩu cho khách qua link share kèm shareToken (D-443 #8)", () => {
      localStorage.setItem("guest-name:course-1", "Minh Anh");
      renderPane(
        <LessonPane
          {...BASE_PROPS}
          isAuthenticated={false}
          isGuest
          shareToken="tok"
          lesson={makeLesson({ lock: moduleLock({ hasPassword: true, reasons: ["password"] }) })}
          module={makeModule()}
        />,
      );
      expect(screen.getByTestId("unlock-form")).toHaveTextContent("module:mod-1:real:tok");
    });

    it("keeps a guest's schedule lock as plain text, not a sign-in prompt", () => {
      localStorage.setItem("guest-name:course-1", "Minh Anh");
      renderPane(
        <LessonPane
          {...BASE_PROPS}
          isAuthenticated={false}
          isGuest
          shareToken="tok"
          lesson={makeLesson({
            lock: moduleLock({
              reasons: ["schedule_before"],
              availableFrom: "2030-01-01T00:00:00Z",
            }),
          })}
          module={makeModule()}
        />,
      );
      expect(screen.queryByText("Sign in to continue")).not.toBeInTheDocument();
    });

    it("hiển thị đề bài tập cho khách qua link share (D-443 #1)", () => {
      localStorage.setItem("guest-name:course-1", "Minh Anh");
      renderPane(
        <LessonPane
          {...BASE_PROPS}
          isAuthenticated={false}
          isGuest
          shareToken="tok"
          lesson={makeLesson({ type: "ASSIGNMENT" })}
          module={makeModule()}
        />,
      );
      expect(screen.getByTestId("assignment-submit")).toBeInTheDocument();
    });

    it("hiển thị thảo luận cho khách qua link share (D-443 #4)", () => {
      localStorage.setItem("guest-name:course-1", "Minh Anh");
      renderPane(
        <LessonPane
          {...BASE_PROPS}
          isAuthenticated={false}
          isGuest
          shareToken="tok"
          lesson={makeLesson({ type: "DISCUSSION" })}
          module={makeModule()}
        />,
      );
      expect(screen.getByTestId("discussion-thread")).toBeInTheDocument();
    });

    it("still renders a READING lesson body for a guest", () => {
      localStorage.setItem("guest-name:course-1", "Minh Anh");
      renderPane(
        <LessonPane
          {...BASE_PROPS}
          isAuthenticated={false}
          isGuest
          shareToken="tok"
          lesson={makeLesson()}
          module={makeModule()}
        />,
      );
      expect(screen.getByText("Hi")).toBeInTheDocument();
    });

    it("records a guest quiz score in localStorage (onGuestScore wiring)", async () => {
      localStorage.setItem("guest-name:course-1", "Minh Anh");
      const user = userEvent.setup();
      renderPane(
        <LessonPane
          {...BASE_PROPS}
          isAuthenticated={false}
          isGuest
          shareToken="tok"
          lesson={makeLesson({ id: "quiz-1", type: "QUIZ" })}
          module={makeModule()}
        />,
      );
      await user.click(screen.getByTestId("quiz-runner"));
      const stored = JSON.parse(localStorage.getItem("guest-progress:course-1")!);
      expect(stored.quizScores["quiz-1"]).toEqual({ score: 90, total: 100 });
    });

    it("records a guest lesson completion in localStorage (footer complete wiring)", async () => {
      localStorage.setItem("guest-name:course-1", "Minh Anh");
      const user = userEvent.setup();
      renderPane(
        <LessonPane
          {...BASE_PROPS}
          isAuthenticated={false}
          isGuest
          shareToken="tok"
          lesson={makeLesson({ id: "read-1" })}
          module={makeModule()}
        />,
      );
      await user.click(screen.getByRole("link", { name: "Complete course" }));
      const stored = JSON.parse(localStorage.getItem("guest-progress:course-1")!);
      expect(stored.completedLessonIds).toContain("read-1");
    });

    it("mount rail cho khách và trao đúng isGuest/loginHref/courseFiles (M5)", () => {
      localStorage.setItem("guest-name:course-1", "Minh Anh");
      const files = [
        {
          id: "att-1",
          name: "Đề cương",
          fileName: "de-cuong.pdf",
          mime: "application/pdf",
          sizeBytes: 1024,
        },
      ];
      // Trước M5, rail (LessonSideRail — nơi có tab Tệp) chỉ mount khi
      // `notesEnabled`, đòi isAuthenticated — guest KHÔNG BAO GIỜ thấy tab
      // Tệp. `railEnabled` giờ cũng mở cho guest; hành vi hiện/ẩn từng tab và
      // khoá nút tải là trách nhiệm của LessonSideRail (đã test riêng).
      renderPane(
        <LessonPane
          {...BASE_PROPS}
          isAuthenticated={false}
          isGuest
          shareToken="tok"
          lesson={makeLesson()}
          module={makeModule()}
          courseAttachments={files}
        />,
      );
      expect(screen.getByTestId("lesson-side-rail")).toBeInTheDocument();
      expect(lessonSideRailProps.current?.isGuest).toBe(true);
      expect(lessonSideRailProps.current?.loginHref).toMatch(/^\/login/);
      expect(lessonSideRailProps.current?.courseFiles).toEqual(files);
      // READING lesson nên hintsLessonId là null
      expect(lessonSideRailProps.current?.hintsLessonId).toBeNull();
    });

    it("truyền hintsLessonId cho khách khi bài học là ASSIGNMENT (D-443 #3)", () => {
      localStorage.setItem("guest-name:course-1", "Minh Anh");
      renderPane(
        <LessonPane
          {...BASE_PROPS}
          isAuthenticated={false}
          isGuest
          shareToken="tok"
          lesson={makeLesson({ id: "assign-1", type: "ASSIGNMENT" })}
          module={makeModule()}
        />,
      );
      expect(lessonSideRailProps.current?.hintsLessonId).toBe("assign-1");
      expect(lessonSideRailProps.current?.shareToken).toBe("tok");
    });

    it("lưu điểm tiếp tục vào localStorage guest-resume cho khách (D-443 #14)", () => {
      localStorage.setItem("guest-name:course-1", "Minh Anh");
      renderPane(
        <LessonPane
          {...BASE_PROPS}
          isAuthenticated={false}
          isGuest
          shareToken="tok"
          lesson={makeLesson({ id: "lesson-resume-1" })}
          module={makeModule()}
        />,
      );
      expect(localStorage.getItem("guest-resume:course-1")).toBe("lesson-resume-1");
    });

    it("khách học thử ghi trial-resume và KHÔNG ghi guest-resume (D-444 R2-M1)", () => {
      renderPane(
        <LessonPane
          {...BASE_PROPS}
          isAuthenticated={false}
          isGuest
          shareToken={null}
          lesson={makeLesson({ id: "lesson-resume-trial" })}
          module={makeModule()}
        />,
      );
      expect(localStorage.getItem("guest-resume:course-1")).toBeNull();
      expect(localStorage.getItem("trial-resume:course-1")).toBe("lesson-resume-trial");
    });

    it("hiển thị banner chúc mừng cho khách khi hoàn thành và không có nút chứng chỉ (D-443 #11)", async () => {
      localStorage.setItem("guest-name:course-1", "Minh Anh");
      localStorage.setItem(
        "guest-progress:course-1",
        JSON.stringify({ completedLessonIds: ["l1", "l2"], quizScores: {} }),
      );
      renderPane(
        <LessonPane
          {...BASE_PROPS}
          isAuthenticated={false}
          isGuest
          shareToken="tok"
          lesson={makeLesson({ id: "l1" })}
          module={makeModule()}
          progressCompleted={0}
          progressTotal={2}
          hasCertificate={true}
        />,
      );
      expect(
        await screen.findByText("Congratulations on completing the course!"),
      ).toBeInTheDocument();
      expect(screen.getByText(/You have completed all the lessons/i)).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Download certificate" }),
      ).not.toBeInTheDocument();
    });

    it("KHÔNG mount rail cho guest khi module đang khoá", () => {
      localStorage.setItem("guest-name:course-1", "Minh Anh");
      renderPane(
        <LessonPane
          {...BASE_PROPS}
          isAuthenticated={false}
          isGuest
          shareToken="tok"
          lesson={makeLesson({ lock: moduleLock({}) })}
          module={makeModule({ lock: { ...NO_LOCK, locked: true } })}
        />,
      );
      expect(screen.queryByTestId("lesson-side-rail")).not.toBeInTheDocument();
    });
  });
});

describe("LessonPane — màu đầu bài theo loại bài (Đ-1, D-383)", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ success: true, data: {} })));
    Element.prototype.scrollTo = vi.fn();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  // jsdom KHÔNG giải `var(--x)` thành hex, nhưng nó CÓ áp rule của class Emotion
  // và trả về đúng chuỗi `var(...)` — đã dò thực nghiệm trước khi viết test này.
  // Nên assert theo chuỗi var() là thật, không phải xanh rỗng.
  const eyebrowColor = () => getComputedStyle(screen.getByTestId("lesson-type-eyebrow")).color;

  it("nhãn loại bài KHÔNG bị ép về primary.main nữa", () => {
    renderPane(
      <LessonPane {...BASE_PROPS} lesson={makeLesson({ type: "VIDEO" })} module={makeModule()} />,
    );
    expect(eyebrowColor()).toBe(`var(${LESSON_TYPE_COLOR_VAR.VIDEO})`);
  });

  it("hai loại bài khác nhau cho hai màu khác nhau", () => {
    const { unmount } = renderPane(
      <LessonPane {...BASE_PROPS} lesson={makeLesson({ type: "VIDEO" })} module={makeModule()} />,
    );
    const a = eyebrowColor();
    unmount();
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson({ type: "DISCUSSION" })}
        module={makeModule()}
      />,
    );
    expect(eyebrowColor()).not.toBe(a);
  });

  it("icon cạnh nhãn cũng theo loại bài, không còn primary.main", () => {
    renderPane(
      <LessonPane {...BASE_PROPS} lesson={makeLesson({ type: "QUIZ" })} module={makeModule()} />,
    );
    const icon = screen.getByTestId("lesson-type-icon");
    expect(getComputedStyle(icon).color).toBe(`var(${LESSON_TYPE_COLOR_VAR.QUIZ})`);
  });

  // D-213: bề mặt này KHÔNG được rẽ theo vai — mọi vai phải ra CÙNG một màu.
  //
  // GIỚI HẠN THẬT, nói thẳng: LessonPane chỉ nhận isTeacher / canModerate /
  // preview / isGuest. KHÔNG có tham số nào phân biệt co-teacher với admin, nên
  // 4 vai gọi tên thực chất chỉ là 3 TỔ HỢP PROP khác nhau. Đây không phải
  // "phủ 4 vai"; phủ thật phải test ở tầng resolve prop, ngoài phạm vi đợt này.
  it.each([
    ["student", { isTeacher: false, canModerate: false, preview: false }],
    ["teacher-owner (preview)", { isTeacher: true, canModerate: true, preview: true }],
    [
      "co-teacher ACCEPTED / admin (cùng tổ hợp prop)",
      { isTeacher: true, canModerate: true, preview: false },
    ],
    ["guest", { isTeacher: false, canModerate: false, preview: false, isGuest: true }],
  ])("vai %s thấy cùng một màu loại bài", (_name, roleProps) => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        {...roleProps}
        lesson={makeLesson({ type: "AUDIO" })}
        module={makeModule()}
      />,
    );
    expect(eyebrowColor()).toBe(`var(${LESSON_TYPE_COLOR_VAR.AUDIO})`);
  });

  describe("Footer action buttons & handleCompleteAndNext (M5)", () => {
    beforeEach(() => {
      routerMock.push.mockReset();
      routerMock.refresh.mockReset();
      snackbarMock.error.mockReset();
      snackbarMock.success.mockReset();
    });
    it("(a) khách bấm nút thật Complete & next ⇒ markCompleted + chuyển bài, không gọi /progress", async () => {
      renderPane(
        <LessonPane
          {...BASE_PROPS}
          isGuest
          shareToken="tok"
          nextHref="/courses/course-1/learn?lesson=l2"
          lesson={makeLesson({ id: "read-1" })}
          module={makeModule()}
        />,
      );
      const realBtn = screen.getByRole("link", { name: /complete & next/i });
      const clickEvent = new MouseEvent("click", { bubbles: true, cancelable: true });
      const preventDefaultSpy = vi.spyOn(clickEvent, "preventDefault");
      fireEvent(realBtn, clickEvent);

      expect(preventDefaultSpy).toHaveBeenCalled();
      const stored = JSON.parse(localStorage.getItem("guest-progress:course-1")!);
      expect(stored.completedLessonIds).toContain("read-1");
      expect(routerMock.push).toHaveBeenCalledWith("/courses/course-1/learn?lesson=l2");
      expect(fetch).not.toHaveBeenCalledWith(
        expect.stringContaining("/progress"),
        expect.anything(),
      );
    });

    it("(b) học sinh bấm nút thật Complete & next ⇒ POST /progress rồi chuyển bài + refresh", async () => {
      const user = userEvent.setup();
      renderPane(
        <LessonPane
          {...BASE_PROPS}
          enrolled
          isAuthenticated
          nextHref="/courses/course-1/learn?lesson=l2"
          lesson={makeLesson({ id: "read-1" })}
          module={makeModule()}
        />,
      );
      const realBtn = screen.getByRole("link", { name: /complete & next/i });
      await user.click(realBtn);

      expect(fetch).toHaveBeenCalledWith(
        "/api/lessons/read-1/progress",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ status: "COMPLETED" }),
        }),
      );
      await waitFor(() => {
        expect(routerMock.push).toHaveBeenCalledWith("/courses/course-1/learn?lesson=l2");
        expect(routerMock.refresh).toHaveBeenCalled();
      });
    });

    it("(c) học sinh bấm Complete & next mà POST trả 500 ⇒ snackbar toast, không chuyển bài", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({
          ok: false,
          status: 500,
          clone: () => ({ json: () => Promise.resolve({ error: "INTERNAL_ERROR" }) }),
          json: () => Promise.resolve({ error: "INTERNAL_ERROR" }),
        } as never),
      );
      const user = userEvent.setup();
      renderPane(
        <LessonPane
          {...BASE_PROPS}
          enrolled
          isAuthenticated
          nextHref="/courses/course-1/learn?lesson=l2"
          lesson={makeLesson({ id: "read-1" })}
          module={makeModule()}
        />,
      );
      const realBtn = screen.getByRole("link", { name: /complete & next/i });
      await user.click(realBtn);

      await waitFor(() => {
        expect(snackbarMock.error).toHaveBeenCalled();
      });
      expect(routerMock.push).not.toHaveBeenCalled();
    });

    it("(d) người đăng nhập chưa ghi danh ⇒ thấy nút Ghi danh, không thấy nút Xong", async () => {
      const user = userEvent.setup();
      renderPane(
        <LessonPane
          {...BASE_PROPS}
          isAuthenticated
          enrolled={false}
          nextHref="/courses/course-1/learn?lesson=l2"
          lesson={makeLesson({ id: "read-1" })}
          module={makeModule()}
        />,
      );
      // Thấy nút Ghi danh (Enroll)
      const enrollBtn = screen.getByRole("button", { name: /enroll/i });
      expect(enrollBtn).toBeInTheDocument();
      // Không thấy nút "Xong, sang bài tiếp" (Complete & next)
      expect(screen.queryByRole("link", { name: /complete & next/i })).not.toBeInTheDocument();

      await user.click(enrollBtn);
      expect(fetch).toHaveBeenCalledWith(
        "/api/courses/course-1/enroll",
        expect.objectContaining({ method: "POST" }),
      );
      expect(routerMock.refresh).toHaveBeenCalled();
    });

    it("(C-4) handleEnroll: lỗi HTTP ⇒ snackbar.error, không gọi refresh; lỗi mạng ⇒ snackbar.error", async () => {
      const user = userEvent.setup();
      (fetch as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
        if (String(url).includes("/enroll")) {
          return Promise.resolve(
            jsonResponse({ success: false, error: "Enroll failed" }, false, 400),
          );
        }
        return Promise.resolve(jsonResponse({ success: true, data: {} }));
      });
      const { rerender } = renderPane(
        <LessonPane
          {...BASE_PROPS}
          isAuthenticated
          enrolled={false}
          nextHref="/courses/course-1/learn?lesson=l2"
          lesson={makeLesson({ id: "read-1" })}
          module={makeModule()}
        />,
      );
      routerMock.refresh.mockClear();
      await user.click(screen.getByRole("button", { name: /enroll/i }));
      await waitFor(() => {
        expect(snackbarMock.error).toHaveBeenCalled();
      });
      expect(routerMock.refresh).not.toHaveBeenCalled();

      // Lỗi mạng fetch throw
      (fetch as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
        if (String(url).includes("/enroll")) {
          return Promise.reject(new Error("Network failed"));
        }
        return Promise.resolve(jsonResponse({ success: true, data: {} }));
      });
      rerender(
        <LessonPane
          {...BASE_PROPS}
          isAuthenticated
          enrolled={false}
          nextHref="/courses/course-1/learn?lesson=l2"
          lesson={makeLesson({ id: "read-1" })}
          module={makeModule()}
        />,
      );
      snackbarMock.error.mockClear();
      await user.click(screen.getByRole("button", { name: /enroll/i }));
      await waitFor(() => {
        expect(snackbarMock.error).toHaveBeenCalled();
      });
    });

    it("(C-4) handleCompleteAndNext: 403 ⇒ toast thông điệp quyền; lỗi mạng ⇒ toast lỗi mạng; cả hai không chuyển bài", async () => {
      const user = userEvent.setup();
      (fetch as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
        if (String(url).includes("/progress")) {
          return Promise.resolve(jsonResponse({ success: false, error: "" }, false, 403));
        }
        return Promise.resolve(jsonResponse({ success: true, data: {} }));
      });
      const { rerender } = renderPane(
        <LessonPane
          {...BASE_PROPS}
          enrolled
          isAuthenticated
          nextHref="/courses/course-1/learn?lesson=l2"
          lesson={makeLesson({ id: "read-1" })}
          module={makeModule()}
        />,
      );
      await user.click(screen.getByRole("link", { name: /complete & next/i }));
      await waitFor(() => {
        expect(snackbarMock.error).toHaveBeenCalledWith("Please sign in to continue.");
      });
      expect(routerMock.push).not.toHaveBeenCalled();

      // Lỗi mạng fetch throw
      (fetch as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
        if (String(url).includes("/progress")) {
          return Promise.reject(new Error("Network failed"));
        }
        return Promise.resolve(jsonResponse({ success: true, data: {} }));
      });
      rerender(
        <LessonPane
          {...BASE_PROPS}
          enrolled
          isAuthenticated
          nextHref="/courses/course-1/learn?lesson=l2"
          lesson={makeLesson({ id: "read-1" })}
          module={makeModule()}
        />,
      );
      snackbarMock.error.mockClear();
      await user.click(screen.getByRole("link", { name: /complete & next/i }));
      await waitFor(() => {
        expect(snackbarMock.error).toHaveBeenCalledWith("Network error. Please try again.");
      });
      expect(routerMock.push).not.toHaveBeenCalled();
    });

    it("(C-4) ma trận vai nút Ghi danh khi chưa ghi danh (student/admin thấy; teacher/preview/simulate không)", () => {
      // 1. student chưa ghi danh ⇒ THẤY nút Ghi danh
      const { rerender } = renderPane(
        <LessonPane
          {...BASE_PROPS}
          isAuthenticated
          enrolled={false}
          isTeacher={false}
          lesson={makeLesson({ id: "read-1" })}
          module={makeModule()}
        />,
      );
      expect(screen.getByRole("button", { name: /enroll/i })).toBeInTheDocument();

      // 2. admin chưa ghi danh không preview ⇒ THẤY nút Ghi danh (khớp canEnrollByRole)
      rerender(
        <LessonPane
          {...BASE_PROPS}
          isAuthenticated
          enrolled={false}
          isTeacher={false}
          preview={false}
          lesson={makeLesson({ id: "read-1" })}
          module={makeModule()}
        />,
      );
      expect(screen.getByRole("button", { name: /enroll/i })).toBeInTheDocument();

      // 3. teacher (isTeacher=true) ⇒ KHÔNG thấy nút Ghi danh
      rerender(
        <LessonPane
          {...BASE_PROPS}
          isAuthenticated
          enrolled={false}
          isTeacher={true}
          lesson={makeLesson({ id: "read-1" })}
          module={makeModule()}
        />,
      );
      expect(screen.queryByRole("button", { name: /enroll/i })).not.toBeInTheDocument();

      // 4. preview=true ⇒ KHÔNG thấy nút Ghi danh
      rerender(
        <LessonPane
          {...BASE_PROPS}
          isAuthenticated
          enrolled={false}
          preview={true}
          lesson={makeLesson({ id: "read-1" })}
          module={makeModule()}
        />,
      );
      expect(screen.queryByRole("button", { name: /enroll/i })).not.toBeInTheDocument();

      // 5. simulate=true ⇒ KHÔNG thấy nút Ghi danh
      rerender(
        <LessonPane
          {...BASE_PROPS}
          isAuthenticated
          enrolled={false}
          simulate={true}
          lesson={makeLesson({ id: "read-1" })}
          module={makeModule()}
        />,
      );
      expect(screen.queryByRole("button", { name: /enroll/i })).not.toBeInTheDocument();
    });

    it("(M3) khách nộp bài tập ⇒ bài được đánh dấu xong cục bộ, nút chính đổi sang Next lesson primary", async () => {
      const user = userEvent.setup();
      renderPane(
        <LessonPane
          {...BASE_PROPS}
          isGuest
          shareToken="tok"
          nextHref="/courses/course-1/learn?lesson=l2"
          lesson={makeLesson({ id: "assign-1", type: "ASSIGNMENT", completionRule: "SUBMIT" })}
          module={makeModule()}
        />,
      );
      // Trước khi nộp: nút phụ secondary và có dòng nhắc nộp bài
      const nextBtnBefore = screen.getByRole("link", { name: /next lesson/i });
      expect(nextBtnBefore).toHaveAttribute("data-variant", "secondary");
      expect(screen.getByText(/submit the assignment to complete/i)).toBeInTheDocument();

      // Khách nộp bài
      const submitBtn = screen.getByTestId("assignment-submit");
      await user.click(submitBtn);

      // Bài được đánh dấu xong trong localStorage của khách
      const stored = JSON.parse(localStorage.getItem("guest-progress:course-1") || "{}");
      expect(stored.completedLessonIds).toContain("assign-1");

      // Sau khi nộp: nút đổi sang primary và hết dòng nhắc nộp bài
      await waitFor(() => {
        const nextBtnAfter = screen.getByRole("link", { name: /next lesson/i });
        expect(nextBtnAfter).toHaveAttribute("data-variant", "primary");
        expect(screen.queryByText(/submit the assignment to complete/i)).not.toBeInTheDocument();
      });
    });

    it("(C3) banner hoàn thành của khách chỉ tính giao với bài bắt buộc hiện có, id thừa không làm hiện sớm", () => {
      localStorage.setItem(
        "guest-progress:course-1",
        JSON.stringify({
          completedLessonIds: ["req-1", "stale-deleted-id", "optional-3"],
          quizScores: {},
        }),
      );
      renderPane(
        <LessonPane
          {...BASE_PROPS}
          isGuest
          shareToken="tok"
          lesson={makeLesson({ id: "req-1" })}
          module={makeModule()}
          requiredLessonIds={["req-1", "req-2"]}
          progressTotal={2}
        />,
      );
      // Chưa đủ 2 bài bắt buộc ("req-1" và "req-2") ⇒ banner hoàn thành KHÔNG hiện
      expect(
        screen.queryByText(/chúc mừng bạn đã hoàn thành|congratulations/i),
      ).not.toBeInTheDocument();
    });

    it("(C5 #13) khách đã xong video trong tiến độ cục bộ ⇒ VideoLessonPlayer nhận completed=true", () => {
      localStorage.setItem(
        "guest-progress:course-1",
        JSON.stringify({
          completedLessonIds: ["vid-1"],
          quizScores: {},
        }),
      );
      renderPane(
        <LessonPane
          {...BASE_PROPS}
          isGuest
          shareToken="tok"
          lesson={makeLesson({ id: "vid-1", type: "VIDEO", videoUrl: "https://example.com/v.mp4" })}
          module={makeModule()}
        />,
      );
      const videoPlayer = screen.getByTestId("video-lesson-player");
      expect(videoPlayer).toHaveAttribute("data-completed", "true");
    });

    describe("Đúng một nút hành động chính ở chân bài, không trùng lặp (Fix B2)", () => {
      it("(a) học sinh đã ghi danh: 0 nút markComplete / Đánh dấu hoàn thành, 1 nút Xong, sang bài tiếp", () => {
        renderPane(
          <LessonPane
            {...BASE_PROPS}
            enrolled
            isAuthenticated
            nextHref="/courses/course-1/learn?lesson=l2"
            lesson={makeLesson({ id: "read-1" })}
            module={makeModule()}
          />,
        );
        // Đúng 1 nút hành động chính: "Xong, sang bài tiếp" (Complete & next)
        expect(screen.getByRole("link", { name: /complete & next/i })).toBeInTheDocument();
        // 0 nút "Đánh dấu hoàn thành" / standalone markComplete
        expect(
          screen.queryByRole("button", { name: /mark as complete|đánh dấu hoàn thành/i }),
        ).not.toBeInTheDocument();
        expect(screen.queryByTestId("lesson-actions")).not.toBeInTheDocument();
      });

      it("(b) người đăng nhập chưa ghi danh: đúng 1 nút Ghi danh, 0 nút Xong", () => {
        renderPane(
          <LessonPane
            {...BASE_PROPS}
            isAuthenticated
            enrolled={false}
            nextHref="/courses/course-1/learn?lesson=l2"
            lesson={makeLesson({ id: "read-1" })}
            module={makeModule()}
          />,
        );
        // Đúng 1 nút Ghi danh (không bị trùng thành 2 nút)
        const enrollBtns = screen.getAllByRole("button", { name: /enroll|ghi danh/i });
        expect(enrollBtns).toHaveLength(1);
        // 0 nút "Xong, sang bài tiếp"
        expect(
          screen.queryByRole("link", { name: /complete & next|complete course/i }),
        ).not.toBeInTheDocument();
        // 0 nút actions cũ
        expect(screen.queryByTestId("lesson-actions")).not.toBeInTheDocument();
      });

      it("(c) khách: đúng 1 nút Xong, 0 nút đánh dấu riêng", () => {
        renderPane(
          <LessonPane
            {...BASE_PROPS}
            isGuest
            shareToken="tok"
            nextHref="/courses/course-1/learn?lesson=l2"
            lesson={makeLesson({ id: "read-1" })}
            module={makeModule()}
          />,
        );
        // Đúng 1 nút Xong (Complete & next)
        expect(screen.getByRole("link", { name: /complete & next/i })).toBeInTheDocument();
        // 0 nút đánh dấu hoàn thành riêng
        expect(
          screen.queryByRole("button", { name: /mark as complete|đánh dấu hoàn thành/i }),
        ).not.toBeInTheDocument();
        expect(screen.queryByTestId("lesson-actions")).not.toBeInTheDocument();
      });

      it("(d) chế độ học thử (trialEnrollHref): đúng 1 nút Đăng nhập để ghi danh, 0 nút Bài trước, 0 nút Sang bài tiếp, 0 banner hoàn thành (D-444)", () => {
        renderPane(
          <LessonPane
            {...BASE_PROPS}
            isGuest
            trialEnrollHref="/login?next=%2Fcourses%2Fcourse-1"
            prevHref="/courses/course-1/learn?lesson=l0"
            nextHref="/courses/course-1/learn?lesson=l2"
            progressCompleted={10}
            progressTotal={10}
            lesson={makeLesson({ id: "read-1" })}
            module={makeModule()}
          />,
        );
        // Đúng 1 nút chính "Sign in to enroll" trỏ trialEnrollHref
        const trialBtn = screen.getByRole("link", { name: /sign in to enroll/i });
        expect(trialBtn).toBeInTheDocument();
        expect(trialBtn).toHaveAttribute("href", "/login?next=%2Fcourses%2Fcourse-1");

        // Không có nút Bài trước hay Sang bài tiếp hay Xong
        expect(screen.queryByRole("link", { name: /previous|bài trước/i })).not.toBeInTheDocument();
        expect(
          screen.queryByRole("link", { name: /complete & next|complete course|xong/i }),
        ).not.toBeInTheDocument();
        expect(
          screen.queryByRole("link", { name: /next item|next lesson|sang bài tiếp/i }),
        ).not.toBeInTheDocument();

        // Không banner hoàn thành (kể cả khi progressCompleted === progressTotal)
        expect(screen.queryByText(/congratulations|chúc mừng/i)).not.toBeInTheDocument();
      });
    });
  });
});
