import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEffect, type ComponentProps, type ReactNode } from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import { ShellLeaveGuardProvider } from "@/components/AppShell/leave-guard";
import LessonEditor from "./LessonEditor";

const routerPush = vi.hoisted(() => vi.fn());
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: routerPush, replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade: vi.fn() }),
  useFeature: () => ({ allowed: true, requiredPlan: null }),
}));

vi.mock("@/contexts/OwnerEntitlementContext", () => ({
  useOwnerFeature: () => true,
  useOwnerLimit: () => 0,
}));

vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {}, version: "test" }));

vi.mock("@/components/BlockEditor/BlockEditor", () => ({
  default: ({ onDirtyChange }: { onDirtyChange?: (dirty: boolean) => void }) => (
    <div data-testid="block-editor">
      <button type="button" onClick={() => onDirtyChange?.(true)}>
        Mark block dirty
      </button>
    </div>
  ),
}));

const quizEditorProps = vi.hoisted(() => ({
  latest: null as Record<string, unknown> | null,
}));

vi.mock("./QuizEditor", () => {
  function QuizEditorStub(props: {
    onStats?: (s: {
      questions: number;
      passingScore: number;
      byType: Record<string, number>;
    }) => void;
    [key: string]: unknown;
  }) {
    const { onStats } = props;
    quizEditorProps.latest = props;
    useEffect(() => {
      onStats?.({ questions: 0, passingScore: 70, byType: {} });
    }, [onStats]);
    return <div data-testid="quiz-editor" />;
  }
  return { default: QuizEditorStub };
});

vi.mock("./AssignmentConfigPanel", () => ({
  default: () => <div data-testid="assignment-config" />,
}));

vi.mock("./AttachmentManager", () => ({
  default: () => <div data-testid="attachment-manager" />,
}));

const mediaDialogProps = vi.hoisted(() => ({
  current: null as { onSelect: (r: unknown) => void } | null,
}));

vi.mock("@/components/Media/MediaSourceDialog", () => ({
  default: (props: { onSelect: (r: unknown) => void }) => {
    mediaDialogProps.current = props;
    return <div data-testid="media-source-dialog" />;
  },
}));

vi.mock("@/utils/attach-hls", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utils/attach-hls")>()),
  attachHls: vi.fn(async () => null),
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
    audioTranscript: null,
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

const withProviders = (node: ReactNode) => (
  <SnackbarProvider>
    <ShellLeaveGuardProvider>{node}</ShellLeaveGuardProvider>
  </SnackbarProvider>
);

function renderEditor(lesson: LessonProp = lessonFixture()) {
  return renderWithProviders(withProviders(<LessonEditor lesson={lesson} sections={[]} />), {
    locale: "en",
  });
}

// Helpers grouped at top so Task 6 only updates these if chrome changes.
async function openConfig(user: ReturnType<typeof userEvent.setup>) {
  const buttons = screen.getAllByRole("button", {
    name: /lesson configuration|settings|configure/i,
  });
  await user.click(buttons[0]);
  await screen.findByRole("dialog");
  await waitFor(() => expect(screen.getByLabelText(/title/i)).toHaveFocus());
}

async function saveContent(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: /save lesson configuration|^save$/i }));
}

function saveStatusText() {
  return screen.getByRole("button", { name: /lesson configuration/i }).textContent ?? "";
}

const originalFetch = global.fetch;

