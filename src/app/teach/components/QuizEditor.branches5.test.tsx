import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import QuizEditor from "./QuizEditor";
import {
  ensureStarterQuestion,
  expandLoadedQuiz,
  switchComboAt,
  waitForQuizEditorReady,
} from "./quizEditorTestUtils";

// Round 5: closes remaining branch gaps (baseline 426/688 = 61.9%) — helper
// functions (toMedia/mapWireQuestion/serializeChild), the CHART type (never
// exercised by any prior QuizEditor test file), media-lock/mediaEnabled=false
// InsertMenu branches, per-type isDirty diffs, and GROUP save serialization
// across every child type.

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

vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {}, version: "test" }));

// Chart panel: control surface exposing an edit button (dirties the chart) so
// the CHART type — never switched-to by any prior QuizEditor test file — gets
// real exercise: load, edit-diff, lock, validation-issues, and save.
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
  emptyChartData: () => ({ kind: "PIE" }),
  normalizeChartData: (d: unknown) => d,
  toWireChart: (d: unknown) => d,
}));
vi.mock("./BankPickerDialog", () => ({ default: () => null }));

// Image picker: capture props so a test can drive onSelect for any field
// (question/option/pair media), regardless of dialog open state.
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
// Audio source dialog: button-based control surface (no prior file drives it).
vi.mock("@/components/Media/AudioSourceDialog", () => ({
  default: ({ open, onSelect }: { open: boolean; onSelect: (url: string) => void }) =>
    open ? (
      <button onClick={() => onSelect("https://cdn.example/audio.mp3")}>MOCK_PICK_AUDIO</button>
    ) : null,
}));
// Math input dialog: capture props unconditionally (even while "closed") so a
// test can prove handleConfirmMath's `if (!mathTarget) return;` guard is inert
// when nothing is open, plus drive inline/block confirm normally while open.
const mathProps = vi.hoisted(() => {
  const captured: {
    current: { open: boolean; onConfirm: (latex: string, isBlock: boolean) => void } | null;
  } = { current: null };
  return Object.assign(() => captured.current!, { captured });
});
vi.mock("@/components/quiz/MathInputDialog", () => ({
  default: (props: { open: boolean; onConfirm: (latex: string, isBlock: boolean) => void }) => {
    mathProps.captured.current = props;
    return props.open ? (
      <div data-testid="math-dialog-mock">
        <button onClick={() => props.onConfirm("x^2", false)}>MOCK_CONFIRM_INLINE</button>
        <button onClick={() => props.onConfirm("x^2", true)}>MOCK_CONFIRM_BLOCK</button>
      </div>
    ) : null;
  },
}));
vi.mock("@/components/content/VideoEmbed", () => ({
  default: ({ url }: { url: string }) => <div data-testid="video-embed-mock">{url}</div>,
}));
// Real `hasMath` sniff (just "$") so MathPreview/blankMathHint/variant-math
// branches are reachable; MathText renders the raw text (no real KaTeX).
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
  mathProps.captured.current = null;
  stub({ success: true, data: null });
});

afterEach(() => vi.unstubAllGlobals());

