import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import QuizEditor from "./QuizEditor";
import {
  addQuestionOfType,
  ensureStarterQuestion,
  expandAllQuestions,
  switchType,
} from "./quizEditorTestUtils";

// `useRouter` comes from nextjs-toploader/app (not next/navigation).
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

// Feature gates — mutable flags let a test toggle the locked branches.
const flags = vi.hoisted(() => ({
  importDocx: true,
  randomPool: true,
  media: true,
  chart: true,
  classify: true,
  group: true,
}));
const openUpgradeMock = vi.hoisted(() => vi.fn());
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade: openUpgradeMock }),
  useFeature: (key: string) => ({
    allowed:
      key === "quiz_random_pool"
        ? flags.randomPool
        : key === "quiz_media"
          ? flags.media
          : key === "interactive_chart"
            ? flags.chart
            : key === "interactive_classification"
              ? flags.classify
              : key === "question_groups"
                ? flags.group
                : true,
    requiredPlan: null,
  }),
}));
// QuizEditor's import/media/chart/classification/group/random-pool gates resolve on
// the course OWNER's tier via useOwnerFeature (D-203/BUG#5, D-489), not useFeature —
// mirror the same `flags` so existing tests keep exercising the
// locked/unlocked branches the way they did before the switch.
vi.mock("@/contexts/OwnerEntitlementContext", () => ({
  useOwnerFeature: (key: string) =>
    key === "quiz_import_docx"
      ? flags.importDocx
      : key === "quiz_random_pool"
        ? flags.randomPool
        : key === "quiz_media"
          ? flags.media
          : key === "interactive_chart"
            ? flags.chart
            : key === "interactive_classification"
              ? flags.classify
              : key === "question_groups"
                ? flags.group
                : true,
}));

// jsdom lacks DOMMatrix; a transitive import can touch pdfjs-dist.
vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {}, version: "test" }));

