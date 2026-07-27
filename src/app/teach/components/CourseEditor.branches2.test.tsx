import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import type { SafeCourseDetail } from "@/utils/get-course";
import type { LessonReadiness } from "@/utils/get-course-readiness";
import CourseEditor from "./CourseEditor";

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));
vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {}, version: "test" }));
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
// The module access-lock gate (canLock) resolves on the course OWNER's tier
// via useOwnerFeature (D-203/BUG#5) — keep it unlocked here too, matching this
// file's blanket-allowed useFeature stub.
vi.mock("@/contexts/OwnerEntitlementContext", () => ({
  useOwnerFeature: () => true,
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

const moduleFixture = () =>
  courseFixture({
    modules: [
      {
        id: "m1",
        title: "Chương 1",
        summary: "",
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
      },
    ],
  });

function renderEditor(course: SafeCourseDetail, readiness: LessonReadiness | null = null) {
  return renderWithProviders(
    withSnackbar(<CourseEditor course={course} readiness={readiness} categories={[]} />),
    { locale: "en" },
  );
}

function okFetch() {
  const fetchMock = vi.fn(async () => ({
    ok: true,
    json: async () => ({ success: true, data: [] }),
  }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe("CourseEditor — module delete", () => {
  it("DELETEs the module after confirming", async () => {
    const fetchMock = okFetch();
    const user = userEvent.setup();
    renderEditor(moduleFixture(), { l1: true });
    await user.click(screen.getByRole("button", { name: "Delete module" }));
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/modules/m1",
        expect.objectContaining({ method: "DELETE" }),
      ),
    );
  });
});

describe("CourseEditor — metadata save (multi-field)", () => {
  it("PATCHes excerpt and description changes", async () => {
    const fetchMock = okFetch();
    const user = userEvent.setup();
    // excerpt/description fields carry no accessible label — seed initial values
    // so getByDisplayValue can target them. fireEvent.change (not userEvent.type)
    // keeps this fast enough to never time out under full-suite load.
    renderEditor(courseFixture({ ownerId: null, excerpt: "old ex", description: "old desc" }));
    await user.click(screen.getByRole("button", { name: "Settings" }));
    await screen.findByRole("heading", { name: "Course settings" });

    fireEvent.change(screen.getByDisplayValue("old ex"), { target: { value: "A quick summary" } });
    fireEvent.change(screen.getByDisplayValue("old desc"), {
      target: { value: "The full overview" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/courses/c1",
        expect.objectContaining({ method: "PATCH" }),
      ),
    );
    const patch = fetchMock.mock.calls.find(
      (c) => c[0] === "/api/courses/c1" && (c[1] as RequestInit)?.method === "PATCH",
    )!;
    const body = JSON.parse((patch[1] as RequestInit).body as string);
    expect(body.excerpt).toBe("A quick summary");
    expect(body.description).toBe("The full overview");
  });

  it("serializes a typed learning outcome in the save", async () => {
    const fetchMock = okFetch();
    const user = userEvent.setup();
    renderEditor(courseFixture({ ownerId: null }));
    await user.click(screen.getByRole("button", { name: "Settings" }));
    const drawer = await screen.findByRole("heading", { name: "Course settings" });
    const panel = drawer.closest("[role='dialog']") as HTMLElement;

    fireEvent.click(within(panel).getByRole("button", { name: "Add outcome" }));
    // The new outcome row carries a delete button labelled "Delete"; its sibling
    // textbox is the outcome input. fireEvent.change keeps this fast.
    const del = within(panel).getByRole("button", { name: "Delete" });
    const row = del.closest(".MuiStack-root") as HTMLElement;
    const input = row.querySelector("input, textarea") as HTMLElement;
    fireEvent.change(input, { target: { value: "Understand vectors" } });
    fireEvent.click(within(panel).getByRole("button", { name: "Save details" }));

    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          (c) => c[0] === "/api/courses/c1" && (c[1] as RequestInit)?.method === "PATCH",
        ),
      ).toBe(true),
    );
    const patch = fetchMock.mock.calls.find(
      (c) => c[0] === "/api/courses/c1" && (c[1] as RequestInit)?.method === "PATCH",
    )!;
    const body = JSON.parse((patch[1] as RequestInit).body as string);
    expect(body.outcomes).toContain("Understand vectors");
  });
});
