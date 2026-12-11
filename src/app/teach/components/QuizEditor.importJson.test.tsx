import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import QuizEditor from "./QuizEditor";
import { ensureStarterQuestion, expandAllQuestions } from "./quizEditorTestUtils";

/**
 * JSON import into a LESSON quiz (D-248). Different contract from the bank: the
 * confirm only APPENDS a draft into the editor — nothing is persisted until Save —
 * and the media caution resolves on the course OWNER's tier (D-219), so a
 * co-teacher on a lower plan must still see what the owner's plan allows.
 */

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

const flags = vi.hoisted(() => ({ importDocx: true, ownerMedia: true, actorMedia: true }));
const openUpgradeMock = vi.hoisted(() => vi.fn());
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade: openUpgradeMock }),
  useFeature: (key: string) => ({
    allowed:
      key === "quiz_import_docx"
        ? flags.importDocx
        : key === "quiz_media"
          ? flags.actorMedia
          : true,
    requiredPlan: null,
  }),
}));
// The owner-tier context is deliberately independent of the actor's: that split
// IS the D-219 behaviour under test.
vi.mock("@/contexts/OwnerEntitlementContext", () => ({
  useOwnerFeature: (key: string) =>
    key === "quiz_import_docx" ? flags.importDocx : key === "quiz_media" ? flags.ownerMedia : true,
}));

vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {}, version: "test" }));
vi.mock("./ChartQuestionFields", () => ({
  default: () => <div />,
  chartDraftIssues: () => [],
  emptyChartData: () => ({ kind: "PIE" }),
  normalizeChartData: (d: unknown) => d,
  toWireChart: (d: unknown) => d,
}));
vi.mock("./BankPickerDialog", () => ({ default: () => null }));
vi.mock("@/components/Media/ImagePickerDialog", () => ({ default: () => null }));

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

function wireQuestion(prompt: string) {
  return {
    prompt,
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
  };
}

const preview = (over: Record<string, unknown> = {}) => ({
  success: true,
  data: {
    total: 2,
    validCount: 2,
    usesMedia: false,
    errors: [],
    warnings: [],
    questions: [wireQuestion("Imported 1"), wireQuestion("Imported 2")],
    ...over,
  },
});

let fetchMock: ReturnType<typeof vi.fn>;

/** Empty quiz on load; the import route answers with `importRes`. */
function stub(importRes: unknown) {
  fetchMock = vi.fn(async (url: string) =>
    String(url).includes("/import-json")
      ? { ok: (importRes as { success?: boolean }).success !== false, json: async () => importRes }
      : { ok: true, json: async () => ({ success: true, data: null }) },
  );
  vi.stubGlobal("fetch", fetchMock);
}

function pickJson(container: HTMLElement, name = "de-thi.json") {
  const input = container.querySelector('input[type="file"][accept*="json"]') as HTMLInputElement;
  expect(input).toBeTruthy();
  fireEvent.change(input, {
    target: { files: [new File(['[{"question":"x"}]'], name, { type: "application/json" })] },
  });
  return input;
}

const writeCalls = () =>
  fetchMock.mock.calls.filter(([, init]) =>
    ["PUT", "DELETE", "PATCH"].includes(((init as RequestInit)?.method ?? "GET").toUpperCase()),
  );

beforeEach(() => {
  flags.importDocx = true;
  flags.ownerMedia = true;
  flags.actorMedia = true;
  openUpgradeMock.mockClear();
  stub(preview());
});

afterEach(() => vi.unstubAllGlobals());