// ─── Helper functions: toMedia / mapWireQuestion / MediaThumb ──────────────
describe("QuizEditor — wire-load media mapping (toMedia / MediaThumb)", () => {
  it("maps IMAGE and AUDIO media, drops an unrecognized media kind", async () => {
    stub({
      success: true,
      data: {
        passingScore: 70,
        required: true,
        questions: [
          {
            prompt: "Pick one",
            type: "SINGLE_CHOICE",
            points: 1,
            explanation: null,
            atSeconds: null,
            mediaUrl: "https://img.example/q.png",
            mediaKind: "IMAGE",
            options: [
              {
                text: "A",
                isCorrect: true,
                mediaUrl: "https://img.example/a.png",
                mediaKind: "IMAGE",
              },
              {
                text: "B",
                isCorrect: false,
                mediaUrl: "https://cdn.example/audio.mp3",
                mediaKind: "AUDIO",
              },
              // Unrecognized kind → toMedia returns null → no thumb rendered.
              { text: "C", isCorrect: false, mediaUrl: "https://x.example/x", mediaKind: "BOGUS" },
            ],
            data: null,
          },
        ],
      },
    });
    renderQuiz();
    await expandLoadedQuiz();
    await screen.findByDisplayValue("A");
    // Question image + option-A image + option-B audio = 3 thumbs; option C
    // (unrecognized kind) gets none.
    expect(screen.getAllByRole("button", { name: /remove media/i })).toHaveLength(3);
    expect(screen.getByText("Audio")).toBeInTheDocument();
  });

  it("loads a video-mode question with an existing at-second checkpoint", async () => {
    stub({
      success: true,
      data: {
        passingScore: 70,
        required: true,
        questions: [
          {
            prompt: "Checkpoint",
            type: "SINGLE_CHOICE",
            points: 1,
            explanation: null,
            atSeconds: 45,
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
    await expandLoadedQuiz();
    const at = await screen.findByRole("spinbutton", { name: /at second/i });
    expect(at).toHaveValue(45);
  });
});

// ─── MathPreview branch (has-math vs no-math) ──────────────────────────────
describe("QuizEditor — MathPreview", () => {
  it("renders the formula preview once a field contains math", async () => {
    renderQuiz();
    await ensureStarterQuestion();
    fireEvent.change(screen.getByRole("textbox", { name: "Question" }), {
      target: { value: "Solve $x^2$" },
    });
    expect(await screen.findByText("Formula preview")).toBeInTheDocument();
  });
});

// ─── InsertMenu: mediaEnabled=false (formula-only fields) ──────────────────
describe("QuizEditor — formula-only fields suppress image/video/audio", () => {
  it("the explanation field's insert menu only offers Formula", async () => {
    renderQuiz();
    await ensureStarterQuestion();
    const explanationField = screen.getByLabelText(/explanation/i);
    const insertButtons = screen.getAllByRole("button", { name: /insert content/i });
    // The explanation field's insert button is the last one rendered before
    // the footer save bar in this single-question layout.
    const explanationInsert = insertButtons[insertButtons.length - 1];
    fireEvent.click(explanationInsert);
    expect(await screen.findByText("Formula / equation")).toBeInTheDocument();
    expect(screen.queryByText("Image")).not.toBeInTheDocument();
    expect(screen.queryByText("Video")).not.toBeInTheDocument();
    expect(screen.queryByText("Audio")).not.toBeInTheDocument();
    expect(explanationField).toBeInTheDocument();
  });
});

// ─── InsertMenu: canMedia=false → locked media actions ─────────────────────
describe("QuizEditor — quiz_media locked", () => {
  it("opens the upgrade modal instead of the image/video/audio pickers", async () => {
    flags.media = false;
    renderQuiz();
    await ensureStarterQuestion();
    const insert = (await screen.findAllByRole("button", { name: /insert content/i }))[0];
    fireEvent.click(insert);
    fireEvent.click(await screen.findByText("Image"));
    expect(openUpgradeMock).toHaveBeenCalledWith("quiz_media");
    expect(imgProps.captured.current?.open).not.toBe(true);

    openUpgradeMock.mockClear();
    fireEvent.click(insert);
    fireEvent.click(await screen.findByText("Video"));
    expect(openUpgradeMock).toHaveBeenCalledWith("quiz_media");

    openUpgradeMock.mockClear();
    fireEvent.click(insert);
    fireEvent.click(await screen.findByText("Audio"));
    expect(openUpgradeMock).toHaveBeenCalledWith("quiz_media");
    expect(screen.queryByText("MOCK_PICK_AUDIO")).not.toBeInTheDocument();
  });
});

// ─── Unrecognized question type: meta fallback ─────────────────────────────
describe("QuizEditor — unknown wire question type", () => {
  it("falls back to the SINGLE_CHOICE meta without crashing", async () => {
    stub({
      success: true,
      data: {
        passingScore: 70,
        required: true,
        questions: [
          {
            prompt: "Mystery",
            type: "SOME_FUTURE_TYPE",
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
    await expandLoadedQuiz();
    expect(await screen.findByDisplayValue("Mystery")).toBeInTheDocument();
    expect(await waitForQuizEditorReady()).toBeInTheDocument();
  });
});

// ─── TRUE_FALSE type-switch reset (both directions) ────────────────────────
describe("QuizEditor — TRUE_FALSE option reset on type switch", () => {
  it("resets options when switching away from True/False", async () => {
    renderQuiz();
    await ensureStarterQuestion();
    await switchComboAt(0, "True / False");
    const tfOptions = screen.getAllByPlaceholderText(/option \d/i);
    fireEvent.change(tfOptions[0], { target: { value: "Yes" } });
    expect(tfOptions[0]).toHaveValue("Yes");
    await switchComboAt(0, "Single choice");
    const scOptions = screen.getAllByPlaceholderText(/option \d/i);
    expect(scOptions[0]).toHaveValue("");
  });

  it("removing a True/False option down to one trips the options-min save error", async () => {
    renderQuiz();
    await ensureStarterQuestion();
    fireEvent.change(screen.getByRole("textbox", { name: "Question" }), {
      target: { value: "T/F?" },
    });
    await switchComboAt(0, "True / False");
    // Delete the second (false) row — the correct (true) row stays, so only
    // the options-min error trips, not the correct-answer error.
    const dels = Array.from(document.querySelectorAll(".MuiIconButton-colorError")).filter(
      (b) => !(b as HTMLButtonElement).disabled,
    );
    fireEvent.click(dels[dels.length - 1]);
    fireEvent.click(saveBtn());
    expect(await screen.findByText("At least 2 options are required.")).toBeInTheDocument();
  });
});

// ─── GROUP: 0-children load + re-entering GROUP re-inits a default child ───
describe("QuizEditor — GROUP re-init when re-entering with 0 children", () => {
  it("re-adds a default child after switching away and back to GROUP", async () => {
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
            data: { group: { stimulus: "", children: [] } },
          },
        ],
      },
    });
    renderQuiz();
    await expandLoadedQuiz();
    await screen.findByDisplayValue("Passage");
    expect(screen.queryByText("Sub-exercise 1")).not.toBeInTheDocument();
    await switchComboAt(0, "Single choice");
    await switchComboAt(0, "Question group (multiple sub-exercises)");
    expect(await screen.findByText("Sub-exercise 1")).toBeInTheDocument();
  });

  it("blocks save with the children-min error when a loaded GROUP still has 0 children", async () => {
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
            data: { group: { stimulus: "", children: [] } },
          },
        ],
      },
    });
    renderQuiz();
    await expandLoadedQuiz();
    await screen.findByDisplayValue("Passage");
    // Dirty the quiz first — the Save button is disabled until something changes.
    fireEvent.change(screen.getByDisplayValue("Passage"), { target: { value: "Passage!" } });
    expect(saveBtn()).toBeEnabled();
    fireEvent.click(saveBtn());
    expect(await screen.findByText("Add at least one sub-exercise.")).toBeInTheDocument();
  });
});

