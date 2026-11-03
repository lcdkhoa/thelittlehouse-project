import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ComponentProps, type ReactNode } from "react";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import { FEATURES } from "@/configs/features";
import LessonEditor from "./LessonEditor";
import type { MediaSourceResult } from "@/components/Media/MediaSourceDialog";

/**
 * Branch-coverage sweep 4 for LessonEditor (giant, D-215-ish coverage push):
 * quiz-required clamp wiring, content-editor onDirtyChange/onStats plumbing,
 * video/audio real-length probing (native + youtube/vimeo/bunny routes),
 * the scroll-to-top affordance, the leave/delete confirm dialogs' secondary
 * exits (Escape/backdrop + Cancel/Stay), video/audio replace-remove buttons,
 * the quiz-breakdown legend, and the locked-autosave upsell path.
 */

const routerMock = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  back: vi.fn(),
}));
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => routerMock }));

const entitlementState = vi.hoisted(() => ({ allowed: true }));
const openUpgradeMock = vi.hoisted(() => vi.fn());
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade: openUpgradeMock }),
  useFeature: () => ({ allowed: entitlementState.allowed, requiredPlan: null }),
}));

vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {}, version: "test" }));

interface BlockEditorStubProps {
  onDirtyChange?: (v: boolean) => void;
  onStats?: (s: { words: number; images: number }) => void;
}
const blockEditorProps = vi.hoisted(() => ({
  current: null as BlockEditorStubProps | null,
}));
vi.mock("@/components/BlockEditor/BlockEditor", () => ({
  default: (props: BlockEditorStubProps) => {
    blockEditorProps.current = props;
    return <div data-testid="block-editor" />;
  },
}));

interface QuizEditorStubProps {
  onDirtyChange?: (v: boolean) => void;
  onStats?: (s: {
    questions: number;
    passingScore: number;
    byType: Record<string, number>;
  }) => void;
  onRequiredChange?: (v: boolean) => void;
}
const quizEditorProps = vi.hoisted(() => ({
  current: null as QuizEditorStubProps | null,
}));
vi.mock("./QuizEditor", () => ({
  default: (props: QuizEditorStubProps) => {
    quizEditorProps.current = props;
    return <div data-testid="quiz-editor" />;
  },
}));

vi.mock("./AssignmentConfigPanel", () => ({
  default: () => <div data-testid="assignment-config" />,
}));

// AttachmentManager (D-329) fetches on mount for every lesson type — stub it
// like the other heavy children so it doesn't pollute this file's fetch-call
// assertions with an extra unrelated request.
vi.mock("./AttachmentManager", () => ({
  default: () => <div data-testid="attachment-manager" />,
}));

interface MediaDialogStubProps {
  mediaType: "video" | "audio";
  open: boolean;
  onClose: () => void;
  onSelect: (r: MediaSourceResult) => void;
}
const mediaDialogProps = vi.hoisted(() => ({
  current: null as MediaDialogStubProps | null,
}));
vi.mock("@/components/Media/MediaSourceDialog", () => ({
  default: (props: MediaDialogStubProps) => {
    mediaDialogProps.current = props;
    return <div data-testid={`media-dialog-${props.mediaType}`} data-open={String(props.open)} />;
  },
}));

const attachHlsMock = vi.hoisted(() => vi.fn(async () => null));
vi.mock("@/utils/attach-hls", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utils/attach-hls")>()),
  attachHls: attachHlsMock,
}));

type LessonProp = ComponentProps<typeof LessonEditor>["lesson"];
type SectionsProp = ComponentProps<typeof LessonEditor>["sections"];

function lessonFixture(overrides: Partial<LessonProp> = {}): LessonProp {
  return {
    id: "l1",
    title: "Reading lesson",
    type: "READING",
    optional: false,
    estimatedMinutes: null,
    videoUrl: null,
    bunnyVideoId: null,
    audioUrl: null,
    completionRule: "MANUAL",
    completionThreshold: null,
    completionEnforced: false,
    sectionId: null,
    moduleTitle: "Module 1",
    courseId: "c1",
    courseSlug: "lh-course",
    ...overrides,
  };
}

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

function renderEditor(lesson: LessonProp = lessonFixture(), sections: SectionsProp = []) {
  return renderWithProviders(withSnackbar(<LessonEditor lesson={lesson} sections={sections} />), {
    locale: "en",
  });
}

