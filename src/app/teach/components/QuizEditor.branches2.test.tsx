import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import QuizEditor from "./QuizEditor";

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

const openUpgradeMock = vi.hoisted(() => vi.fn());
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade: openUpgradeMock }),
  useFeature: () => ({ allowed: true, requiredPlan: null }),
}));
// The media/chart/classification/group/random-pool gates resolve on the
// course OWNER's tier via useOwnerFeature (D-203/BUG#5) — keep them unlocked
// here too, matching this file's blanket-allowed useFeature stub.
vi.mock("@/contexts/OwnerEntitlementContext", () => ({
  useOwnerFeature: () => true,
}));

vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {}, version: "test" }));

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
// VideoEmbed renders inside the (real) video-attach dialog — keep it trivial.
vi.mock("@/components/content/VideoEmbed", () => ({ default: () => <div data-testid="embed" /> }));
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

async function switchType(label: string) {
  const combo = screen.getAllByRole("combobox")[0];
  fireEvent.mouseDown(combo);
  fireEvent.click(await screen.findByRole("option", { name: label }));
}

beforeEach(() => {
  openUpgradeMock.mockClear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({ success: true, data: null }) })),
  );
});

afterEach(() => vi.unstubAllGlobals());

describe("QuizEditor — matching editing", () => {
  it("adds a third pair and toggles partial-credit scoring", async () => {
    const user = userEvent.setup();
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    await switchType("Matching");
    await screen.findByText("Pair 1");
    await user.click(screen.getByRole("button", { name: /add pair/i }));
    expect(await screen.findByText("Pair 3")).toBeInTheDocument();
    const partial = screen.getByRole("switch", { name: /score each correct pair/i });
    await user.click(partial);
    expect(partial).not.toBeChecked(); // default on → toggled off
  });
});

describe("QuizEditor — classification editing", () => {
  it("adds a category and accepts comma-separated answers", async () => {
    const user = userEvent.setup();
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    await switchType("Classification (drag into groups)");
    await screen.findByText("Categories (bins)");
    await user.click(screen.getByRole("button", { name: /add category/i }));
    // Fill the first category name + its answers list.
    const nameFields = screen.getAllByPlaceholderText("Category name");
    await user.type(nameFields[0], "Primes");
    const answerFields = screen.getAllByPlaceholderText(/separated by/i);
    await user.type(answerFields[0], "2, 3, 5");
    expect(nameFields.length).toBeGreaterThanOrEqual(2);
  });
});

describe("QuizEditor — fill-blank editing", () => {
  it("adds a blank and a variant chip", async () => {
    const user = userEvent.setup();
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    await switchType("Fill in the blank");
    await screen.findByText("Blank 1");
    await user.click(screen.getByRole("button", { name: /add blank/i }));
    expect(await screen.findByText("Blank 2")).toBeInTheDocument();
    // Add a variant to blank 1.
    const variantInputs = screen.getAllByPlaceholderText(/variant/i);
    await user.type(variantInputs[0], "azure{Enter}");
    expect(await screen.findByText("azure")).toBeInTheDocument();
  });
});

describe("QuizEditor — group editing", () => {
  it("adds a second sub-exercise and switches its child type", async () => {
    const user = userEvent.setup();
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    await switchType("Question group (multiple sub-exercises)");
    await screen.findByText("Sub-exercise 1");
    await user.click(screen.getByRole("button", { name: /add sub-exercise/i }));
    expect(await screen.findByText("Sub-exercise 2")).toBeInTheDocument();
    // The child type comboboxes now exist (top-level group + 2 children).
    const combos = screen.getAllByRole("combobox");
    expect(combos.length).toBeGreaterThanOrEqual(3);
  });
});

describe("QuizEditor — video media attach", () => {
  // Uses fireEvent (not userEvent) throughout: typing a long URL char-by-char is
  // slow enough to time out under full-suite CPU load — fireEvent.change is instant.
  it("attaches a pasted video URL to the question prompt", async () => {
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    const insert = (await screen.findAllByRole("button", { name: /insert/i }))[0];
    fireEvent.click(insert);
    fireEvent.click(await screen.findByText("Video"));
    // The real video-attach dialog opens. Its Insert button is disabled until the
    // URL matches the http(s) regex — exercising that enable/disable branch.
    const urlField = await screen.findByRole("textbox", { name: /video url/i });
    const insertVideo = screen.getByRole("button", { name: "Insert video" });
    expect(insertVideo).toBeDisabled();
    fireEvent.change(urlField, { target: { value: "https://youtube.com/watch?v=abc123" } });
    await waitFor(() => expect(insertVideo).toBeEnabled());
    fireEvent.click(insertVideo);
    // onPick attaches the media to the prompt → a Remove-media control appears.
    expect(await screen.findByRole("button", { name: /remove media/i })).toBeInTheDocument();
  });
});

describe("QuizEditor — keyboard save", () => {
  it("saves with Ctrl+S once the quiz is valid and dirty", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ success: true, data: null }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    await user.type(screen.getByRole("textbox", { name: "Question" }), "2 + 2 = ?");
    const opts = screen.getAllByPlaceholderText(/option \d/i);
    await user.type(opts[0], "4");
    await user.type(opts[1], "5");
    await user.click(screen.getAllByRole("radio")[0]);

    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([, i]) => (i as RequestInit)?.method === "PUT")).toBe(true),
    );
  });
});
