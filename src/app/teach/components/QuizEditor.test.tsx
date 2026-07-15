import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import QuizEditor from "./QuizEditor";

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
    requiredPlan: null,
  }),
}));

// jsdom lacks DOMMatrix; a transitive import can touch pdfjs-dist.
vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {}, version: "test" }));

// Stub heavy children — this batch restyles the shell chrome, not these panels.
vi.mock("./ChartQuestionFields", () => ({
  default: () => <div data-testid="chart-fields" />,
  chartDraftIssues: () => [],
  emptyChartData: () => ({}),
  normalizeChartData: (d: unknown) => d,
  toWireChart: (d: unknown) => d,
}));
vi.mock("./BankPickerDialog", () => ({ default: () => null }));
vi.mock("@/components/Media/ImagePickerDialog", () => ({ default: () => null }));
vi.mock("@/components/quiz/MathInputDialog", () => ({ default: () => null }));
vi.mock("@/components/content/VideoEmbed", () => ({ default: () => null }));
vi.mock("@/components/BlockEditor/render/MathText", () => ({
  default: () => null,
  hasMath: () => false,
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
  it("renders Import-docx as a secondary ModernButton and From-bank as ghost", async () => {
    renderQuiz();
    // The help tooltip shares the "Import from .docx" aria-label; pick the real
    // ModernButton (the only one carrying data-variant).
    const importCandidates = await screen.findAllByRole("button", { name: /import from \.docx/i });
    const importBtn = importCandidates.find((b) => b.getAttribute("data-variant"));
    expect(importBtn).toHaveAttribute("data-variant", "secondary");
    const bankBtn = screen.getByRole("button", { name: /add from bank/i });
    expect(bankBtn).toHaveAttribute("data-variant", "ghost");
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
    renderQuiz();
    const add = await screen.findByRole("button", { name: /add question/i });
    expect(add).toHaveAttribute("data-variant", "ghost");
  });

  it("opens the insert menu with a formula action from a question card", async () => {
    const user = userEvent.setup();
    renderQuiz();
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
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => fillBlankQuiz })),
    );
    renderQuiz();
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
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => matchingQuiz })),
    );
    renderQuiz();
    expect(await screen.findByText("Pair 1")).toBeInTheDocument();
    expect(screen.getByText("Pair 2")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Hanoi")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Vietnam")).toBeInTheDocument();
    expect(screen.getByText(/score each correct pair/i)).toBeInTheDocument();
  });
});

// Switching the "Type" select re-renders the per-type answer editor. Each test
// opens the top-level question's type combobox (the only one present until a
// GROUP child adds a second) and picks the target type's option.
async function switchType(label: string) {
  const combo = screen.getAllByRole("combobox")[0];
  fireEvent.mouseDown(combo);
  fireEvent.click(await screen.findByRole("option", { name: label }));
}

describe("QuizEditor question-type switching", () => {
  it("switches to Multiple choice and renders checkboxes", async () => {
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    await switchType("Multiple choice");
    expect(screen.getAllByRole("checkbox").length).toBeGreaterThan(0);
  });

  it("switches to True / False and renders a true/false row per option", async () => {
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    await switchType("True / False");
    expect(screen.getByText("True")).toBeInTheDocument();
  });

  it("switches to Fill in the blank and renders the blanks editor", async () => {
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    await switchType("Fill in the blank");
    expect(await screen.findByText("Blank 1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /add blank/i })).toBeInTheDocument();
  });

  it("switches to Matching and renders two default pairs", async () => {
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    await switchType("Matching");
    expect(await screen.findByText("Pair 1")).toBeInTheDocument();
    expect(screen.getByText("Pair 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /add pair/i })).toBeInTheDocument();
  });

  it("allows switching to Classification when interactive_classification is unlocked", async () => {
    flags.classify = true;
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    await switchType("Classification (drag into groups)");
    expect(await screen.findByText("Categories (bins)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /add category/i })).toBeInTheDocument();
    expect(openUpgradeMock).not.toHaveBeenCalled();
  });

  it("blocks switching to Classification and opens the upgrade modal when locked", async () => {
    flags.classify = false;
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    await switchType("Classification (drag into groups)");
    expect(openUpgradeMock).toHaveBeenCalledWith("interactive_classification");
    // Type didn't actually change — still on the default single-choice editor.
    expect(screen.queryByText("Categories (bins)")).not.toBeInTheDocument();
  });

  it("allows switching to Question group when question_groups is unlocked, reusing the shared field components (D-187)", async () => {
    flags.group = true;
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    await switchType("Question group (multiple sub-exercises)");
    expect(await screen.findByText("Sub-exercise 1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /add sub-exercise/i })).toBeInTheDocument();
    // The default child is SINGLE_CHOICE and renders through the same ModernTextField
    // prompt + ChoiceOptionsFields used at the top level — not a private duplicate —
    // so there are now two "Question" prompt fields (top-level + child).
    expect(screen.getAllByLabelText(/question/i).length).toBeGreaterThanOrEqual(2);
    expect(openUpgradeMock).not.toHaveBeenCalled();
  });

  it("blocks switching to Question group and opens the upgrade modal when locked", async () => {
    flags.group = false;
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    await switchType("Question group (multiple sub-exercises)");
    expect(openUpgradeMock).toHaveBeenCalledWith("question_groups");
    expect(screen.queryByText("Sub-exercise 1")).not.toBeInTheDocument();
  });
});

describe("QuizEditor add/delete question", () => {
  it("adds a new question card", async () => {
    const user = userEvent.setup();
    renderQuiz();
    const add = await screen.findByRole("button", { name: /add question/i });
    await user.click(add);
    expect(await screen.findByText("Question 2")).toBeInTheDocument();
  });

  it("disables delete when only one question remains", async () => {
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    // The per-question delete icon button has no accessible name; it's the only
    // error-colored icon button while a single question card is rendered.
    const deleteBtn = document.querySelector(".MuiIconButton-colorError");
    expect(deleteBtn).toBeDisabled();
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
    await screen.findByRole("button", { name: /add question/i });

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
  });

  it("surfaces a validation error and does not save when the prompt is empty", async () => {
    const user = userEvent.setup();
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    const optionInputs = screen.getAllByPlaceholderText(/option \d/i);
    await user.type(optionInputs[0], "4");
    await user.type(optionInputs[1], "5");
    const save = screen.getByRole("button", { name: /save quiz/i });
    await user.click(save);
    expect(await screen.findByText(/validation failed/i)).toBeInTheDocument();
  });
});
