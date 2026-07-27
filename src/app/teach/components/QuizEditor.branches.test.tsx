import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import QuizEditor from "./QuizEditor";
import {
  ensureStarterQuestion,
  expandLoadedQuiz,
  switchType,
} from "./quizEditorTestUtils";

// `useRouter` comes from nextjs-toploader/app (not next/navigation).
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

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
// QuizEditor's media/chart/classification/group/random-pool gates resolve on
// the course OWNER's tier via useOwnerFeature (D-203/BUG#5), not useFeature —
// mirror the same `flags` so existing tests keep exercising the
// locked/unlocked branches the way they did before the switch.
vi.mock("@/contexts/OwnerEntitlementContext", () => ({
  useOwnerFeature: (key: string) =>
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
}));

vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {}, version: "test" }));

vi.mock("./ChartQuestionFields", () => ({
  default: () => <div data-testid="chart-fields" />,
  chartDraftIssues: () => [],
  emptyChartData: () => ({}),
  normalizeChartData: (d: unknown) => d,
  toWireChart: (d: unknown) => d,
}));
// Capture BankPickerDialog's props so a test can invoke `onAdd` the way the
// bank picker does when the teacher confirms a selection.
const bankProps = vi.hoisted(() => {
  const captured: { current: { onAdd: (rows: unknown[]) => void } | null } = { current: null };
  return Object.assign(() => captured.current!, { captured });
});
vi.mock("./BankPickerDialog", () => ({
  default: (props: { onAdd: (rows: unknown[]) => void }) => {
    bankProps.captured.current = props;
    return null;
  },
}));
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
  bankProps.captured.current = null;
  // Empty quiz → renders enabled with one starter question.
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({ success: true, data: null }) })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("QuizEditor exam-settings validation", () => {
  it("flags a non-integer time limit and does not PUT", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: null }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    renderQuiz();
    await ensureStarterQuestion();

    const timeField = screen.getByRole("spinbutton", { name: /time limit/i });
    await user.type(timeField, "1.5");
    await user.click(screen.getByRole("button", { name: /save quiz/i }));

    expect(await screen.findByText("Time limit must be greater than 0.")).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => (init as RequestInit)?.method === "PUT")).toBe(
      false,
    );
  });

  it("rejects a pool size larger than the question count", async () => {
    const user = userEvent.setup();
    renderQuiz();
    await ensureStarterQuestion();

    const pool = screen.getByRole("spinbutton", { name: /questions drawn per attempt/i });
    await user.type(pool, "5");
    await user.click(screen.getByRole("button", { name: /save quiz/i }));

    expect(
      await screen.findByText("Pool size cannot exceed total questions (1)."),
    ).toBeInTheDocument();
  });

  it("rejects a positive-but-zero pool size", async () => {
    const user = userEvent.setup();
    renderQuiz();
    await ensureStarterQuestion();
    const pool = screen.getByRole("spinbutton", { name: /questions drawn per attempt/i });
    await user.type(pool, "0");
    await user.click(screen.getByRole("button", { name: /save quiz/i }));
    expect(await screen.findByText("Pool size must be greater than 0.")).toBeInTheDocument();
  });

  it("rejects a non-integer passing score", async () => {
    // setPassingScore clamps into 0–100, so out-of-range is unreachable from the
    // UI — but a fractional value still trips the !Number.isInteger arm.
    const user = userEvent.setup();
    renderQuiz();
    await ensureStarterQuestion();
    const score = screen.getByRole("spinbutton", { name: /passing score/i });
    fireEvent.change(score, { target: { value: "50.5" } });
    await user.click(screen.getByRole("button", { name: /save quiz/i }));
    expect(await screen.findByText("Passing score must be between 0 and 100.")).toBeInTheDocument();
  });
});