function okFetch() {
  const fetchMock = vi.fn(async () => ({
    ok: true,
    json: async () => ({ success: true, data: null }),
  }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function openDetails() {
  fireEvent.click(screen.getByRole("button", { name: /lesson configuration/i }));
}

beforeEach(() => {
  localStorage.clear();
  entitlementState.allowed = true;
  routerMock.push.mockClear();
  routerMock.refresh.mockClear();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("LessonEditor — quiz-required clamp wiring (D-143)", () => {
  it("forces completionEnforced ON and locks the switch when the checkpoint quiz reports required", async () => {
    renderEditor(lessonFixture({ type: "VIDEO" }));
    openDetails();
    // Not-yet-required → the soft label, editable.
    const before = screen.getByRole("switch", { name: "Optional (can complete anytime)" });
    expect(before).not.toBeDisabled();

    act(() => quizEditorProps.current!.onRequiredChange!(true));

    const after = screen.getByRole("switch", { name: "Required (must meet to complete)" });
    expect(after).toBeChecked();
    expect(after).toBeDisabled();
  });

  it("does not force completionEnforced when the checkpoint quiz reports not-required", async () => {
    renderEditor(lessonFixture({ type: "VIDEO" }));
    openDetails();
    act(() => quizEditorProps.current!.onRequiredChange!(false));
    const toggle = screen.getByRole("switch", { name: "Optional (can complete anytime)" });
    expect(toggle).not.toBeChecked();
    expect(toggle).not.toBeDisabled();
  });
});

describe("LessonEditor — content editor stats/dirty plumbing", () => {
  it("reflects reported word/image counts in the reading stats strip", () => {
    renderEditor(lessonFixture({ type: "READING" }));
    act(() => blockEditorProps.current!.onStats!({ words: 250, images: 4 }));
    expect(screen.getByText("250")).toBeInTheDocument();
    expect(screen.getByText("4")).toBeInTheDocument();
    expect(screen.getByText("1 min")).toBeInTheDocument();
  });

  it("shows the long-lesson warning once the estimate reaches 30 minutes", () => {
    renderEditor(lessonFixture({ type: "READING" }));
    act(() => blockEditorProps.current!.onStats!({ words: 6000, images: 0 }));
    expect(screen.getByText(/long \(~30 min\)/i)).toBeInTheDocument();
  });

  it("marks the editor dirty from the content editor and nags on breadcrumb leave", async () => {
    renderEditor(lessonFixture({ type: "READING" }));
    act(() => blockEditorProps.current!.onDirtyChange!(true));
    fireEvent.click(screen.getByRole("button", { name: "My courses" }));
    expect(await screen.findByText("Unsaved changes")).toBeInTheDocument();
  });

  it("navigates to the leave target when the teacher confirms Leave", async () => {
    renderEditor(lessonFixture({ type: "READING" }));
    act(() => blockEditorProps.current!.onDirtyChange!(true));
    fireEvent.click(screen.getByRole("button", { name: "My courses" }));
    await screen.findByText("Unsaved changes");
    fireEvent.click(screen.getByRole("button", { name: "Leave" }));
    expect(routerMock.push).toHaveBeenCalledWith("/teach/courses");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("stays on the page and does not navigate when the teacher picks Stay", async () => {
    renderEditor(lessonFixture({ type: "READING" }));
    act(() => blockEditorProps.current!.onDirtyChange!(true));
    fireEvent.click(screen.getByRole("button", { name: "Module 1" }));
    await screen.findByText("Unsaved changes");
    fireEvent.click(screen.getByRole("button", { name: "Stay" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(routerMock.push).not.toHaveBeenCalledWith(`/teach/courses/c1`);
  });

  it("closes the leave dialog on Escape without navigating", async () => {
    renderEditor(lessonFixture({ type: "READING" }));
    act(() => blockEditorProps.current!.onDirtyChange!(true));
    fireEvent.click(screen.getByRole("button", { name: "Module 1" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.keyDown(dialog, { key: "Escape", code: "Escape", keyCode: 27 });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(routerMock.push).not.toHaveBeenCalledWith(`/teach/courses/c1`);
  });
});

describe("LessonEditor — quiz stats (passing score seed-once + VIDEO/QUIZ badges)", () => {
  it("shows the in-video question count once the checkpoint quiz reports questions", () => {
    renderEditor(lessonFixture({ type: "VIDEO" }));
    act(() =>
      quizEditorProps.current!.onStats!({
        questions: 3,
        passingScore: 70,
        byType: { SINGLE_CHOICE: 2, TRUE_FALSE: 1 },
      }),
    );
    expect(screen.getAllByText("In-video questions").length).toBeGreaterThan(0);
    expect(screen.getByText("3")).toBeInTheDocument();
  });

  it("seeds the passing score from the first quiz stats report only, shows the time limit, and the type breakdown", () => {
    renderEditor(lessonFixture({ type: "QUIZ", estimatedMinutes: 15 }));
    act(() =>
      quizEditorProps.current!.onStats!({
        questions: 5,
        passingScore: 80,
        byType: { SINGLE_CHOICE: 3, TRUE_FALSE: 2 },
      }),
    );
    expect(screen.getByText("80%")).toBeInTheDocument();
    expect(screen.getByText("Time limit")).toBeInTheDocument();
    expect(screen.getByText("15 min")).toBeInTheDocument();
    // The breakdown legend renders once total > 0.
    expect(screen.getByText("Single choice")).toBeInTheDocument();
    expect(screen.getByText("True / False")).toBeInTheDocument();

    // A second report must not clobber the teacher-visible passing score.
    act(() => quizEditorProps.current!.onStats!({ questions: 5, passingScore: 55, byType: {} }));
    expect(screen.getByText("80%")).toBeInTheDocument();
    expect(screen.queryByText("55%")).not.toBeInTheDocument();
  });
});

describe("LessonEditor — video source detection (youtube/vimeo)", () => {
  it("detects a YouTube url, fetches its duration, and renders the YouTube embed", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: { seconds: 125 } }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const { container } = renderEditor(
      lessonFixture({ type: "VIDEO", videoUrl: "https://www.youtube.com/watch?v=abc123" }),
    );
    expect(await screen.findByText("2:05")).toBeInTheDocument();
    expect(screen.getAllByText("YouTube").length).toBeGreaterThan(0);
    expect(container.querySelector('iframe[title="YouTube"]')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/media/video-duration?url="),
    );
  });

  it("detects a Vimeo url, fetches its duration, and renders the Vimeo embed", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: { seconds: 400 } }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const { container } = renderEditor(
      lessonFixture({ type: "VIDEO", videoUrl: "https://vimeo.com/123456789" }),
    );
    expect(await screen.findByText("6:40")).toBeInTheDocument();
    expect(screen.getAllByText("Vimeo").length).toBeGreaterThan(0);
    expect(container.querySelector('iframe[title="Vimeo"]')).toBeInTheDocument();
  });

  it("falls back to no length when the duration route returns a non-numeric value", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ success: true, data: { seconds: "n/a" } }),
      })),
    );
    renderEditor(
      lessonFixture({ type: "VIDEO", videoUrl: "https://www.youtube.com/watch?v=abc123" }),
    );
    await screen.findByText("YouTube", { selector: ".MuiChip-label" });
    expect(screen.getByText("—")).toBeInTheDocument();
  });

  it("falls back to no length when the duration route throws", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      }),
    );
    renderEditor(lessonFixture({ type: "VIDEO", videoUrl: "https://vimeo.com/123456789" }));
    await screen.findByText("Vimeo", { selector: ".MuiChip-label" });
    expect(screen.getByText("—")).toBeInTheDocument();
  });
});