// ─── GROUP child type lock (interactive_classification) ────────────────────
describe("QuizEditor — GROUP child classification lock", () => {
  it("blocks a child's switch to Classification and opens the upgrade modal", async () => {
    flags.classify = false;
    renderQuiz();
    await ensureStarterQuestion();
    await switchComboAt(0, "Question group (multiple sub-exercises)");
    await screen.findByText("Sub-exercise 1");
    await switchComboAt(1, "Classification (drag into groups)");
    expect(openUpgradeMock).toHaveBeenCalledWith("interactive_classification");
    expect(screen.queryByText("Categories (bins)")).not.toBeInTheDocument();
  });
});

// ─── CHART: never previously switched-to by any QuizEditor test file ──────
describe("QuizEditor — CHART type", () => {
  it("blocks switching to Chart and opens the upgrade modal when locked", async () => {
    flags.chart = false;
    renderQuiz();
    await ensureStarterQuestion();
    await switchComboAt(0, "Interactive chart (pie / bar / area)");
    expect(openUpgradeMock).toHaveBeenCalledWith("interactive_chart");
    expect(screen.queryByTestId("chart-fields")).not.toBeInTheDocument();
  });

  it("allows switching to Chart when unlocked and renders the panel", async () => {
    renderQuiz();
    await ensureStarterQuestion();
    await switchComboAt(0, "Interactive chart (pie / bar / area)");
    expect(await screen.findByTestId("chart-fields")).toBeInTheDocument();
    expect(openUpgradeMock).not.toHaveBeenCalled();
  });

  it("loads an existing chart question", async () => {
    stub({
      success: true,
      data: {
        passingScore: 70,
        required: true,
        questions: [
          {
            prompt: "Land use",
            type: "CHART",
            points: 1,
            explanation: null,
            atSeconds: null,
            options: [],
            data: { chart: { kind: "PIE", series: [] } },
          },
        ],
      },
    });
    renderQuiz();
    await expandLoadedQuiz();
    expect(await screen.findByDisplayValue("Land use")).toBeInTheDocument();
    expect(screen.getByTestId("chart-fields")).toBeInTheDocument();
  });

  it("blocks save and shows the chartInvalid footer when the chart draft has issues", async () => {
    // chartInvalid (identical `chartDraftIssues` check) disables every path to
    // save() — button, autosave, and Ctrl+S alike — so the internal `errors.chart`
    // alert inside save() itself is unreachable (see the v8-ignore on that
    // block); what's directly observable is the footer message + disabled Save.
    chartFlags.issues = ["Values must total 100%"];
    renderQuiz();
    await ensureStarterQuestion();
    fireEvent.change(screen.getByRole("textbox", { name: "Question" }), {
      target: { value: "Chart Q" },
    });
    await switchComboAt(0, "Interactive chart (pie / bar / area)");
    await screen.findByTestId("chart-fields");
    expect(
      screen.getByText("Complete the chart question before saving (labels / 100% total / tasks)"),
    ).toBeInTheDocument();
    expect(saveBtn()).toBeDisabled();
  });

  it("saves a valid chart question with its wire chart data and no options", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: null }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    renderQuiz();
    await ensureStarterQuestion();
    fireEvent.change(screen.getByRole("textbox", { name: "Question" }), {
      target: { value: "Chart Q" },
    });
    await switchComboAt(0, "Interactive chart (pie / bar / area)");
    await screen.findByTestId("chart-fields");
    fireEvent.click(saveBtn());
    await waitFor(() => {
      const putCall = fetchMock.mock.calls.find(
        ([, init]) => (init as RequestInit)?.method === "PUT",
      );
      expect(putCall).toBeDefined();
    });
    const [, putInit] = fetchMock.mock.calls.find(
      ([, init]) => (init as RequestInit)?.method === "PUT",
    )!;
    const body = JSON.parse((putInit as RequestInit).body as string);
    expect(body.questions[0].options).toEqual([]);
    expect(body.questions[0].data.chart).toEqual({ kind: "PIE" });
  });
});

