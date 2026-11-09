import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ComponentProps, ReactNode } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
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
    fireEvent.click(screen.getByText("Bài học 2"));
    expect(routerMock.push).toHaveBeenCalledWith("/teach/lessons/l2");
  });

  it("có thay đổi chưa lưu + bấm bài khác trên rail ⇒ hộp thoại rời trang, chưa router.push", () => {
    renderEditor();
    // Tạo thay đổi qua BlockEditor onDirtyChange
    fireEvent.click(screen.getByText("make-dirty"));

    fireEvent.click(screen.getByText("Bài học 2"));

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

  it("chủ khoá DRAFT có nút và bấm ⇒ PATCH /api/courses/<id> { visibility: 'PUBLIC' }", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ success: true }),
    } as Response);

    renderEditor(lessonFixture(), authorFixture({ isOwner: true, visibility: "DRAFT" }));

    const publishBtn = screen.getByRole("button", { name: /Công khai khoá/i });
    expect(publishBtn).toBeInTheDocument();

    fireEvent.click(publishBtn);

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/courses/c1",
        expect.objectContaining({
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ visibility: "PUBLIC" }),
        }),
      );
    });

    expect(routerMock.refresh).toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("handlePublish gặp lỗi 403 ⇒ hiện banner role alert mang thông điệp lỗi, không toast", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
      ok: false,
      status: 403,
      json: async () => ({ success: false, error: "Chỉ chủ khoá mới được công khai" }),
    } as Response);

    renderEditor(lessonFixture(), authorFixture({ isOwner: true, visibility: "DRAFT" }));

    fireEvent.click(screen.getByRole("button", { name: /Công khai khoá/i }));

    await waitFor(() => {
      const alert = screen.getByRole("alert");
      expect(alert).toBeInTheDocument();
      expect(alert).toHaveTextContent("Chỉ chủ khoá mới được công khai");
    });

    expect(snackbarErrorMock).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it("handlePublish gặp lỗi 500 ⇒ hiện toast lỗi (snackbar.error), không hiện banner", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({ success: false, error: "Lỗi máy chủ nội bộ" }),
    } as Response);

    renderEditor(lessonFixture(), authorFixture({ isOwner: true, visibility: "DRAFT" }));

    fireEvent.click(screen.getByRole("button", { name: /Công khai khoá/i }));

    await waitFor(() => {
      expect(snackbarErrorMock).toHaveBeenCalledWith("Lỗi máy chủ nội bộ");
    });

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fetchSpy.mockRestore();
  });

  it("handlePublish gặp lỗi mạng (fetch reject) ⇒ hiện toast lỗi (snackbar.error), không hiện banner", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValueOnce(new Error("Mất kết nối mạng"));

    renderEditor(lessonFixture(), authorFixture({ isOwner: true, visibility: "DRAFT" }));

    fireEvent.click(screen.getByRole("button", { name: /Công khai khoá/i }));

    await waitFor(() => {
      expect(snackbarErrorMock).toHaveBeenCalled();
    });

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fetchSpy.mockRestore();
  });
});