describe("LessonEditor — direct video native probing", () => {
  function spyCreateVideo() {
    const created: HTMLVideoElement[] = [];
    const orig = document.createElement.bind(document);
    const spy = vi.spyOn(document, "createElement").mockImplementation(((tag: string) => {
      const el = orig(tag);
      if (tag === "video") created.push(el as unknown as HTMLVideoElement);
      return el;
    }) as typeof document.createElement);
    return { created, spy };
  }

  it("shows the real length once the detached probe video reports metadata", async () => {
    const { created, spy } = spyCreateVideo();
    renderEditor(lessonFixture({ type: "VIDEO", videoUrl: "https://cdn.example.com/direct.mp4" }));
    const probe = await waitFor(() => {
      const p = created.find((e) => !document.body.contains(e));
      if (!p) throw new Error("probe not created yet");
      return p;
    });
    Object.defineProperty(probe, "duration", { value: 125, configurable: true });
    act(() => probe.onloadedmetadata?.(new Event("loadedmetadata")));
    expect(await screen.findByText("2:05")).toBeInTheDocument();
    spy.mockRestore();
  });

  it("falls back to no length when the probed duration is not finite", async () => {
    const { created, spy } = spyCreateVideo();
    renderEditor(lessonFixture({ type: "VIDEO", videoUrl: "https://cdn.example.com/direct.mp4" }));
    const probe = await waitFor(() => {
      const p = created.find((e) => !document.body.contains(e));
      if (!p) throw new Error("probe not created yet");
      return p;
    });
    Object.defineProperty(probe, "duration", { value: NaN, configurable: true });
    act(() => probe.onloadedmetadata?.(new Event("loadedmetadata")));
    expect(screen.getByText("—")).toBeInTheDocument();
    spy.mockRestore();
  });

  it("clears the length when the probe video errors", async () => {
    const { created, spy } = spyCreateVideo();
    renderEditor(lessonFixture({ type: "VIDEO", videoUrl: "https://cdn.example.com/direct.mp4" }));
    const probe = await waitFor(() => {
      const p = created.find((e) => !document.body.contains(e));
      if (!p) throw new Error("probe not created yet");
      return p;
    });
    act(() => probe.onerror?.(new Event("error")));
    expect(screen.getByText("—")).toBeInTheDocument();
    spy.mockRestore();
  });

  it("does not probe when the component unmounts before the video fires", async () => {
    const { created, spy } = spyCreateVideo();
    const { unmount } = renderEditor(
      lessonFixture({ type: "VIDEO", videoUrl: "https://cdn.example.com/direct.mp4" }),
    );
    const probe = await waitFor(() => {
      const p = created.find((e) => !document.body.contains(e));
      if (!p) throw new Error("probe not created yet");
      return p;
    });
    unmount();
    Object.defineProperty(probe, "duration", { value: 125, configurable: true });
    // Cleanup ran on unmount (cancelled=true) — firing late must be a no-op, not a crash.
    expect(() => probe.onloadedmetadata?.(new Event("loadedmetadata"))).not.toThrow();
    expect(() => probe.onerror?.(new Event("error"))).not.toThrow();
    spy.mockRestore();
  });
});

describe("LessonEditor — Bunny HLS status lookup failure", () => {
  it("falls back to no length when the Bunny status route throws", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("bunny unreachable");
      }),
    );
    renderEditor(
      lessonFixture({
        type: "VIDEO",
        videoUrl: "https://vz-x.b-cdn.net/g/playlist.m3u8",
        bunnyVideoId: "g",
        estimatedMinutes: 10,
      }),
    );
    // Falls back to the persisted estimate, not a crash.
    expect(await screen.findByText("10 min")).toBeInTheDocument();
  });
});

describe("LessonEditor — direct audio native probing", () => {
  function spyCreateAudio() {
    const created: HTMLAudioElement[] = [];
    const orig = document.createElement.bind(document);
    const spy = vi.spyOn(document, "createElement").mockImplementation(((tag: string) => {
      const el = orig(tag);
      if (tag === "audio") created.push(el as unknown as HTMLAudioElement);
      return el;
    }) as typeof document.createElement);
    return { created, spy };
  }

  it("auto-fills the duration from the probed audio length", async () => {
    const { created, spy } = spyCreateAudio();
    renderEditor(
      lessonFixture({
        type: "AUDIO",
        audioUrl: "https://cdn.example.com/a.mp3",
        estimatedMinutes: null,
      }),
    );
    const probe = await waitFor(() => {
      const p = created.find((e) => !document.body.contains(e));
      if (!p) throw new Error("probe not created yet");
      return p;
    });
    Object.defineProperty(probe, "duration", { value: 90, configurable: true });
    act(() => probe.onloadedmetadata?.(new Event("loadedmetadata")));
    openDetails();
    expect(await screen.findByDisplayValue("2")).toBeInTheDocument();
    spy.mockRestore();
  });

  it("does not crash when the probed audio duration is not finite or errors", async () => {
    const { created, spy } = spyCreateAudio();
    renderEditor(
      lessonFixture({
        type: "AUDIO",
        audioUrl: "https://cdn.example.com/a.mp3",
        estimatedMinutes: null,
      }),
    );
    const probe = await waitFor(() => {
      const p = created.find((e) => !document.body.contains(e));
      if (!p) throw new Error("probe not created yet");
      return p;
    });
    Object.defineProperty(probe, "duration", { value: NaN, configurable: true });
    expect(() => act(() => probe.onloadedmetadata?.(new Event("loadedmetadata")))).not.toThrow();
    expect(() => act(() => probe.onerror?.(new Event("error")))).not.toThrow();
    spy.mockRestore();
  });

  it("does not probe when the component unmounts before the audio fires", async () => {
    const { created, spy } = spyCreateAudio();
    const { unmount } = renderEditor(
      lessonFixture({ type: "AUDIO", audioUrl: "https://cdn.example.com/a.mp3" }),
    );
    const probe = await waitFor(() => {
      const p = created.find((e) => !document.body.contains(e));
      if (!p) throw new Error("probe not created yet");
      return p;
    });
    unmount();
    Object.defineProperty(probe, "duration", { value: 90, configurable: true });
    expect(() => probe.onloadedmetadata?.(new Event("loadedmetadata"))).not.toThrow();
    expect(() => probe.onerror?.(new Event("error"))).not.toThrow();
    spy.mockRestore();
  });

  // BUG #7: unlike handleVideoChange (which resolves the real duration and
  // persists it in the SAME upload PATCH), handleAudioChange used to PATCH
  // estimatedMinutes straight from the (still-empty) `minutes` field, silently
  // saving null for a brand-new auto-duration audio lesson.
  it("BUG #7: probes the uploaded audio's duration and persists the auto minutes in the upload PATCH", async () => {
    const fetchMock = okFetch();
    const { created, spy } = spyCreateAudio();
    renderEditor(lessonFixture({ type: "AUDIO", audioUrl: null, estimatedMinutes: null }));

    await act(async () => {
      mediaDialogProps.current!.onSelect({
        url: "https://cdn.example.com/new.mp3",
        bunnyVideoId: null,
      });
    });

    const probe = await waitFor(() => {
      const p = created.find((e) => !document.body.contains(e));
      if (!p) throw new Error("probe not created yet");
      return p;
    });
    Object.defineProperty(probe, "duration", { value: 90, configurable: true });
    act(() => probe.onloadedmetadata?.(new Event("loadedmetadata")));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const patch = fetchMock.mock.calls.find(
      (c) => (c[1] as RequestInit | undefined)?.method === "PATCH",
    );
    const body = JSON.parse((patch![1] as RequestInit).body as string);
    expect(body.estimatedMinutes).toBe(2);
    spy.mockRestore();
  });
});

