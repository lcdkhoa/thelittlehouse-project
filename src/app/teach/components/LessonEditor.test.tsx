import { describe, expect, it, vi } from "vitest";
import type { ComponentProps, ReactNode } from "react";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import LessonEditor from "./LessonEditor";

// `useRouter` comes from nextjs-toploader/app (not next/navigation, which
// test/setup mocks) — stub it here.
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

// LessonEditor reads plan entitlements (useFeature/useEntitlements); those hooks
// throw without an EntitlementProvider. Stub the context — infrastructure, not
// the surface under test.
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade: vi.fn() }),
  useFeature: () => ({ allowed: true, requiredPlan: null }),
}));

// Defensive: a transitive editor import can touch pdfjs-dist (DOMMatrix absent
// in jsdom). The block editor is stubbed below, but keep this as insurance.
vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {}, version: "test" }));

// Stub the heavy content children — this batch restyles only the chrome around
// them, so a trivial marker keeps the tests fast and focused.
vi.mock("@/components/BlockEditor/BlockEditor", () => ({
  default: () => <div data-testid="block-editor" />,
}));
vi.mock("./QuizEditor", () => ({ default: () => <div data-testid="quiz-editor" /> }));
vi.mock("./AssignmentConfigPanel", () => ({
  default: () => <div data-testid="assignment-config" />,
}));
vi.mock("@/components/Media/VideoUrlDialog", () => ({ default: () => null }));

type LessonProp = ComponentProps<typeof LessonEditor>["lesson"];

function lessonFixture(overrides: Partial<LessonProp> = {}): LessonProp {
  return {
    id: "l1",
    title: "Reading lesson",
    type: "READING",
    optional: false,
    estimatedMinutes: null,
    videoUrl: null,
    completionRule: "MANUAL",
    completionThreshold: null,
    completionEnforced: false,
    sectionId: null,
    moduleTitle: "Module 1",
    courseId: "c1",
    courseSlug: "lh-course",
    ...overrides,
  };
}

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

function renderEditor(lesson: LessonProp = lessonFixture()) {
  return renderWithProviders(withSnackbar(<LessonEditor lesson={lesson} sections={[]} />), {
    locale: "en",
  });
}

describe("LessonEditor header (Batch D)", () => {
  it("renders the lesson type chip", () => {
    renderEditor();
    expect(screen.getByText("Reading")).toBeInTheDocument();
  });

  it("opens the lesson details drawer from the Details control", async () => {
    renderEditor();
    const details = screen.getByRole("button", { name: /lesson details/i });
    expect(details).toHaveAttribute("data-variant", "secondary");
    await userEvent.click(details);
    expect(screen.getByText("Basics")).toBeInTheDocument();
  });

  it("renders Preview as an external learner link", () => {
    renderEditor();
    const preview = screen.getByRole("link", { name: /preview/i });
    expect(preview).toHaveAttribute("data-variant", "primary");
    expect(preview).toHaveAttribute("target", "_blank");
    expect(preview.getAttribute("href")).toContain("/courses/lh-course/learn?lesson=l1");
  });

  it("mounts the BlockEditor host for a reading lesson", () => {
    renderEditor();
    expect(screen.getByTestId("block-editor")).toBeInTheDocument();
  });
});

describe("LessonEditor drawer footer (Batch D)", () => {
  it("shows a disabled primary Save control when nothing changed", async () => {
    renderEditor();
    await userEvent.click(screen.getByRole("button", { name: /lesson details/i }));
    const save = screen.getByRole("button", { name: /save lesson details/i });
    expect(save).toBeDisabled();
    expect(save).toHaveAttribute("data-variant", "primary");
  });

  it("opens the delete confirm dialog from the drawer footer", async () => {
    renderEditor();
    await userEvent.click(screen.getByRole("button", { name: /lesson details/i }));
    await userEvent.click(screen.getByRole("button", { name: /delete lesson/i }));
    expect(screen.getByText("Confirm deletion")).toBeInTheDocument();
  });
});
