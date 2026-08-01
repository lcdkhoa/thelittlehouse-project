import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import BankManager from "./BankManager";

/**
 * The JSON import wiring in the question bank (D-248). Two phases on purpose: the
 * first POST only parses + gates and writes NOTHING, the second re-sends the same
 * file with commit=true. What must hold is that the preview never persists and
 * that a cancel leaves the bank untouched.
 */

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

const flags = vi.hoisted(() => ({ importDocx: true, chart: true }));
const openUpgrade = vi.hoisted(() => vi.fn());
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade }),
  useFeature: (key: string) => ({
    allowed: key === "quiz_import_docx" ? flags.importDocx : flags.chart,
    requiredPlan: null,
  }),
  useLimit: () => 100,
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

const listPayload = {
  success: true,
  data: {
    items: [
      {
        id: "q1",
        prompt: "What is 2+2?",
        type: "SINGLE_CHOICE",
        points: 1,
        explanation: null,
        tags: [],
        options: [
          { text: "3", isCorrect: false },
          { text: "4", isCorrect: true },
        ],
      },
    ],
    total: 1,
  },
};

const previewPayload = {
  success: true,
  data: {
    total: 3,
    validCount: 2,
    usesMedia: false,
    errors: [{ index: 3, code: "MISSING_QUESTION" }],
    warnings: [],
    bankUsed: 1,
    bankLimit: 50,
  },
};

/** Calls to the JSON import route, in order, with their commit flag. */
function importCalls(fetchMock: ReturnType<typeof vi.fn>) {
  return fetchMock.mock.calls
    .filter(([url]) => String(url).includes("/import-json"))
    .map(([, init]) => ({
      method: (init as RequestInit).method,
      commit: ((init as RequestInit).body as FormData).get("commit"),
      file: ((init as RequestInit).body as FormData).get("file"),
    }));
}

let fetchMock: ReturnType<typeof vi.fn>;

function jsonFile(name = "de-thi.json") {
  return new File(['[{"question":"x"}]'], name, { type: "application/json" });
}

async function pickJsonFile(container: HTMLElement, file = jsonFile()) {
  const input = container.querySelector('input[type="file"][accept*="json"]') as HTMLInputElement;
  expect(input).toBeTruthy();
  fireEvent.change(input, { target: { files: [file] } });
  return input;
}

beforeEach(() => {
  flags.importDocx = true;
  flags.chart = true;
  openUpgrade.mockClear();
  fetchMock = vi.fn(async (url: string) => {
    if (String(url).includes("/import-json")) {
      return { ok: true, json: async () => previewPayload };
    }
    return { ok: true, json: async () => listPayload };
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("BankManager — JSON import", () => {
  it("previews without committing, and reports skipped items plus bank usage", async () => {
    const { container } = renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");

    await pickJsonFile(container);

    expect(await screen.findByText("Import preview")).toBeInTheDocument();
    expect(screen.getByText("Read 3 question(s) from de-thi.json")).toBeInTheDocument();
    expect(screen.getByText("❌ 1 skipped")).toBeInTheDocument();
    // The usage note counts what the bank WOULD hold, not what it holds now.
    expect(screen.getByText("The bank will use 3 of 50 slots.")).toBeInTheDocument();

    const calls = importCalls(fetchMock);
    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe("POST");
    expect(calls[0].commit).toBeNull(); // phase 1 writes nothing
  });

  it("commits the SAME file with commit=true and reloads the bank", async () => {
    const u = userEvent.setup();
    const { container } = renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");
    await pickJsonFile(container);
    await screen.findByText("Import preview");

    fetchMock.mockClear(); // from here on, only the commit phase's calls
    fetchMock.mockImplementation(async (url: string) =>
      String(url).includes("/import-json")
        ? { ok: true, json: async () => ({ success: true, data: { count: 2 } }) }
        : { ok: true, json: async () => listPayload },
    );

    await u.click(screen.getByRole("button", { name: "Import 2 question(s)" }));

    expect(await screen.findByText("Imported 2 question(s).")).toBeInTheDocument();
    const calls = importCalls(fetchMock);
    expect(calls).toHaveLength(1);
    expect(calls[0].commit).toBe("true");
    expect((calls[0].file as File).name).toBe("de-thi.json");
    // Dialog closes and the list is re-fetched so the new questions appear.
    await waitFor(() => expect(screen.queryByText("Import preview")).not.toBeInTheDocument());
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/api/bank/questions?"))).toBe(
      true,
    );
  });

  it("cancelling the preview never sends a commit", async () => {
    const u = userEvent.setup();
    const { container } = renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");
    await pickJsonFile(container);
    await screen.findByText("Import preview");

    await u.click(screen.getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByText("Import preview")).not.toBeInTheDocument());
    expect(importCalls(fetchMock).every((c) => c.commit === null)).toBe(true);
  });

  it("translates a known file-level failure code instead of a generic message", async () => {
    fetchMock.mockImplementation(async (url: string) =>
      String(url).includes("/import-json")
        ? { ok: false, json: async () => ({ success: false, error: "BAD_FILE_TYPE" }) }
        : { ok: true, json: async () => listPayload },
    );
    const { container } = renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");

    await pickJsonFile(container);

    expect(await screen.findByText("Only .json files are supported.")).toBeInTheDocument();
    expect(screen.queryByText("Import preview")).not.toBeInTheDocument();
  });

  it("falls back to the generic message for an unrecognised error string", async () => {
    fetchMock.mockImplementation(async (url: string) =>
      String(url).includes("/import-json")
        ? { ok: false, json: async () => ({ success: false, error: "SOMETHING_NEW" }) }
        : { ok: true, json: async () => listPayload },
    );
    const { container } = renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");

    await pickJsonFile(container);

    expect(await screen.findByText("Could not import the JSON file.")).toBeInTheDocument();
  });

  it("re-selecting the same file still triggers a fresh preview", async () => {
    const { container } = renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");

    const input = await pickJsonFile(container);
    await screen.findByText("Import preview");
    // The handler clears the input's value so picking the identical file fires
    // change again — otherwise a retry after a failure silently does nothing.
    expect(input.value).toBe("");
  });

  it("offers the upgrade dialog instead of a file picker when the plan lacks the import feature", async () => {
    flags.importDocx = false;
    const u = userEvent.setup();
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    await screen.findByText("What is 2+2?");

    await u.click(screen.getByRole("button", { name: /^import$/i }));
    await u.click(await screen.findByRole("menuitem", { name: /import json/i }));

    expect(openUpgrade).toHaveBeenCalledWith("quiz_import_docx");
    expect(importCalls(fetchMock)).toHaveLength(0);
  });
});
