import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import QuizEditor from "./QuizEditor";

// Two bugs fixed here:
//
// BUG #3 — CLASSIFICATION & GROUP save-errors never self-cleared on edit.
// `updateQuestion`'s stale-error sweep had a branch for prompt/blanks/pairs/
// options/chart, but none for `patch.classification` or `patch.group`, so a
// failed-save error stuck around forever even after the teacher edited the
// very field the error was about.
//
// BUG #4 — `.docx` import silently overwrote non-choice content (e.g. real
// MATCHING pairs with an empty top-level prompt) without the "Replace
// questions?" confirm, because `hasContent` only ever looked at
// `prompt`/`options`.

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

const chartFlags = vi.hoisted(() => ({ issues: [] as string[] }));
vi.mock("./ChartQuestionFields", () => ({
  default: ({ chart, onChange }: { chart: unknown; onChange: (c: unknown) => void }) => (
    <div data-testid="chart-fields">
      <button onClick={() => onChange({ ...(chart as Record<string, unknown>), _edited: true })}>
        MOCK_EDIT_CHART
      </button>
    </div>
  ),
  chartDraftIssues: () => chartFlags.issues,
  emptyChartData: () => ({ kind: "PIE", series: [], distractors: [] }),
  normalizeChartData: (d: unknown) => d,
  toWireChart: (d: unknown) => d,
}));

vi.mock("./BankPickerDialog", () => ({
  default: () => null,
}));

vi.mock("@/components/Media/ImagePickerDialog", () => ({
  default: () => null,
}));
vi.mock("@/components/Media/AudioSourceDialog", () => ({
  default: () => null,
}));
vi.mock("@/components/quiz/MathInputDialog", () => ({
  default: () => null,
}));
vi.mock("@/components/content/VideoEmbed", () => ({
  default: ({ url }: { url: string }) => <div data-testid="video-embed-mock">{url}</div>,
}));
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

async function switchComboAt(index: number, label: string) {
  const combo = screen.getAllByRole("combobox")[index];
  fireEvent.mouseDown(combo);
  fireEvent.click(await screen.findByRole("option", { name: label }));
}

function saveBtn() {
  return screen.getByRole("button", { name: /save quiz/i });
}

function stub(json: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => json })),
  );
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
  stub({ success: true, data: null });
});

afterEach(() => vi.unstubAllGlobals());

// ─── BUG #3a: CLASSIFICATION save-error self-clears on edit ───────────────
describe("QuizEditor — CLASSIFICATION save-error self-clears on edit", () => {
  it("clears the stale classification error the moment any classification field is edited", async () => {
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    fireEvent.change(screen.getByRole("textbox", { name: "Question" }), {
      target: { value: "Sort" },
    });
    await switchComboAt(0, "Classification (drag into groups)");
    await screen.findByText("Categories (bins)");

    fireEvent.click(saveBtn());
    expect(
      await screen.findByText("Add ≥2 named categories and at least one answer."),
    ).toBeInTheDocument();

    const names = screen.getAllByPlaceholderText("Category name");
    fireEvent.change(names[0], { target: { value: "Even" } });

    // BUG-FIXED: updateQuestion's stale-error sweep now clears
    // `q_${qi}_classification` on ANY classification patch (previously there
    // was no branch at all for `patch.classification`), matching the same
    // clear-on-any-edit behavior already used for prompt/blanks/pairs/options/
    // chart — even though the draft isn't fully valid yet (still only 1 of 2
    // categories labelled, no cards).
    expect(
      screen.queryByText("Add ≥2 named categories and at least one answer."),
    ).not.toBeInTheDocument();
  });
});

// ─── BUG #3b: GROUP save-error self-clears on edit ─────────────────────────
describe("QuizEditor — GROUP save-error self-clears on edit", () => {
  it("clears the stale group error the moment a child field is edited", async () => {
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    fireEvent.change(screen.getByRole("textbox", { name: "Question" }), {
      target: { value: "Passage" },
    });
    await switchComboAt(0, "Question group (multiple sub-exercises)");
    await screen.findByText("Sub-exercise 1");

    fireEvent.click(saveBtn());
    expect(
      await screen.findByText("One or more sub-exercises are incomplete."),
    ).toBeInTheDocument();

    // prompts[0] is the GROUP question's own top-level prompt, prompts[1] is
    // sub-exercise 1's prompt (each child renders through the same "Question"
    // labelled field).
    const prompts = screen.getAllByRole("textbox", { name: "Question" });
    fireEvent.change(prompts[1], { target: { value: "Pick one" } });

    // BUG-FIXED: updateQuestion's stale-error sweep now clears `q_${qi}_group`
    // on ANY group patch (previously there was no branch at all for
    // `patch.group`), matching every other question type.
    expect(
      screen.queryByText("One or more sub-exercises are incomplete."),
    ).not.toBeInTheDocument();
  });
});

// ─── BUG #4: docx import content-detection covers non-choice content ──────
describe("QuizEditor — docx import content-detection (hasContent)", () => {
  function fileInput(container: HTMLElement) {
    return container.querySelector('input[type="file"]') as HTMLInputElement;
  }
  const docxFile = () =>
    new File(["x"], "quiz.docx", {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });

  it("shows the Replace-confirm dialog when only MATCHING pairs hold real content (prompt still empty)", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("/import-docx")) {
        return { ok: true, json: async () => ({ success: true, data: { questions: [] } }) };
      }
      return { ok: true, json: async () => ({ success: true, data: null }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    const { container } = renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    await switchComboAt(0, "Matching");
    await screen.findByText("Pair 1");

    const lefts = screen.getAllByPlaceholderText("Left item");
    const rights = screen.getAllByPlaceholderText("Right item");
    fireEvent.change(lefts[0], { target: { value: "Hanoi" } });
    fireEvent.change(rights[0], { target: { value: "Vietnam" } });
    // The top-level prompt (and all options) are still untouched/empty.

    fireEvent.change(fileInput(container), { target: { files: [docxFile()] } });

    // BUG-FIXED: `hasContent` now also detects real content in `pairs` (and
    // blanks/classification/group/chart), so it no longer reports `false`
    // just because prompt+options are empty — the confirm dialog must appear
    // instead of importing (and silently discarding the pairs) immediately.
    expect(await screen.findByRole("button", { name: "Replace" })).toBeInTheDocument();
    // Nothing has been imported yet — the pairs are still there.
    expect(screen.getByDisplayValue("Hanoi")).toBeInTheDocument();
  });

  it("still imports immediately (no confirm) when the quiz truly has no content", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("/import-docx")) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              questions: [
                {
                  prompt: "Imported",
                  type: "SINGLE_CHOICE",
                  points: 1,
                  explanation: "",
                  options: [
                    { text: "A", isCorrect: true },
                    { text: "B", isCorrect: false },
                  ],
                },
              ],
            },
          }),
        };
      }
      return { ok: true, json: async () => ({ success: true, data: null }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    const { container } = renderQuiz();
    await screen.findByRole("button", { name: /add question/i });

    fireEvent.change(fileInput(container), { target: { files: [docxFile()] } });
    expect(await screen.findByDisplayValue("Imported")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Replace" })).not.toBeInTheDocument();
  });
});