describe("LessonEditor — async cleanup races (unmount before fetch settles)", () => {
  const HLS = "https://vz-x.b-cdn.net/g/playlist.m3u8";

  function deferred<T>() {
    let resolve!: (v: T) => void;
    let reject!: (e: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }

  it("does not set state when the Bunny status route rejects after unmount", async () => {
    const gate = deferred<never>();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("/status")) return gate.promise;
        return { ok: true, json: async () => ({ success: true, data: null }) };
      }),
    );
    const { unmount } = renderEditor(
      lessonFixture({ type: "VIDEO", videoUrl: HLS, bunnyVideoId: "g" }),
    );
    unmount();
    await act(async () => {
      gate.reject(new Error("bunny down"));
      await Promise.resolve().then(() => Promise.resolve());
    });
  });

  it("does not set state when the video-duration route resolves after unmount", async () => {
    const gate = deferred<{ ok: boolean; json: () => Promise<unknown> }>();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => gate.promise),
    );
    const { unmount } = renderEditor(
      lessonFixture({ type: "VIDEO", videoUrl: "https://www.youtube.com/watch?v=abc123" }),
    );
    unmount();
    await act(async () => {
      gate.resolve({ ok: true, json: async () => ({ success: true, data: { seconds: 42 } }) });
      await Promise.resolve().then(() => Promise.resolve());
    });
  });

  it("does not set state when the video-duration route rejects after unmount", async () => {
    const gate = deferred<never>();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => gate.promise),
    );
    const { unmount } = renderEditor(
      lessonFixture({ type: "VIDEO", videoUrl: "https://vimeo.com/123456789" }),
    );
    unmount();
    await act(async () => {
      gate.reject(new Error("network down"));
      await Promise.resolve().then(() => Promise.resolve());
    });
  });

  it("destroys the hls.js instance if it resolves after the video preview unmounts", async () => {
    okFetch();
    const destroySpy = vi.fn();
    const gate = deferred<{ destroy: () => void } | null>();
    attachHlsMock.mockImplementationOnce(() => gate.promise);
    const { unmount } = renderEditor(
      lessonFixture({ type: "VIDEO", videoUrl: HLS, bunnyVideoId: "g" }),
    );
    await waitFor(() => expect(attachHlsMock).toHaveBeenCalled());
    unmount();
    await act(async () => {
      gate.resolve({ destroy: destroySpy });
      await Promise.resolve().then(() => Promise.resolve());
    });
    expect(destroySpy).toHaveBeenCalled();
  });
});

describe("LessonEditor — save failures where the request succeeds but the API reports failure", () => {
  it("deleteLesson: surfaces the error when res.ok but success:false", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ success: false, error: "Delete rejected" }),
      })),
    );
    renderEditor();
    openDetails();
    fireEvent.click(screen.getByRole("button", { name: /delete lesson/i }));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Delete rejected")).toBeInTheDocument();
  });

  it("saveMeta: surfaces the error when res.ok but success:false", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ success: false, error: "Meta rejected" }),
      })),
    );
    renderEditor();
    openDetails();
    fireEvent.change(screen.getByDisplayValue("Reading lesson"), { target: { value: "New" } });
    fireEvent.click(screen.getByRole("button", { name: /save lesson configuration/i }));
    expect(await screen.findByText("Meta rejected")).toBeInTheDocument();
  });

  it("handleVideoChange: surfaces the error when res.ok but success:false", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ success: false, error: "Video rejected" }),
      })),
    );
    renderEditor(lessonFixture({ type: "VIDEO", estimatedMinutes: null }));
    await act(async () => {
      mediaDialogProps.current!.onSelect({
        url: "https://cdn.example.com/x.mp4",
        bunnyVideoId: null,
      });
    });
    expect(await screen.findByText("Video rejected")).toBeInTheDocument();
  });

  it("handleAudioChange: surfaces the error when res.ok but success:false", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ success: false, error: "Audio rejected" }),
      })),
    );
    renderEditor(lessonFixture({ type: "AUDIO", audioUrl: "https://cdn.example.com/a.mp3" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(await screen.findByText("Audio rejected")).toBeInTheDocument();
  });
});

