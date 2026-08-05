import { describe, it, expect, vi } from "vitest";
import { useEffect, type ComponentProps, type ReactNode } from "react";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";

// Same infrastructure stubs as LessonEditor.test.tsx — LessonEditor pulls in a
// lot of machinery (router, entitlements, block editor, quiz editor, media
// dialog, hls.js) that isn't the surface under test here.
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade: vi.fn() }),
  useFeature: () => ({ allowed: true, requiredPlan: null }),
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
vi.mock("@/components/Media/MediaSourceDialog", () => ({
  default: () => <div data-testid="media-source-dialog" />,
}));
const attachHlsMock = vi.hoisted(() => vi.fn(async () => null));
vi.mock("@/utils/attach-hls", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utils/attach-hls")>()),
  attachHls: attachHlsMock,
}));

vi.mock("./AttachmentManager", () => ({
  default: ({ courseId, lessonId }: { courseId: string; lessonId: string | null }) => (
    <div data-testid="attachment-manager" data-course={courseId} data-lesson={lessonId} />
  ),
}));

import LessonEditor from "./LessonEditor";

type LessonProp = ComponentProps<typeof LessonEditor>["lesson"];

// Cùng khuôn fixture với LessonEditor.test.tsx (không export ở đó nên copy y
// nguyên hình dạng thay vì tự bịa).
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
  } as LessonProp;
}

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

function renderEditor(lesson: LessonProp) {
  return renderWithProviders(withSnackbar(<LessonEditor lesson={lesson} sections={[]} />), {
    locale: "en",
  });
}

const LESSON_TYPES = ["READING", "VIDEO", "AUDIO", "QUIZ", "DISCUSSION", "ASSIGNMENT"] as const;

describe("LessonEditor — panel tệp đính kèm", () => {
  it.each(LESSON_TYPES)("hiện panel tệp cho loại bài %s", (type) => {
    renderEditor(lessonFixture({ type }));
    expect(screen.getByTestId("attachment-manager")).toBeInTheDocument();
  });

  it("truyền đúng courseId và lessonId của bài đang soạn", () => {
    renderEditor(lessonFixture({ type: "READING", id: "l1", courseId: "c1" }));
    const el = screen.getByTestId("attachment-manager");
    expect(el).toHaveAttribute("data-course", "c1");
    expect(el).toHaveAttribute("data-lesson", "l1");
  });
});