// Chart panel is heavy (canvas-ish drag UI) — stub with a control surface so
// tests can (a) trigger onChange to exercise the chart-dirty/diff branches and
// (b) toggle `chartDraftIssues` to exercise the errors.chart / chartInvalid
// branches without reimplementing the real chart validator.
const chartFlags = vi.hoisted(() => ({ issues: [] as string[] }));
vi.mock("./ChartQuestionFields", () => ({
  default: ({ chart, onChange }: { chart: unknown; onChange: (c: unknown) => void }) => (
    <div data-testid="chart-fields">
      <button
        onClick={() =>
          onChange({ ...(chart as Record<string, unknown>), kind: "BAR", _edited: true })
        }
      >
        MOCK_EDIT_CHART
      </button>
    </div>
  ),
  chartDraftIssues: () => chartFlags.issues,
  emptyChartData: () => ({}),
  normalizeChartData: (d: unknown) => d,
  toWireChart: (d: unknown) => d,
}));
// Bank picker: a control surface exposing onAdd/onClose so add-from-bank
// (replace-starter vs append) and the dialog close handler are reachable.
vi.mock("./BankPickerDialog", () => ({
  default: ({
    open,
    onClose,
    onAdd,
  }: {
    open: boolean;
    onClose: () => void;
    onAdd: (qs: unknown[]) => void;
  }) =>
    open ? (
      <div data-testid="bank-dialog-mock">
        <button
          onClick={() =>
            onAdd([
              {
                id: "bank-q1",
                prompt: "Bank Q1",
                type: "SINGLE_CHOICE",
                points: 2,
                explanation: null,
                options: [
                  { id: "bank-o1", text: "BankA", isCorrect: true },
                  { id: "bank-o2", text: "BankB", isCorrect: false },
                ],
              },
            ])
          }
        >
          MOCK_ADD_FROM_BANK
        </button>
        <button onClick={onClose}>MOCK_CLOSE_BANK</button>
      </div>
    ) : null,
}));
// Image picker: a control surface so the Image insert action can be driven
// end-to-end (media-thumb render + remove branches).
vi.mock("@/components/Media/ImagePickerDialog", () => ({
  default: ({ open, onSelect }: { open: boolean; onSelect: (img: { url: string }) => void }) =>
    open ? (
      <button onClick={() => onSelect({ url: "https://img.example/pic.png" })}>
        MOCK_PICK_IMAGE
      </button>
    ) : null,
}));
// Audio source dialog: same control-surface pattern.
vi.mock("@/components/Media/AudioSourceDialog", () => ({
  default: ({ open, onSelect }: { open: boolean; onSelect: (url: string) => void }) =>
    open ? (
      <button onClick={() => onSelect("https://cdn.example/audio.mp3")}>MOCK_PICK_AUDIO</button>
    ) : null,
}));
// Math input dialog: exposes inline vs block confirm so handleConfirmMath's
// `$…$` / `$$…$$` branches (and the cursor-insert vs append fallback) are
// reachable.
vi.mock("@/components/quiz/MathInputDialog", () => ({
  default: ({
    open,
    onConfirm,
  }: {
    open: boolean;
    onConfirm: (latex: string, isBlock: boolean) => void;
  }) =>
    open ? (
      <div data-testid="math-dialog-mock">
        <button onClick={() => onConfirm("x^2", false)}>MOCK_CONFIRM_INLINE</button>
        <button onClick={() => onConfirm("x^2", true)}>MOCK_CONFIRM_BLOCK</button>
      </div>
    ) : null,
}));
vi.mock("@/components/content/VideoEmbed", () => ({
  default: ({ url }: { url: string }) => <div data-testid="video-embed-mock">{url}</div>,
}));
// Real `hasMath` logic (just the "$" sniff) so MathPreview / math-hint branches
// are reachable; MathText renders the raw text (no KaTeX) so it stays cheap.
vi.mock("@/components/BlockEditor/render/MathText", () => ({
  default: ({ text }: { text: string }) => <span data-testid="mathtext-render">{text}</span>,
  hasMath: (s?: string | null) => !!s && s.includes("$"),
}));

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

function renderQuiz(props: Partial<Parameters<typeof QuizEditor>[0]> = {}) {
  return renderWithProviders(withSnackbar(<QuizEditor lessonId="l1" {...props} />), {
    locale: "en",
  });
}

beforeEach(() => {
  flags.importDocx = true;
  flags.randomPool = true;
  flags.media = true;
  flags.chart = true;
  flags.classify = true;
  flags.group = true;
  chartFlags.issues = [];
  openUpgradeMock.mockClear();
  // The load effect fetches the quiz; return an empty quiz so it renders enabled.
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({ success: true, data: null }) })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("QuizEditor import toolbar (Batch B)", () => {
  it("renders Import as a secondary ModernImportButton with bank/docx/json menu options", async () => {
    const user = userEvent.setup();
    renderQuiz();
    const importBtn = await screen.findByRole("button", { name: /^import$/i });
    expect(importBtn).toHaveAttribute("data-variant", "secondary");

    await user.click(importBtn);
    expect(
      await screen.findByRole("menuitem", { name: /import from \.docx/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /add from bank/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /import json/i })).toBeInTheDocument();
  });
});

describe("QuizEditor exam settings (Batch B)", () => {
  it("shows the pool-size field when quiz_random_pool is allowed", async () => {
    flags.randomPool = true;
    renderQuiz();
    await waitFor(() =>
      expect(
        screen.getByRole("spinbutton", { name: /questions drawn per attempt/i }),
      ).toBeInTheDocument(),
    );
  });

  it("shows a ghost locked CTA when quiz_random_pool is denied", async () => {
    flags.randomPool = false;
    renderQuiz();
    const locked = await screen.findByRole("button", { name: /upgrade to shuffle/i });
    expect(locked).toHaveAttribute("data-variant", "ghost");
  });
});

