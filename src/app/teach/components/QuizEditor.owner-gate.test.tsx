import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen, within } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import { EntitlementProvider } from "@/contexts/EntitlementContext";
import { OwnerEntitlementProvider } from "@/contexts/OwnerEntitlementContext";
import type { EntitlementSnapshot } from "@/lib/entitlements-core";
import QuizEditor from "./QuizEditor";
import { ensureStarterQuestion, switchType } from "./quizEditorTestUtils";

/**
 * BUG #5 (D-203 follow-up): QuizEditor's media/chart/classification/group/
 * random-pool gates must resolve on the course OWNER's tier, never the acting
 * author's — the server (PUT /api/lessons/[id]/quiz) enforces
 * requireFeatureForTier(ctx.ownerTier, ...) with no actor/admin bypass. These
 * tests use the REAL EntitlementProvider (actor) and OwnerEntitlementProvider
 * (owner) — not mocks — with deliberately MISMATCHED snapshots, so a padlock
 * that silently followed the actor instead of the owner would be caught here.
 */

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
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
vi.mock("@/components/Media/AudioSourceDialog", () => ({ default: () => null }));
vi.mock("@/components/quiz/MathInputDialog", () => ({ default: () => null }));
vi.mock("@/components/content/VideoEmbed", () => ({ default: () => null }));
vi.mock("@/components/BlockEditor/render/MathText", () => ({
  default: ({ text }: { text: string }) => <span>{text}</span>,
  hasMath: () => false,
}));

function snapshot(values: Record<string, boolean | number | string>): EntitlementSnapshot {
  return {
    planKey: "premium",
    isAdmin: false,
    values,
    catalog: Object.keys(values).map((key) => ({
      key,
      name: key,
      valueType: "boolean",
      requiredPlanKey: "ultra",
      requiredPlanName: "Ultra",
    })),
  };
}

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

function renderQuiz(actorValues: Record<string, boolean>, ownerValues: Record<string, boolean>) {
  return renderWithProviders(
    withSnackbar(
      <EntitlementProvider snapshot={snapshot(actorValues)}>
        <OwnerEntitlementProvider snapshot={snapshot(ownerValues)}>
          <QuizEditor lessonId="l1" />
        </OwnerEntitlementProvider>
      </EntitlementProvider>,
    ),
    { locale: "en" },
  );
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, json: async () => ({ success: true, data: null }) })),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("QuizEditor — owner-tier gating (D-203/BUG#5 co-teacher mismatch)", () => {
  it("QUESTION_GROUPS: locks GROUP when the owner snapshot lacks it, even though the actor has it", async () => {
    renderQuiz({ question_groups: true }, { question_groups: false });
    await ensureStarterQuestion();
    fireEvent.click(screen.getAllByRole("button", { name: /change question type/i })[0]);
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(
      within(dialog).getByRole("radio", { name: /question group \(multiple sub-exercises\)/i }),
    );
    expect(await screen.findByText("Upgrade to unlock")).toBeInTheDocument();
    expect(screen.queryByText("Sub-exercise 1")).not.toBeInTheDocument();
  });

  it("QUESTION_GROUPS: unlocks GROUP when the owner snapshot has it, even though the actor lacks it", async () => {
    renderQuiz({ question_groups: false }, { question_groups: true });
    await ensureStarterQuestion();
    await switchType("Question group (multiple sub-exercises)");
    expect(await screen.findByText("Sub-exercise 1")).toBeInTheDocument();
  });

  it("QUIZ_MEDIA: inserting an image opens the upgrade prompt when the owner snapshot lacks it, even though the actor has it", async () => {
    renderQuiz({ quiz_media: true }, { quiz_media: false });
    await ensureStarterQuestion();
    fireEvent.click(screen.getAllByRole("button", { name: "Insert content" })[0]);
    fireEvent.click(await screen.findByText("Image"));
    // Media is locked (owner lacks it, even though the actor has it) — clicking
    // "Image" must open the real upgrade prompt instead of the image picker.
    expect(await screen.findByText("Upgrade to unlock")).toBeInTheDocument();
  });

  it("QUIZ_MEDIA: inserting an image does NOT open the upgrade prompt when the owner snapshot has it, even though the actor lacks it", async () => {
    renderQuiz({ quiz_media: false }, { quiz_media: true });
    await ensureStarterQuestion();
    fireEvent.click(screen.getAllByRole("button", { name: "Insert content" })[0]);
    fireEvent.click(await screen.findByText("Image"));
    // Media is unlocked (owner has it, even though the actor lacks it) — no
    // upgrade prompt should appear (the mocked ImagePickerDialog opens instead).
    expect(screen.queryByText("Upgrade to unlock")).not.toBeInTheDocument();
  });

  it("QUIZ_IMPORT_DOCX: unlocks both .docx and JSON import when the owner snapshot has it, even though the actor lacks it", async () => {
    renderQuiz({ quiz_import_docx: false }, { quiz_import_docx: true });
    await ensureStarterQuestion();

    fireEvent.click(screen.getByRole("button", { name: /^import$/i }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /import from \.docx/i }));
    expect(screen.queryByText("Upgrade to unlock")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^import$/i }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /import json/i }));
    expect(screen.queryByText("Upgrade to unlock")).not.toBeInTheDocument();
  });

  it("QUIZ_IMPORT_DOCX: locks .docx import when the owner snapshot lacks it, even though the actor has it", async () => {
    renderQuiz({ quiz_import_docx: true }, { quiz_import_docx: false });
    await ensureStarterQuestion();

    fireEvent.click(screen.getByRole("button", { name: /^import$/i }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /import from \.docx/i }));
    expect(await screen.findByText("Upgrade to unlock")).toBeInTheDocument();
  });

  it("QUIZ_IMPORT_DOCX: locks JSON import when the owner snapshot lacks it, even though the actor has it", async () => {
    renderQuiz({ quiz_import_docx: true }, { quiz_import_docx: false });
    await ensureStarterQuestion();

    fireEvent.click(screen.getByRole("button", { name: /^import$/i }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /import json/i }));
    expect(await screen.findByText("Upgrade to unlock")).toBeInTheDocument();
  });
});