// ─── isDirty: per-field diff branches ──────────────────────────────────────
describe("QuizEditor — isDirty diff branches", () => {
  it("video-mode enabled toggle after load marks the quiz dirty", async () => {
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
    await expandLoadedQuiz();
    await screen.findByDisplayValue("Q1");
    expect(saveBtn()).toBeDisabled();
    fireEvent.click(screen.getByRole("switch", { name: /use in-video questions/i }));
    expect(saveBtn()).toBeEnabled();
  });

  it("editing the at-second field while enabled stays unchanged marks dirty", async () => {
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
            atSeconds: 10,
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
    await expandLoadedQuiz();
    await screen.findByDisplayValue("Q1");
    expect(saveBtn()).toBeDisabled();
    fireEvent.change(screen.getByRole("spinbutton", { name: /at second/i }), {
      target: { value: "20" },
    });
    expect(saveBtn()).toBeEnabled();
  });

  it("toggling required after load marks dirty", async () => {
    renderQuiz({ videoMode: true });
    fireEvent.click(await screen.findByRole("switch", { name: /use in-video questions/i }));
    await ensureStarterQuestion();
    // Establish a clean baseline first (fill the starter question + save).
    fireEvent.change(screen.getByRole("textbox", { name: "Question" }), {
      target: { value: "Q" },
    });
    const opts = screen.getAllByPlaceholderText(/option \d/i);
    fireEvent.change(opts[0], { target: { value: "A" } });
    fireEvent.change(opts[1], { target: { value: "B" } });
    fireEvent.click(saveBtn());
    await waitFor(() => expect(saveBtn()).toBeDisabled());
    fireEvent.click(screen.getByRole("switch", { name: /require correct answers/i }));
    expect(saveBtn()).toBeEnabled();
  });

  it("attaching media to an option (unchanged text/isCorrect) marks dirty", async () => {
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
    await expandLoadedQuiz();
    await screen.findByDisplayValue("A");
    expect(saveBtn()).toBeDisabled();
    const insert = screen.getAllByRole("button", { name: /insert content/i })[0];
    fireEvent.click(insert);
    fireEvent.click(await screen.findByText("Image"));
    imgProps().onSelect({ url: "https://cdn.example/new.png" });
    expect(await screen.findByRole("button", { name: /remove media/i })).toBeInTheDocument();
    expect(saveBtn()).toBeEnabled();
  });

  it("FILL_BLANK: adding a blank (length diff) marks dirty", async () => {
    stub({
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
            data: { blanks: [{ accept: ["blue"] }] },
          },
        ],
      },
    });
    renderQuiz();
    await expandLoadedQuiz();
    await screen.findByText("Blank 1");
    expect(saveBtn()).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /add blank/i }));
    expect(await screen.findByText("Blank 2")).toBeInTheDocument();
    // Keep the prompt's markers matching the new blank count (else fillInvalid
    // masks the dirty-diff we're targeting by disabling Save for a different
    // reason).
    fireEvent.change(screen.getByDisplayValue("The sky is <1>"), {
      target: { value: "The sky is <1> and <2>" },
    });
    expect(saveBtn()).toBeEnabled();
  });

  it("MATCHING: toggling matchPartial marks dirty", async () => {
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
    await expandLoadedQuiz();
    await screen.findByText("Pair 1");
    expect(saveBtn()).toBeDisabled();
    fireEvent.click(screen.getByRole("switch", { name: /score each correct pair/i }));
    expect(saveBtn()).toBeEnabled();
  });

  it("MATCHING: editing only the left item text marks dirty", async () => {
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
    await expandLoadedQuiz();
    await screen.findByDisplayValue("Hanoi");
    expect(saveBtn()).toBeDisabled();
    fireEvent.change(screen.getByDisplayValue("Hanoi"), { target: { value: "Hue" } });
    expect(saveBtn()).toBeEnabled();
  });

  it("MATCHING: editing only the right item text marks dirty", async () => {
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
    await expandLoadedQuiz();
    await screen.findByDisplayValue("Vietnam");
    expect(saveBtn()).toBeDisabled();
    fireEvent.change(screen.getByDisplayValue("Vietnam"), { target: { value: "Danang" } });
    expect(saveBtn()).toBeEnabled();
  });

  it("MATCHING: attaching media to a pair's left/right side marks dirty", async () => {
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
    await expandLoadedQuiz();
    await screen.findByDisplayValue("Hanoi");
    expect(saveBtn()).toBeDisabled();
    // insertButtons[0] is the question prompt's own insert menu; [1] is the
    // first pair's left-side field (pairs render right after the prompt).
    const insertButtons = screen.getAllByRole("button", { name: /insert content/i });
    fireEvent.click(insertButtons[1]);
    fireEvent.click(await screen.findByText("Image"));
    imgProps().onSelect({ url: "https://cdn.example/left.png" });
    expect(await screen.findByRole("button", { name: /remove media/i })).toBeInTheDocument();
    expect(saveBtn()).toBeEnabled();
  });

  it("CHART: editing the chart via the panel marks dirty", async () => {
    stub({
      success: true,
      data: {
        passingScore: 70,
        required: true,
        questions: [
          {
            prompt: "Land use",
            type: "CHART",
            points: 1,
            explanation: null,
            atSeconds: null,
            options: [],
            data: { chart: { kind: "PIE" } },
          },
        ],
      },
    });
    renderQuiz();
    await expandLoadedQuiz();
    await screen.findByTestId("chart-fields");
    expect(saveBtn()).toBeDisabled();
    fireEvent.click(screen.getByText("MOCK_EDIT_CHART"));
    expect(saveBtn()).toBeEnabled();
  });

  it("CLASSIFICATION: editing a category label marks dirty", async () => {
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
                cards: [
                  { id: "cd1", text: "2", categoryId: "ca" },
                  { id: "cd2", text: "3", categoryId: "cb" },
                ],
                partialCredit: true,
              },
            },
          },
        ],
      },
    });
    renderQuiz();
    await expandLoadedQuiz();
    await screen.findByDisplayValue("Even");
    expect(saveBtn()).toBeDisabled();
    fireEvent.change(screen.getByDisplayValue("Even"), { target: { value: "Evens" } });
    expect(saveBtn()).toBeEnabled();
  });

  it("GROUP: editing the shared stimulus marks dirty", async () => {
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
                stimulus: "Original context",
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
    await expandLoadedQuiz();
    await screen.findByDisplayValue("Original context");
    expect(saveBtn()).toBeDisabled();
    fireEvent.change(screen.getByDisplayValue("Original context"), {
      target: { value: "New context" },
    });
    expect(saveBtn()).toBeEnabled();
  });

  it("GROUP: the stimulus preview shows what the learner sees, not the raw markup (D-455 R1)", async () => {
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
                stimulus: "<b>Bold</b> stim $x^2$",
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
    await expandLoadedQuiz();
    await screen.findByDisplayValue("<b>Bold</b> stim $x^2$");
    // The stimulus textarea keeps the raw text; the preview must not print tags.
    const rawTagText = screen.queryAllByText(/<b>/).filter((el) => el.tagName !== "TEXTAREA");
    expect(rawTagText).toEqual([]);
    expect(screen.getByText(/^Bold stim/)).toBeInTheDocument();
  });
});

