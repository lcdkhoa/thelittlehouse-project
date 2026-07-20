import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import QuizEditor from "./QuizEditor";

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade: vi.fn() }),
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
// Capture the image picker so a test can drive its onSelect (the reuse/upload flow).
const imgProps = vi.hoisted(() => {
  const captured: { current: { open: boolean; onSelect: (r: { url: string }) => void } | null } = {
    current: null,
  };
  return Object.assign(() => captured.current!, { captured });
});
vi.mock("@/components/Media/ImagePickerDialog", () => ({
  default: (props: { open: boolean; onSelect: (r: { url: string }) => void }) => {
    imgProps.captured.current = props;
    return null;
  },
}));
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

async function switchType(label: string) {
  const combo = screen.getAllByRole("combobox")[0];
  fireEvent.mouseDown(combo);
  fireEvent.click(await screen.findByRole("option", { name: label }));
}

function deleteIcons() {
  return Array.from(document.querySelectorAll(".MuiIconButton-colorError")) as HTMLElement[];
}

beforeEach(() => {
  imgProps.captured.current = null;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({ success: true, data: null }) })),
  );
});

afterEach(() => vi.unstubAllGlobals());

describe("QuizEditor — points field", () => {
  it("edits a question's points", async () => {
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    const points = screen.getByRole("spinbutton", { name: /points/i });
    fireEvent.change(points, { target: { value: "5" } });
    expect(points).toHaveValue(5);
  });
});

describe("QuizEditor — matching remove pair", () => {
  it("removes an added pair back down to two", async () => {
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    await switchType("Matching");
    await screen.findByText("Pair 1");
    fireEvent.click(screen.getByRole("button", { name: /add pair/i }));
    await screen.findByText("Pair 3");
    // Remove the last pair via its error-colored delete icon.
    const dels = deleteIcons().filter((b) => !(b as HTMLButtonElement).disabled);
    fireEvent.click(dels[dels.length - 1]);
    expect(screen.queryByText("Pair 3")).toBeNull();
  });
});

describe("QuizEditor — classification remove category", () => {
  it("adds then removes a category", async () => {
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    await switchType("Classification (drag into groups)");
    await screen.findByText("Categories (bins)");
    fireEvent.click(screen.getByRole("button", { name: /add category/i }));
    const before = screen.getAllByPlaceholderText("Category name").length;
    const dels = deleteIcons().filter((b) => !(b as HTMLButtonElement).disabled);
    fireEvent.click(dels[dels.length - 1]);
    const after = screen.getAllByPlaceholderText("Category name").length;
    expect(after).toBe(before - 1);
  });
});

describe("QuizEditor — fill-blank remove variant", () => {
  it("adds a variant chip then deletes it", async () => {
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    await switchType("Fill in the blank");
    await screen.findByText("Blank 1");
    const variant = screen.getAllByPlaceholderText(/variant/i)[0];
    fireEvent.change(variant, { target: { value: "azure" } });
    fireEvent.keyDown(variant, { key: "Enter" });
    const chip = await screen.findByText("azure");
    // The chip's delete affordance is an svg button inside the MuiChip.
    const chipRoot = chip.closest(".MuiChip-root") as HTMLElement;
    const del = chipRoot.querySelector(".MuiChip-deleteIcon") as HTMLElement;
    fireEvent.click(del);
    expect(screen.queryByText("azure")).toBeNull();
  });
});

describe("QuizEditor — group remove sub-exercise", () => {
  it("adds then removes a sub-exercise", async () => {
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    await switchType("Question group (multiple sub-exercises)");
    await screen.findByText("Sub-exercise 1");
    fireEvent.click(screen.getByRole("button", { name: /add sub-exercise/i }));
    await screen.findByText("Sub-exercise 2");
    const dels = deleteIcons().filter((b) => !(b as HTMLButtonElement).disabled);
    fireEvent.click(dels[dels.length - 1]);
    expect(screen.queryByText("Sub-exercise 2")).toBeNull();
  });
});

describe("QuizEditor — image media attach + remove", () => {
  it("attaches a picked image to the prompt and then removes it", async () => {
    renderQuiz();
    await screen.findByRole("button", { name: /add question/i });
    const insert = (await screen.findAllByRole("button", { name: /insert/i }))[0];
    fireEvent.click(insert);
    fireEvent.click(await screen.findByText("Image"));
    // The image picker is open → drive its onSelect the way a pick would.
    expect(imgProps().open).toBe(true);
    imgProps().onSelect({ url: "https://cdn.example.com/x.png" });
    const remove = await screen.findByRole("button", { name: /remove media/i });
    fireEvent.click(remove);
    expect(screen.queryByRole("button", { name: /remove media/i })).toBeNull();
  });
});

describe("QuizEditor — video-mode master switch", () => {
  it("enables in-video questions from the Use-quiz switch", async () => {
    renderQuiz({ videoMode: true });
    // Video mode starts opted-out → questions hidden until the switch is on.
    const useQuiz = await screen.findByRole("switch");
    expect(screen.queryByRole("button", { name: /add question/i })).toBeNull();
    fireEvent.click(useQuiz);
    expect(await screen.findByRole("button", { name: /add question/i })).toBeInTheDocument();
  });
});
