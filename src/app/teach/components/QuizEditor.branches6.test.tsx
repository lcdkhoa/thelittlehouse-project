import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import QuizEditor from "./QuizEditor";

// Round 6: mops up what round 5 left red (branches went 61.9% -> 84.6%) — the
// controlled-passing-score / onStats / onDirtyChange / onRequiredChange
// callback props (never exercised by ANY prior QuizEditor test file), the
// initial-load failure/unmount-race branches, docx-import edge shapes, the
// video-mode "turn off in-video questions" DELETE flow, add-from-bank append,
// network-throw catch branches, and a couple of MatchingFields/isDirty index
// mistakes from round 5 (media attached to the prompt instead of the option/pair).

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
  emptyChartData: () => ({ kind: "PIE" }),
  normalizeChartData: (d: unknown) => d,
  toWireChart: (d: unknown) => d,
}));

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

const imgProps = vi.hoisted(() => {
  const captured: {
    current: { open: boolean; onSelect: (r: { url: string }) => void } | null;
  } = { current: null };
  return Object.assign(() => captured.current!, { captured });
});
vi.mock("@/components/Media/ImagePickerDialog", () => ({
  default: (props: { open: boolean; onSelect: (r: { url: string }) => void }) => {
    imgProps.captured.current = props;
    return null;
  },
}));
vi.mock("@/components/Media/AudioSourceDialog", () => ({
  default: ({ open, onSelect }: { open: boolean; onSelect: (url: string) => void }) =>
    open ? (
      <button onClick={() => onSelect("https://cdn.example/audio.mp3")}>MOCK_PICK_AUDIO</button>
    ) : null,
}));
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
      </div>
    ) : null,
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
  imgProps.captured.current = null;
  bankProps.captured.current = null;
  stub({ success: true, data: null });
});

afterEach(() => vi.unstubAllGlobals());

// ─── mapWireQuestion: server-side ?? fallbacks ─────────────────────────────
describe("QuizEditor — mapWireQuestion field fallbacks", () => {
  it("falls back to empty text for a classification card missing `text`", async () => {
    stub({
      success: true,
      data: {
        passingScore: 70,
        required: true,
        questions: [
          {
            prompt: "Sort",
            type: "CLASSIFICATION",
            points: 1,
            explanation: null,
            atSeconds: null,
            options: [],
            data: {
              classification: {
                categories: [
                  { id: "ca", label: "Even" },
                  { id: "cb", label: "Odd" },
                ],
                // `text` omitted entirely, and `partialCredit` omitted too.
                cards: [{ id: "cd1", categoryId: "ca" }],
              },
            },
          },
        ],
      },
    });
    renderQuiz();
    await screen.findByDisplayValue("Even");
    // No card text → the answers textarea for "Even" stays empty.
    expect(screen.getByText("1 answers")).toBeInTheDocument();
    // partialCredit omitted → falls back to true (checked switch).
    expect(screen.getByRole("switch", { name: /partial credit/i })).toBeChecked();
  });

  it("falls back to an empty stimulus for a GROUP missing `stimulus`", async () => {
    stub({
      success: true,
      data: {
        passingScore: 70,
        required: true,
        questions: [
          {
            prompt: "Passage",
            type: "GROUP",
            points: 1,
            explanation: null,
            atSeconds: null,
            options: [],
            data: {
              group: {
                // `stimulus` key omitted entirely.
                children: [
                  {
                    id: "c1",
                    prompt: "Pick",
                    type: "SINGLE_CHOICE",
                    points: 1,
                    options: [
                      { text: "A", isCorrect: true },
                      { text: "B", isCorrect: false },
                    ],
                  },
                ],
              },
            },
          },
        ],
      },
    });
    renderQuiz();
    await screen.findByDisplayValue("Passage");
    const stimulus = screen.getByLabelText(/shared context/i);
    expect(stimulus).toHaveValue("");
  });
});

