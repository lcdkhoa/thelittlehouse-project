import { ThemeProvider } from "@mui/material/styles";
import type { ReactElement, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "@/contexts/LocaleContext";
import { CourseSettingsProvider } from "@/contexts/CourseSettingsContext";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import { appTheme } from "@/styles/theme";
import { DEFAULT_COURSE_SETTINGS, type CourseSettings } from "@/lib/course-settings";
import type { PlayerLesson, PlayerModule } from "@/utils/get-course-player";
import { act, fireEvent, render, screen, waitFor } from "../../../../test/render";
import LessonPane from "./LessonPane";

/**
 * Residual-branch coverage for LessonPane.tsx, split out from LessonPane.test.tsx
 * so the happy-path suite there stays untouched. Covers: background/carded
 * settings combos, the completion-state reset on a soft lesson switch,
 * MIN_TIME/SCROLL_END completion gating (incl. the scroll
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
// Reflects the completion props back as data attributes, same reason as the
// VideoLessonPlayer mock below. D-276 deleted the inline "watch N% / scroll to
// the end / stay Ns" banner, which used to be how these tests observed
// completion gating; the state itself still exists and still gates
// mark-complete, and these props are now the only place it surfaces.
// Attributes rather than text: `toHaveTextContent` matches substrings, so
// "false"/"true" in one string would cross-match.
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

/**
 * Ép kích thước của rãnh cuộn ruột bài. jsdom trả 0 cho mọi số đo layout, nên
 * không stub thì "bài dài" và "bài ngắn" nhìn giống hệt nhau (0/0) — và từ D-392
 * hai ca đó cho ra hai hành vi KHÁC nhau.
 */
function stubScrollBox(
  container: HTMLElement,
  dims: { scrollTop?: number; clientHeight: number; scrollHeight: number },
): HTMLElement {
  const el = container.querySelector('[data-testid="lesson-scroll"]') as HTMLElement;
  for (const [key, value] of Object.entries({ scrollTop: 0, ...dims })) {
    Object.defineProperty(el, key, { value, configurable: true });
  }
  return el;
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

describe("LessonPane — background + floating card branches", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ success: true, data: {} })));
    Element.prototype.scrollTo = vi.fn();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  // The custom content background moved to the player ground (PlayerShell body
  // row, D-243) and then off CourseSettings entirely (2026-07-28) — LessonPane
  // can no longer be handed one, so there is nothing to assert here. It is
  // covered in PlayerShell.test via the `courseBg` prop. The card treatment is
  // still asserted below.
  function cardOf(container: HTMLElement) {
    return container.querySelector('[data-testid="lesson-card"]') as HTMLElement;
  }

  it("always wraps the lesson in a shadowless card, even with no background set", () => {
    document.documentElement.style.setProperty("--lh-shadow-rgb", "0, 0, 0");
    try {
      const { container } = renderPane(
        <LessonPane {...BASE_PROPS} lesson={makeLesson()} module={makeModule()} />,
        { ...DEFAULT_COURSE_SETTINGS },
      );
      const card = cardOf(container);
      // The card is always present now (previously only when a bg image was set)…
      expect(card).not.toBeNull();
      // …and carries a border, not a drop shadow (the new flat, Coursera look).
      // --lh-shadow-rgb must be defined on :root so a theme shadow (rgba(var(--lh-shadow-rgb), …))
      // resolves to a real shadow value instead of collapsing to "currentcolor none" in jsdom 31.
      const shadow = getComputedStyle(card).boxShadow;
      expect(shadow === "" || shadow === "none" || shadow === "currentcolor none").toBe(true);
      // The scrollable content + the pinned prev/next footer both live INSIDE it.
      expect(card.querySelector('[data-testid="lesson-scroll"]')).not.toBeNull();
      // Prev/next render as <a> (component={Link}); their presence inside the card
      // proves the footer is pinned within the card, not a separate strip below it.
      expect(card.querySelectorAll("a").length).toBeGreaterThanOrEqual(2);
    } finally {
      document.documentElement.style.removeProperty("--lh-shadow-rgb");
    }
  });

  // ── Cầu chì: chỉ RUỘT bài được cuộn (D-393) ────────────────────────────────
  // Toàn bộ thiết kế trình phát treo trên đúng câu này. Thẻ bài cắt
  // (`overflow: hidden`) nên tiêu đề ghim (D-242) và thanh Bài trước/Bài tiếp
  // ghim (D-244) đứng yên; chỉ khối giữa cuộn. Mất `minHeight: 0` là khối giữa
  // không co xuống dưới kích thước nội dung được, và rãnh cuộn thành vô dụng —
  // cùng một cách hỏng với D-392, chỉ khác tầng.
  //
  // jsdom không tính layout ⇒ chốt KHAI BÁO. Hành vi: `npm run test:layout`.
  it("[cầu chì] thẻ bài cắt nội dung, chỉ khối giữa mang rãnh cuộn", () => {
    const { container } = renderPane(
      <LessonPane {...BASE_PROPS} lesson={makeLesson()} module={makeModule()} />,
    );
    expect(getComputedStyle(cardOf(container)).overflow).toBe("hidden");

    const body = container.querySelector('[data-testid="lesson-scroll"]') as HTMLElement;
    const cs = getComputedStyle(body);
    expect(cs.overflowY).toBe("auto");
    expect(cs.flexGrow).toBe("1");
    expect(cs.minHeight).toBe("0px");
  });
});