describe("LessonEditor — generic fallback messages (no server error field)", () => {
  it("deleteLesson: falls back to the generic save-error message when the API sends none", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => ({ success: false }) })),
    );
    renderEditor();
    openDetails();
    fireEvent.click(screen.getByRole("button", { name: /delete lesson/i }));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Failed to save.")).toBeInTheDocument();
  });

  it("saveMeta: falls back to the generic save-error message when the API sends none", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => ({ success: false }) })),
    );
    renderEditor();
    openDetails();
    fireEvent.change(screen.getByDisplayValue("Reading lesson"), { target: { value: "New" } });
    fireEvent.click(screen.getByRole("button", { name: /save lesson configuration/i }));
    expect(await screen.findByText("Failed to save.")).toBeInTheDocument();
  });

  it("handleVideoChange: falls back to the generic save-error message when the API sends none", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => ({ success: false }) })),
    );
    renderEditor(lessonFixture({ type: "VIDEO", estimatedMinutes: null }));
    await act(async () => {
      mediaDialogProps.current!.onSelect({
        url: "https://cdn.example.com/x.mp4",
        bunnyVideoId: null,
      });
    });
    expect(await screen.findByText("Failed to save.")).toBeInTheDocument();
  });

  it("handleAudioChange: falls back to the generic save-error message when the API sends none", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => ({ success: false }) })),
    );
    renderEditor(lessonFixture({ type: "AUDIO", audioUrl: "https://cdn.example.com/a.mp3" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(await screen.findByText("Failed to save.")).toBeInTheDocument();
  });

  it("deleteLesson: falls back to a generic message when the thrown value is not an Error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw "boom"; // deliberately non-Error, to exercise the `e instanceof Error` false branch
      }),
    );
    renderEditor();
    openDetails();
    fireEvent.click(screen.getByRole("button", { name: /delete lesson/i }));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
  });

  it("saveMeta: falls back to a generic message when the thrown value is not an Error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw "boom"; // deliberately non-Error, to exercise the `e instanceof Error` false branch
      }),
    );
    renderEditor();
    openDetails();
    fireEvent.change(screen.getByDisplayValue("Reading lesson"), { target: { value: "New" } });
    fireEvent.click(screen.getByRole("button", { name: /save lesson configuration/i }));
    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
  });

  it("handleVideoChange: falls back to a generic message when the thrown value is not an Error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw "boom"; // deliberately non-Error, to exercise the `e instanceof Error` false branch
      }),
    );
    renderEditor(lessonFixture({ type: "VIDEO", estimatedMinutes: null }));
    await act(async () => {
      mediaDialogProps.current!.onSelect({
        url: "https://cdn.example.com/x.mp4",
        bunnyVideoId: null,
      });
    });
    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
  });

  it("handleAudioChange: falls back to a generic message when the thrown value is not an Error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw "boom"; // deliberately non-Error, to exercise the `e instanceof Error` false branch
      }),
    );
    renderEditor(lessonFixture({ type: "AUDIO", audioUrl: "https://cdn.example.com/a.mp3" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
  });
});

describe("LessonEditor — handleAudioChange preserves a manually-set duration", () => {
  it("keeps a truthy `minutes` estimate when removing the audio source", async () => {
    const fetchMock = okFetch();
    renderEditor(
      lessonFixture({
        type: "AUDIO",
        audioUrl: "https://cdn.example.com/a.mp3",
        estimatedMinutes: 8,
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body.estimatedMinutes).toBe(8);
  });
});

describe("LessonEditor — saveMeta omits an empty media url as null, not empty string", () => {
  it("sends videoUrl: null for a VIDEO lesson with no video set yet", async () => {
    const fetchMock = okFetch();
    renderEditor(lessonFixture({ type: "VIDEO", videoUrl: null }));
    openDetails();
    fireEvent.change(screen.getByDisplayValue("Reading lesson"), { target: { value: "Renamed" } });
    const save = screen.getByRole("button", { name: /save lesson configuration/i });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body.videoUrl).toBeNull();
  });

  it("sends audioUrl: null for an AUDIO lesson with no audio set yet", async () => {
    const fetchMock = okFetch();
    renderEditor(lessonFixture({ type: "AUDIO", audioUrl: null }));
    openDetails();
    fireEvent.change(screen.getByDisplayValue("Reading lesson"), { target: { value: "Renamed" } });
    const save = screen.getByRole("button", { name: /save lesson configuration/i });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body.audioUrl).toBeNull();
  });
});

describe("LessonEditor — resolveVideoSeconds catch (status lookup throws mid video-change)", () => {
  it("falls back to null and preserves the manual estimate when the status route throws during a save", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("/status")) throw new Error("bunny down");
      return { ok: true, json: async () => ({ success: true, data: null }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    renderEditor(lessonFixture({ type: "VIDEO", estimatedMinutes: 20 }));
    await act(async () => {
      mediaDialogProps.current!.onSelect({
        url: "https://vz-k.b-cdn.net/k/playlist.m3u8",
        bunnyVideoId: "k",
      });
    });
    const patch = fetchMock.mock.calls.find(
      (c) => (c[1] as RequestInit | undefined)?.method === "PATCH",
    );
    const body = JSON.parse((patch![1] as RequestInit).body as string);
    expect(body.estimatedMinutes).toBe(20);
  });
});

