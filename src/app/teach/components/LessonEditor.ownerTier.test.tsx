import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { EntitlementProvider } from "@/contexts/EntitlementContext";
import { OwnerEntitlementProvider } from "@/contexts/OwnerEntitlementContext";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import { FEATURES } from "@/configs/features";
import type { EntitlementSnapshot } from "@/lib/entitlements-core";
import LessonEditor from "./LessonEditor";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
  usePathname: () => "/teach/lessons/l1",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

vi.mock("@/components/BlockEditor", () => ({
  default: () => <div data-testid="block-editor" />,
  emptyDoc: () => ({ type: "doc", content: [{ type: "paragraph" }] }),
  isEmptyDoc: () => true,
  normalizeDoc: (d: unknown) => d,
}));

vi.mock("./QuizEditor", () => ({
  default: () => <div data-testid="quiz-editor" />,
}));

vi.mock("./AssignmentConfigPanel", () => ({
  default: () => <div data-testid="assignment-panel" />,
}));

vi.mock("./author/LessonOutline", () => ({
  default: () => <div data-testid="lesson-outline" />,
}));

vi.mock("./lesson/LessonCommentsPanel", () => ({
  default: () => <div data-testid="comments-panel" />,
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

const baseLesson = {
  id: "l1",
  title: "Quiz 1",
  type: "QUIZ" as const,
  estimatedMinutes: 10,
  videoUrl: null,
  isFreePreview: false,
  accessPassword: null,
  availableFrom: null,
  availableUntil: null,
  classOverrides: [],
  courseId: "c1",
  courseSlug: "course-1",
  courseTitle: "Course 1",
  moduleId: "m1",
  moduleTitle: "Module 1",
  sectionId: "s1",
  sectionTitle: "Section 1",
  quiz: {
    id: "q1",
    passingScore: 70,
    maxAttempts: null,
    timeLimitMinutes: null,
    poolSize: null,
    shuffleQuestions: false,
    shuffleOptions: false,
    showCorrectAnswers: true,
    questions: [],
  },
};

function renderQuizEditor(
  actorValues: Record<string, boolean>,
  ownerValues: Record<string, boolean>,
) {
  return renderWithProviders(
    <SnackbarProvider>
      <EntitlementProvider snapshot={snapshot(actorValues)}>
        <OwnerEntitlementProvider snapshot={snapshot(ownerValues)}>
          <LessonEditor
            lesson={baseLesson as never}
            sections={[]}
            outline={[]}
            courseId="c1"
            courseSlug="course-1"
            courseTitle="Course 1"
          />
        </OwnerEntitlementProvider>
      </EntitlementProvider>
    </SnackbarProvider>,
  );
}

describe("LessonEditor — owner-tier gate for quiz pool in Config dialog (D-213/D-219)", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ success: true, data: {} }),
      })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("(a) actor has QUIZ_RANDOM_POOL, owner does NOT => poolSize & shuffle switches are disabled", async () => {
    renderQuizEditor({ [FEATURES.QUIZ_RANDOM_POOL]: true }, { [FEATURES.QUIZ_RANDOM_POOL]: false });

    fireEvent.click(screen.getByRole("button", { name: /lesson configuration/i }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("tab", { name: /exam/i }));

    const poolInput = dialog.querySelector("#lesson-pool-size") as HTMLInputElement;
    expect(poolInput).toBeDisabled();

    expect(within(dialog).getByRole("switch", { name: /shuffle question order/i })).toBeDisabled();
    expect(within(dialog).getByRole("switch", { name: /shuffle option order/i })).toBeDisabled();
  });

  it("(b) actor does NOT have QUIZ_RANDOM_POOL, owner DOES => poolSize & shuffle switches are enabled", async () => {
    renderQuizEditor({ [FEATURES.QUIZ_RANDOM_POOL]: false }, { [FEATURES.QUIZ_RANDOM_POOL]: true });

    fireEvent.click(screen.getByRole("button", { name: /lesson configuration/i }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("tab", { name: /exam/i }));

    const poolInput = dialog.querySelector("#lesson-pool-size") as HTMLInputElement;
    expect(poolInput).toBeEnabled();

    expect(within(dialog).getByRole("switch", { name: /shuffle question order/i })).toBeEnabled();
    expect(within(dialog).getByRole("switch", { name: /shuffle option order/i })).toBeEnabled();
  });
});
