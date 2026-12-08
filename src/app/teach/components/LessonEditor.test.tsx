import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, useEffect, type ComponentProps, type ReactNode } from "react";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import LessonEditor from "./LessonEditor";

// `useRouter` comes from nextjs-toploader/app (not next/navigation, which
// test/setup mocks) — stub it here.
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

// LessonEditor reads plan entitlements (useFeature/useEntitlements); those hooks
// throw without an EntitlementProvider. Stub the context — infrastructure, not
// the surface under test.
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade: vi.fn() }),
  useFeature: () => ({ allowed: true, requiredPlan: null }),
}));

// Cổng khoá truy cập tính trên tier CHỦ KHOÁ (D-219). Mặc định false — y hệt khi
// không có OwnerEntitlementProvider; test khoá truy cập (D-410) bật nó lên.
const ownerGate = vi.hoisted(() => ({ allowed: false }));
vi.mock("@/contexts/OwnerEntitlementContext", () => ({
  useOwnerFeature: () => ownerGate.allowed,
  useOwnerLimit: () => 0,
}));

// Defensive: a transitive editor import can touch pdfjs-dist (DOMMatrix absent
// in jsdom). The block editor is stubbed below, but keep this as insurance.
vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {}, version: "test" }));

// Stub the heavy content children — this batch restyles only the chrome around
// them, so a trivial marker keeps the tests fast and focused.
let stubReadingWords = 0;
vi.mock("@/components/BlockEditor/BlockEditor", () => {
  function BlockEditorStub({
    onStats,
  }: {
    onStats?: (s: { words: number; blocks: number; minutes: number }) => void;
  }) {
    useEffect(() => {
      if (stubReadingWords > 0) {
        onStats?.({
          words: stubReadingWords,
          blocks: 1,
          minutes: Math.ceil(stubReadingWords / 200),
        });
      }
    }, [onStats]);
    return <div data-testid="block-editor" />;
  }
  return { default: BlockEditorStub };
});
// QuizEditor reports its loaded stats through `onStats` — that's the only channel
// the editor has for learning the quiz's passing score. Mirror it so the drawer's
// score field holds a realistic value. Named (not inline-anonymous) so
// react-hooks/rules-of-hooks recognizes it as a component.
vi.mock("./QuizEditor", () => {
  function QuizEditorStub({
    onStats,
    onDirtyChange,
  }: {
    onStats?: (s: {
      questions: number;
      passingScore: number;
      byType: Record<string, number>;
    }) => void;
    onDirtyChange?: (dirty: boolean) => void;
  }) {
    useEffect(() => {
      onStats?.({ questions: 0, passingScore: 70, byType: {} });
    }, [onStats]);
    return (
      <div data-testid="quiz-editor">
        <button type="button" onClick={() => onDirtyChange?.(true)}>
          Simulate quiz edit
        </button>
      </div>
    );
  }
  return { default: QuizEditorStub };
});
vi.mock("./AssignmentConfigPanel", () => ({
  default: () => <div data-testid="assignment-config" />,
}));
// AttachmentManager (D-329) fetches on mount for every lesson type — stub it
// like the other heavy children so it doesn't pollute this file's fetch-call
// assertions with an extra unrelated request.
vi.mock("./AttachmentManager", () => ({
  default: () => <div data-testid="attachment-manager" />,
}));
// Capture MediaSourceDialog's props so a test can drive `onSelect` the way the
// upload / reuse flows do, without rendering the real upload machinery.
const mediaDialogProps = vi.hoisted(() => {
  const captured: { current: { onSelect: (r: unknown) => void } | null } = { current: null };
  return Object.assign(() => captured.current!, { captured });
});
vi.mock("@/components/Media/MediaSourceDialog", () => ({
  default: (props: { onSelect: (r: unknown) => void }) => {
    mediaDialogProps.captured.current = props;
    return <div data-testid="media-source-dialog" />;
  },
}));

// hls.js is dynamically imported and needs MSE (absent in jsdom) — stub the
// attach helper and assert the wiring instead. `isHlsUrl` stays real.
const attachHlsMock = vi.hoisted(() => vi.fn(async () => null));
vi.mock("@/utils/attach-hls", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utils/attach-hls")>()),
  attachHls: attachHlsMock,
}));

type LessonProp = ComponentProps<typeof LessonEditor>["lesson"];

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

function renderEditor(lesson: LessonProp = lessonFixture()) {
  return renderWithProviders(withSnackbar(<LessonEditor lesson={lesson} sections={[]} />), {
    locale: "en",
  });
}