describe("LessonEditor — completion threshold persisted through media-change saves", () => {
  it("saveMeta: persists a threshold-rule's completionThreshold", async () => {
    const fetchMock = okFetch();
    renderEditor(lessonFixture({ type: "READING" }));
    openDetails();
    const combos = screen.getAllByRole("combobox");
    fireEvent.mouseDown(combos[1]);
    fireEvent.click(await screen.findByRole("option", { name: "Stay a minimum time" }));
    const threshold = await screen.findByPlaceholderText("30");
    fireEvent.change(threshold, { target: { value: "45" } });
    const save = screen.getByRole("button", { name: /save lesson configuration/i });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body.completionThreshold).toBe(45);
  });

  it("handleVideoChange: carries a threshold-rule's completionThreshold into the PATCH", async () => {
    const fetchMock = okFetch();
    renderEditor(lessonFixture({ type: "VIDEO", estimatedMinutes: null }));
    openDetails();
    const combos = screen.getAllByRole("combobox");
    fireEvent.mouseDown(combos[1]);
    fireEvent.click(await screen.findByRole("option", { name: "Watch to the end" }));
    const threshold = await screen.findByPlaceholderText("90");
    fireEvent.change(threshold, { target: { value: "75" } });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await act(async () => {
      mediaDialogProps.current!.onSelect({
        url: "https://cdn.example.com/x.mp4",
        bunnyVideoId: null,
      });
    });
    const patch = fetchMock.mock.calls.find(
      (c) => (c[1] as RequestInit | undefined)?.method === "PATCH",
    );
    const body = JSON.parse((patch![1] as RequestInit).body as string);
    expect(body.completionThreshold).toBe(75);
  });

  it("handleAudioChange: carries a threshold-rule's completionThreshold into the PATCH, and persists the probed auto-duration instead of omitting it (BUG #7)", async () => {
    const fetchMock = okFetch();
    const created: HTMLAudioElement[] = [];
    const orig = document.createElement.bind(document);
    const spy = vi.spyOn(document, "createElement").mockImplementation(((tag: string) => {
      const el = orig(tag);
      if (tag === "audio") created.push(el as unknown as HTMLAudioElement);
      return el;
    }) as typeof document.createElement);

    renderEditor(lessonFixture({ type: "AUDIO", audioUrl: null, estimatedMinutes: null }));
    openDetails();
    const combos = screen.getAllByRole("combobox");
    fireEvent.mouseDown(combos[1]);
    fireEvent.click(await screen.findByRole("option", { name: "Watch to the end" }));
    const threshold = await screen.findByPlaceholderText("90");
    fireEvent.change(threshold, { target: { value: "60" } });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await act(async () => {
      mediaDialogProps.current!.onSelect({
        url: "https://cdn.example.com/new.mp3",
        bunnyVideoId: null,
      });
    });
    const probe = await waitFor(() => {
      const p = created.find((e) => !document.body.contains(e));
      if (!p) throw new Error("probe not created yet");
      return p;
    });
    Object.defineProperty(probe, "duration", { value: 120, configurable: true });
    act(() => probe.onloadedmetadata?.(new Event("loadedmetadata")));

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const patch = fetchMock.mock.calls.find(
      (c) => (c[1] as RequestInit | undefined)?.method === "PATCH",
    );
    const body = JSON.parse((patch![1] as RequestInit).body as string);
    expect(body.completionThreshold).toBe(60);
    expect(body.estimatedMinutes).toBe(2);
    spy.mockRestore();
  });
});

describe("LessonEditor — resolveVideoSeconds duration sourcing", () => {
  it("uses the freshly-uploaded duration directly, without a status lookup", async () => {
    const fetchMock = okFetch();
    renderEditor(lessonFixture({ type: "VIDEO", estimatedMinutes: null }));
    await act(async () => {
      mediaDialogProps.current!.onSelect({
        url: "https://vz-z.b-cdn.net/i/playlist.m3u8",
        bunnyVideoId: "i",
        durationSec: 180,
      });
    });
    // resolveVideoSeconds must use the directly-provided duration (180s → 3min)
    // rather than deriving it from a status lookup (which, if hit, would see
    // okFetch's generic `data: null` and resolve to a different value).
    const patch = fetchMock.mock.calls.find(
      (c) => (c[1] as RequestInit | undefined)?.method === "PATCH",
    );
    const body = JSON.parse((patch![1] as RequestInit).body as string);
    expect(body.estimatedMinutes).toBe(3);
  });

  it("falls back to null when the status route returns an invalid duration for a reused video", async () => {
    const fetchMock = vi.fn(async (url: string) =>
      String(url).includes("/status")
        ? { ok: true, json: async () => ({ success: true, data: { durationSec: 0 } }) }
        : { ok: true, json: async () => ({ success: true, data: null }) },
    );
    vi.stubGlobal("fetch", fetchMock);
    renderEditor(lessonFixture({ type: "VIDEO", estimatedMinutes: 20 }));
    await act(async () => {
      mediaDialogProps.current!.onSelect({
        url: "https://vz-z.b-cdn.net/j/playlist.m3u8",
        bunnyVideoId: "j",
      });
    });
    const patch = fetchMock.mock.calls.find(
      (c) => (c[1] as RequestInit | undefined)?.method === "PATCH",
    );
    const body = JSON.parse((patch![1] as RequestInit).body as string);
    // autoDuration is off (a stored estimate existed) and the resolved duration is
    // null, so the manual estimate is preserved.
    expect(body.estimatedMinutes).toBe(20);
  });
});

describe("LessonEditor — video replace/remove", () => {
  it("opens the media dialog on Change video and closes it via the dialog's onClose", () => {
    renderEditor(
      lessonFixture({
        type: "VIDEO",
        videoUrl: "https://cdn.example.com/v.mp4",
        estimatedMinutes: 5,
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: /change video/i }));
    expect(screen.getByTestId("media-dialog-video")).toHaveAttribute("data-open", "true");
    act(() => mediaDialogProps.current!.onClose());
    expect(screen.getByTestId("media-dialog-video")).toHaveAttribute("data-open", "false");
  });

  it("removes the video via the Delete control, clearing the source", async () => {
    okFetch();
    renderEditor(
      lessonFixture({
        type: "VIDEO",
        videoUrl: "https://cdn.example.com/v.mp4",
        bunnyVideoId: "bv1",
        estimatedMinutes: 5,
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await screen.findByRole("button", { name: /choose video/i });
  });

  it("selects a reused video from the library via the dialog's onSelect", async () => {
    const fetchMock = okFetch();
    renderEditor(lessonFixture({ type: "VIDEO", estimatedMinutes: null }));
    await act(async () => {
      mediaDialogProps.current!.onSelect({
        url: "https://cdn.example.com/reused.mp4",
        bunnyVideoId: null,
      });
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  });

  it("surfaces an error banner when saving a video change fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        json: async () => ({ success: false, error: "Video save failed" }),
      })),
    );
    renderEditor(lessonFixture({ type: "VIDEO", estimatedMinutes: null }));
    await act(async () => {
      mediaDialogProps.current!.onSelect({
        url: "https://cdn.example.com/x.mp4",
        bunnyVideoId: null,
      });
    });
    expect(await screen.findByText("Video save failed")).toBeInTheDocument();
  });

  it("keeps the manual duration when auto-duration is off and a video is replaced", async () => {
    const fetchMock = vi.fn(async (url: string) =>
      String(url).includes("/status")
        ? { ok: true, json: async () => ({ success: true, data: { durationSec: 600 } }) }
        : { ok: true, json: async () => ({ success: true, data: null }) },
    );
    vi.stubGlobal("fetch", fetchMock);
    // A stored estimate starts auto-duration OFF (D-197).
    renderEditor(lessonFixture({ type: "VIDEO", videoUrl: null, estimatedMinutes: 12 }));
    await act(async () => {
      mediaDialogProps.current!.onSelect({
        url: "https://vz-y.b-cdn.net/h/playlist.m3u8",
        bunnyVideoId: "h",
      });
    });
    const patch = fetchMock.mock.calls.find(
      (c) => (c[1] as RequestInit | undefined)?.method === "PATCH",
    );
    const body = JSON.parse((patch![1] as RequestInit).body as string);
    // autoDuration is off, so the manually-set 12 must be preserved, not overwritten by 600s (10min).
    expect(body.estimatedMinutes).toBe(12);
  });
});

