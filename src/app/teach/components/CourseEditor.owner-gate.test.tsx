import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import { EntitlementProvider } from "@/contexts/EntitlementContext";
import { OwnerEntitlementProvider } from "@/contexts/OwnerEntitlementContext";
import type { EntitlementSnapshot } from "@/lib/entitlements-core";
import type { SafeCourseDetail } from "@/utils/get-course";
import type { LessonReadiness } from "@/utils/get-course-readiness";
import CourseEditor from "./CourseEditor";

/**
 * BUG #5 (D-203 follow-up): the module access-lock gate (canLock) must resolve
 * on the course OWNER's tier, never the acting author's — the module
 * create/update routes enforce this with no actor/admin bypass. These tests
 * use the REAL EntitlementProvider (actor) and OwnerEntitlementProvider
 * (owner) — not mocks — with deliberately MISMATCHED snapshots, so a padlock
 * that silently followed the actor instead of the owner would be caught here.
 */

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));
vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {}, version: "test" }));

function snapshot(values: Record<string, boolean | number | string>): EntitlementSnapshot {
  return {
    planKey: "premium",
    isAdmin: false,
    values,
    catalog: Object.keys(values).map((key) => ({
      key,
      name: key,
      valueType: "boolean",
      requiredPlanKey: "premium",
      requiredPlanName: "Premium",
    })),
  };
}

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

function renderEditor(
  actorValues: Record<string, boolean>,
  ownerValues: Record<string, boolean>,
  course: SafeCourseDetail = moduleFixture(),
  readiness: LessonReadiness | null = { l1: true },
) {
  return renderWithProviders(
    withSnackbar(
      <EntitlementProvider snapshot={snapshot(actorValues)}>
        <OwnerEntitlementProvider snapshot={snapshot(ownerValues)}>
          <CourseEditor course={course} readiness={readiness} categories={[]} />
        </OwnerEntitlementProvider>
      </EntitlementProvider>,
    ),
    { locale: "en" },
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("CourseEditor — module access-lock owner-tier gating (D-203/BUG#5 co-teacher mismatch)", () => {
  it("locks the password field when the owner snapshot lacks module_access_lock, even though the actor has it", async () => {
    renderEditor({ module_access_lock: true }, { module_access_lock: false });
    fireEvent.click(screen.getByRole("button", { name: "Edit module" }));
    await screen.findByRole("heading", { name: "Edit module" });
    expect(screen.getByLabelText("Password")).toBeDisabled();
  });

  it("unlocks the password field when the owner snapshot has module_access_lock, even though the actor lacks it", async () => {
    renderEditor({ module_access_lock: false }, { module_access_lock: true });
    fireEvent.click(screen.getByRole("button", { name: "Edit module" }));
    await screen.findByRole("heading", { name: "Edit module" });
    await waitFor(() => expect(screen.getByLabelText("Password")).not.toBeDisabled());
  });
});