describe("QuizEditor — JSON import", () => {
  it("previews against the lesson's own route and says what it will add", async () => {
    const { container } = renderWithProviders(withSnackbar(<QuizEditor lessonId="l1" />), {
      locale: "en",
    });
    await ensureStarterQuestion();
    fireEvent.change(screen.getByRole("textbox", { name: "Question" }), {
      target: { value: "Existing question" },
    });

    pickJson(container);

    expect(await screen.findByText("Import preview")).toBeInTheDocument();
    // The note frames the import as an append against what is already there —
    // the lesson quiz never replaces (unlike the .docx import).
    expect(screen.getByText("Will add 2 question(s) to the 1 already here.")).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([url]) =>
        String(url).includes("/api/lessons/l1/quiz/import-json"),
      ),
    ).toBe(true);
  });

  it("appends the reviewed draft to existing questions and persists nothing yet", async () => {
    const u = userEvent.setup();
    const { container } = renderWithProviders(withSnackbar(<QuizEditor lessonId="l1" />), {
      locale: "en",
    });
    await ensureStarterQuestion(u);
    fireEvent.change(screen.getByRole("textbox", { name: "Question" }), {
      target: { value: "Existing question" },
    });

    pickJson(container);
    await screen.findByText("Import preview");
    await u.click(screen.getByRole("button", { name: "Import 2 question(s)" }));

    expect(await screen.findByText("Imported 2 question(s).")).toBeInTheDocument();
    await expandAllQuestions(u);
    expect(await screen.findByDisplayValue("Imported 1")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Imported 2")).toBeInTheDocument();
    // Appended, not replaced.
    expect(screen.getByDisplayValue("Existing question")).toBeInTheDocument();
    // An import is a draft edit: nothing reaches the server until Save.
    expect(writeCalls()).toHaveLength(0);
  });

  it("replaces an untouched blank starter question instead of leaving it above the import", async () => {
    const u = userEvent.setup();
    const { container } = renderWithProviders(withSnackbar(<QuizEditor lessonId="l1" />), {
      locale: "en",
    });
    await ensureStarterQuestion(u); // blank starter, never typed into

    pickJson(container);
    await screen.findByText("Import preview");
    await u.click(screen.getByRole("button", { name: "Import 2 question(s)" }));

    await expandAllQuestions(u);
    expect(await screen.findByDisplayValue("Imported 1")).toBeInTheDocument();
    // No empty card left behind: exactly the two imported prompts exist.
    const prompts = screen
      .getAllByRole("textbox", { name: "Question" })
      .map((el) => (el as HTMLInputElement).value);
    expect(prompts).toEqual(["Imported 1", "Imported 2"]);
  });

  it("cancelling drops the draft without touching the builder", async () => {
    const u = userEvent.setup();
    const { container } = renderWithProviders(withSnackbar(<QuizEditor lessonId="l1" />), {
      locale: "en",
    });
    await ensureStarterQuestion(u);
    fireEvent.change(screen.getByRole("textbox", { name: "Question" }), {
      target: { value: "Existing question" },
    });

    pickJson(container);
    await screen.findByText("Import preview");
    await u.click(screen.getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByText("Import preview")).not.toBeInTheDocument());
    expect(screen.queryByDisplayValue("Imported 1")).not.toBeInTheDocument();
    expect(screen.getByDisplayValue("Existing question")).toBeInTheDocument();
  });

  it("warns about media on the OWNER's tier, not the actor's (co-teacher case)", async () => {
    // Actor (co-teacher) is on a plan WITH media, the course owner is not: the save
    // path gates on the owner, so the caution must follow the owner.
    flags.actorMedia = true;
    flags.ownerMedia = false;
    stub(preview({ usesMedia: true }));
    const { container } = renderWithProviders(withSnackbar(<QuizEditor lessonId="l1" />), {
      locale: "en",
    });
    await ensureStarterQuestion();

    pickJson(container);

    await screen.findByText("Import preview");
    expect(screen.getByText(/needs a higher plan/)).toBeInTheDocument();
    // It is a caution, not a block.
    expect(screen.getByRole("button", { name: "Import 2 question(s)" })).toBeEnabled();
  });

  it("stays quiet about media when the owner's plan allows it", async () => {
    flags.ownerMedia = true;
    stub(preview({ usesMedia: true }));
    const { container } = renderWithProviders(withSnackbar(<QuizEditor lessonId="l1" />), {
      locale: "en",
    });
    await ensureStarterQuestion();

    pickJson(container);

    await screen.findByText("Import preview");
    expect(screen.queryByText(/needs a higher plan/)).not.toBeInTheDocument();
  });

  it("shows a translated file-level error and no preview when the server rejects the file", async () => {
    stub({ success: false, error: "TOO_MANY_ITEMS" });
    const { container } = renderWithProviders(withSnackbar(<QuizEditor lessonId="l1" />), {
      locale: "en",
    });
    await ensureStarterQuestion();

    pickJson(container);

    expect(
      await screen.findByText("Too many questions in one file (max 500)."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Import preview")).not.toBeInTheDocument();
  });

  it("offers the upgrade dialog instead of a picker when the import feature is locked", async () => {
    flags.importDocx = false;
    const u = userEvent.setup();
    renderWithProviders(withSnackbar(<QuizEditor lessonId="l1" />), { locale: "en" });
    await ensureStarterQuestion(u);

    await u.click(screen.getByRole("button", { name: /^import$/i }));
    await u.click(await screen.findByRole("menuitem", { name: /import json/i }));

    expect(openUpgradeMock).toHaveBeenCalledWith("quiz_import_docx");
    expect(screen.queryByText("Import preview")).not.toBeInTheDocument();
  });
});