describe("QuizEditor per-type save validation", () => {
  it("MATCHING: flags empty left/right items", async () => {
    const user = userEvent.setup();
    renderQuiz();
    await ensureStarterQuestion();
    await user.type(screen.getByRole("textbox", { name: "Question" }), "Match capitals");
    await switchType("Matching");
    await screen.findByText("Pair 1");
    await user.click(screen.getByRole("button", { name: /save quiz/i }));
    // Two empty pairs → the same message renders per pair; assert at least one.
    expect((await screen.findAllByText("Left matching item is required.")).length).toBeGreaterThan(
      0,
    );
    expect(screen.getAllByText("Right matching item is required.").length).toBeGreaterThan(0);
  });

  it("CLASSIFICATION: blocks save when categories/answers are incomplete", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: null }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    renderQuiz();
    await ensureStarterQuestion();
    await user.type(screen.getByRole("textbox", { name: "Question" }), "Sort things");
    await switchType("Classification (drag into groups)");
    await screen.findByText("Categories (bins)");
    await user.click(screen.getByRole("button", { name: /save quiz/i }));
    expect(
      await screen.findByText("Validation failed. Please check the marked fields."),
    ).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => (init as RequestInit)?.method === "PUT")).toBe(
      false,
    );
  });

  it(
    "GROUP: blocks save when the default child is incomplete",
    async () => {
      // Wire-load a GROUP with one empty SINGLE_CHOICE child — avoids type-dialog
      // round-trips that starve under full-suite + v8 coverage.
      const fetchMock = vi.fn(async () => ({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            passingScore: 70,
            required: true,
            questions: [
              {
                prompt: "Read then answer",
                type: "GROUP",
                points: 1,
                explanation: null,
                atSeconds: null,
                options: [],
                data: {
                  group: {
                    stimulus: "",
                    children: [
                      {
                        id: "c1",
                        prompt: "",
                        type: "SINGLE_CHOICE",
                        points: 1,
                        options: [
                          { text: "", isCorrect: false },
                          { text: "", isCorrect: false },
                        ],
                      },
                    ],
                  },
                },
              },
            ],
          },
        }),
      }));
      vi.stubGlobal("fetch", fetchMock);
      renderQuiz();
      await expandLoadedQuiz();
      await screen.findByDisplayValue("Read then answer");

      // Dirty so Save enables.
      fireEvent.change(screen.getByDisplayValue("Read then answer"), {
        target: { value: "Read then answer!" },
      });
      fireEvent.click(screen.getByRole("button", { name: /save quiz/i }));
      expect(
        await screen.findByText("Validation failed. Please check the marked fields."),
      ).toBeInTheDocument();
      expect(fetchMock.mock.calls.some(([, init]) => (init as RequestInit)?.method === "PUT")).toBe(
        false,
      );
    },
    60_000,
  );
});

describe("QuizEditor save error surfacing", () => {
  it("shows the server error when the PUT fails", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        return { ok: false, json: async () => ({ success: false, error: "Server exploded" }) };
      }
      return { ok: true, json: async () => ({ success: true, data: null }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    renderQuiz();
    await ensureStarterQuestion();
    await user.type(screen.getByRole("textbox", { name: "Question" }), "2 + 2 = ?");
    const opts = screen.getAllByPlaceholderText(/option \d/i);
    await user.type(opts[0], "4");
    await user.type(opts[1], "5");
    // Mark a correct answer (first radio) so the choice validation passes.
    await user.click(screen.getAllByRole("radio")[0]);
    await user.click(screen.getByRole("button", { name: /save quiz/i }));
    expect(await screen.findByText("Server exploded")).toBeInTheDocument();
  });
});

