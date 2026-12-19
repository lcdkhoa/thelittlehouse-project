import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEffect, type ComponentProps, type ReactNode } from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import LessonEditor from "./LessonEditor";
import { openLessonConfig, getConfigSaveButton } from "./lessonEditorTestUtils";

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
vi.mock("./AttachmentManager", () => ({
  default: () => <div data-testid="attachment-manager" />,
}));
vi.mock("@/components/Media/MediaSourceDialog", () => ({
  default: () => <div data-testid="media-source-dialog" />,
}));
const attachHlsMock = vi.hoisted(() => vi.fn(async () => null));
vi.mock("@/utils/attach-hls", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utils/attach-hls")>()),
  attachHls: attachHlsMock,
}));

type LessonProp = ComponentProps<typeof LessonEditor>["lesson"];

function lessonFixture(overrides: Partial<LessonProp> = {}): LessonProp {
  return {
    id: "l1",
    title: "Lesson Title",
    type: "DISCUSSION",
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
    discussionFields: null,
    ...overrides,
  };
}

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

function renderEditor(lesson: LessonProp = lessonFixture()) {
  return renderWithProviders(withSnackbar(<LessonEditor lesson={lesson} sections={[]} />), {
    locale: "en",
  });
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("LessonEditor — discussionFields (Task 9)", () => {
  it("DISCUSSION lesson with fields ⇒ save PATCH body contains discussionFields", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: null }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();

    const initialFields = [{ id: "f1", label: "Tóm tắt", kind: "TEXT" as const }];
    renderEditor(lessonFixture({ type: "DISCUSSION", discussionFields: initialFields }));

    // Click "Thêm ô" to modify discussionFields and make it dirty
    const addBtn = screen.getByRole("button", { name: /add field/i });
    await user.click(addBtn);

    // Give the new field a label so validation passes
    const labelInputs = screen.getAllByLabelText(/field label/i);
    await user.type(labelInputs[1], "Chi tiết");

    // Save workbench
    const saveButtons = screen.getAllByRole("button", { name: /^save$/i });
    await user.click(saveButtons[0]);

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/lessons/l1", expect.any(Object)),
    );
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body).toHaveProperty("discussionFields");
    expect(body.discussionFields).toHaveLength(2);
    expect(body.discussionFields[0]).toEqual(initialFields[0]);
    expect(body.discussionFields[1].kind).toBe("TEXT");
  });

  it("non-DISCUSSION lesson ⇒ save PATCH body has no discussionFields", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: null }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();

    renderEditor(lessonFixture({ type: "READING" }));
    await openLessonConfig(user);

    // Change title to make dirty
    const titleInput = screen.getByLabelText(/title/i, { selector: "input" });
    await user.type(titleInput, " updated");

    const saveBtn = getConfigSaveButton();
    await user.click(saveBtn);

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/lessons/l1", expect.any(Object)),
    );
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body.discussionFields).toBeUndefined();
  });

  it("409 with field 'discussionFields' ⇒ shows error text under the editor", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: false,
      status: 409,
      json: async () => ({
        success: false,
        error: "errors.discussionFields.answered",
        field: "discussionFields",
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();

    const initialFields = [{ id: "f1", label: "Tóm tắt", kind: "TEXT" as const }];
    renderEditor(lessonFixture({ type: "DISCUSSION", discussionFields: initialFields }));

    // Remove field f1 to trigger 409 on save
    const removeBtn = screen.getByRole("button", { name: /remove field/i });
    await user.click(removeBtn);

    // Save workbench
    const saveButtons = screen.getAllByRole("button", { name: /^save$/i });
    await user.click(saveButtons[0]);

    // Should display the translated error text for errors.discussionFields.answered
    expect(
      await screen.findByText(
        "A field that students already answered can't be removed. You can still rename it.",
      ),
    ).toBeInTheDocument();
  });

  it("DISCUSSION lesson with empty field label ⇒ does not call fetch and shows error text under the editor", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();

    renderEditor(lessonFixture({ type: "DISCUSSION", discussionFields: [] }));

    // Add a field (default label is empty "")
    const addBtn = screen.getByRole("button", { name: /add field/i });
    await user.click(addBtn);

    // Click Save
    const saveButtons = screen.getAllByRole("button", { name: /^save$/i });
    await user.click(saveButtons[0]);

    // Should NOT call fetch
    expect(fetchMock).not.toHaveBeenCalled();

    // Should display emptyLabel error
    expect(await screen.findByText("Every field needs a name.")).toBeInTheDocument();
  });
});