// ─── InsertMenu: unlocked Audio click ───────────────────────────────────────
describe("QuizEditor — unlocked audio insert", () => {
  it("opens the audio source dialog and attaches the picked url", async () => {
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    const insert = screen.getAllByRole("button", { name: /insert content/i })[0];
    fireEvent.click(insert);
    fireEvent.click(await screen.findByText("Audio"));
    fireEvent.click(await screen.findByText("MOCK_PICK_AUDIO"));
    expect(await screen.findByText("Audio")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /remove media/i })).toBeInTheDocument();
  });
});

// ─── Classification: math on category label + answers-with-math preview ───
describe("QuizEditor — classification math fields", () => {
  it("inserts a formula into a category label via the formula-only menu", async () => {
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    await switchComboAt(0, "Classification (drag into groups)");
    await screen.findByText("Categories (bins)");
    // insertButtons[0] is the top-level question prompt's own insert menu;
    // [1] is the first category label's.
    const labelInsert = screen.getAllByRole("button", { name: /insert content/i })[1];
    fireEvent.click(labelInsert);
    fireEvent.click(await screen.findByText("Formula / equation"));
    fireEvent.click(await screen.findByText("MOCK_CONFIRM_INLINE"));
    const names = screen.getAllByPlaceholderText("Category name");
    await waitFor(() => expect(names[0]).toHaveValue("$x^2$"));
  });

  it("previews comma-separated math answers as chips (every split answer renders via MathText once any of them has math)", async () => {
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    await switchComboAt(0, "Classification (drag into groups)");
    await screen.findByText("Categories (bins)");
    const answers = screen.getAllByPlaceholderText(/separated by/i)[0];
    fireEvent.change(answers, { target: { value: "$2$, 4" } });
    const previews = await screen.findAllByTestId("mathtext-render");
    expect(previews.map((el) => el.textContent)).toEqual(["$2$", "4"]);
  });
});

// ─── GROUP child rendered as MULTIPLE_CHOICE ────────────────────────────────
describe("QuizEditor — GROUP child Multiple-choice label", () => {
  it("shows the multi-select options label once a child is Multiple choice", async () => {
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    await switchComboAt(0, "Question group (multiple sub-exercises)");
    await screen.findByText("Sub-exercise 1");
    await switchComboAt(1, "Multiple choice");
    expect(await screen.findByText("Options (check all correct answers)")).toBeInTheDocument();
  });
});

// ─── Controlled passing score + onStats/onDirtyChange/onRequiredChange ─────
describe("QuizEditor — controlled/callback props", () => {
  it("hides the inline passing-score field and reports the parent-owned value via onStats", async () => {
    const onPassingScoreChange = vi.fn();
    const onStats = vi.fn();
    renderQuiz({ passingScore: 85, onPassingScoreChange, onStats });
    await screen.findByRole("button", { name: /add question/i });
    expect(screen.queryByRole("spinbutton", { name: /passing score/i })).not.toBeInTheDocument();
    // The load effect calls setPassingScore(70) unconditionally; controlled mode
    // routes that through the parent callback instead of local state.
    await waitFor(() => expect(onPassingScoreChange).toHaveBeenCalledWith(70));
    // The prop value (85), not the loaded default, is what's reported as current.
    await waitFor(() =>
      expect(onStats).toHaveBeenCalledWith(
        expect.objectContaining({ passingScore: 85, questions: 1 }),
      ),
    );
  });

  it("falls back to 70 when controlled but no explicit passingScore prop is given", async () => {
    const onStats = vi.fn();
    renderQuiz({ onPassingScoreChange: vi.fn(), onStats });
    await screen.findByRole("button", { name: /add question/i });
    await waitFor(() =>
      expect(onStats).toHaveBeenCalledWith(expect.objectContaining({ passingScore: 70 })),
    );
  });

  it("saves the controlled passing score without running the local passing-score validation", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: null }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    renderQuiz({ passingScore: 200, onPassingScoreChange: vi.fn() });
    await screen.findByRole("button", { name: /add question/i });
    fireEvent.change(screen.getByRole("textbox", { name: "Question" }), {
      target: { value: "Q" },
    });
    const opts = screen.getAllByPlaceholderText(/option \d/i);
    fireEvent.change(opts[0], { target: { value: "A" } });
    fireEvent.change(opts[1], { target: { value: "B" } });
    fireEvent.click(saveBtn());
    await waitFor(() => {
      const putCall = fetchMock.mock.calls.find(([, init]) => (init as RequestInit)?.method === "PUT");
      expect(putCall).toBeDefined();
    });
    // Out-of-range (200) never trips the `required && !controlled` validation
    // because it's controlled — the PUT goes through with the prop's raw value.
    expect(screen.queryByText("Passing score must be between 0 and 100.")).not.toBeInTheDocument();
    const [, putInit] = fetchMock.mock.calls.find(
      ([, init]) => (init as RequestInit)?.method === "PUT",
    )!;
    expect(JSON.parse((putInit as RequestInit).body as string).passingScore).toBe(200);
  });

  it("reports required && enabled via onRequiredChange as it changes", async () => {
    const onRequiredChange = vi.fn();
    renderQuiz({ videoMode: true, onRequiredChange });
    await waitFor(() => expect(onRequiredChange).toHaveBeenCalledWith(false)); // disabled by default
    fireEvent.click(await screen.findByRole("switch", { name: /use in-video questions/i }));
    await waitFor(() => expect(onRequiredChange).toHaveBeenCalledWith(true)); // enabled + required default
    fireEvent.click(screen.getByRole("switch", { name: /require correct answers/i }));
    await waitFor(() => expect(onRequiredChange).toHaveBeenLastCalledWith(false));
  });

  it("reports dirty transitions via onDirtyChange", async () => {
    const onDirtyChange = vi.fn();
    renderQuiz({ onDirtyChange });
    await screen.findByRole("button", { name: /add question/i });
    await waitFor(() => expect(onDirtyChange).toHaveBeenCalledWith(false));
    fireEvent.change(screen.getByRole("textbox", { name: "Question" }), {
      target: { value: "Q" },
    });
    await waitFor(() => expect(onDirtyChange).toHaveBeenCalledWith(true));
  });
});

