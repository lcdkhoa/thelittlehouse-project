import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ComponentProps, ReactNode } from "react";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import LessonEditor, { type LessonEditorAuthorProps } from "./LessonEditor";
import type { OutlineChapter } from "./author/outline";

const routerMock = {
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  back: vi.fn(),
};

const snackbarErrorMock = vi.fn();
const snackbarSuccessMock = vi.fn();

vi.mock("@/contexts/SnackbarContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/contexts/SnackbarContext")>();
  return {
    ...actual,
    useSnackbar: () => ({
      show: vi.fn(),
      success: snackbarSuccessMock,
      error: snackbarErrorMock,
      info: vi.fn(),
      warning: vi.fn(),
    }),
  };
});

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => routerMock,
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
  default: ({ onDirtyChange }: { onDirtyChange?: (dirty: boolean) => void }) => (
    <div>
      <div data-testid="block-editor" />
      <button type="button" onClick={() => onDirtyChange?.(true)}>
        make-dirty
      </button>
    </div>
  ),
}));

vi.mock("./QuizEditor", () => ({
  default: () => <div data-testid="quiz-editor" />,
}));

vi.mock("./AssignmentConfigPanel", () => ({
  default: () => <div data-testid="assignment-config" />,
}));

vi.mock("./AttachmentManager", () => ({
  default: () => <div data-testid="attachment-manager" />,
}));

vi.mock("@/components/Media/MediaSourceDialog", () => ({
  default: () => <div data-testid="media-source-dialog" />,
}));

vi.mock("@/utils/attach-hls", () => ({
  attachHls: vi.fn(async () => null),
  isHlsUrl: () => false,
}));

type LessonProp = ComponentProps<typeof LessonEditor>["lesson"];

function lessonFixture(overrides: Partial<LessonProp> = {}): LessonProp {
  return {
    id: "l1",
    title: "Bài học 1",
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
    moduleTitle: "Chương 1",
    courseId: "c1",
    courseSlug: "khoa-hoc-1",
    ...overrides,
  };
}

const sampleOutline: OutlineChapter[] = [
  {
    id: "m1",
    title: "Chương 1",
    number: 1,
    lessonCount: 2,
    groups: [
      {
        id: null,
        title: null,
        lessons: [
          { id: "l1", title: "Bài học 1", type: "READING", number: 1, hasContent: true },
          { id: "l2", title: "Bài học 2", type: "READING", number: 2, hasContent: true },
        ],
      },
    ],
  },
];

function authorFixture(overrides: Partial<LessonEditorAuthorProps> = {}): LessonEditorAuthorProps {
  return {
    courseTitle: "Khoá học mẫu",
    visibility: "DRAFT",
    activeClassCount: 1,
    isOwner: true,
    outline: sampleOutline,
    ...overrides,
  };
}

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

function renderEditor(
  lesson: LessonProp = lessonFixture(),
  author: LessonEditorAuthorProps = authorFixture(),
) {
  return renderWithProviders(
    withSnackbar(<LessonEditor lesson={lesson} sections={[]} author={author} />),
    { locale: "vi" },
  );
}

describe("LessonEditor with author prop (Task 4)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("phần tử gốc có thẻ main", () => {
    renderEditor();
    const mainEl = screen.getByRole("main");
    expect(mainEl).toBeInTheDocument();
  });

  it("không thay đổi ⇒ bấm bài khác trên rail push đúng href", () => {
    renderEditor();
    fireEvent.click(screen.getAllByText("Bài học 2")[0]);
    expect(routerMock.push).toHaveBeenCalledWith("/teach/lessons/l2");
  });

  it("có thay đổi chưa lưu + bấm bài khác trên rail ⇒ hộp thoại rời trang, chưa router.push", () => {
    renderEditor();
    // Tạo thay đổi qua BlockEditor onDirtyChange
    fireEvent.click(screen.getByText("make-dirty"));

    fireEvent.click(screen.getAllByText("Bài học 2")[0]);

    // Chưa được điều hướng ngay
    expect(routerMock.push).not.toHaveBeenCalled();
    // Hộp thoại rời trang xuất hiện
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText(/Cảnh báo chưa lưu dữ liệu/i)).toBeInTheDocument();
  });

  it("co-teacher (isOwner false) không có nút Công khai", () => {
    renderEditor(lessonFixture(), authorFixture({ isOwner: false, visibility: "DRAFT" }));
    expect(screen.queryByRole("button", { name: /Công khai khoá/i })).not.toBeInTheDocument();
  });

  it("khoá không phải DRAFT (dù là owner) không có nút Công khai", () => {
    renderEditor(lessonFixture(), authorFixture({ isOwner: true, visibility: "PUBLIC" }));
    expect(screen.queryByRole("button", { name: /Công khai khoá/i })).not.toBeInTheDocument();
  });

  it("chủ khoá DRAFT cũng không còn nút Công khai trên trang soạn bài", () => {
    renderEditor(lessonFixture(), authorFixture({ isOwner: true, visibility: "DRAFT" }));
    expect(screen.queryByRole("button", { name: /Công khai khoá/i })).not.toBeInTheDocument();
  });

  it("sửa lời thoại audio ⇒ bấm bài khác trên rail ⇒ hộp thoại rời trang mở", () => {
    renderEditor(
      lessonFixture({
        type: "AUDIO",
        audioUrl: "https://example.com/a.mp3",
        audioTranscript: "Cũ",
      }),
    );
    const transcriptInput = screen.getByLabelText(/Transcript của audio/i);
    fireEvent.change(transcriptInput, { target: { value: "Lời thoại mới" } });

    fireEvent.click(screen.getAllByText("Bài học 2")[0]);

    expect(routerMock.push).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText(/Cảnh báo chưa lưu dữ liệu/i)).toBeInTheDocument();
  });

  it("sửa lời thoại + đổi tên trong hộp thoại cấu hình + Bỏ thay đổi ⇒ lời thoại vẫn còn và vẫn chặn rời trang", () => {
    renderEditor(
      lessonFixture({
        type: "AUDIO",
        audioUrl: "https://example.com/a.mp3",
        audioTranscript: "Cũ",
      }),
    );
    const transcriptInput = screen.getByLabelText(/Transcript của audio/i) as HTMLInputElement;
    fireEvent.change(transcriptInput, { target: { value: "Lời thoại mới" } });

    // Mở hộp thoại cấu hình, đổi tên bài, bấm đóng rồi bấm Bỏ thay đổi
    fireEvent.click(screen.getByRole("button", { name: /Cấu hình/i }));
    const titleInput = screen.getByDisplayValue("Bài học 1");
    fireEvent.change(titleInput, { target: { value: "Tên mới" } });
    fireEvent.click(screen.getByRole("button", { name: "Đóng" }));
    fireEvent.click(screen.getByRole("button", { name: /Bỏ thay đổi/i }));

    // Lời thoại vẫn còn
    expect(transcriptInput.value).toBe("Lời thoại mới");

    // Vẫn chặn rời trang
    fireEvent.click(screen.getAllByText("Bài học 2")[0]);
    expect(routerMock.push).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("[cầu chì] cột soạn có minWidth: 0 và khe toolbar có overflowX: auto để không tràn ngang ở 1024px", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const src = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/teach/components/LessonEditor.tsx"),
      "utf8",
    );
    expect(src).toMatch(/gridTemplateColumns[\s\S]*?minWidth:\s*0/);
    expect(src).toMatch(/ref=\{setToolbarEl\}[\s\S]*?minWidth:\s*0[\s\S]*?overflowX:\s*"auto"/);
  });
});