describe("LessonEditor video preview (D-194)", () => {
  const HLS = "https://vz-x.b-cdn.net/g/playlist.m3u8";
  const SIGNED = `${HLS}?token=TOK&expires=99&token_path=%2Fg%2F`;

  beforeEach(() => attachHlsMock.mockClear());

  function renderVideo(videoPreviewUrl: string | null, videoUrl: string | null = HLS) {
    const lesson = lessonFixture({ type: "VIDEO", videoUrl, bunnyVideoId: "g" });
    return renderWithProviders(
      withSnackbar(
        <LessonEditor lesson={lesson} sections={[]} videoPreviewUrl={videoPreviewUrl} />,
      ),
      { locale: "en" },
    );
  }

  it("plays a Bunny upload through hls.js using the SIGNED url", async () => {
    renderVideo(SIGNED);
    await waitFor(() => expect(attachHlsMock).toHaveBeenCalled());
    expect(attachHlsMock.mock.calls[0][1]).toBe(SIGNED);
  });

  it("never binds an .m3u8 to <video src> — no browser can play it natively", async () => {
    const { container } = renderVideo(SIGNED);
    await waitFor(() => expect(attachHlsMock).toHaveBeenCalled());
    expect(container.querySelector("video")?.getAttribute("src")).toBeNull();
  });

  it("shows a tidy source chip instead of the raw url, never leaking the token", async () => {
    renderVideo(SIGNED);
    expect(await screen.findByText("Uploaded", { selector: ".MuiChip-label" })).toBeInTheDocument();
    expect(screen.queryByText(HLS)).not.toBeInTheDocument();
    expect(screen.queryByText(/token=TOK/)).not.toBeInTheDocument();
  });

  it("copies the canonical url (not the signed playback url) via the copy button", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    renderVideo(SIGNED);
    fireEvent.click(await screen.findByRole("button", { name: "Copy link" }));

    expect(writeText).toHaveBeenCalledWith(HLS);
  });

  it("binds a plain direct file natively, without hls.js", async () => {
    const mp4 = "https://cdn.example.com/a.mp4";
    const { container } = renderVideo(mp4, mp4);
    await waitFor(() => expect(container.querySelector("video")).toBeTruthy());
    expect(container.querySelector("video")?.getAttribute("src")).toBe(mp4);
    expect(attachHlsMock).not.toHaveBeenCalled();
  });
});

describe("LessonEditor video duration (D-197)", () => {
  const HLS = "https://vz-x.b-cdn.net/g/playlist.m3u8";

  // Bunny HLS can't be probed by a bare <video>; the editor reads the encoded
  // length from the status route (`durationSec`). Stub it so re-editing an
  // already-uploaded video has a real length to work with.
  function stubStatus(durationSec: number | null) {
    const fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      json: async () =>
        String(url).includes("/status")
          ? { success: true, data: { status: 4, finished: true, failed: false, durationSec } }
          : { success: true, data: null },
    }));
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  afterEach(() => vi.unstubAllGlobals());

  it("shows the real Bunny length in the Length stat for an uploaded video", async () => {
    stubStatus(250); // 4:10
    renderEditor(
      lessonFixture({ type: "VIDEO", videoUrl: HLS, bunnyVideoId: "g", estimatedMinutes: 20 }),
    );
    expect(await screen.findByText("4:10")).toBeInTheDocument();
  });

  it("falls back to the persisted minutes when the Bunny length is unavailable", () => {
    stubStatus(null); // still encoding / not returned
    renderEditor(
      lessonFixture({ type: "VIDEO", videoUrl: HLS, bunnyVideoId: "g", estimatedMinutes: 20 }),
    );
    expect(screen.getByText("20 min")).toBeInTheDocument();
  });

  it("does not mark the lesson dirty when auto-duration is toggled but the value is unchanged", async () => {
    const user = userEvent.setup();
    stubStatus(250); // 4:10 → 4 min, matching the saved estimate
    renderEditor(
      lessonFixture({ type: "VIDEO", videoUrl: HLS, bunnyVideoId: "g", estimatedMinutes: 4 }),
    );
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    await user.click(screen.getByRole("button", { name: /lesson configuration/i }));
    const save = screen.getByRole("button", { name: /save lesson configuration/i });
    expect(save).toBeEnabled();
    await user.click(screen.getByRole("switch", { name: /auto from video length/i }));
    // Save button is never disabled (spec §11.7); clicking when clean closes without PATCH.
    await user.click(save);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(fetchSpy).not.toHaveBeenCalledWith(
      expect.stringContaining("/api/lessons/"),
      expect.objectContaining({ method: "PATCH" }),
    );
  });

  it("recomputes duration from the Bunny length when auto is toggled back on", async () => {
    const user = userEvent.setup();
    stubStatus(250); // 4:10 → 4 min
    // Teacher previously turned auto off and typed 20 manually; turning auto
    // back on must recompute from the video length (the missed behaviour).
    renderEditor(
      lessonFixture({ type: "VIDEO", videoUrl: HLS, bunnyVideoId: "g", estimatedMinutes: 20 }),
    );
    await user.click(screen.getByRole("button", { name: /lesson configuration/i }));
    expect(screen.getByDisplayValue("20")).toBeInTheDocument();
    await user.click(screen.getByRole("switch", { name: /auto from video length/i }));
    expect(await screen.findByDisplayValue("4")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /save lesson configuration/i })).toBeEnabled();
  });

  it("does not nag about unsaved changes when only auto-duration filled the value", async () => {
    const user = userEvent.setup();
    stubStatus(250); // 4:10 → 4 min, and the lesson has never stored a duration
    renderEditor(
      lessonFixture({ type: "VIDEO", videoUrl: HLS, bunnyVideoId: "g", estimatedMinutes: null }),
    );
    await screen.findByText("4:10"); // the Bunny length has landed

    // The computed value is worth saving, so Save is live…
    await user.click(screen.getByRole("button", { name: /lesson configuration/i }));
    expect(screen.getByRole("button", { name: /save lesson configuration/i })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: /^cancel$/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    // …but the teacher changed nothing, so leaving must not be blocked.
    expect(screen.queryByText(/unsaved changes/i)).not.toBeInTheDocument();
  });

  it("still nags when the teacher actually edits the duration", async () => {
    const user = userEvent.setup();
    stubStatus(250);
    renderEditor(
      lessonFixture({ type: "VIDEO", videoUrl: HLS, bunnyVideoId: "g", estimatedMinutes: 4 }),
    );
    await user.click(screen.getByRole("button", { name: /lesson configuration/i }));
    // A stored estimate (estimatedMinutes: 4) starts auto-duration OFF (D-197),
    // so the field is already editable — no switch toggle needed here.
    const minutesField = screen.getByDisplayValue("4");
    await user.clear(minutesField);
    await user.type(minutesField, "12");
    await user.click(screen.getByRole("button", { name: /^cancel$/i }));
    expect(await screen.findByText(/discard changes/i)).toBeInTheDocument();
  });

  it("saves the real Bunny length when a video is reused, not a stale estimate", async () => {
    const fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      json: async () =>
        String(url).includes("/status")
          ? { success: true, data: { status: 4, finished: true, failed: false, durationSec: 1800 } }
          : { success: true, data: {} },
    }));
    vi.stubGlobal("fetch", fetchMock);

    // A brand-new VIDEO lesson (auto-duration ON, nothing saved yet); the reuse
    // picker hands over a video with NO duration — it must come from Bunny.
    renderEditor(lessonFixture({ type: "VIDEO", estimatedMinutes: null }));

    const dialog = mediaDialogProps();
    await act(async () => {
      dialog.onSelect({ url: HLS, bunnyVideoId: "g" });
    });

    const patch = fetchMock.mock.calls.find(
      (c) => (c[1] as RequestInit | undefined)?.method === "PATCH",
    );
    const body = JSON.parse((patch![1] as RequestInit).body as string);
    expect(body.estimatedMinutes).toBe(30); // 1800s, not a hand-typed guess
  });
});