describe("QuizEditor docx import", () => {
  function fileInput(container: HTMLElement) {
    return container.querySelector('input[type="file"]') as HTMLInputElement;
  }

  it("imports questions and surfaces warnings on success", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes("/import-docx") && init?.method === "POST") {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              questions: [
                {
                  prompt: "Imported Q1",
                  type: "SINGLE_CHOICE",
                  points: 1,
                  explanation: "",
                  options: [
                    { text: "A", isCorrect: true },
                    { text: "B", isCorrect: false },
                  ],
                },
              ],
              warnings: [{ code: "noAnswer", params: { number: 2 } }],
            },
          }),
        };
      }
      return { ok: true, json: async () => ({ success: true, data: null }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    const { container } = renderQuiz();
    await ensureStarterQuestion();

    const file = new File(["x"], "quiz.docx", {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    fireEvent.change(fileInput(container), { target: { files: [file] } });

    expect(await screen.findByDisplayValue("Imported Q1")).toBeInTheDocument();
    // The warnings alert lists each note.
    expect(screen.getByText(/Imported with 1 note/i)).toBeInTheDocument();
  });

  it("shows an error banner when the import fails", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes("/import-docx") && init?.method === "POST") {
        return { ok: false, json: async () => ({ success: false, error: "Bad file" }) };
      }
      return { ok: true, json: async () => ({ success: true, data: null }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    const { container } = renderQuiz();
    await ensureStarterQuestion();

    const file = new File(["x"], "quiz.docx", {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    fireEvent.change(fileInput(container), { target: { files: [file] } });

    expect(await screen.findByText("Bad file")).toBeInTheDocument();
  });

  it("asks to confirm a replace when the builder already has content", async () => {
    const user = userEvent.setup();
    const { container } = renderQuiz();
    await ensureStarterQuestion();
    // Give the starter question content so `hasContent` is true.
    await user.type(screen.getByRole("textbox", { name: "Question" }), "Existing question");

    const file = new File(["x"], "quiz.docx", {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    fireEvent.change(fileInput(container), { target: { files: [file] } });

    expect(await screen.findByText("Replace questions?")).toBeInTheDocument();
  });

  it("opens the upgrade modal when import is locked", async () => {
    flags.importDocx = false;
    const user = userEvent.setup();
    renderQuiz();
    const importCandidates = await screen.findAllByRole("button", { name: /import from \.docx/i });
    const importBtn = importCandidates.find((b) => b.getAttribute("data-variant"))!;
    await user.click(importBtn);
    expect(openUpgradeMock).toHaveBeenCalledWith("quiz_import_docx");
  });
});

describe("QuizEditor add-from-bank", () => {
  it("appends mapped bank questions and toasts the count", async () => {
    renderQuiz();
    await ensureStarterQuestion();
    // The starter question is empty → adding replaces it with the bank rows.
    const picked = [
      {
        prompt: "Bank question one",
        type: "SINGLE_CHOICE",
        points: 1,
        explanation: null,
        atSeconds: null,
        mediaUrl: null,
        mediaKind: null,
        options: [
          { text: "A", isCorrect: true, mediaUrl: null, mediaKind: null },
          { text: "B", isCorrect: false, mediaUrl: null, mediaKind: null },
        ],
        data: null,
      },
    ];
    const dialog = bankProps();
    dialog.onAdd(picked);

    expect(await screen.findByDisplayValue("Bank question one")).toBeInTheDocument();
    expect(screen.getByText("Added 1 questions")).toBeInTheDocument();
  });
});

describe("QuizEditor pool-size lock", () => {
  it("disables the pool + shuffle controls and shows an upgrade CTA when locked", async () => {
    flags.randomPool = false;
    renderQuiz();
    const locked = await screen.findByRole("button", {
      name: /upgrade to shuffle & draw random questions/i,
    });
    expect(locked).toBeInTheDocument();
    // The shuffle switches are disabled (MUI Switch exposes role "switch").
    const shuffle = screen.getByRole("switch", { name: /shuffle question order/i });
    expect(shuffle).toBeDisabled();
  });
});

describe("QuizEditor add/remove options", () => {
  it("adds a third option and then removes it", async () => {
    const user = userEvent.setup();
    renderQuiz();
    await ensureStarterQuestion();
    await user.click(screen.getByRole("button", { name: /add option/i }));
    let opts = screen.getAllByPlaceholderText(/option \d/i);
    expect(opts).toHaveLength(3);
    // Delete the third option (its error-colored icon button is now enabled).
    const deletes = screen
      .getAllByRole("button")
      .filter((b) => b.classList.contains("MuiIconButton-colorError"));
    await user.click(deletes[deletes.length - 1]);
    opts = screen.getAllByPlaceholderText(/option \d/i);
    expect(opts).toHaveLength(2);
  });
});