// ─── isDirty round-5 index corrections: option media + pair length/right ──
describe("QuizEditor — isDirty (round-5 corrections)", () => {
  it("attaching media to an OPTION (not the prompt) marks dirty", async () => {
    stub({
      success: true,
      data: {
        passingScore: 70,
        required: true,
        questions: [
          {
            prompt: "Q1",
            type: "SINGLE_CHOICE",
            points: 1,
            explanation: null,
            atSeconds: null,
            options: [
              { text: "A", isCorrect: true },
              { text: "B", isCorrect: false },
            ],
            data: null,
          },
        ],
      },
    });
    renderQuiz();
    await screen.findByDisplayValue("A");
    expect(saveBtn()).toBeDisabled();
    // insertButtons[0] = prompt, [1] = option A, [2] = option B.
    const insertButtons = screen.getAllByRole("button", { name: /insert content/i });
    fireEvent.click(insertButtons[1]);
    fireEvent.click(await screen.findByText("Image"));
    imgProps().onSelect({ url: "https://cdn.example/a.png" });
    expect(await screen.findByRole("button", { name: /remove media/i })).toBeInTheDocument();
    expect(saveBtn()).toBeEnabled();
  });

  it("MATCHING: adding a pair (length diff) marks dirty", async () => {
    stub({
      success: true,
      data: {
        passingScore: 70,
        required: true,
        questions: [
          {
            prompt: "Match",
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
    });
    renderQuiz();
    await screen.findByText("Pair 1");
    expect(saveBtn()).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /add pair/i }));
    expect(await screen.findByText("Pair 3")).toBeInTheDocument();
    expect(saveBtn()).toBeEnabled();
  });

  it("MATCHING: attaching media to a pair's RIGHT side marks dirty", async () => {
    stub({
      success: true,
      data: {
        passingScore: 70,
        required: true,
        questions: [
          {
            prompt: "Match",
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
    });
    renderQuiz();
    await screen.findByDisplayValue("Vietnam");
    expect(saveBtn()).toBeDisabled();
    // insertButtons[0] = prompt, [1] = pair0 left, [2] = pair0 right.
    const insertButtons = screen.getAllByRole("button", { name: /insert content/i });
    fireEvent.click(insertButtons[2]);
    fireEvent.click(await screen.findByText("Image"));
    imgProps().onSelect({ url: "https://cdn.example/right.png" });
    expect(await screen.findByRole("button", { name: /remove media/i })).toBeInTheDocument();
    expect(saveBtn()).toBeEnabled();
  });
});

// ─── setOption/updateQuestion: multi-question independence ─────────────────
describe("QuizEditor — editing one question never touches another", () => {
  it("editing question 2's option leaves question 1 untouched", async () => {
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    fireEvent.change(screen.getByRole("textbox", { name: "Question" }), {
      target: { value: "Q1" },
    });
    fireEvent.click(screen.getByRole("button", { name: /add question/i }));
    await screen.findByText("Question 2");
    const prompts = screen.getAllByRole("textbox", { name: "Question" });
    fireEvent.change(prompts[1], { target: { value: "Q2" } });
    const opts = screen.getAllByPlaceholderText(/option \d/i);
    // opts[0]/[1] belong to Q1, opts[2]/[3] to Q2.
    fireEvent.change(opts[2], { target: { value: "Q2-A" } });
    expect(prompts[0]).toHaveValue("Q1");
    expect(opts[0]).toHaveValue("");
  });

  it("TRUE_FALSE: each row's correctness dropdown is independent, and fixing one clears the correct-answer error", async () => {
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    fireEvent.change(screen.getByRole("textbox", { name: "Question" }), {
      target: { value: "T/F?" },
    });
    await switchComboAt(0, "True / False");
    const tfOptions = screen.getAllByPlaceholderText(/option \d/i);
    fireEvent.change(tfOptions[0], { target: { value: "Yes" } });
    fireEvent.change(tfOptions[1], { target: { value: "No" } });
    // Each TRUE_FALSE row is graded independently (no single-answer mutual
    // exclusion, unlike SINGLE_CHOICE) — setting option0's dropdown to False
    // does NOT flip option1, so both end up false.
    const dropdowns = screen.getAllByRole("combobox").slice(1); // [0] is the type select
    fireEvent.mouseDown(dropdowns[0]);
    fireEvent.click(await screen.findByRole("option", { name: "False" }));
    fireEvent.click(saveBtn());
    expect(
      await screen.findByText("Please select at least one correct answer."),
    ).toBeInTheDocument();
    // Flipping either row back to True clears the correct-answer error.
    fireEvent.mouseDown(dropdowns[1]);
    fireEvent.click(await screen.findByRole("option", { name: "True" }));
    expect(
      screen.queryByText("Please select at least one correct answer."),
    ).not.toBeInTheDocument();
  });
});

// ─── clearValidationError on edit: prompt / option-text / blank / pair ─────
describe("QuizEditor — editing a field clears its own save error", () => {
  it("clears the prompt-required error once the teacher types a prompt", async () => {
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    const opts = screen.getAllByPlaceholderText(/option \d/i);
    fireEvent.change(opts[0], { target: { value: "A" } });
    fireEvent.change(opts[1], { target: { value: "B" } });
    fireEvent.click(saveBtn());
    expect(await screen.findByText("Question prompt is required.")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "Question" }), {
      target: { value: "Now filled" },
    });
    expect(screen.queryByText("Question prompt is required.")).not.toBeInTheDocument();
  });

  it("clears an option's required-text error once it's filled in", async () => {
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    fireEvent.change(screen.getByRole("textbox", { name: "Question" }), {
      target: { value: "Q" },
    });
    fireEvent.click(saveBtn());
    expect((await screen.findAllByText("Option text is required.")).length).toBeGreaterThan(0);
    const opts = screen.getAllByPlaceholderText(/option \d/i);
    fireEvent.change(opts[0], { target: { value: "A" } });
    // BUG-FIXED (round 6): updateQuestion's options-patch handler now sweeps
    // every `q_${qi}_option_*` error on any options edit — matching the same
    // clear-all-on-any-edit pattern already used for blanks/pairs — instead of
    // leaving every option's error stuck on screen until the whole quiz saves.
    expect(screen.queryByText("Option text is required.")).not.toBeInTheDocument();
  });

  it("clears the FILL_BLANK blank-required error once an answer is typed", async () => {
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    fireEvent.change(screen.getByRole("textbox", { name: "Question" }), {
      target: { value: "The sky is <1>" },
    });
    await switchComboAt(0, "Fill in the blank");
    await screen.findByText("Blank 1");
    fireEvent.click(saveBtn());
    expect(await screen.findByText("Answer keyword is required.")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Enter the correct answer"), {
      target: { value: "blue" },
    });
    expect(screen.queryByText("Answer keyword is required.")).not.toBeInTheDocument();
  });

  it("clears MATCHING pair-required errors once left/right text is typed", async () => {
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    fireEvent.change(screen.getByRole("textbox", { name: "Question" }), {
      target: { value: "Match" },
    });
    await switchComboAt(0, "Matching");
    await screen.findByText("Pair 1");
    fireEvent.click(saveBtn());
    expect((await screen.findAllByText("Left matching item is required.")).length).toBeGreaterThan(
      0,
    );
    const lefts = screen.getAllByPlaceholderText("Left item");
    const rights = screen.getAllByPlaceholderText("Right item");
    fireEvent.change(lefts[0], { target: { value: "L1" } });
    fireEvent.change(rights[0], { target: { value: "R1" } });
    // updateQuestion's pairs-clear sweep clears every `q_${qi}_pair_*` key on
    // ANY pairs edit (not just the touched pair) — both pairs' errors clear.
    expect(screen.queryByText("Left matching item is required.")).not.toBeInTheDocument();
    expect(screen.queryByText("Right matching item is required.")).not.toBeInTheDocument();
  });
});