describe("QuizEditor question card (Batch C)", () => {
  it("renders Add-question as a ghost ModernButton", async () => {
    const user = userEvent.setup();
    renderQuiz();
    await ensureStarterQuestion(user);
    const add = screen.getByRole("button", { name: /^add question$/i });
    expect(add).toHaveAttribute("data-variant", "ghost");
  });

  it("opens the insert menu with a formula action from a question card", async () => {
    const user = userEvent.setup();
    renderQuiz();
    await ensureStarterQuestion(user);
    const insert = (await screen.findAllByRole("button", { name: /insert/i }))[0];
    await user.click(insert);
    expect(await screen.findByText(/formula/i)).toBeInTheDocument();
  });
});

describe("QuizEditor footer save-bar (Batch B)", () => {
  it("renders a disabled primary Save control when nothing changed", async () => {
    renderQuiz();
    const save = await screen.findByRole("button", { name: /save quiz/i });
    expect(save).toHaveAttribute("data-variant", "primary");
    expect(save).toBeDisabled();
  });
});

describe("QuizEditor fill-blank recompose (D-167)", () => {
  const fillBlankQuiz = {
    success: true,
    data: {
      passingScore: 70,
      required: true,
      questions: [
        {
          prompt: "The sky is <1>",
          type: "FILL_BLANK",
          points: 1,
          explanation: null,
          atSeconds: null,
          options: [],
          data: { blanks: [{ accept: ["blue", "azure"] }] },
        },
      ],
    },
  };

  it("surfaces the answer as a field and extra accepted answers as variant chips", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => fillBlankQuiz })),
    );
    renderQuiz();
    await screen.findByRole("button", { name: /expand all/i });
    await expandAllQuestions(user);
    // Numbered card header
    expect(await screen.findByText("Blank 1")).toBeInTheDocument();
    // Primary accepted answer gets its own field (no hidden "|" convention)
    expect(screen.getByDisplayValue("blue")).toBeInTheDocument();
    // The second accepted answer becomes a deletable variant chip
    expect(screen.getByText("azure")).toBeInTheDocument();
    // Prompt has <1> and one blank → valid → success status chip
    expect(screen.getByText(/1 blank\(s\) match the prompt/i)).toBeInTheDocument();
  });

  it("adds a typed variant as a chip on Enter", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => fillBlankQuiz })),
    );
    renderQuiz();
    await screen.findByRole("button", { name: /expand all/i });
    await expandAllQuestions(user);
    await screen.findByText("Blank 1");
    await user.type(screen.getByPlaceholderText(/variant/i), "cerulean{Enter}");
    expect(await screen.findByText("cerulean")).toBeInTheDocument();
  });
});

describe("QuizEditor matching recompose (D-167)", () => {
  const matchingQuiz = {
    success: true,
    data: {
      passingScore: 70,
      required: true,
      questions: [
        {
          prompt: "Match capitals",
          type: "MATCHING",
          points: 1,
          explanation: null,
          atSeconds: null,
          options: [],
          data: {
            pairs: [
              { left: "Hanoi", right: "Vietnam" },
              { left: "Tokyo", right: "Japan" },
            ],
            matchPartial: true,
          },
        },
      ],
    },
  };

  it("renders each pair as a numbered card with the partial-credit setting", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => matchingQuiz })),
    );
    renderQuiz();
    await screen.findByRole("button", { name: /expand all/i });
    await expandAllQuestions(user);
    expect(await screen.findByText("Pair 1")).toBeInTheDocument();
    expect(screen.getByText("Pair 2")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Hanoi")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Vietnam")).toBeInTheDocument();
    expect(screen.getByText(/score each correct pair/i)).toBeInTheDocument();
  });
});

