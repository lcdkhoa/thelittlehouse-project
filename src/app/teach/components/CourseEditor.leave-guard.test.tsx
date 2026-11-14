import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import type { SafeCourseDetail } from "@/utils/get-course";
import { ShellLeaveGuardProvider, GuardedLink } from "@/components/AppShell/leave-guard";
import CourseEditor from "./CourseEditor";

const pushMock = vi.fn();
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: pushMock, replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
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

vi.mock("@/contexts/OwnerEntitlementContext", () => ({
  useOwnerFeature: () => true,
}));

function courseFixture(): SafeCourseDetail {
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
  } as unknown as SafeCourseDetail;
}

function renderGuardedEditor() {
  return renderWithProviders(
    <SnackbarProvider>
      <ShellLeaveGuardProvider>
        <GuardedLink href="/teach/classroom">Classroom</GuardedLink>
        <CourseEditor
          course={courseFixture()}
          readiness={null}
          categories={[]}
          initialShareToken={null}
          seriesOptions={[]}
        />
      </ShellLeaveGuardProvider>
    </SnackbarProvider>,
  );
}

describe("CourseEditor leave guard", () => {
  beforeEach(() => {
    pushMock.mockReset();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response(JSON.stringify({ ok: true }), { status: 200 }))),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("does not open confirm-leave dialog when clean", async () => {
    const user = userEvent.setup();
    renderGuardedEditor();

    await user.click(screen.getByRole("link", { name: "Classroom", hidden: true }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens confirm-leave dialog when metaDirty and navigates on confirm", async () => {
    const user = userEvent.setup();
    renderGuardedEditor();

    await user.click(screen.getByRole("button", { name: /course settings/i }));
    await screen.findByRole("heading", { name: "Course settings" });
    const titleInput = screen.getByLabelText(/^Title/);
    await user.clear(titleInput);
    await user.type(titleInput, "Đại số 10 (sửa)");

    await user.click(screen.getByRole("link", { name: "Classroom", hidden: true }));

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toBeInTheDocument();
    expect(pushMock).not.toHaveBeenCalled();

    const leaveBtn = screen.getByRole("button", { name: /leave/i });
    await user.click(leaveBtn);

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/teach/classroom");
    });
  });
});