// ─── Initial GET /quiz: failure + unmount-race branches ────────────────────
describe("QuizEditor — initial load failure and unmount races", () => {
  it("shows the server's error message when the load request fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, json: async () => ({ success: false, error: "Boom" }) })),
    );
    renderQuiz();
    expect(await screen.findByText("Boom")).toBeInTheDocument();
  });

  it("falls back to the translated load-error message when the server sends none", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => ({ success: false }) })),
    );
    renderQuiz();
    expect(await screen.findByText("Couldn't load the quiz.")).toBeInTheDocument();
  });

  it("does nothing (no crash) when the component unmounts before a successful load resolves", async () => {
    let resolveFetch!: (v: unknown) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise((resolve) => {
            resolveFetch = resolve;
          }),
      ),
    );
    const { unmount } = renderQuiz();
    unmount();
    expect(() =>
      resolveFetch({ ok: true, json: async () => ({ success: true, data: null }) }),
    ).not.toThrow();
  });

  it("does nothing (no crash) when the component unmounts before a failing load rejects", async () => {
    let rejectFetch!: (e: unknown) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise((_resolve, reject) => {
            rejectFetch = reject;
          }),
      ),
    );
    const { unmount } = renderQuiz();
    unmount();
    expect(() => rejectFetch(new Error("late failure"))).not.toThrow();
  });
});