describe("LessonEditor type switch keeps the upload (D-199)", () => {
  const HLS = "https://vz-x.b-cdn.net/g/playlist.m3u8";

  afterEach(() => vi.unstubAllGlobals());

  it("omits the video fields when switching type away from VIDEO", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (url: string) => ({
      ok: true,
      json: async () =>
        String(url).includes("/status")
          ? { success: true, data: { status: 4, finished: true, failed: false, durationSec: 250 } }
          : { success: true, data: {} },
    }));
    vi.stubGlobal("fetch", fetchMock);

    renderEditor(
      lessonFixture({ type: "VIDEO", videoUrl: HLS, bunnyVideoId: "g", estimatedMinutes: 4 }),
    );
    await user.click(screen.getByRole("button", { name: /lesson configuration/i }));

    // Switch the lesson type VIDEO → Reading (the type select is the first one).
    await user.click(screen.getAllByRole("combobox")[0]);
    await user.click(await screen.findByRole("option", { name: "Reading" }));
    await user.click(screen.getByRole("button", { name: /save lesson configuration/i }));

    const patch = fetchMock.mock.calls.find(
      (c) => (c[1] as RequestInit | undefined)?.method === "PATCH",
    );
    expect(patch).toBeTruthy();
    const body = JSON.parse((patch![1] as RequestInit).body as string);
    expect(body.type).toBe("READING");
    // Nulling either of these makes the server delete the Bunny upload.
    expect(body).not.toHaveProperty("bunnyVideoId");
    expect(body).not.toHaveProperty("videoUrl");
  });
});