// ─── save(): FILL_BLANK / CHART validation branches ────────────────────────
describe("QuizEditor — save() validation for FILL_BLANK/CHART", () => {
  it("FILL_BLANK: mismatched markers block save with the mismatch message", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: null }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    renderQuiz();
    await ensureStarterQuestion();
    // Prompt has no <1> marker at all, so fillBlankValid() is false too —
    // the save button stays disabled via fillInvalid, matching the editor's
    // own inline warning; assert that gate directly.
    fireEvent.change(screen.getByRole("textbox", { name: "Question" }), {
      target: { value: "No markers here" },
    });
    await switchComboAt(0, "Fill in the blank");
    await screen.findByText("Blank 1");
    expect(saveBtn()).toBeDisabled();
    expect(screen.getByText("Fix the blank markers before saving")).toBeInTheDocument();
  });

  it("FILL_BLANK: an empty accepted answer blocks save with blankRequired", async () => {
    renderQuiz();
    await ensureStarterQuestion();
    fireEvent.change(screen.getByRole("textbox", { name: "Question" }), {
      target: { value: "The sky is <1>" },
    });
    await switchComboAt(0, "Fill in the blank");
    await screen.findByText("Blank 1");
    // Leave the answer blank empty — markers/blanks count match (1 = 1), so
    // fillInvalid stays false and Save is enabled; the per-blank-required
    // check only fires inside save()'s own validation pass.
    expect(saveBtn()).toBeEnabled();
    fireEvent.click(saveBtn());
    expect(await screen.findByText("Answer keyword is required.")).toBeInTheDocument();
  });
});

