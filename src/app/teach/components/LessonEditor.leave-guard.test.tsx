import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEffect } from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import { ShellLeaveGuardProvider, GuardedLink } from "@/components/AppShell/leave-guard";
import LessonEditor from "./LessonEditor";

const pushMock = vi.fn();
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: pushMock, replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade: vi.fn() }),
  useFeature: () => ({ allowed: true, requiredPlan: null }),
}));

vi.mock("@/contexts/OwnerEntitlementContext", () => ({
  useOwnerFeature: () => false,
  useOwnerLimit: () => 0,
}));

vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {}, version: "test" }));

vi.mock("@/components/BlockEditor/BlockEditor", () => ({
  default: () => <div data-testid="block-editor" />,
}));

vi.mock("./QuizEditor", () => {
  function QuizEditorStub({
    onStats,
  }: {
    onStats?: (s: {
      questions: number;
      passingScore: number;
      byType: Record<string, number>;
    }) => void;
  }) {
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

vi.mock("@/components/Media/MediaSourceDialog", () => ({
  default: () => <div data-testid="media-source-dialog" />,
}));

function lessonFixture() {
  return {
    id: "l1",
    courseId: "c1",
    courseTitle: "Đại số 10",
    courseVisibility: "DRAFT" as const,
    moduleId: "m1",
    moduleTitle: "Chương 1",
    title: "Bài 1",
    type: "READING" as const,
    order: 0,
    estimatedMinutes: 10,
    completionThreshold: null,
    isFreePreview: false,
    videoUrl: null,
    videoDuration: null,
    contentKey: null,
    initialContent: null,
  };
}

function renderGuardedLessonEditor() {
  return renderWithProviders(
    <SnackbarProvider>
      <ShellLeaveGuardProvider>
        <GuardedLink href="/teach/classroom">Classroom</GuardedLink>
        <LessonEditor lesson={lessonFixture() as never} sections={[]} />
      </ShellLeaveGuardProvider>
    </SnackbarProvider>,
  );
}

describe("LessonEditor leave guard", () => {
  beforeEach(() => {
    pushMock.mockReset();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response(JSON.stringify({ ok: true }), { status: 200 }))),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("does not open confirm-leave dialog when clean", async () => {
    const user = userEvent.setup();
    renderGuardedLessonEditor();

    await user.click(screen.getByRole("link", { name: "Classroom" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens confirm-leave dialog when dirty and navigates on confirm", async () => {
    const user = userEvent.setup();
    renderGuardedLessonEditor();

    await user.click(screen.getByRole("button", { name: /lesson configuration/i }));
    const titleInput = await screen.findByLabelText(/^Title/);
    await user.clear(titleInput);
    await user.type(titleInput, "Bài 1 (sửa)");
    await user.click(screen.getByRole("link", { name: "Classroom", hidden: true }));

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toBeInTheDocument();
    expect(pushMock).not.toHaveBeenCalled();

    const leaveBtn = screen.getByRole("button", { name: /leave/i });
    await user.click(leaveBtn);

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/teach/classroom");
    });
  });
});