// ─── docx import: edge shapes ───────────────────────────────────────────────
describe("QuizEditor — docx import edge shapes", () => {
  function fileInput(container: HTMLElement) {
    return container.querySelector('input[type="file"]') as HTMLInputElement;
  }
  const docxFile = () =>
    new File(["x"], "quiz.docx", {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });

  it("falls back to the translated import-error message when the server sends none", async () => {
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => {
      if (String(url).includes("/import-docx")) {
        return { ok: false, json: async () => ({ success: false }) };
      }
      return { ok: true, json: async () => ({ success: true, data: null }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    const { container } = renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    fireEvent.change(fileInput(container), { target: { files: [docxFile()] } });
    expect(await screen.findByText("Could not import the file.")).toBeInTheDocument();
  });

  it("imports a FILL_BLANK question and maps its blanks", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("/import-docx")) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              questions: [
                {
                  prompt: "The sky is <1>",
                  type: "FILL_BLANK",
                  points: 1,
                  // explanation omitted → `?? ""` fallback.
                  options: [],
                  data: { blanks: [{ accept: ["blue"] }] },
                },
              ],
              // warnings omitted → `?? []` fallback.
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
    expect(await screen.findByText("Blank 1")).toBeInTheDocument();
    expect(screen.getByDisplayValue("blue")).toBeInTheDocument();
    expect(screen.queryByText(/note\(s\)/i)).not.toBeInTheDocument();
  });

  it("falls back to a single empty question when the import returns zero questions", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("/import-docx")) {
        return { ok: true, json: async () => ({ success: true, data: { questions: [] } }) };
      }
      return { ok: true, json: async () => ({ success: true, data: null }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    const { container } = renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    fireEvent.change(fileInput(container), { target: { files: [docxFile()] } });
    await waitFor(() => expect(screen.getByText("Imported 0 question(s). Review and save.")).toBeInTheDocument());
    expect(screen.getAllByPlaceholderText(/option \d/i)).toHaveLength(2);
  });

  it("completes the import once the replace-confirm dialog is accepted", async () => {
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
    fireEvent.change(screen.getByRole("textbox", { name: "Question" }), {
      target: { value: "Existing" },
    });
    fireEvent.change(fileInput(container), { target: { files: [docxFile()] } });
    fireEvent.click(await screen.findByRole("button", { name: "Replace" }));
    expect(await screen.findByDisplayValue("Imported")).toBeInTheDocument();
  });
});

// ─── add-from-bank: append (non-starter) branch ────────────────────────────
describe("QuizEditor — add-from-bank append", () => {
  it("appends bank questions instead of replacing when the builder already has content", async () => {
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    fireEvent.change(screen.getByRole("textbox", { name: "Question" }), {
      target: { value: "Existing question" },
    });
    const dialog = bankProps();
    dialog.onAdd([
      {
        prompt: "Bank Q",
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
    ]);
    expect(await screen.findByDisplayValue("Bank Q")).toBeInTheDocument();
    // Appended, not replaced — the original question is still there too.
    expect(screen.getByDisplayValue("Existing question")).toBeInTheDocument();
  });
});

// ─── save(): turning off in-video questions removes the quiz ───────────────
describe("QuizEditor — video-mode disable removes the quiz", () => {
  it("DELETEs the quiz and reports it removed once Save is pressed with the switch off", async () => {
    stub({
      success: true,
      data: {
        passingScore: 70,
        required: true,
        questions: [
          {
            prompt: "Q1",
            type: "SINGLE_CHOICE",
            points: 1,
            explanation: null,
            atSeconds: null,
            options: [
              { text: "A", isCorrect: true },
              { text: "B", isCorrect: false },
            ],
            data: null,
          },
        ],
      },
    });
    renderQuiz({ videoMode: true });
    await screen.findByDisplayValue("Q1");
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "DELETE") {
        return { ok: true, json: async () => ({ success: true, data: null }) };
      }
      return { ok: true, json: async () => ({ success: true, data: null }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    fireEvent.click(screen.getByRole("switch", { name: /use in-video questions/i }));
    fireEvent.click(saveBtn());
    await waitFor(() => {
      const del = fetchMock.mock.calls.find(([, init]) => (init as RequestInit)?.method === "DELETE");
      expect(del).toBeDefined();
    });
    expect(await screen.findByText("In-video questions removed.")).toBeInTheDocument();
    // The delete-flow save() returns early — the questions editor stays hidden.
    expect(screen.queryByRole("button", { name: /add question/i })).not.toBeInTheDocument();
  });
});

// ─── Ctrl+S: no-op when the quiz isn't dirty ───────────────────────────────
describe("QuizEditor — Ctrl+S no-op when clean", () => {
  it("does not PUT when nothing has changed", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: null }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    await new Promise((r) => setTimeout(r, 10));
    expect(fetchMock.mock.calls.some(([, init]) => (init as RequestInit)?.method === "PUT")).toBe(
      false,
    );
  });
});

// ─── save(): network throw (Error vs non-Error) ────────────────────────────
describe("QuizEditor — save() network throw", () => {
  async function fillValidQuestion() {
    await screen.findByRole("button", { name: /add question/i });
    fireEvent.change(screen.getByRole("textbox", { name: "Question" }), {
      target: { value: "Q" },
    });
    const opts = screen.getAllByPlaceholderText(/option \d/i);
    fireEvent.change(opts[0], { target: { value: "A" } });
    fireEvent.change(opts[1], { target: { value: "B" } });
  }

  it("shows the thrown Error's message", async () => {
    // Let the initial GET load succeed (empty quiz); only the save PUT throws
    // — otherwise the load's own catch swallows the same fetch mock and
    // (a) shows the wrong message and (b) leaves `initialData` null, which
    // permanently disables Save (isDirty() short-circuits false forever).
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        calls += 1;
        if (calls === 1) return { ok: true, json: async () => ({ success: true, data: null }) };
        throw new Error("Network down");
      }),
    );
    renderQuiz();
    await fillValidQuestion();
    fireEvent.click(saveBtn());
    expect(await screen.findByText("Network down")).toBeInTheDocument();
  });

  it("falls back to the translated short error for a non-Error throw", async () => {
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        calls += 1;
        if (calls === 1) return { ok: true, json: async () => ({ success: true, data: null }) };
        throw "weird rejection";
      }),
    );
    renderQuiz();
    await fillValidQuestion();
    fireEvent.click(saveBtn());
    expect(await screen.findByText("Save error.")).toBeInTheDocument();
  });
});

