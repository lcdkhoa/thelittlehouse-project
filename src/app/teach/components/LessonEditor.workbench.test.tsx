import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ComponentProps, ReactNode } from "react";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import { ShellLeaveGuardProvider } from "@/components/AppShell/leave-guard";
import LessonEditor from "./LessonEditor";
import type { BlockSaveState } from "@/components/BlockEditor/BlockEditor";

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

const blockEditorMock = vi.hoisted(() => ({
  onSaveStateChange: null as ((s: BlockSaveState) => void) | null,
  saveRef: null as { current: (() => Promise<boolean>) | null } | null,
}));

vi.mock("@/components/BlockEditor/BlockEditor", () => ({
  default: ({
    onSaveStateChange,
    saveRef,
  }: {
    onSaveStateChange?: (s: BlockSaveState) => void;
    saveRef?: { current: (() => Promise<boolean>) | null };
  }) => {
    blockEditorMock.onSaveStateChange = onSaveStateChange ?? null;
    blockEditorMock.saveRef = saveRef ?? null;
    return <div data-testid="block-editor" />;
  },
}));

vi.mock("./QuizEditor", () => ({
  default: ({ onSaved }: { onSaved?: () => void }) => (
    <div data-testid="quiz-editor">
      {onSaved ? (
        <button type="button" onClick={onSaved}>
          mock-quiz-save
        </button>
      ) : null}
    </div>
  ),
}));
vi.mock("./AssignmentConfigPanel", () => ({
  default: ({ onSaved }: { onSaved?: () => void }) => (
    <div data-testid="assignment-config">
      {onSaved ? (
        <button type="button" onClick={onSaved}>
          mock-assignment-save
        </button>
      ) : null}
    </div>
  ),
}));
vi.mock("./AttachmentManager", () => ({
  default: () => <div data-testid="attachment-manager" />,
}));
vi.mock("@/components/Media/MediaSourceDialog", () => ({
  default: () => <div data-testid="media-source-dialog" />,
}));
vi.mock("@/utils/attach-hls", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utils/attach-hls")>()),
  attachHls: vi.fn(async () => null),
}));

type LessonProp = ComponentProps<typeof LessonEditor>["lesson"];

function lessonFixture(overrides: Partial<LessonProp> = {}): LessonProp {
  return {
    id: "l1",
    title: "Lesson 1",
    type: "AUDIO",
    optional: false,
    estimatedMinutes: 10,
    videoUrl: null,
    bunnyVideoId: null,
    audioUrl: "https://cdn.example.com/a.mp3",
    audioTranscript: "Original transcript",
    completionRule: "MANUAL",
    completionThreshold: null,
    completionEnforced: false,
    sectionId: null,
    moduleTitle: "Chapter 1",
    courseId: "c1",
    courseSlug: "course-1",
    availableFrom: null,
    availableUntil: null,
    hasPassword: false,
    ...overrides,
  };
}

const withProviders = (node: ReactNode) => (
  <SnackbarProvider>
    <ShellLeaveGuardProvider>{node}</ShellLeaveGuardProvider>
  </SnackbarProvider>
);

