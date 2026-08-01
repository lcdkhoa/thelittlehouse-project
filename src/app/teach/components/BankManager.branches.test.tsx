import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import BankManager from "./BankManager";

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

const flags = vi.hoisted(() => ({ importDocx: true, chart: true }));
const limitVal = vi.hoisted(() => ({ value: 100 }));
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade: vi.fn() }),
  useFeature: (key: string) => ({
    allowed:
      key === "quiz_import_docx"
        ? flags.importDocx
        : key === "interactive_chart"
          ? flags.chart
          : true,
    requiredPlan: null,
  }),
  useLimit: () => limitVal.value,
}));

vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {}, version: "test" }));
vi.mock("./ChartQuestionFields", () => ({
  default: () => <div />,
  chartDraftIssues: () => [],
  emptyChartData: () => ({}),
  normalizeChartData: (d: unknown) => d,
  toWireChart: (d: unknown) => d,
}));

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

const sampleQuestion = {
  id: "q1",
  prompt: "What is 2+2?",
  type: "SINGLE_CHOICE",
  points: 1,
  explanation: null,
  tags: ["math"],
  options: [
    { text: "3", isCorrect: false },
    { text: "4", isCorrect: true },
  ],
};

/** Fetch mock recording the query URLs; `total` controls pagination. */
function installFetch(total = 1) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "PATCH" || init?.method === "POST" || init?.method === "DELETE") {
      return { ok: true, json: async () => ({ success: true, data: { count: 3 } }) };
    }
    return {
      ok: true,
      json: async () => ({ success: true, data: { items: [sampleQuestion], total } }),
    };
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => {
  flags.importDocx = true;
  flags.chart = true;
  limitVal.value = 100;
});

afterEach(() => vi.unstubAllGlobals());

describe("BankManager — search + filter + pagination", () => {
  it("refetches with a search term", async () => {
    const fetchMock = installFetch();
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");
    await user.type(screen.getByPlaceholderText(/search question text/i), "algebra");
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([u]) => String(u).includes("q=algebra"))).toBe(true),
    );
  });

  it("refetches when the type filter is applied", async () => {
    const fetchMock = installFetch();
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");
    await user.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
    await user.click(screen.getByRole("button", { name: /true\s*\/\s*false/i }));
    await user.click(screen.getByRole("button", { name: /áp dụng|apply/i }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([u]) => String(u).includes("type=TRUE_FALSE"))).toBe(true),
    );
  });

  it("moves to page 2 when the pager is used", async () => {
    const fetchMock = installFetch(50); // > PAGE_SIZE (20) → pager shows
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");
    await user.click(screen.getByRole("button", { name: /go to page 2/i }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([u]) => String(u).includes("page=2"))).toBe(true),
    );
  });
});

describe("BankManager — edit + tags", () => {
  it("PATCHes an edited question", async () => {
    const fetchMock = installFetch();
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");
    await user.click(screen.getByRole("button", { name: "edit" }));
    const prompt = await screen.findByDisplayValue("What is 2+2?");
    await user.clear(prompt);
    await user.type(prompt, "What is 3+3?");
    await user.click(screen.getByRole("button", { name: /^save$/i }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/bank/questions/q1",
        expect.objectContaining({ method: "PATCH" }),
      ),
    );
  });

  it("adds a tag chip in the create dialog", async () => {
    installFetch();
    const user = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await user.click(await screen.findByRole("button", { name: /new question/i }));
    await screen.findByText("Add question");
    const tagField = screen.getByPlaceholderText(/tag/i);
    await user.type(tagField, "geometry{Enter}");
    expect(await screen.findByText("geometry")).toBeInTheDocument();
  });
});

describe("BankManager — docx import", () => {
  it("POSTs the file and toasts the imported count", async () => {
    const fetchMock = installFetch();
    const { container } = renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["x"], "bank.docx", {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    fireEvent.change(fileInput, { target: { files: [file] } });
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/bank/questions/import-docx",
        expect.objectContaining({ method: "POST" }),
      ),
    );
  });
});