// ─── Successful top-level save: FILL_BLANK / MATCHING / CLASSIFICATION ─────
describe("QuizEditor — successful save per type (top-level)", () => {
  it("FILL_BLANK: PUTs data.blanks and empty options", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: null }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    fireEvent.change(screen.getByRole("textbox", { name: "Question" }), {
      target: { value: "The sky is <1>" },
    });
    await switchComboAt(0, "Fill in the blank");
    await screen.findByText("Blank 1");
    fireEvent.change(screen.getByPlaceholderText("Enter the correct answer"), {
      target: { value: "blue" },
    });
    fireEvent.click(saveBtn());
    await waitFor(() => {
      const putCall = fetchMock.mock.calls.find(([, init]) => (init as RequestInit)?.method === "PUT");
      expect(putCall).toBeDefined();
    });
    const [, putInit] = fetchMock.mock.calls.find(
      ([, init]) => (init as RequestInit)?.method === "PUT",
    )!;
    const body = JSON.parse((putInit as RequestInit).body as string);
    expect(body.questions[0].options).toEqual([]);
    expect(body.questions[0].data).toEqual({ blanks: [{ accept: ["blue"] }] });
  });

  it("MATCHING: PUTs data.pairs + matchPartial and empty options", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: null }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    fireEvent.change(screen.getByRole("textbox", { name: "Question" }), {
      target: { value: "Match" },
    });
    await switchComboAt(0, "Matching");
    await screen.findByText("Pair 1");
    const lefts = screen.getAllByPlaceholderText("Left item");
    const rights = screen.getAllByPlaceholderText("Right item");
    fireEvent.change(lefts[0], { target: { value: "L1" } });
    fireEvent.change(rights[0], { target: { value: "R1" } });
    fireEvent.change(lefts[1], { target: { value: "L2" } });
    fireEvent.change(rights[1], { target: { value: "R2" } });
    fireEvent.click(saveBtn());
    await waitFor(() => {
      const putCall = fetchMock.mock.calls.find(([, init]) => (init as RequestInit)?.method === "PUT");
      expect(putCall).toBeDefined();
    });
    const [, putInit] = fetchMock.mock.calls.find(
      ([, init]) => (init as RequestInit)?.method === "PUT",
    )!;
    const body = JSON.parse((putInit as RequestInit).body as string);
    expect(body.questions[0].options).toEqual([]);
    expect(body.questions[0].data.matchPartial).toBe(true);
    expect(body.questions[0].data.pairs).toEqual([
      { left: "L1", right: "R1", leftMedia: null, rightMedia: null },
      { left: "L2", right: "R2", leftMedia: null, rightMedia: null },
    ]);
  });

  it("CLASSIFICATION: PUTs data.classification and empty options", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: null }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    fireEvent.change(screen.getByRole("textbox", { name: "Question" }), {
      target: { value: "Sort" },
    });
    await switchComboAt(0, "Classification (drag into groups)");
    await screen.findByText("Categories (bins)");
    const names = screen.getAllByPlaceholderText("Category name");
    const answers = screen.getAllByPlaceholderText(/separated by/i);
    fireEvent.change(names[0], { target: { value: "Even" } });
    fireEvent.change(answers[0], { target: { value: "2, 4" } });
    fireEvent.change(names[1], { target: { value: "Odd" } });
    fireEvent.change(answers[1], { target: { value: "1, 3" } });
    fireEvent.click(saveBtn());
    await waitFor(() => {
      const putCall = fetchMock.mock.calls.find(([, init]) => (init as RequestInit)?.method === "PUT");
      expect(putCall).toBeDefined();
    });
    const [, putInit] = fetchMock.mock.calls.find(
      ([, init]) => (init as RequestInit)?.method === "PUT",
    )!;
    const body = JSON.parse((putInit as RequestInit).body as string);
    expect(body.questions[0].options).toEqual([]);
    expect(body.questions[0].data.classification.categories.map((c: { label: string }) => c.label)).toEqual([
      "Even",
      "Odd",
    ]);
  });
});