describe("LessonEditor workbench (Task 6)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, data: {} }),
    } as Response);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders ModernAppPage workbench and lesson-paper", () => {
    renderWithProviders(withProviders(<LessonEditor lesson={lessonFixture()} sections={[]} />), {
      locale: "en",
    });
    expect(screen.getByRole("main")).toHaveAttribute("data-app-page", "workbench");
    expect(screen.getByTestId("lesson-paper")).toBeInTheDocument();
  });

  it("AUDIO transcript: editing on paper marks unsaved, Save sends PATCH with audioTranscript, and config onDiscard does NOT revert transcript", async () => {
    const user = userEvent.setup();
    renderWithProviders(withProviders(<LessonEditor lesson={lessonFixture()} sections={[]} />), {
      locale: "en",
    });

    const transcriptInput = screen.getByLabelText(/transcript/i);
    await user.clear(transcriptInput);
    await user.type(transcriptInput, "Updated transcript");

    expect(screen.getByText(/unsaved changes/i)).toBeInTheDocument();

    // Open config, edit title, then Discard
    await user.click(screen.getByRole("button", { name: /lesson configuration/i }));
    await screen.findByRole("dialog");
    const titleInput = screen.getByLabelText(/title/i);
    await user.clear(titleInput);
    await user.type(titleInput, "Temp title");
    await user.click(screen.getByRole("button", { name: /cancel/i }));
    await user.click(await screen.findByRole("button", { name: /discard changes/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    // Transcript must still be "Updated transcript"
    expect(screen.getByLabelText(/transcript/i)).toHaveValue("Updated transcript");

    // Click header Save -> calls PATCH with audioTranscript
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() => {
      const patchCall = vi
        .mocked(globalThis.fetch)
        .mock.calls.find((c) => c[0] === "/api/lessons/l1" && c[1]?.method === "PATCH");
      expect(patchCall).toBeDefined();
      const body = JSON.parse(String(patchCall![1]!.body));
      expect(body.audioTranscript).toBe("Updated transcript");
    });
  });

  it("header displays Retry when BlockEditor reports error", async () => {
    renderWithProviders(
      withProviders(<LessonEditor lesson={lessonFixture({ type: "READING" })} sections={[]} />),
      { locale: "en" },
    );

    act(() => {
      blockEditorMock.onSaveStateChange?.({
        dirty: true,
        saving: false,
        savedAt: null,
        error: true,
      });
    });

    expect(await screen.findByRole("button", { name: /try again|retry/i })).toBeInTheDocument();
  });

  it("displays lastEdited with time and updates to 'by you' after successful save, keeping original on failure", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      withProviders(
        <LessonEditor
          lesson={lessonFixture()}
          sections={[]}
          viewerId="u1"
          lastEdited={{ at: "2026-12-07T17:30:00Z", by: { id: "u2", name: "Lan" } }}
        />,
      ),
      { locale: "vi" },
    );

    expect(screen.getByText(/Sửa lần cuối .*08\/12\/2026.*bởi Lan/)).toBeInTheDocument();

    // Failed save keeps original actor
    vi.mocked(globalThis.fetch).mockResolvedValueOnce({
      ok: false,
      json: async () => ({ success: false, error: "save failed" }),
    } as Response);
    const transcriptInput = screen.getByLabelText(/bản chép lời|transcript/i);
    await user.clear(transcriptInput);
    await user.type(transcriptInput, "Changed");
    await user.click(screen.getByRole("button", { name: /^lưu$/i }));

    await waitFor(() => expect(screen.getByText("save failed")).toBeInTheDocument());
    expect(screen.getByText(/bởi Lan/)).toBeInTheDocument();

    // Successful save updates to 'bởi bạn'
    vi.mocked(globalThis.fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, data: {} }),
    } as Response);
    await user.click(screen.getByRole("button", { name: /^lưu$/i }));

    await waitFor(() => expect(screen.getByText(/Sửa lần cuối .*bởi bạn/)).toBeInTheDocument());
  });

  it("updates lastEdited when QuizEditor/AssignmentConfigPanel calls onSaved and syncs when lastEdited prop changes", async () => {
    const user = userEvent.setup();
    const { rerender } = renderWithProviders(
      withProviders(
        <LessonEditor
          lesson={lessonFixture({ type: "QUIZ" })}
          sections={[]}
          viewerId="u1"
          lastEdited={{ at: "2026-12-07T17:30:00Z", by: { id: "u2", name: "Lan" } }}
        />,
      ),
      { locale: "vi" },
    );

    expect(screen.getByText(/Sửa lần cuối .*bởi Lan/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "mock-quiz-save" }));
    expect(screen.getByText(/Sửa lần cuối .*bởi bạn/)).toBeInTheDocument();

    rerender(
      withProviders(
        <LessonEditor
          lesson={lessonFixture({ type: "QUIZ" })}
          sections={[]}
          viewerId="u1"
          lastEdited={{ at: "2026-12-08T01:00:00Z", by: { id: "u3", name: "Hùng" } }}
        />,
      ),
    );
    expect(screen.getByText(/Sửa lần cuối .*bởi Hùng/)).toBeInTheDocument();
  });

  it("updates lastEdited when AssignmentConfigPanel calls onSaved", async () => {
    const user = userEvent.setup();
    renderWithProviders(
      withProviders(
        <LessonEditor
          lesson={lessonFixture({ type: "ASSIGNMENT" })}
          sections={[]}
          viewerId="u1"
          lastEdited={{ at: "2026-12-07T17:30:00Z", by: { id: "u2", name: "Lan" } }}
        />,
      ),
      { locale: "vi" },
    );

    expect(screen.getByText(/Sửa lần cuối .*bởi Lan/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "mock-assignment-save" }));
    expect(screen.getByText(/Sửa lần cuối .*bởi bạn/)).toBeInTheDocument();
  });
});