// ─── Multiple choice: no correct answer selected ───────────────────────────
describe("QuizEditor — no correct answer selected", () => {
  it("unchecking the only correct Multiple-choice option blocks save", async () => {
    renderQuiz();
    await ensureStarterQuestion();
    fireEvent.change(screen.getByRole("textbox", { name: "Question" }), {
      target: { value: "Pick any" },
    });
    await switchComboAt(0, "Multiple choice");
    const opts = screen.getAllByPlaceholderText(/option \d/i);
    fireEvent.change(opts[0], { target: { value: "A" } });
    fireEvent.change(opts[1], { target: { value: "B" } });
    // The default first option is pre-checked; uncheck it, leaving none correct.
    const checkboxes = screen.getAllByRole("checkbox");
    fireEvent.click(checkboxes[0]);
    fireEvent.click(saveBtn());
    expect(
      await screen.findByText("Please select at least one correct answer."),
    ).toBeInTheDocument();
  });

  it("Single choice: selecting a different radio unchecks the previous one", async () => {
    renderQuiz();
    await ensureStarterQuestion();
    const radios = screen.getAllByRole("radio");
    expect(radios[0]).toBeChecked();
    fireEvent.click(radios[1]);
    expect(radios[1]).toBeChecked();
    expect(radios[0]).not.toBeChecked();
  });
});

// ─── FillBlank BlankCard details: empty-variant guard, math hint, chip render ─
describe("QuizEditor — FillBlank BlankCard details", () => {
  it("pressing Enter with an empty variant field adds nothing", async () => {
    renderQuiz();
    await ensureStarterQuestion();
    await switchComboAt(0, "Fill in the blank");
    await screen.findByText("Blank 1");
    const variant = screen.getAllByPlaceholderText(/variant/i)[0];
    const chipsBefore = document.querySelectorAll(".MuiChip-root").length;
    fireEvent.keyDown(variant, { key: "Enter" });
    expect(document.querySelectorAll(".MuiChip-root").length).toBe(chipsBefore);
  });

  it("shows the math-input hint once the accepted answer contains a formula", async () => {
    renderQuiz();
    await ensureStarterQuestion();
    await switchComboAt(0, "Fill in the blank");
    await screen.findByText("Blank 1");
    const answer = screen.getByPlaceholderText("Enter the correct answer");
    fireEvent.change(answer, { target: { value: "$x^2$" } });
    expect(
      await screen.findByText(/learners get a math input for this blank/i),
    ).toBeInTheDocument();
  });

  it("renders a math variant via MathText and skips an empty variant slot (double-pipe accept)", async () => {
    stub({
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
            // Server-provided accept list with an empty middle variant and a
            // math variant, joined as "blue||$azure$" once mapped.
            data: { blanks: [{ accept: ["blue", "", "$azure$"] }] },
          },
        ],
      },
    });
    renderQuiz();
    await expandLoadedQuiz();
    await screen.findByText("Blank 1");
    // 1 blank marker matches 1 blank row → the "blanksMatch" success chip
    // renders too, plus exactly one real variant chip ("$azure$"); the empty
    // middle variant slot (from the "blue||$azure$" accept string) renders no
    // chip of its own.
    expect(document.querySelectorAll(".MuiChip-root").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByTestId("mathtext-render")).toHaveTextContent("$azure$");
  });
});