describe("LessonEditor header (Batch D)", () => {
  it("renders the lesson type chip", () => {
    renderEditor();
    expect(screen.getByText(/Reading · Module 1/)).toBeInTheDocument();
  });

  it("opens the lesson configuration drawer from the Details control", async () => {
    renderEditor();
    const details = screen.getByRole("button", { name: /lesson configuration/i });
    await userEvent.click(details);
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("renders Preview as an external learner link", () => {
    renderEditor();
    const preview = screen.getByRole("link", { name: /preview/i });
    expect(preview.getAttribute("href")).toContain("/courses/lh-course/learn?lesson=l1");
  });

  it("mounts the BlockEditor host for a reading lesson", () => {
    renderEditor();
    expect(screen.getByTestId("block-editor")).toBeInTheDocument();
  });
});

describe("LessonEditor drawer footer (Batch D)", () => {
  it("closes the config dialog without fetching when nothing changed", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    renderEditor();
    await userEvent.click(screen.getByRole("button", { name: /lesson configuration/i }));
    const save = screen.getByRole("button", { name: /save lesson configuration/i });
    await userEvent.click(save);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("opens the delete confirm dialog from the drawer footer", async () => {
    renderEditor();
    await userEvent.click(screen.getByRole("button", { name: /lesson configuration/i }));
    await userEvent.click(screen.getByRole("button", { name: /delete lesson/i }));
    expect(screen.getByText("Confirm deletion")).toBeInTheDocument();
  });
});

describe("LessonEditor content editor by type", () => {
  it("mounts the quiz editor for a QUIZ lesson", () => {
    renderEditor(lessonFixture({ type: "QUIZ" }));
    expect(screen.getByTestId("quiz-editor")).toBeInTheDocument();
    expect(screen.getByText("Quiz questions")).toBeInTheDocument();
  });

  it("mounts the video preview + in-video quiz editor for a VIDEO lesson", () => {
    renderEditor(lessonFixture({ type: "VIDEO" }));
    expect(screen.getByRole("button", { name: /choose video/i })).toBeInTheDocument();
    expect(screen.getByTestId("quiz-editor")).toBeInTheDocument();
  });

  it("mounts the block editor for a DISCUSSION lesson", () => {
    renderEditor(lessonFixture({ type: "DISCUSSION" }));
    expect(screen.getByText("Discussion content")).toBeInTheDocument();
    expect(screen.getByTestId("block-editor")).toBeInTheDocument();
  });

  it("mounts the block editor + assignment config panel for an ASSIGNMENT lesson", () => {
    renderEditor(lessonFixture({ type: "ASSIGNMENT" }));
    expect(screen.getByTestId("block-editor")).toBeInTheDocument();
    expect(screen.getByTestId("assignment-config")).toBeInTheDocument();
  });
});

describe("LessonEditor max-attempts dropdown (D-226)", () => {
  async function openQuizDrawer() {
    renderEditor(lessonFixture({ type: "QUIZ" }));
    await userEvent.click(screen.getByRole("button", { name: /lesson configuration/i }));
  }

  // The teacher-set attempt cap lives in the completion section for QUIZ lessons,
  // defaulting to Unlimited — it is NOT a paid gate (retries replaced quiz_retries).
  it("defaults the max-attempts control to Unlimited", async () => {
    await openQuizDrawer();
    expect(screen.getByText("Max attempts")).toBeInTheDocument();
    const combo = screen
      .getAllByRole("combobox")
      .find((c) => /Unlimited/.test(c.textContent ?? ""));
    expect(combo).toBeTruthy();
  });

  it("reveals a custom count field when 'Other…' is chosen", async () => {
    await openQuizDrawer();
    const combo = screen
      .getAllByRole("combobox")
      .find((c) => /Unlimited/.test(c.textContent ?? ""))!;
    await userEvent.click(combo);
    await userEvent.click(screen.getByRole("option", { name: /other/i }));
    // Switching to a custom count reveals its number field.
    expect(screen.getByText("Custom count")).toBeInTheDocument();
  });

  it("does not show the max-attempts control for a non-quiz lesson", async () => {
    renderEditor(lessonFixture({ type: "READING" }));
    await userEvent.click(screen.getByRole("button", { name: /lesson configuration/i }));
    expect(screen.queryByText("Max attempts")).not.toBeInTheDocument();
  });
});

describe("LessonEditor metadata save flow", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ success: true, data: null }),
      })),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("enables Save once the title changes and PATCHes the lesson", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: null }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    renderEditor();
    await user.click(screen.getByRole("button", { name: /lesson configuration/i }));
    const titleInput = screen.getByDisplayValue("Reading lesson");
    await user.clear(titleInput);
    await user.type(titleInput, "New title");
    const save = screen.getByRole("button", { name: /save lesson configuration/i });
    expect(save).toBeEnabled();
    await user.click(save);
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/lessons/l1", expect.any(Object)),
    );
    const [, init] = fetchMock.mock.calls[0];
    expect(init.method).toBe("PATCH");
    const body = JSON.parse(init.body as string);
    expect(body.title).toBe("New title");
  });

  // D-347/D5: Save and the delete confirm only greyed out. The delete confirm
  // additionally closed BEFORE the request, so its button unmounted instantly —
  // it now stays open until the DELETE settles.
  it("spins Save while the PATCH is in flight, and not the drawer's Close", async () => {
    const user = userEvent.setup();
    let release!: () => void;
    let hold = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        if (hold)
          return new Promise((resolve) => {
            release = () =>
              resolve({ ok: true, json: async () => ({ success: true, data: null }) });
          });
        return { ok: true, json: async () => ({ success: true, data: null }) };
      }),
    );
    renderEditor();
    await user.click(screen.getByRole("button", { name: /lesson configuration/i }));
    const titleInput = screen.getByDisplayValue("Reading lesson");
    await user.clear(titleInput);
    await user.type(titleInput, "New title");
    hold = true;
    const save = screen.getByRole("button", { name: /save lesson configuration/i });
    await user.click(save);

    await waitFor(() => expect(save.querySelector(".MuiCircularProgress-root")).not.toBeNull());
    expect(
      screen.getByRole("button", { name: "Cancel" }).querySelector(".MuiCircularProgress-root"),
    ).toBeNull();
    release();
  });

  it("keeps the delete confirm open with a spinner until the DELETE settles", async () => {
    const user = userEvent.setup();
    let release!: () => void;
    let hold = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        if (hold)
          return new Promise((resolve) => {
            release = () =>
              resolve({ ok: true, json: async () => ({ success: true, data: null }) });
          });
        return { ok: true, json: async () => ({ success: true, data: null }) };
      }),
    );
    renderEditor();
    await user.click(screen.getByRole("button", { name: /lesson configuration/i }));
    await user.click(screen.getByRole("button", { name: /delete lesson/i }));
    hold = true;
    const confirm = screen.getByRole("button", { name: "Delete" });
    await user.click(confirm);

    await waitFor(() => expect(confirm.querySelector(".MuiCircularProgress-root")).not.toBeNull());
    expect(confirm).toBeInTheDocument(); // not closed out from under the spinner
    release();
  });

  it("deletes the lesson and navigates back to the course on confirm", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: null }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    renderEditor();
    await user.click(screen.getByRole("button", { name: /lesson configuration/i }));
    await user.click(screen.getByRole("button", { name: /delete lesson/i }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/lessons/l1", { method: "DELETE" }),
    );
  });
});

