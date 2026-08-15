import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import type { SafeCourseDetail } from "@/utils/get-course";
import type { LessonReadiness } from "@/utils/get-course-readiness";
import CourseEditor from "./CourseEditor";

/** Branch coverage for CourseEditor's module-lock (module_access_lock) save path. */

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));
vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {}, version: "test" }));
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({
    planKey: "premium",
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
// file's blanket-allowed useFeature stub (this file exercises the module-lock
// save path, so canLock must stay true).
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
    json: async () => ({ success: true, data: {} }),
  }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe("CourseEditor — module lock (password)", () => {
  it("PATCHes the module with a password from the edit dialog", async () => {
    const fetchMock = okFetch();
    const user = userEvent.setup();
    renderEditor(moduleFixture(), { l1: true });
    await user.click(screen.getByRole("button", { name: "Edit module" }));
    await screen.findByRole("heading", { name: "Edit module" });

    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret" } });
    await user.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/modules/m1",
        expect.objectContaining({ method: "PATCH" }),
      ),
    );
    const call = fetchMock.mock.calls.find((c) => c[0] === "/api/modules/m1")!;
    expect(JSON.parse((call[1] as RequestInit).body as string)).toMatchObject({
      password: "secret",
    });
  });
});