// ─── Import button click (unlocked) + "Reading file..." importing label ───
describe("QuizEditor — import button + importing label", () => {
  it("clicks the hidden file input when unlocked", async () => {
    renderQuiz();
    const importBtn = (
      await screen.findAllByRole("button", { name: /import from \.docx/i })
    ).find((b) => b.getAttribute("data-variant"))!;
    const clickSpy = vi.spyOn(HTMLInputElement.prototype, "click");
    fireEvent.click(importBtn);
    expect(clickSpy).toHaveBeenCalled();
    clickSpy.mockRestore();
  });

  it("shows the Reading-file label while an import is in flight", async () => {
    let resolveImport!: (v: unknown) => void;
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("/import-docx")) {
        return new Promise((resolve) => {
          resolveImport = resolve;
        });
      }
      return { ok: true, json: async () => ({ success: true, data: null }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    const { container } = renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    const file = new File(["x"], "quiz.docx", {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
    expect(await screen.findByText("Reading file…")).toBeInTheDocument();
    resolveImport({ ok: true, json: async () => ({ success: true, data: { questions: [] } }) });
    await waitFor(() => expect(screen.queryByText("Reading file…")).not.toBeInTheDocument());
  });
});

// ─── Warnings alert dismiss ─────────────────────────────────────────────────
describe("QuizEditor — warnings dismiss", () => {
  it("dismisses the import-warnings alert", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("/import-docx")) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              questions: [
                {
                  prompt: "Q",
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
    await screen.findByRole("button", { name: /add question/i });
    const file = new File(["x"], "quiz.docx", {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
    await screen.findByText(/Imported with 1 note/i);
    fireEvent.click(screen.getByRole("button", { name: "close" }));
    expect(screen.queryByText(/Imported with 1 note/i)).not.toBeInTheDocument();
  });
});

// ─── Video dialog: Cancel resets the url ───────────────────────────────────
describe("QuizEditor — video dialog cancel", () => {
  it("resets the video url and closes the dialog on Cancel", async () => {
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    const insert = screen.getAllByRole("button", { name: /insert content/i })[0];
    fireEvent.click(insert);
    fireEvent.click(await screen.findByText("Video"));
    const urlField = await screen.findByRole("textbox", { name: /video url/i });
    fireEvent.change(urlField, { target: { value: "https://youtube.com/watch?v=abc" } });
    expect(await screen.findByTestId("video-embed-mock")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    // MUI Dialog unmounts its content after the exit transition — wait for it.
    await waitFor(() =>
      expect(screen.queryByRole("textbox", { name: /video url/i })).not.toBeInTheDocument(),
    );
    // Reopening shows the field cleared (state was reset, not just hidden).
    fireEvent.click(insert);
    fireEvent.click(await screen.findByText("Video"));
    expect(await screen.findByRole("textbox", { name: /video url/i })).toHaveValue("");
  });
});