describe("LessonEditor autosave preference", () => {
  // AUTOSAVE_DEFAULT_ENABLED is false (src/lib/autosave-pref.ts) — a fresh
  // editor with no saved localStorage preference starts with autosave OFF.
  // The preference is persisted to real localStorage (writeAutosavePref),
  // which jsdom doesn't reset between tests on its own — clear it so each
  // test starts from the same default-off state.
  beforeEach(() => {
    localStorage.clear();
  });

  it("shows the autosave interval control once autosave is switched on", async () => {
    const user = userEvent.setup();
    renderEditor();
    await user.click(screen.getByRole("button", { name: /lesson configuration/i }));
    const toggle = screen.getByRole("switch", { name: /autosave changes/i });
    expect(toggle).not.toBeChecked();
    expect(screen.queryByText("Save every")).not.toBeInTheDocument();
    await user.click(toggle);
    expect(toggle).toBeChecked();
    expect(screen.getByText("Save every")).toBeInTheDocument();
  });

  it("hides the interval control once autosave is toggled back off", async () => {
    const user = userEvent.setup();
    renderEditor();
    await user.click(screen.getByRole("button", { name: /lesson configuration/i }));
    const toggle = screen.getByRole("switch", { name: /autosave changes/i });
    await user.click(toggle);
    expect(toggle).toBeChecked();
    expect(screen.getByText("Save every")).toBeInTheDocument();
    await user.click(toggle);
    expect(toggle).not.toBeChecked();
    expect(screen.queryByText("Save every")).not.toBeInTheDocument();
  });
});

describe("LessonEditor passing score ownership (D-199)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("does not claim the passing score in the lesson-details Save", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => ({ success: true, data: {} }) })),
    );
    renderEditor(lessonFixture({ type: "QUIZ" }));
    await user.click(screen.getByRole("button", { name: /lesson configuration/i }));
    const save = screen.getByRole("button", { name: /save lesson configuration/i });
    expect(save).toBeEnabled();

    // The score field mirrors the quiz's value, but editing it is the quiz
    // editor's business (its own Save persists it and rebases its baseline) —
    // the drawer must not claim a value its PATCH doesn't even carry.
    const scoreField = screen.getByDisplayValue("70");
    await user.clear(scoreField);
    await user.type(scoreField, "80");

    expect(screen.getAllByText("Saved with the quiz below.").length).toBeGreaterThan(0);
    await user.click(save);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});