describe("LessonEditor pin tests", () => {
  beforeEach(() => {
    routerPush.mockReset();
    quizEditorProps.latest = null;
    mediaDialogProps.current = null;
    localStorage.clear();
    global.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: {} }),
    })) as unknown as typeof fetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("saveMeta sends PATCH with core + lock fields and omits quiz settings", async () => {
    const user = userEvent.setup();
    renderEditor(lessonFixture({ id: "l-meta", type: "READING" }));

    await openConfig(user);
    const titleInput = screen.getByLabelText(/^Title/);
    await user.clear(titleInput);
    await user.type(titleInput, "Updated Reading");

    await saveContent(user);

    await waitFor(() => {
      const patchCall = (global.fetch as ReturnType<typeof vi.fn>).mock.calls.find(
        ([url, init]) =>
          url === "/api/lessons/l-meta" && (init as RequestInit | undefined)?.method === "PATCH",
      );
      expect(patchCall).toBeDefined();
      const body = JSON.parse((patchCall![1] as RequestInit).body as string);
      expect(body).toMatchObject({
        title: "Updated Reading",
        type: "READING",
        optional: false,
        estimatedMinutes: null,
        sectionId: null,
        completionRule: "MANUAL",
        completionThreshold: null,
        completionEnforced: false,
      });
      expect(body).not.toHaveProperty("timeLimitMin");
      expect(body).not.toHaveProperty("poolSize");
      expect(body).not.toHaveProperty("shuffleQuestions");
      expect(body).not.toHaveProperty("passingScore");
      expect(body).not.toHaveProperty("maxAttempts");
    });
  });

  it("AUDIO lesson: editing transcript marks dirty and saveMeta includes audioTranscript", async () => {
    const user = userEvent.setup();
    renderEditor(lessonFixture({ id: "l-audio", type: "AUDIO", audioUrl: "https://a.mp3" }));

    const transcriptInput = screen.getByLabelText(/transcript/i);
    await user.type(transcriptInput, "Hello transcript");

    await openConfig(user);
    expect(saveStatusText()).toMatch(/lesson configuration/i);
    expect(screen.getByRole("button", { name: /save lesson configuration/i })).not.toBeDisabled();
    await saveContent(user);

    await waitFor(() => {
      const patchCall = (global.fetch as ReturnType<typeof vi.fn>).mock.calls.find(
        ([url, init]) =>
          url === "/api/lessons/l-audio" && (init as RequestInit | undefined)?.method === "PATCH",
      );
      expect(patchCall).toBeDefined();
      const body = JSON.parse((patchCall![1] as RequestInit).body as string);
      expect(body.audioTranscript).toBe("Hello transcript");
    });
  });

  it("VIDEO lesson: changing videoUrl via MediaSourceDialog PATCHes immediately without lock fields", async () => {
    renderEditor(lessonFixture({ id: "l-video", type: "VIDEO" }));
    expect(mediaDialogProps.current).not.toBeNull();

    await mediaDialogProps.current!.onSelect({
      url: "https://cdn.example.com/video.mp4",
      bunnyVideoId: "bunny-123",
    });

    await waitFor(() => {
      const patchCall = (global.fetch as ReturnType<typeof vi.fn>).mock.calls.find(
        ([url, init]) =>
          url === "/api/lessons/l-video" && (init as RequestInit | undefined)?.method === "PATCH",
      );
      expect(patchCall).toBeDefined();
      const body = JSON.parse((patchCall![1] as RequestInit).body as string);
      expect(body.videoUrl).toBe("https://cdn.example.com/video.mp4");
      expect(body.bunnyVideoId).toBe("bunny-123");
      expect(body).not.toHaveProperty("availableFrom");
      expect(body).not.toHaveProperty("availableUntil");
      expect(body).not.toHaveProperty("password");
    });
  });

  it("toggling autosave updates localStorage immediately", async () => {
    const user = userEvent.setup();
    renderEditor(lessonFixture({ id: "l-auto", type: "READING" }));

    await openConfig(user);
    const autosaveSwitch = screen.getByRole("switch", { name: /autosave changes/i });
    const before = JSON.stringify(localStorage);
    await user.click(autosaveSwitch);
    const after = JSON.stringify(localStorage);
    expect(after).not.toBe(before);
  });

  it("dirty + clicking GuardedLink opens leave-guard dialog and Leave navigates", async () => {
    const user = userEvent.setup();
    const { GuardedLink } = await import("@/components/AppShell/leave-guard");
    renderWithProviders(
      withProviders(
        <>
          <GuardedLink href="/teach/courses/c-99">Back to course</GuardedLink>
          <LessonEditor
            lesson={lessonFixture({ id: "l-guard", type: "READING", courseId: "c-99" })}
            sections={[]}
          />
        </>,
      ),
      { locale: "en" },
    );

    await user.click(screen.getByRole("button", { name: "Mark block dirty" }));

    await user.click(screen.getByRole("link", { name: /back to course/i }));

    await waitFor(() => expect(screen.getByRole("dialog")).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: /leave/i }));
    expect(routerPush).toHaveBeenCalledWith("/teach/courses/c-99");
  });

  it("deleting lesson opens confirm dialog, sends DELETE, and navigates to course", async () => {
    const user = userEvent.setup();
    renderEditor(lessonFixture({ id: "l-del", courseId: "c-del" }));

    await openConfig(user);
    await user.click(screen.getByRole("button", { name: /delete lesson/i }));

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /^delete$/i })).toBeInTheDocument(),
    );
    await user.click(screen.getByRole("button", { name: /^delete$/i }));

    await waitFor(() => {
      const delCall = (global.fetch as ReturnType<typeof vi.fn>).mock.calls.find(
        ([url, init]) =>
          url === "/api/lessons/l-del" && (init as RequestInit | undefined)?.method === "DELETE",
      );
      expect(delCall).toBeDefined();
      expect(routerPush).toHaveBeenCalledWith("/teach/courses/c-del");
    });
  });

  it("QUIZ lesson: timeLimitMin / passingScore / maxAttempts edited in config reach QuizEditor props", async () => {
    const user = userEvent.setup();
    renderEditor(lessonFixture({ id: "l-quiz", type: "QUIZ" }));

    await openConfig(user);

    const timeInput = screen.getByLabelText("Time limit");
    await user.clear(timeInput);
    await user.type(timeInput, "45");

    const passingInput = screen.getByLabelText(/^Passing score/);
    await user.clear(passingInput);
    await user.type(passingInput, "85");

    const attemptsSelect = screen.getByRole("combobox", { name: /max attempts/i });
    await user.click(attemptsSelect);
    await user.click(screen.getByRole("option", { name: /^3/ }));

    const retakeToggle = screen.getByRole("switch", { name: /ask students before retaking/i });
    await user.click(retakeToggle);

    await waitFor(() => {
      expect(Number(quizEditorProps.latest?.timeLimitMin)).toBe(45);
      expect(Number(quizEditorProps.latest?.passingScore)).toBe(85);
      expect(Number(quizEditorProps.latest?.maxAttempts)).toBe(3);
      expect(quizEditorProps.latest?.askRetakeReflection).toBe(true);
    });
  });
});