// ─── handleConfirmMath: inline/block + inert-when-closed guard ─────────────
describe("QuizEditor — math confirm formatting", () => {
  it("wraps confirmed LaTeX inline ($...$) into the target field", async () => {
    renderQuiz();
    await ensureStarterQuestion();
    const insert = screen.getAllByRole("button", { name: /insert content/i })[0];
    fireEvent.click(insert);
    fireEvent.click(await screen.findByText("Formula / equation"));
    fireEvent.click(await screen.findByText("MOCK_CONFIRM_INLINE"));
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "Question" })).toHaveValue("$x^2$"),
    );
  });

  it("wraps confirmed LaTeX as a block ($$...$$) into the target field", async () => {
    renderQuiz();
    await ensureStarterQuestion();
    const insert = screen.getAllByRole("button", { name: /insert content/i })[0];
    fireEvent.click(insert);
    fireEvent.click(await screen.findByText("Formula / equation"));
    fireEvent.click(await screen.findByText("MOCK_CONFIRM_BLOCK"));
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "Question" })).toHaveValue("$$x^2$$"),
    );
  });

  it("does nothing if onConfirm fires while no math target is open", async () => {
    renderQuiz();
    await ensureStarterQuestion();
    // Force-mount the (closed) dialog's captured props and invoke onConfirm
    // directly — simulates the dialog firing after mathTarget was cleared.
    expect(() => mathProps().onConfirm("x^2", false)).not.toThrow();
    expect(screen.getByRole("textbox", { name: "Question" })).toHaveValue("");
  });
});