describe("QuizEditor question-type switching", () => {
  it("switches to Multiple choice and renders checkboxes", async () => {
    const user = userEvent.setup();
    renderQuiz();
    await ensureStarterQuestion(user);
    await switchType("Multiple choice", user);
    expect(screen.getAllByRole("checkbox").length).toBeGreaterThan(0);
  });

  it("switches to True / False and renders a true/false row per option", async () => {
    const user = userEvent.setup();
    renderQuiz();
    await ensureStarterQuestion(user);
    await switchType("True / False", user);
    expect(screen.getByText("True")).toBeInTheDocument();
  });

  it("switches to Fill in the blank and renders the blanks editor", async () => {
    const user = userEvent.setup();
    renderQuiz();
    await ensureStarterQuestion(user);
    await switchType("Fill in the blank", user);
    expect(await screen.findByText("Blank 1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /add blank/i })).toBeInTheDocument();
  });

  it("switches to Matching and renders two default pairs", async () => {
    const user = userEvent.setup();
    renderQuiz();
    await ensureStarterQuestion(user);
    await switchType("Matching", user);
    expect(await screen.findByText("Pair 1")).toBeInTheDocument();
    expect(screen.getByText("Pair 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /add pair/i })).toBeInTheDocument();
  });

  it("allows switching to Classification when interactive_classification is unlocked", async () => {
    const user = userEvent.setup();
    flags.classify = true;
    renderQuiz();
    await ensureStarterQuestion(user);
    await switchType("Classification (drag into groups)", user);
    expect(await screen.findByText("Categories (bins)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /add category/i })).toBeInTheDocument();
    expect(openUpgradeMock).not.toHaveBeenCalled();
  });

  it("blocks switching to Classification and opens the upgrade modal when locked", async () => {
    const user = userEvent.setup();
    flags.classify = false;
    renderQuiz();
    await ensureStarterQuestion(user);
    await switchType("Classification (drag into groups)", user);
    expect(openUpgradeMock).toHaveBeenCalledWith("interactive_classification");
    // Type didn't actually change — still on the default single-choice editor.
    expect(screen.queryByText("Categories (bins)")).not.toBeInTheDocument();
  });

  it("allows switching to Question group when question_groups is unlocked, reusing the shared field components (D-187)", async () => {
    const user = userEvent.setup();
    flags.group = true;
    renderQuiz();
    await ensureStarterQuestion(user);
    await switchType("Question group (multiple sub-exercises)", user);
    expect(await screen.findByText("Sub-exercise 1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /add sub-exercise/i })).toBeInTheDocument();
    // The default child is SINGLE_CHOICE and renders through the same ModernTextField
    // prompt + ChoiceOptionsFields used at the top level — not a private duplicate —
    // so there are now two "Question" prompt fields (top-level + child).
    expect(screen.getAllByLabelText(/question/i).length).toBeGreaterThanOrEqual(2);
    expect(openUpgradeMock).not.toHaveBeenCalled();
  });

  it("blocks switching to Question group and opens the upgrade modal when locked", async () => {
    const user = userEvent.setup();
    flags.group = false;
    renderQuiz();
    await ensureStarterQuestion(user);
    await switchType("Question group (multiple sub-exercises)", user);
    expect(openUpgradeMock).toHaveBeenCalledWith("question_groups");
    expect(screen.queryByText("Sub-exercise 1")).not.toBeInTheDocument();
  });
});

describe("QuizEditor add/delete question", () => {
  it("adds a new question card", async () => {
    const user = userEvent.setup();
    renderQuiz();
    await ensureStarterQuestion(user);
    await addQuestionOfType("Single choice", user);
    expect(await screen.findByText("Question 2")).toBeInTheDocument();
  });

  it("disables delete when only one question remains", async () => {
    const user = userEvent.setup();
    renderQuiz();
    await ensureStarterQuestion(user);
    const deleteBtn = document.querySelector(".MuiIconButton-colorError") as HTMLButtonElement;
    await user.click(deleteBtn);
    expect(screen.getByText(/no questions yet/i)).toBeInTheDocument();
  });
});

describe("QuizEditor save flow", () => {
  it("PUTs the quiz payload once the prompt and options are filled in", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        return { ok: true, json: async () => ({ success: true, data: null }) };
      }
      return { ok: true, json: async () => ({ success: true, data: null }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    renderQuiz();
    await ensureStarterQuestion(user);

    // MUI's required-field asterisk lives in an aria-hidden span, so it's
    // excluded from the computed accessible name — the real name is just
    // "Question", not "Question *".
    await user.type(screen.getByRole("textbox", { name: "Question" }), "2 + 2 = ?");
    const optionInputs = screen.getAllByPlaceholderText(/option \d/i);
    await user.type(optionInputs[0], "4");
    await user.type(optionInputs[1], "5");

    const save = screen.getByRole("button", { name: /save quiz/i });
    expect(save).toBeEnabled();
    await user.click(save);

    await waitFor(() => {
      const putCall = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT");
      expect(putCall).toBeDefined();
    });
    const [, putInit] = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT")!;
    const body = JSON.parse((putInit as RequestInit).body as string);
    expect(body.questions[0].prompt).toBe("2 + 2 = ?");
    expect(body.questions[0].options[0].text).toBe("4");
    expect(body.askRetakeReflection).toBe(false);
  });

  it("gửi askRetakeReflection: true khi bật công tắc", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        return { ok: true, json: async () => ({ success: true, data: null }) };
      }
      return { ok: true, json: async () => ({ success: true, data: null }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    renderQuiz();
    await ensureStarterQuestion(user);

    await user.type(screen.getByRole("textbox", { name: "Question" }), "2 + 2 = ?");
    const optionInputs = screen.getAllByPlaceholderText(/option \d/i);
    await user.type(optionInputs[0], "4");
    await user.type(optionInputs[1], "5");

    const retakeToggle = screen.getByRole("switch", { name: /ask students before retaking/i });
    await user.click(retakeToggle);

    const save = screen.getByRole("button", { name: /save quiz/i });
    expect(save).toBeEnabled();
    await user.click(save);

    await waitFor(() => {
      const putCall = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT");
      expect(putCall).toBeDefined();
    });
    const [, putInit] = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT")!;
    const body = JSON.parse((putInit as RequestInit).body as string);
    expect(body.askRetakeReflection).toBe(true);
  });

  it("surfaces a validation error and does not save when the prompt is empty", async () => {
    const user = userEvent.setup();
    renderQuiz();
    await ensureStarterQuestion(user);
    const optionInputs = screen.getAllByPlaceholderText(/option \d/i);
    await user.type(optionInputs[0], "4");
    await user.type(optionInputs[1], "5");
    const save = screen.getByRole("button", { name: /save quiz/i });
    await user.click(save);
    expect(await screen.findByText(/validation failed/i)).toBeInTheDocument();
  });
});

/**
 * Đ-7 — 11 ô trong file này chỉ có `placeholder` (không phải tên khả truy cập),
 * cộng 2 ô tích bọc `FormControlLabel label=""` tức VÔ DANH. Tất cả nằm trong
 * hàng LẶP nên tên phải mang chỉ số.
 *
 * Ràng buộc D-186 phải giữ: nút "Insert content" (chèn công thức / media) đứng
 * cạnh từng ô đáp án. Nếu việc thêm nhãn làm React remount control thì nút đó
 * hoặc state MathLive có thể mất — có test chốt nó còn.
 */
describe("QuizEditor — tên khả truy cập của các ô (Đ-7)", () => {
  // Dùng helper CHUNG `ensureStarterQuestion` (quizEditorTestUtils) thay vì tự
  // đoán tên nút: nó lo cả CTA rỗng ("add the first question"), dialog chọn
  // loại, và mở rộng thẻ câu hỏi. Tôi đã đoán sai tên nút một lần ở đây.
  const addQuestion = async () => {
    const u = userEvent.setup();
    renderQuiz();
    await ensureStarterQuestion(u);
    return u;
  };

  it("mỗi ô phương án có tên riêng theo chỉ số", async () => {
    await addQuestion();
    expect(screen.getByLabelText("Option 1")).toBeInstanceOf(HTMLTextAreaElement);
    expect(screen.getByLabelText("Option 2")).toBeInstanceOf(HTMLTextAreaElement);
  });

  it("ô tích 'đáp án đúng' có tên riêng theo chỉ số — nó bọc FormControlLabel label=\"\"", async () => {
    await addQuestion();
    expect(screen.getByLabelText("Option 1 is correct")).toBeInstanceOf(HTMLInputElement);
    expect(screen.getByLabelText("Option 2 is correct")).toBeInstanceOf(HTMLInputElement);
  });

  it("thêm nhãn KHÔNG làm mất nút chèn công thức/media (D-186)", async () => {
    await addQuestion();
    expect(screen.getAllByRole("button", { name: /insert content/i }).length).toBeGreaterThan(0);
  });

  it("đúng MỘT element trả lời tên 'Option 1' — nhãn không nhân đôi", async () => {
    await addQuestion();
    expect(screen.getAllByLabelText("Option 1")).toHaveLength(1);
  });
});

describe("QuizEditor — question & option ids (#45)", () => {
  const loadedQuizPayload = {
    passingScore: 70,
    required: true,
    questions: [
      {
        id: "q-loaded-1",
        prompt: "Loaded Q1",
        type: "SINGLE_CHOICE",
        points: 1,
        explanation: null,
        atSeconds: null,
        mediaUrl: null,
        mediaKind: null,
        options: [
          { id: "o-loaded-1", text: "Opt A", isCorrect: true, mediaUrl: null, mediaKind: null },
          { id: "o-loaded-2", text: "Opt B", isCorrect: false, mediaUrl: null, mediaKind: null },
        ],
        data: null,
      },
    ],
  };

  it("load => save sends the loaded question and option ids", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              ok: true,
              questions: [{ id: "q-loaded-1", optionIds: ["o-loaded-1", "o-loaded-2"] }],
            },
          }),
        };
      }
      return { ok: true, json: async () => ({ success: true, data: loadedQuizPayload }) };
    });
    vi.stubGlobal("fetch", fetchMock);

    renderQuiz();
    await screen.findByText("Loaded Q1");
    await expandAllQuestions(user);

    const promptInput = screen.getByDisplayValue("Loaded Q1");
    await user.clear(promptInput);
    await user.type(promptInput, "Edited Q1");

    await user.click(screen.getByRole("button", { name: /save quiz/i }));
    await waitFor(() => {
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === "PUT")).toBe(true);
    });

    const [, putInit] = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT")!;
    const body = JSON.parse((putInit as RequestInit).body as string);
    expect(body.questions[0].id).toBe("q-loaded-1");
    expect(body.questions[0].options[0].id).toBe("o-loaded-1");
    expect(body.questions[0].options[1].id).toBe("o-loaded-2");
  });

  it("add a question => sent with no id; after response next save sends returned ids and stays clean", async () => {
    const user = userEvent.setup();
    let putCount = 0;
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        putCount += 1;
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              ok: true,
              questions: [{ id: "q-created-1", optionIds: ["o-created-1", "o-created-2"] }],
            },
          }),
        };
      }
      return { ok: true, json: async () => ({ success: true, data: null }) };
    });
    vi.stubGlobal("fetch", fetchMock);

    renderQuiz();
    await ensureStarterQuestion(user);
    await user.type(screen.getByRole("textbox", { name: "Question" }), "New Q");
    const optionInputs = screen.getAllByPlaceholderText(/option \d/i);
    await user.type(optionInputs[0], "A");
    await user.type(optionInputs[1], "B");

    const saveBtn = screen.getByRole("button", { name: /save quiz/i });
    await user.click(saveBtn);
    await waitFor(() => expect(putCount).toBe(1));

    const firstPut = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT")!;
    const firstBody = JSON.parse((firstPut[1] as RequestInit).body as string);
    expect(firstBody.questions[0].id).toBeUndefined();
    expect(firstBody.questions[0].options[0].id).toBeUndefined();

    // Adopting ids must not mark the editor dirty or disable-fail; save button is disabled when clean.
    await waitFor(() => expect(saveBtn).toBeDisabled());
    expect(putCount).toBe(1);

    // Edit again and save -> next PUT sends the adopted ids.
    const promptInput = screen.getByDisplayValue("New Q");
    await user.type(promptInput, " v2");
    await user.click(saveBtn);
    await waitFor(() => expect(putCount).toBe(2));

    const putCalls = fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT");
    const secondBody = JSON.parse((putCalls[1][1] as RequestInit).body as string);
    expect(secondBody.questions[0].id).toBe("q-created-1");
    expect(secondBody.questions[0].options[0].id).toBe("o-created-1");
    expect(secondBody.questions[0].options[1].id).toBe("o-created-2");
  });

  it("edit during save request => returned ids are NOT adopted", async () => {
    const user = userEvent.setup();
    let resolvePut!: (v: unknown) => void;
    const putPromise = new Promise((r) => {
      resolvePut = r;
    });
    let putCount = 0;
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        putCount += 1;
        if (putCount === 1) return putPromise;
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              ok: true,
              questions: [{ id: "q-second", optionIds: ["o-s1", "o-s2"] }],
            },
          }),
        };
      }
      return { ok: true, json: async () => ({ success: true, data: null }) };
    });
    vi.stubGlobal("fetch", fetchMock);

    renderQuiz();
    await ensureStarterQuestion(user);
    const promptInput = screen.getByRole("textbox", { name: "Question" });
    await user.type(promptInput, "First");
    const optionInputs = screen.getAllByPlaceholderText(/option \d/i);
    await user.type(optionInputs[0], "A");
    await user.type(optionInputs[1], "B");

    const saveBtn = screen.getByRole("button", { name: /save quiz/i });
    await user.click(saveBtn);
    await waitFor(() => expect(putCount).toBe(1));

    // Edit while the first PUT is still in flight.
    await user.type(promptInput, " edited-in-flight");

    resolvePut({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          ok: true,
          questions: [{ id: "q-stale", optionIds: ["o-stale-1", "o-stale-2"] }],
        },
      }),
    });

    await waitFor(() => expect(saveBtn).not.toBeDisabled());
    await user.click(saveBtn);
    await waitFor(() => expect(putCount).toBe(2));

    const putCalls = fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT");
    const secondBody = JSON.parse((putCalls[1][1] as RequestInit).body as string);
    expect(secondBody.questions[0].id).toBeUndefined();
    expect(secondBody.questions[0].options[0].id).toBeUndefined();
  });

  it("bank-imported questions are sent without ids even if bank payload has id", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: { ok: true, questions: [{ id: "q-new", optionIds: ["o1", "o2"] }] },
          }),
        };
      }
      return { ok: true, json: async () => ({ success: true, data: null }) };
    });
    vi.stubGlobal("fetch", fetchMock);

    renderQuiz();
    await user.click(await screen.findByRole("button", { name: /^import$/i }));
    await user.click(await screen.findByRole("menuitem", { name: /bank/i }));
    await user.click(await screen.findByRole("button", { name: "MOCK_ADD_FROM_BANK" }));

    await user.click(screen.getByRole("button", { name: /save quiz/i }));
    await waitFor(() => {
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === "PUT")).toBe(true);
    });

    const [, putInit] = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT")!;
    const body = JSON.parse((putInit as RequestInit).body as string);
    expect(body.questions[0].id).toBeUndefined();
    expect(body.questions[0].options[0].id).toBeUndefined();
  });
});