describe("LessonPane — soft lesson switch (completion-state reset)", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ success: true, data: {} })));
    Element.prototype.scrollTo = vi.fn();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  // The `videoRequiredQuiz` state this test used to track was deleted with the
  // requirement banner (D-276) — it existed only to word that sentence. The
  // completion state that DID survive is `criteriaMet`, and the branch worth
  // guarding is the same one: a soft switch must re-derive it from the NEW
  // lesson, not carry the previous lesson's value over.
  it("re-derives completion gating from the new lesson when the id changes without unmounting", () => {
    const gated = {
      type: "VIDEO" as const,
      completionRule: "WATCH_END" as const,
      completionThreshold: 50,
      completionEnforced: true,
    };
    const { rerender } = renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson({ id: "video-a", videoUrl: "https://cdn.example.com/a.mp4", ...gated })}
        module={makeModule()}
      />,
    );
    // A gated rule starts unmet — mark-complete stays hidden until it's watched.
    expect(screen.getByRole("link", { name: "Complete course" })).toHaveAttribute(
      "data-variant",
      "secondary",
    );

    rerender(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson({
          id: "video-b",
          videoUrl: "https://cdn.example.com/b.mp4",
          type: "VIDEO",
          completionRule: "MANUAL",
          completionEnforced: true,
        })}
        module={makeModule()}
      />,
    );
    // Switching to a MANUAL lesson without unmounting re-derives to "met" —
    // MANUAL has nothing to wait for, so the button must be available at once.
    expect(screen.getByRole("link", { name: "Complete course" })).toHaveAttribute(
      "data-variant",
      "primary",
    );

    rerender(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson({ id: "video-c", videoUrl: "https://cdn.example.com/c.mp4", ...gated })}
        module={makeModule()}
      />,
    );
    // …and back to a gated lesson re-arms the gate rather than inheriting "met"
    // from the MANUAL lesson the learner just left.
    expect(screen.getByRole("link", { name: "Complete course" })).toHaveAttribute(
      "data-variant",
      "secondary",
    );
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

  it("satisfies MIN_TIME after dwelling for the threshold, unlocking mark-complete", () => {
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
      expect(screen.getByRole("link", { name: "Complete course" })).toHaveAttribute(
        "data-variant",
        "secondary",
      );
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(screen.getByRole("link", { name: "Complete course" })).toHaveAttribute(
        "data-variant",
        "primary",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  // Used to assert the absence of the requirement hint, which D-276 deleted for
  // every lesson — so it passed without exercising anything. The behaviour it
  // was really guarding is that re-opening a finished lesson doesn't re-gate it:
  // the criteria is unmet on a fresh mount (nothing scrolled yet), and it's the
  // `completed` pass-through that keeps the action buttons unlocked.
  it("forwards completed=true for an already-COMPLETED lesson, even though its criteria is unmet", () => {
    const { container } = renderPane(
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
    // Bài DÀI hơn khung đọc. Phải nói rõ ra: từ D-392 một bài NGẮN hơn khung tự
    // đạt điều kiện (không có gì để cuộn nữa), nên nếu để jsdom mặc định 0/0 thì
    // "chưa đạt" ở đây đúng vì một lý do khác hẳn cái câu này muốn nói.
    stubScrollBox(container, { clientHeight: 600, scrollHeight: 4000 });
    expect(screen.getByRole("link", { name: "Complete course" })).toHaveAttribute(
      "data-variant",
      "primary",
    );
  });

  it("forwards completed=false for the same lesson when it is not COMPLETED yet", () => {
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        lesson={makeLesson({
          type: "READING",
          completionRule: "SCROLL_END",
          completionEnforced: true,
          status: "NOT_STARTED",
        })}
        module={makeModule()}
      />,
    );
    expect(screen.getByRole("link", { name: "Complete course" })).toHaveAttribute(
      "data-variant",
      "secondary",
    );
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
    // Scrolled, but nowhere near the bottom — still unmet.
    expect(screen.getByRole("link", { name: "Complete course" })).toHaveAttribute(
      "data-variant",
      "secondary",
    );

    Object.defineProperty(scrollBox, "scrollTop", { value: 900, configurable: true });
    fireEvent.scroll(scrollBox);
    expect(screen.getByRole("link", { name: "Complete course" })).toHaveAttribute(
      "data-variant",
      "primary",
    );
  });
});

// ─── SCROLL_END trên bài NGẮN hơn khung đọc (D-392) ─────────────────────────
// `handleScroll` là nơi duy nhất chấm điều kiện SCROLL_END, mà nó chỉ chạy khi
// có sự kiện `scroll`. Một bài ngắn hơn khung đọc KHÔNG BAO GIỜ phát ra sự kiện
// đó, nên học sinh đọc xong vẫn không thấy nút "Đánh dấu hoàn thành" — và từ
// D-276 cũng không còn dòng nào giải thích vì sao nút biến mất.
describe("LessonPane — SCROLL_END khi bài ngắn hơn khung đọc (D-392)", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ success: true, data: {} })));
    Element.prototype.scrollTo = vi.fn();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const shortLesson = (
    <LessonPane
      {...BASE_PROPS}
      lesson={makeLesson({ type: "READING", completionRule: "SCROLL_END" })}
      module={makeModule()}
    />
  );

  it("đạt điều kiện khi không còn gì để cuộn", async () => {
    const { container } = renderPane(shortLesson);
    stubScrollBox(container, { clientHeight: 600, scrollHeight: 600 });
    await waitFor(() =>
      expect(screen.getByRole("link", { name: "Complete course" })).toHaveAttribute(
        "data-variant",
        "primary",
      ),
    );
  });

  it("KHÔNG đạt khi bài dài hơn khung mà học sinh chưa cuộn", async () => {
    // Mặt kia của cùng một luật. Thiếu test này thì bản sửa có thể mở toang
    // SCROLL_END cho mọi bài mà không ai thấy.
    const { container } = renderPane(shortLesson);
    stubScrollBox(container, { clientHeight: 600, scrollHeight: 4000 });
    await new Promise((r) => setTimeout(r, 500));
    expect(screen.getByRole("link", { name: "Complete course" })).toHaveAttribute(
      "data-variant",
      "secondary",
    );
  });

  it("KHÔNG đạt khi bài mới CHỈ ngắn vì ảnh chưa tải xong", async () => {
    // `ContentImage` dựng ảnh bằng `width:100%; height:auto` (không giữ chỗ theo
    // tỉ lệ), nên lúc mới mở, một bài đầy ảnh cao gần bằng 0 rồi mới phình ra.
    // Chấm điều kiện ngay lúc mount sẽ mở nút cho một bài chưa ai đọc được dòng nào.
    const observers: ResizeObserverCallback[] = [];
    class MockResizeObserver {
      constructor(cb: ResizeObserverCallback) {
        observers.push(cb);
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    const original = globalThis.ResizeObserver;
    globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;
    try {
      const { container } = renderPane(shortLesson);
      const el = stubScrollBox(container, { clientHeight: 600, scrollHeight: 600 });
      // Ảnh tải xong TRƯỚC khi cửa sổ chờ-lắng khép lại: nội dung phình lên.
      Object.defineProperty(el, "scrollHeight", { value: 4000, configurable: true });
      act(() => {
        observers.forEach((cb) => cb([], null as unknown as ResizeObserver));
      });
      await new Promise((r) => setTimeout(r, 500));
      expect(screen.getByRole("link", { name: "Complete course" })).toHaveAttribute(
        "data-variant",
        "secondary",
      );
    } finally {
      globalThis.ResizeObserver = original;
    }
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
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ success: true, data: {} })));
    renderPane(
      <LessonPane
        {...BASE_PROPS}
        hasCertificate={true}
        requiredCompleted={3}
        requiredTotal={3}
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
        lesson={makeLesson({
          lock: {
            locked: true,
            reasons: [],
            hasPassword: false,
            availableFrom: null,
            availableUntil: null,
            scope: "module",
            targetId: "mod-1",
          },
        })}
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