// ─── GROUP save: serializeChild across every child type ────────────────────
describe("QuizEditor — GROUP save serializes each child type", () => {
  // Load a fully-authored GROUP from the wire (instead of building it via 4
  // type-dialog round-trips). Under full-suite starvation the UI path timed out
  // (~20s floor); serializeChild is still exercised on the dirty→PUT path.
  it("builds the wire group payload for choice/fill-blank/matching/classification children", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          passingScore: 70,
          required: true,
          questions: [
            {
              prompt: "Group prompt",
              type: "GROUP",
              points: 4,
              explanation: null,
              atSeconds: null,
              options: [],
              data: {
                group: {
                  stimulus: "Shared text",
                  children: [
                    {
                      id: "c1",
                      prompt: "Child1 prompt",
                      type: "SINGLE_CHOICE",
                      points: 1,
                      options: [
                        { text: "A", isCorrect: true },
                        { text: "B", isCorrect: false },
                      ],
                    },
                    {
                      id: "c2",
                      prompt: "Fill <1>",
                      type: "FILL_BLANK",
                      points: 1,
                      options: [],
                      data: { blanks: [{ accept: ["x"] }] },
                    },
                    {
                      id: "c3",
                      prompt: "Match2",
                      type: "MATCHING",
                      points: 1,
                      options: [],
                      data: {
                        pairs: [
                          { left: "L1", right: "R1" },
                          { left: "L2", right: "R2" },
                        ],
                        matchPartial: true,
                      },
                    },
                    {
                      id: "c4",
                      prompt: "Classify",
                      type: "CLASSIFICATION",
                      points: 1,
                      options: [],
                      data: {
                        classification: {
                          categories: [
                            { id: "even", label: "Even" },
                            { id: "odd", label: "Odd" },
                          ],
                          cards: [
                            { id: "t1", text: "2", categoryId: "even" },
                            { id: "t2", text: "4", categoryId: "even" },
                            { id: "t3", text: "1", categoryId: "odd" },
                            { id: "t4", text: "3", categoryId: "odd" },
                          ],
                        },
                      },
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
    await screen.findByDisplayValue("Group prompt");

    // Dirty so Save enables, then PUT.
    fireEvent.change(screen.getByDisplayValue("Group prompt"), {
      target: { value: "Group prompt!" },
    });
    fireEvent.click(saveBtn());
    await waitFor(() => {
      const putCall = fetchMock.mock.calls.find(
        ([, init]) => (init as RequestInit)?.method === "PUT",
      );
      expect(putCall).toBeDefined();
    });
    const [, putInit] = fetchMock.mock.calls.find(
      ([, init]) => (init as RequestInit)?.method === "PUT",
    )!;
    const body = JSON.parse((putInit as RequestInit).body as string);
    const children = body.questions[0].data.group.children;
    expect(children).toHaveLength(4);

    expect(children[0].type).toBe("SINGLE_CHOICE");
    expect(children[0].options).toEqual([
      { text: "A", isCorrect: true, mediaUrl: null, mediaKind: null },
      { text: "B", isCorrect: false, mediaUrl: null, mediaKind: null },
    ]);
    expect(children[0].data).toBeUndefined();

    expect(children[1].type).toBe("FILL_BLANK");
    expect(children[1].options).toEqual([]);
    expect(children[1].data).toEqual({ blanks: [{ accept: ["x"] }] });

    expect(children[2].type).toBe("MATCHING");
    expect(children[2].data.pairs).toEqual([
      { left: "L1", right: "R1", leftMedia: null, rightMedia: null },
      { left: "L2", right: "R2", leftMedia: null, rightMedia: null },
    ]);
    expect(children[2].data.matchPartial).toBe(true);

    expect(children[3].type).toBe("CLASSIFICATION");
    expect(
      children[3].data.classification.categories.map((c: { label: string }) => c.label),
    ).toEqual(["Even", "Odd"]);
  }, 60_000);

  it("calls onSaved once on successful PUT and does not call onSaved on failed PUT", async () => {
    const onSaved = vi.fn();
    let putOk = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method === "PUT") {
          return putOk
            ? { ok: true, json: async () => ({ success: true }) }
            : { ok: false, json: async () => ({ success: false, error: "save failed" }) };
        }
        return { ok: true, json: async () => ({ success: true, data: null }) };
      }),
    );

    renderQuiz({ onSaved });
    await ensureStarterQuestion();
    fireEvent.change(screen.getByRole("textbox", { name: "Question" }), {
      target: { value: "Q1" },
    });
    const opts = screen.getAllByPlaceholderText(/option \d/i);
    fireEvent.change(opts[0], { target: { value: "A" } });
    fireEvent.change(opts[1], { target: { value: "B" } });

    // Failed PUT -> onSaved not called
    fireEvent.click(saveBtn());
    await waitFor(() => expect(screen.getByText("save failed")).toBeInTheDocument());
    expect(onSaved).not.toHaveBeenCalled();

    // Successful PUT -> onSaved called once
    putOk = true;
    fireEvent.click(saveBtn());
    await waitFor(() => expect(saveBtn()).toBeDisabled());
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it("videoMode: calls onSaved once on successful DELETE and does not call onSaved on failed DELETE", async () => {
    const onSaved = vi.fn();
    let deleteOk = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method === "DELETE") {
          return deleteOk
            ? { ok: true, json: async () => ({ success: true }) }
            : { ok: false, json: async () => ({ success: false, error: "delete failed" }) };
        }
        return {
          ok: true,
          json: async () => ({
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
                  atSeconds: 10,
                  options: [
                    { text: "A", isCorrect: true },
                    { text: "B", isCorrect: false },
                  ],
                  data: null,
                },
              ],
            },
          }),
        };
      }),
    );

    renderQuiz({ videoMode: true, onSaved });
    await expandLoadedQuiz();
    await screen.findByDisplayValue("Q1");
    fireEvent.click(screen.getByRole("switch", { name: /use in-video questions/i }));

    // Failed DELETE -> onSaved not called
    fireEvent.click(saveBtn());
    await waitFor(() => expect(screen.getByText("delete failed")).toBeInTheDocument());
    expect(onSaved).not.toHaveBeenCalled();

    // Successful DELETE -> onSaved called once
    deleteOk = true;
    fireEvent.click(saveBtn());
    await waitFor(() => expect(saveBtn()).toBeDisabled());
    expect(onSaved).toHaveBeenCalledTimes(1);
  });
});