describe("LessonEditor numeric validation (D-199)", () => {
  it("blocks Save and marks the field when the duration isn't a positive integer", async () => {
    const user = userEvent.setup();
    renderEditor(lessonFixture({ type: "READING", estimatedMinutes: 10 }));
    await user.click(screen.getByRole("button", { name: /lesson configuration/i }));

    const minutesField = screen.getByDisplayValue("10");
    await user.clear(minutesField);
    await user.type(minutesField, "0");

    expect(screen.getByText("Enter a whole number greater than 0.")).toBeInTheDocument();
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    await user.click(screen.getByRole("button", { name: /save lesson configuration/i }));
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("displays question count in the QUIZ status bar", () => {
    renderEditor(lessonFixture({ type: "QUIZ", optional: true }));
    expect(screen.getByText(/0 questions/i)).toBeInTheDocument();
  });
});

/**
 * Đ-7 — 12 `FieldLabel` trong file này, tất cả đứng trên một ô nhập (không có
 * nhóm nào). Bốn ô là `select` (loại bài / sub-module / số lần làm / cách hoàn
 * thành) và chỉ nối được bằng `slotProps.select.labelId`. Nhãn ngưỡng hoàn thành
 * là nhãn ĐỘNG (percent vs seconds tuỳ `rule`).
 *
 * Nhánh phải phủ: `type === "QUIZ"` mở khối exam + passing score + max attempts;
 * nhánh không-QUIZ mở khối completion rule + threshold. Hai nhánh dựng HAI tập
 * ô khác nhau, nên test một nhánh không chứng minh nhánh kia.
 */
describe("LessonEditor — tên khả truy cập của các ô trong drawer (Đ-7)", () => {
  const openDrawer = async (lesson: LessonProp = lessonFixture()) => {
    const user = userEvent.setup();
    renderEditor(lesson);
    await user.click(screen.getByRole("button", { name: /lesson configuration/i }));
    return user;
  };

  it("ô cơ bản: tiêu đề (chữ) và loại bài (select)", async () => {
    await openDrawer();
    expect(screen.getByLabelText(/^Title/)).toBeInstanceOf(HTMLInputElement);
    expect(screen.getByRole("combobox", { name: "Lesson type" })).toBeInTheDocument();
  });

  it("ô thời lượng có nhãn (không hiện với DISCUSSION)", async () => {
    await openDrawer();
    expect(screen.getByLabelText("Duration (minutes)")).toBeInstanceOf(HTMLInputElement);
  });

  it("DISCUSSION không dựng ô thời lượng, nên không có nhãn mồ côi", async () => {
    await openDrawer(lessonFixture({ type: "DISCUSSION" }));
    expect(screen.queryByLabelText("Duration (minutes)")).not.toBeInTheDocument();
  });

  it("nhánh QUIZ: giới hạn thời gian, số câu rút, điểm đạt và số lần làm đều có nhãn", async () => {
    await openDrawer(lessonFixture({ type: "QUIZ" }));
    expect(screen.getByLabelText("Time limit")).toBeInstanceOf(HTMLInputElement);
    expect(screen.getByLabelText("Questions drawn per attempt")).toBeInstanceOf(HTMLInputElement);
    expect(screen.getByLabelText(/^Passing score/)).toBeInstanceOf(HTMLInputElement);
    expect(screen.getByRole("combobox", { name: "Max attempts" })).toBeInTheDocument();
  });

  it("nhánh KHÔNG-QUIZ: cách hoàn thành là select có tên, ngưỡng nhãn ĐỘNG = percent", async () => {
    // `WATCH_END` là rule thật (validation.ts:299 COMPLETION_RULES);
    // thresholdUnit("WATCH_END") === "percent" (lesson-completion.ts:57).
    await openDrawer(lessonFixture({ type: "VIDEO", completionRule: "WATCH_END" }));
    expect(screen.getByRole("combobox", { name: "How it's completed" })).toBeInTheDocument();
    expect(screen.getByLabelText("Percent to watch (%)")).toBeInstanceOf(HTMLInputElement);
    expect(screen.queryByLabelText("Minimum seconds")).not.toBeInTheDocument();
  });

  it("ngưỡng nhãn ĐỘNG = seconds với MIN_TIME — chốt là nhãn thật sự đổi theo rule", async () => {
    await openDrawer(lessonFixture({ type: "READING", completionRule: "MIN_TIME" }));
    expect(screen.getByLabelText("Minimum seconds")).toBeInstanceOf(HTMLInputElement);
    expect(screen.queryByLabelText("Percent to watch (%)")).not.toBeInTheDocument();
  });

  it("rule không có ngưỡng (MANUAL) thì không dựng ô ngưỡng nào", async () => {
    await openDrawer(lessonFixture({ type: "READING", completionRule: "MANUAL" }));
    expect(screen.queryByLabelText("Minimum seconds")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Percent to watch (%)")).not.toBeInTheDocument();
  });

  it("tooltip gợi ý KHÔNG chiếm tên của ô — đúng một element trả lời tên loại bài", async () => {
    await openDrawer();
    expect(
      screen.getByRole("button", { name: "More information about Lesson type" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("combobox", { name: "Lesson type" })).toHaveLength(1);
  });
});

// ── Khoá truy cập của bài (D-410) ───────────────────────────────────────────
describe("LessonEditor — khoá truy cập của bài (D-410)", () => {
  const PATCH_URL = "/api/lessons/l1";
  const stubFetch = () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: {} }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  };
  const patches = (fetchMock: ReturnType<typeof stubFetch>) =>
    fetchMock.mock.calls
      .filter(
        (c) =>
          (c as unknown as [string, RequestInit])[0] === PATCH_URL &&
          (c as unknown as [string, RequestInit])[1].method === "PATCH",
      )
      .map((c) => JSON.parse((c as unknown as [string, RequestInit])[1].body as string));
  const openDrawer = async (user: ReturnType<typeof userEvent.setup>) =>
    user.click(screen.getByRole("button", { name: /lesson configuration/i }));
  const save = () => screen.getByRole("button", { name: /save lesson configuration/i });

  beforeEach(() => {
    ownerGate.allowed = true;
  });
  afterEach(() => {
    ownerGate.allowed = false;
    stubReadingWords = 0;
    vi.unstubAllGlobals();
  });

  it("gõ mật khẩu rồi Lưu ⇒ body PATCH có password", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch();
    renderEditor();
    await openDrawer(user);
    await user.type(screen.getByLabelText(/^Password/), "mat-khau");
    expect(save()).toBeEnabled();
    await user.click(save());
    await waitFor(() => expect(patches(fetchMock)).toHaveLength(1));
    expect(patches(fetchMock)[0].password).toBe("mat-khau");
  });

  it("chỉ đổi tiêu đề ⇒ body KHÔNG có password (giữ nguyên hash của học sinh đang dùng)", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch();
    renderEditor(lessonFixture({ hasPassword: true }));
    await openDrawer(user);
    const title = screen.getByDisplayValue("Reading lesson");
    await user.clear(title);
    await user.type(title, "Tiêu đề mới");
    await user.click(save());
    await waitFor(() => expect(patches(fetchMock)).toHaveLength(1));
    expect(patches(fetchMock)[0]).not.toHaveProperty("password");
  });

  it("bật Gỡ mật khẩu ⇒ body có password:null", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch();
    renderEditor(lessonFixture({ hasPassword: true }));
    await openDrawer(user);
    await user.click(screen.getByRole("switch", { name: "Remove password" }));
    await user.click(save());
    await waitFor(() => expect(patches(fetchMock)).toHaveLength(1));
    expect(patches(fetchMock)[0].password).toBeNull();
  });

  it("lịch hiện có được gửi lại nguyên văn khi chỉ đổi tên (server so với hàng hiện tại để không gác oan)", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch();
    renderEditor(lessonFixture({ availableFrom: "2026-10-10T00:00:00.000Z" }));
    await openDrawer(user);
    const title = screen.getByDisplayValue("Reading lesson");
    await user.clear(title);
    await user.type(title, "Khác");
    await user.click(save());
    await waitFor(() => expect(patches(fetchMock)).toHaveLength(1));
    expect(patches(fetchMock)[0].availableFrom).toBe("2026-10-10T00:00:00.000Z");
    expect(patches(fetchMock)[0].availableUntil).toBeNull();
  });

  it("ĐỔI VIDEO (PATCH media) không bao giờ mang theo password đang gõ dở", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch();
    renderEditor(lessonFixture({ type: "VIDEO", estimatedMinutes: null }));
    await openDrawer(user);
    await user.type(screen.getByLabelText(/^Password/), "dang-go-do");
    await act(async () => {
      mediaDialogProps().onSelect({ url: "https://youtu.be/abc", bunnyVideoId: null });
    });
    await waitFor(() => expect(patches(fetchMock).length).toBeGreaterThan(0));
    for (const body of patches(fetchMock)) expect(body).not.toHaveProperty("password");
  });

  it("cửa sổ lịch đảo ngược ⇒ báo lỗi ở ô, KHÔNG gọi server, nút Lưu vẫn bấm được", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch();
    renderEditor(
      lessonFixture({
        availableFrom: "2026-10-10T00:00:00.000Z",
        availableUntil: "2026-10-01T00:00:00.000Z",
      }),
    );
    await openDrawer(user);
    const title = screen.getByDisplayValue("Reading lesson");
    await user.clear(title);
    await user.type(title, "Khác");
    expect(save()).toBeEnabled();
    await user.click(save());
    expect(await screen.findByText(/must be on or before/i)).toBeInTheDocument();
    expect(patches(fetchMock)).toHaveLength(0);
    // Ô sai nằm trong drawer cuộn được: phải được focus chứ không chỉ đổi màu.
    expect(screen.getByRole("button", { name: /Available until/i })).toHaveFocus();
  });

  it("D-219: chủ khoá KHÔNG có gói ⇒ ô mật khẩu tắt dù actor có (co-teacher)", async () => {
    ownerGate.allowed = false;
    const user = userEvent.setup();
    renderEditor();
    await openDrawer(user);
    expect(screen.getByLabelText(/^Password/)).toBeDisabled();
  });

  it("M1: Preview as student link opens in a new tab", () => {
    renderEditor();
    const previewLink = screen.getByRole("link", { name: /preview/i });
    expect(previewLink).toHaveAttribute("target", "_blank");
    expect(previewLink).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("M3a: quiz contentDirty does not light up top-of-lesson unsaved status, but still triggers beforeunload", async () => {
    const user = userEvent.setup();
    renderEditor(lessonFixture({ type: "QUIZ" }));
    await user.click(screen.getByRole("button", { name: "Simulate quiz edit" }));

    expect(screen.queryByText(/unsaved changes/i)).not.toBeInTheDocument();
    const evt = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(evt);
    expect(evt.defaultPrevented).toBe(true);
  });

  it("M3b: auto-duration on READING lesson with estimatedMinutes=null does not mark top or dialog dirty", async () => {
    stubReadingWords = 250;
    const user = userEvent.setup();
    renderEditor(
      lessonFixture({
        type: "READING",
        estimatedMinutes: null,
        content: {
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: "word ".repeat(250) }] }],
        },
      }),
    );

    expect(screen.queryByText(/unsaved changes/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /lesson configuration/i }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("spinbutton")).toHaveValue(1);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByText(/discard changes/i)).not.toBeInTheDocument();
  });

  it("longWarning: shows in lesson-statusbar at >=30 min and hides below 30 min", () => {
    stubReadingWords = 5800; // 29 min
    const { unmount } = renderEditor();
    const bar29 = screen.getByTestId("lesson-statusbar");
    expect(within(bar29).queryByText(/consider splitting/i)).not.toBeInTheDocument();
    unmount();

    stubReadingWords = 6000; // 30 min
    renderEditor();
    const bar30 = screen.getByTestId("lesson-statusbar");
    expect(within(bar30).getByText(/consider splitting/i)).toBeInTheDocument();
  });

  it("aria-orientation on LessonConfigDialog tablist matches >=sm (vertical) vs <sm (horizontal)", async () => {
    const user = userEvent.setup();
    const origMatchMedia = window.matchMedia;
    const mockMatchMedia = (matches: boolean) =>
      vi.fn().mockImplementation((query: string) => ({
        matches,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));

    try {
      window.matchMedia = mockMatchMedia(true);
      const { unmount } = renderEditor();
      await openDrawer(user);
      expect(within(screen.getByRole("dialog")).getByRole("tablist")).toHaveAttribute(
        "aria-orientation",
        "vertical",
      );
      unmount();

      window.matchMedia = mockMatchMedia(false);
      renderEditor();
      await openDrawer(user);
      expect(within(screen.getByRole("dialog")).getByRole("tablist")).toHaveAttribute(
        "aria-orientation",
        "horizontal",
      );
    } finally {
      window.matchMedia = origMatchMedia;
    }
  });

  it("M4: server 400 when saving config shows error inside dialog and keeps dialog open", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 400,
        json: async () => ({ success: false, error: "Invalid lesson title" }),
      })),
    );
    renderEditor();
    await openDrawer(user);
    const title = screen.getByDisplayValue("Reading lesson");
    await user.clear(title);
    await user.type(title, "Updated");
    await user.click(save());

    const dialog = screen.getByRole("dialog");
    expect(await within(dialog).findByText(/Invalid lesson title/i)).toBeInTheDocument();
    expect(dialog).toBeInTheDocument();
  });

  it("M4a: server 400 with fields.title marks title input aria-invalid and shows helper text", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 400,
        json: async () => ({
          success: false,
          error: "errors.validation",
          fields: { title: "errors.field.titleRequired" },
        }),
      })),
    );
    renderEditor();
    await openDrawer(user);
    const titleInput = screen.getByDisplayValue("Reading lesson");
    await user.clear(titleInput);
    await user.type(titleInput, "Updated");
    await user.click(save());

    const dialog = screen.getByRole("dialog");
    await waitFor(() => {
      expect(within(dialog).getByDisplayValue("Updated")).toHaveAttribute("aria-invalid", "true");
    });
    expect(within(dialog).getByText(/Invalid data/i)).toBeInTheDocument();
  });

  it("M4b: server 400 with non-title field error surfaces banner inside dialog", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 400,
        json: async () => ({
          success: false,
          error: "errors.validation",
          fields: { estimatedMinutes: "Must be positive" },
        }),
      })),
    );
    renderEditor();
    await openDrawer(user);
    const titleInput = screen.getByDisplayValue("Reading lesson");
    await user.clear(titleInput);
    await user.type(titleInput, "Updated");
    await user.click(save());

    const dialog = screen.getByRole("dialog");
    await waitFor(() => {
      expect(within(dialog).getByRole("alert")).toHaveTextContent(/Invalid data/i);
    });
  });

  it("M4d: saving twice with the same error string re-scrolls the error banner", async () => {
    const user = userEvent.setup();
    const scrollSpy = vi.fn();
    const origScrollIntoView = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollSpy;
    try {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => ({
          ok: false,
          status: 400,
          json: async () => ({ success: false, error: "Same error" }),
        })),
      );
      renderEditor();
      await openDrawer(user);
      const titleInput = screen.getByDisplayValue("Reading lesson");
      await user.clear(titleInput);
      await user.type(titleInput, "Updated");

      await user.click(save());
      const dialog = screen.getByRole("dialog");
      await waitFor(() => {
        expect(within(dialog).getByRole("alert")).toBeInTheDocument();
      });
      expect(scrollSpy).toHaveBeenCalledTimes(1);

      await user.click(save());
      await waitFor(() => {
        expect(scrollSpy).toHaveBeenCalledTimes(2);
      });
    } finally {
      Element.prototype.scrollIntoView = origScrollIntoView;
    }
  });

  it("M4c: discardDialogChanges clears error so no error banner remains", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 400,
        json: async () => ({ success: false, error: "Save failed" }),
      })),
    );
    renderEditor();
    await openDrawer(user);
    const titleInput = screen.getByDisplayValue("Reading lesson");
    await user.clear(titleInput);
    await user.type(titleInput, "Updated");
    await user.click(save());

    const dialog = screen.getByRole("dialog");
    expect(await within(dialog).findByText(/Save failed/i)).toBeInTheDocument();

    // Try to close -> triggers unsaved changes strip -> click "Discard changes"
    await user.keyboard("{Escape}");
    await user.click(within(dialog).getByRole("button", { name: /discard changes/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByText(/Save failed/i)).not.toBeInTheDocument();
  });

  it("m1: outline toggle has aria-pressed when author prop is provided", () => {
    renderWithProviders(
      <SnackbarProvider>
        <LessonEditor
          lesson={lessonFixture()}
          sections={[]}
          author={{
            courseId: "c1",
            courseSlug: "course-1",
            courseTitle: "Course 1",
            outline: [],
            readiness: null,
          }}
        />
      </SnackbarProvider>,
    );
    // Hiển thị trên mobile được đo ở e2e/layout/responsive-entry-points.spec.ts (jsdom 31 khoá 1024×768).
    const toggleBtn = screen
      .getAllByRole("button", { hidden: true })
      .find(
        (b) =>
          b.hasAttribute("aria-pressed") && /outline/i.test(b.getAttribute("aria-label") ?? ""),
      );
    expect(toggleBtn).toHaveAttribute("aria-pressed", "true");
  });

  it("M2: initial render keeps outline open even when localStorage has lh:lesson-outline-open=false, then applies localStorage after mount", async () => {
    const { renderToString } = await import("react-dom/server");
    const { LocaleProvider } = await import("@/contexts/LocaleContext");
    const { BrandProvider } = await import("@/brands/BrandContext");
    const { DEFAULT_BRAND_ID } = await import("@/brands/registry");
    localStorage.setItem("lh:lesson-outline-open", "false");
    const authorProp = {
      courseId: "c1",
      courseSlug: "course-1",
      courseTitle: "Course 1",
      outline: [],
      readiness: null,
    };
    const html = renderToString(
      <BrandProvider brandId={DEFAULT_BRAND_ID}>
        <LocaleProvider>
          <SnackbarProvider>
            <LessonEditor lesson={lessonFixture()} sections={[]} author={authorProp} />
          </SnackbarProvider>
        </LocaleProvider>
      </BrandProvider>,
    );
    const ssrRoot = document.createElement("div");
    ssrRoot.innerHTML = html;
    expect(within(ssrRoot).getAllByRole("button", { name: /outline|mục lục/i })[0]).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    renderWithProviders(
      <SnackbarProvider>
        <LessonEditor lesson={lessonFixture()} sections={[]} author={authorProp} />
      </SnackbarProvider>,
    );
    // Hiển thị trên mobile được đo ở e2e/layout/responsive-entry-points.spec.ts (jsdom 31 khoá 1024×768).
    const toggleBtn = screen
      .getAllByRole("button", { hidden: true })
      .find(
        (b) =>
          b.hasAttribute("aria-pressed") && /outline/i.test(b.getAttribute("aria-label") ?? ""),
      );
    expect(toggleBtn).toHaveAttribute("aria-pressed", "false");
  });
});
