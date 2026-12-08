import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ComponentProps, ReactNode } from "react";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import { ShellLeaveGuardProvider } from "@/components/AppShell/leave-guard";
import LessonEditor from "./LessonEditor";
import type { BlockSaveState } from "@/components/BlockEditor/BlockEditor";

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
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

const calls = vi.hoisted(() => ({ n: 0 }));

vi.mock("@/components/BlockEditor/BlockEditor", async () => {
  const { useEffect } = await import("react");
  // Mô phỏng hợp đồng effect CŨ của BlockEditor (callback nằm trong deps): gọi lại
  // callback với object MỚI mỗi khi danh tính callback đổi. Mọi test LessonEditor
  // khác stub BlockEditor không có effect này, nên đã để lọt React #185 (2026-12-08).
  function BlockEditorStub({
    onSaveStateChange,
  }: {
    onSaveStateChange?: (s: BlockSaveState) => void;
  }) {
    useEffect(() => {
      // Cầu chì: dừng sau 50 lần để test ĐỎ thay vì treo khi có vòng lặp.
      if (calls.n >= 50) return;
      calls.n += 1;
      onSaveStateChange?.({ dirty: false, saving: false, savedAt: null, error: false });
    }, [onSaveStateChange]);
    return <div data-testid="block-editor" />;
  }
  return { default: BlockEditorStub };
});

type LessonProp = ComponentProps<typeof LessonEditor>["lesson"];

describe("LessonEditor ↔ BlockEditor onSaveStateChange (repro prod crash)", () => {
  beforeEach(() => {
    calls.n = 0;
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, data: {} }),
    } as Response);
  });
  afterEach(() => vi.restoreAllMocks());

  // Mọi loại bài có BlockEditor (nội dung chính hoặc khối Hướng dẫn); QUIZ không có.
  it.each(["READING", "VIDEO", "AUDIO", "DISCUSSION", "ASSIGNMENT"] as const)(
    "%s lesson: save-state callbacks keep a stable identity (no update loop)",
    (type) => {
      const lesson: LessonProp = {
        id: "l1",
        title: "Lesson 1",
        type,
        optional: false,
        estimatedMinutes: 10,
        videoUrl: null,
        bunnyVideoId: null,
        audioUrl: null,
        audioTranscript: null,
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
      };
      const { rerender } = renderWithProviders(
        withProviders(<LessonEditor lesson={lesson} sections={[]} />),
        { locale: "en" },
      );
      expect(screen.getAllByTestId("block-editor").length).toBeGreaterThan(0);
      const afterMount = calls.n;
      // Lặp vô hạn sẽ chạm trần 50; ổn định = mỗi BlockEditor gọi 1 lần lúc mount.
      expect(afterMount).toBeLessThanOrEqual(2);

      // Cha render lại (prop mới) KHÔNG được đổi danh tính callback.
      rerender(withProviders(<LessonEditor lesson={{ ...lesson }} sections={[]} />));
      expect(calls.n).toBe(afterMount);
    },
  );
});

const withProviders = (node: ReactNode) => (
  <SnackbarProvider>
    <ShellLeaveGuardProvider>{node}</ShellLeaveGuardProvider>
  </SnackbarProvider>
);
