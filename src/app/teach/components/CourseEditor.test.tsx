import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import type { SafeCourseDetail } from "@/utils/get-course";
import type { LessonReadiness } from "@/utils/get-course-readiness";
import CourseEditor from "./CourseEditor";

// `useRouter` comes from nextjs-toploader/app (not next/navigation, which
// test/setup mocks) — stub it here.
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

// A transitive import (CertAnchorEditor) pulls pdfjs-dist, whose module top-level
// touches DOMMatrix (absent in jsdom). The cert drawer is closed here, so stub it.
vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {}, version: "test" }));

// The editor tree pulls plan entitlements (VisibilitySelector / ModuleDialog);
// those hooks throw without an EntitlementProvider. Stub the context — it is an
// infrastructure dependency, not the surface under test.
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({
    planKey: "free",
    isAdmin: false,
    has: () => true,
    valueOf: () => undefined,
    requiredPlanFor: () => null,
    openUpgrade: vi.fn(),
  }),
  useFeature: () => ({ allowed: true, requiredPlan: null }),
  useLimit: () => 999,
  useFeatureValue: () => "",
  EntitlementProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

function courseFixture(overrides: Record<string, unknown> = {}): SafeCourseDetail {
  return {
    id: "c1",
    title: "Đại số 10",
    slug: "dai-so-10",
    excerpt: "",
    description: null,
    coverImage: null,
    coverPosition: null,
    categoryId: null,
    level: "BEGINNER",
    tags: [],
    visibility: "DRAFT",
    ownerId: null,
    accentKey: null,
    outcomes: [],
    seriesId: null,
    seriesOrder: 0,
    modules: [],
    ...overrides,
  } as unknown as SafeCourseDetail;
}

function renderEditor(
  course: SafeCourseDetail,
  readiness: LessonReadiness | null = null,
) {
  return renderWithProviders(
    withSnackbar(<CourseEditor course={course} readiness={readiness} categories={[]} />),
    { locale: "en" },
  );
}

describe("CourseEditor masthead (Batch B)", () => {
  it("renders the course-builder eyebrow", () => {
    renderEditor(courseFixture());
    expect(screen.getByText("Course builder")).toBeInTheDocument();
  });

  it("enables Publish for a draft course owned by the viewer", () => {
    renderEditor(courseFixture({ visibility: "DRAFT", ownerId: null }));
    expect(screen.getByRole("button", { name: "Publish" })).toBeEnabled();
  });

  it("shows a disabled Published state for an already-public course", () => {
    renderEditor(courseFixture({ visibility: "PUBLIC", ownerId: null }));
    expect(screen.getByRole("button", { name: /published/i })).toBeDisabled();
  });

  it("disables Publish when the viewer does not own the draft", () => {
    renderEditor(courseFixture({ visibility: "DRAFT", ownerId: "someone-else" }));
    expect(screen.getByRole("button", { name: "Publish" })).toBeDisabled();
  });
});

describe("CourseEditor action bar (Batch B)", () => {
  it("renders the structural + external action entry points", () => {
    renderEditor(courseFixture({ ownerId: null }));
    expect(screen.getByRole("button", { name: "Settings" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Classroom" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Gradebook" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Preview" })).toBeInTheDocument();
  });

  it("opens the course details drawer from the Settings action", async () => {
    renderEditor(courseFixture({ ownerId: null }));
    expect(screen.queryByRole("heading", { name: "Course details" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(await screen.findByRole("heading", { name: "Course details" })).toBeInTheDocument();
  });
});

const moduleFixture = (modOverrides: Record<string, unknown> = {}) =>
  courseFixture({
    modules: [
      {
        id: "m1",
        title: "Chương 1",
        sortOrder: 0,
        locked: false,
        lockReasons: [],
        hasPassword: false,
        availableFrom: null,
        availableUntil: null,
        sections: [],
        lessons: [
          {
            id: "l1",
            title: "Bài 1",
            type: "READING",
            sortOrder: 0,
            estimatedMinutes: 0,
            sectionId: null,
            videoUrl: null,
          },
        ],
        ...modOverrides,
      },
    ],
  });

describe("CourseEditor summary + readiness (Batch B)", () => {
  it("renders the module and lesson summary stats", () => {
    renderEditor(moduleFixture(), { l1: true });
    expect(screen.getByText("Modules")).toBeInTheDocument();
    expect(screen.getByText("Lessons")).toBeInTheDocument();
  });

  it("renders the readiness meter reflecting ready/total lessons", () => {
    renderEditor(moduleFixture(), { l1: false });
    expect(screen.getByText("Completeness")).toBeInTheDocument();
    expect(screen.getByText("0/1 lessons have content")).toBeInTheDocument();
  });
});

describe("CourseEditor module tree (Batch C)", () => {
  it("renders the password gating chip on a locked module", () => {
    renderEditor(moduleFixture({ hasPassword: true }), { l1: true });
    expect(screen.getByText("Password")).toBeInTheDocument();
  });

  it("opens the delete confirm dialog from the module trash action", async () => {
    renderEditor(moduleFixture(), { l1: true });
    await userEvent.click(screen.getByRole("button", { name: "Delete module" }));
    expect(await screen.findByText(/and all its lessons/i)).toBeInTheDocument();
  });

  it("marks the lesson readiness dot ready when the lesson has content", () => {
    const { container } = renderEditor(moduleFixture(), { l1: true });
    expect(container.querySelector('[data-ready="true"]')).not.toBeNull();
    expect(container.querySelector('[data-ready="false"]')).toBeNull();
  });

  it("marks the lesson readiness dot not-ready when the lesson is empty", () => {
    const { container } = renderEditor(moduleFixture(), { l1: false });
    expect(container.querySelector('[data-ready="false"]')).not.toBeNull();
  });

  it("opens the module create dialog from an add-module action", async () => {
    renderEditor(moduleFixture(), { l1: true });
    // Both the header and footer add-module controls share the label; either fires it.
    await userEvent.click(screen.getAllByRole("button", { name: "Add module" })[0]);
    expect(await screen.findByRole("heading", { name: "Add module" })).toBeInTheDocument();
  });

  it("opens the module create dialog from the onboarding empty-state CTA", async () => {
    renderEditor(courseFixture({ modules: [] }));
    await userEvent.click(screen.getByRole("button", { name: "Add your first module" }));
    expect(await screen.findByRole("heading", { name: "Add module" })).toBeInTheDocument();
  });

  it("keeps the numbered onboarding steps in the empty state", () => {
    renderEditor(courseFixture({ modules: [] }));
    expect(screen.getByText("Add a module")).toBeInTheDocument();
    expect(screen.getByText("Write content")).toBeInTheDocument();
  });
});