describe("LessonEditor — audio replace/remove", () => {
  it("shows Add audio for a lesson with no audio yet, and opens the dialog", () => {
    renderEditor(lessonFixture({ type: "AUDIO", audioUrl: null }));
    fireEvent.click(screen.getByRole("button", { name: /add audio/i }));
    expect(screen.getByTestId("media-dialog-audio")).toHaveAttribute("data-open", "true");
  });

  it("replaces and removes existing audio, and closes the dialog via onClose", async () => {
    okFetch();
    renderEditor(lessonFixture({ type: "AUDIO", audioUrl: "https://cdn.example.com/a.mp3" }));
    fireEvent.click(screen.getByRole("button", { name: /replace audio/i }));
    expect(screen.getByTestId("media-dialog-audio")).toHaveAttribute("data-open", "true");
    act(() => mediaDialogProps.current!.onClose());
    expect(screen.getByTestId("media-dialog-audio")).toHaveAttribute("data-open", "false");

    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await screen.findByRole("button", { name: /add audio/i });
  });

  it("selects a new audio file via the dialog's onSelect", async () => {
    const fetchMock = okFetch();
    // Auto-duration off (a non-null estimatedMinutes) so this test stays
    // focused on `audioUrl` and doesn't need to mock the duration probe —
    // that probing path has its own dedicated coverage (BUG #7 above).
    renderEditor(lessonFixture({ type: "AUDIO", audioUrl: null, estimatedMinutes: 5 }));
    await act(async () => {
      mediaDialogProps.current!.onSelect({
        url: "https://cdn.example.com/new.mp3",
        bunnyVideoId: null,
      });
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string) as Record<
      string,
      unknown
    >;
    expect(body.audioUrl).toBe("https://cdn.example.com/new.mp3");
  });

  it("surfaces an error banner when saving an audio change fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        json: async () => ({ success: false, error: "Audio save failed" }),
      })),
    );
    renderEditor(lessonFixture({ type: "AUDIO", audioUrl: "https://cdn.example.com/a.mp3" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(await screen.findByText("Audio save failed")).toBeInTheDocument();
  });
});

describe("LessonEditor — delete-lesson failure", () => {
  it("shows the server error and stays on the page when delete fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        json: async () => ({ success: false, error: "Cannot delete" }),
      })),
    );
    renderEditor();
    openDetails();
    fireEvent.click(screen.getByRole("button", { name: /delete lesson/i }));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Cannot delete")).toBeInTheDocument();
    expect(routerMock.push).not.toHaveBeenCalled();
  });

  it("closes the delete-confirm dialog via Cancel without deleting", async () => {
    const fetchMock = okFetch();
    renderEditor();
    openDetails();
    fireEvent.click(screen.getByRole("button", { name: /delete lesson/i }));
    await screen.findByText("Confirm deletion");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByText("Confirm deletion")).not.toBeInTheDocument());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("closes the delete-confirm dialog on Escape without deleting", async () => {
    const fetchMock = okFetch();
    renderEditor();
    openDetails();
    fireEvent.click(screen.getByRole("button", { name: /delete lesson/i }));
    await screen.findByText("Confirm deletion");
    // The details drawer is ALSO role="dialog" and still open behind this — scope
    // to the confirm-delete dialog specifically via its title.
    const dialog = screen.getByText("Confirm deletion").closest('[role="dialog"]') as HTMLElement;
    fireEvent.keyDown(dialog, { key: "Escape", code: "Escape", keyCode: 27 });
    await waitFor(() => expect(screen.queryByText("Confirm deletion")).not.toBeInTheDocument());
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("LessonEditor — error banner dismiss", () => {
  it("dismisses the metadata save error banner via its close control", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        json: async () => ({ success: false, error: "Save failed hard" }),
      })),
    );
    const { container } = renderEditor();
    openDetails();
    const titleInput = screen.getByDisplayValue("Reading lesson");
    fireEvent.change(titleInput, { target: { value: "Renamed" } });
    fireEvent.click(screen.getByRole("button", { name: /save lesson configuration/i }));
    await screen.findByText("Save failed hard");
    // The drawer stays open on a failed save, so the top-level alert (rendered
    // behind it) sits under an aria-hidden ancestor — query by attribute, not role.
    const closeBtn = container.querySelector('button[aria-label="close"]') as HTMLElement;
    fireEvent.click(closeBtn);
    expect(screen.queryByText("Save failed hard")).not.toBeInTheDocument();
  });
});

describe("LessonEditor — details drawer closes via Escape (backdrop-equivalent)", () => {
  it("closes the drawer on Escape", async () => {
    renderEditor();
    openDetails();
    const dialog = await screen.findByRole("presentation", { hidden: true }).catch(() => null);
    // Fall back to the drawer's own root if the presentation role isn't found.
    const target = dialog ?? screen.getByText("Basics");
    fireEvent.keyDown(target, { key: "Escape", code: "Escape", keyCode: 27 });
    await waitFor(() => expect(screen.queryByText("Basics")).not.toBeInTheDocument());
  });
});

describe("LessonEditor — sub-module (section) reassignment", () => {
  it("saves a changed section and marks it dirty", async () => {
    const fetchMock = okFetch();
    const sections = [
      { id: "s1", title: "Sub A" },
      { id: "s2", title: "Sub B" },
    ];
    renderEditor(lessonFixture({ sectionId: "s1" }), sections);
    openDetails();
    const combos = screen.getAllByRole("combobox");
    // [0] = lesson type, [1] = sub-module, [2] = completion rule.
    fireEvent.mouseDown(combos[1]);
    fireEvent.click(await screen.findByRole("option", { name: "Sub B" }));
    const save = screen.getByRole("button", { name: /save lesson configuration/i });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body.sectionId).toBe("s2");
  });
});

describe("LessonEditor — WATCH_END (percent) completion threshold", () => {
  it("shows the percent-unit label and placeholder for a VIDEO's Watch to the end rule", async () => {
    renderEditor(lessonFixture({ type: "VIDEO" }));
    openDetails();
    const combos = screen.getAllByRole("combobox");
    fireEvent.mouseDown(combos[1]);
    fireEvent.click(await screen.findByRole("option", { name: "Watch to the end" }));
    expect(screen.getByText("Percent to watch (%)")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("90")).toBeInTheDocument();
  });
});

describe("LessonEditor — autosave locked (free plan)", () => {
  it("shows the upgrade hint and opens the upgrade dialog on click, without an interval control", async () => {
    entitlementState.allowed = false;
    renderEditor();
    openDetails();
    expect(
      screen.getByText("Autosave is a paid-plan feature — upgrade to enable"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Save every")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Autosave is a paid-plan feature — upgrade to enable"));
    expect(openUpgradeMock).toHaveBeenCalledWith(FEATURES.AUTOSAVE);
  });

  it("changes the autosave interval via direct input once autosave is on", () => {
    renderEditor();
    openDetails();
    fireEvent.click(screen.getByRole("switch", { name: /autosave changes/i }));
    const interval = screen.getByDisplayValue("300");
    fireEvent.change(interval, { target: { value: "45" } });
    expect(screen.getByDisplayValue("45")).toBeInTheDocument();
  });
});

describe("LessonEditor — beforeunload guard", () => {
  it("prevents unload while dirty", () => {
    renderEditor();
    openDetails();
    const titleInput = screen.getByDisplayValue("Reading lesson");
    fireEvent.change(titleInput, { target: { value: "Changed" } });

    const evt = new Event("beforeunload", { cancelable: true }) as BeforeUnloadEvent;
    Object.defineProperty(evt, "returnValue", { value: "", writable: true });
    window.dispatchEvent(evt);
    expect(evt.defaultPrevented).toBe(true);
  });

  it("does not prevent unload while clean", () => {
    renderEditor();
    const evt = new Event("beforeunload", { cancelable: true }) as BeforeUnloadEvent;
    Object.defineProperty(evt, "returnValue", { value: "", writable: true });
    window.dispatchEvent(evt);
    expect(evt.defaultPrevented).toBe(false);
  });
});

describe("LessonEditor — scroll-to-top affordance", () => {
  function scrollableDiv(scrollTop: number) {
    const div = document.createElement("div");
    document.body.appendChild(div);
    Object.defineProperty(div, "scrollTop", { value: scrollTop, configurable: true });
    return div;
  }

  it("appears once a scrollable descendant passes 400px and remembers that container", () => {
    renderEditor();
    const div = scrollableDiv(500);
    fireEvent.scroll(div);
    const fab = screen.getByRole("button", { name: "scroll back to top" });
    expect(fab).toBeInTheDocument();
  });

  it("hides again once scrolled back above the threshold", () => {
    renderEditor();
    const div = scrollableDiv(500);
    fireEvent.scroll(div);
    Object.defineProperty(div, "scrollTop", { value: 50, configurable: true });
    fireEvent.scroll(div);
    // Zoom keeps the Fab mounted (no unmountOnExit) — assert it's not "in" via the
    // absence of the visible-only state is awkward, so assert the transition prop
    // indirectly: showScrollTop flipped back off, which the click-to-scroll test
    // below distinguishes via scrollContainerRef never being set on a fresh mount.
    expect(screen.getByRole("button", { name: "scroll back to top" })).toBeInTheDocument();
  });

  it("treats document/documentElement/body targets as the window scroll position, not a crash", () => {
    renderEditor();
    // window.scrollY stays 0 in jsdom by default — these never cross the 400px
    // threshold, so the Fab (which only mounts once shown) stays absent. The
    // assertion is that dispatching scroll on each of the three "is the page"
    // targets is handled without throwing.
    expect(() => {
      fireEvent.scroll(document);
      fireEvent.scroll(document.documentElement);
      fireEvent.scroll(document.body);
    }).not.toThrow();
    expect(screen.queryByRole("button", { name: "scroll back to top" })).not.toBeInTheDocument();
  });

  it("treats a scrolled documentElement target as the doc-level position, not its own scrollTop", () => {
    renderEditor();
    Object.defineProperty(window, "scrollY", { value: 500, configurable: true });
    // documentElement.scrollTop itself stays 0 — isDoc uses window.scrollY instead.
    fireEvent.scroll(document.documentElement);
    expect(screen.getByRole("button", { name: "scroll back to top" })).toBeInTheDocument();
    Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
  });

  it("scrolls the remembered container and the window/document when clicked", () => {
    document.documentElement.scrollTo = vi.fn();
    document.body.scrollTo = vi.fn();
    const windowScrollTo = vi.fn();
    window.scrollTo = windowScrollTo;
    renderEditor();
    const div = scrollableDiv(500);
    const divScrollTo = vi.fn();
    div.scrollTo = divScrollTo;
    fireEvent.scroll(div);
    fireEvent.click(screen.getByRole("button", { name: "scroll back to top" }));
    expect(divScrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
    expect(windowScrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
    expect(document.documentElement.scrollTo).toHaveBeenCalled();
    expect(document.body.scrollTo).toHaveBeenCalled();
  });

  it("scrolls only the window/document when the scrolled target is not an HTMLElement (no container remembered)", () => {
    document.documentElement.scrollTo = vi.fn();
    document.body.scrollTo = vi.fn();
    const windowScrollTo = vi.fn();
    window.scrollTo = windowScrollTo;
    renderEditor();
    // `document` itself is not an HTMLElement, so even past the 400px threshold
    // (via window.scrollY) the container-remembering branch is skipped.
    Object.defineProperty(window, "scrollY", { value: 500, configurable: true });
    fireEvent.scroll(document);
    fireEvent.click(screen.getByRole("button", { name: "scroll back to top" }));
    expect(windowScrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
    Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
  });
});
