import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { screen, waitFor } from "@testing-library/react";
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

const moduleFixture = (modOverrides: Record<string, unknown> = {}) =>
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
        ...modOverrides,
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

describe("CourseEditor — publish", () => {
  it("PATCHes the course to PUBLIC when Publish is clicked", async () => {
    const fetchMock = okFetch();
    const user = userEvent.setup();
    renderEditor(courseFixture({ visibility: "DRAFT", ownerId: null }));
    await user.click(screen.getByRole("button", { name: "Publish course" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/courses/c1",
        expect.objectContaining({ method: "PATCH" }),
      ),
    );
    const call = fetchMock.mock.calls.find((c) => c[0] === "/api/courses/c1")!;
    expect(JSON.parse((call[1] as RequestInit).body as string)).toMatchObject({
      visibility: "PUBLIC",
    });
  });
});

describe("CourseEditor — module create/edit", () => {
  it("POSTs a new module from the create dialog", async () => {
    const fetchMock = okFetch();
    const user = userEvent.setup();
    renderEditor(moduleFixture(), { l1: true });
    await user.click(screen.getAllByRole("button", { name: "Add module" })[0]);
    await screen.findByRole("heading", { name: "Add module" });
    await user.type(screen.getByRole("textbox", { name: /Title/ }), "Chương mới");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/courses/c1/modules",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    const call = fetchMock.mock.calls.find((c) => c[0] === "/api/courses/c1/modules")!;
    expect(JSON.parse((call[1] as RequestInit).body as string)).toMatchObject({
      title: "Chương mới",
    });
  });

  it("PATCHes an existing module from the edit dialog", async () => {
    const fetchMock = okFetch();
    const user = userEvent.setup();
    renderEditor(moduleFixture(), { l1: true });
    await user.click(screen.getByRole("button", { name: "Edit module" }));
    await screen.findByRole("heading", { name: "Edit module" });
    const title = screen.getByDisplayValue("Chương 1");
    await user.clear(title);
    await user.type(title, "Chương 1 (sửa)");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/modules/m1",
        expect.objectContaining({ method: "PATCH" }),
      ),
    );
  });
});

describe("CourseEditor — lesson + section create", () => {
  it("POSTs a new lesson from the add-lesson dialog", async () => {
    const fetchMock = okFetch();
    const user = userEvent.setup();
    renderEditor(moduleFixture(), { l1: true });
    await user.click(screen.getByRole("button", { name: "Add lesson" }));
    await screen.findByRole("heading", { name: "Add lesson" });
    await user.type(screen.getByRole("textbox", { name: /Title/ }), "Bài 2");
    // The default type is READING; submit as-is.
    await user.click(screen.getByRole("button", { name: "Add", exact: true }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/modules/m1/lessons",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    const call = fetchMock.mock.calls.find((c) => c[0] === "/api/modules/m1/lessons")!;
    expect(JSON.parse((call[1] as RequestInit).body as string)).toMatchObject({
      title: "Bài 2",
      type: "READING",
    });
  });

  it("POSTs a new sub-module (section) from the add-section dialog", async () => {
    const fetchMock = okFetch();
    const user = userEvent.setup();
    renderEditor(moduleFixture(), { l1: true });
    await user.click(screen.getByRole("button", { name: "Add sub-module" }));
    await screen.findByRole("heading", { name: "Add sub-module" });
    await user.type(screen.getByRole("textbox", { name: /Sub-module title/ }), "Phần A");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/modules/m1/sections",
        expect.objectContaining({ method: "POST" }),
      ),
    );
  });
});

describe("CourseEditor — section dialog schedule window", () => {
  it("inverted window ⇒ inline error, no request, focus lands on the 'Available until' field", async () => {
    const fetchMock = okFetch();
    const user = userEvent.setup();
    renderEditor(
      moduleFixture({
        sections: [
          {
            id: "s1",
            title: "Phần A",
            sortOrder: 0,
            hasPassword: false,
            locked: false,
            lockReasons: [],
            availableFrom: "2026-10-10T00:00:00.000Z",
            availableUntil: "2026-10-01T00:00:00.000Z",
          },
        ],
      }),
      { l1: true },
    );
    await user.click(screen.getByRole("button", { name: "Edit sub-module" }));
    await screen.findByRole("heading", { name: "Edit sub-module" });
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText(/must be on or before/i)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalledWith("/api/sections/s1", expect.anything());
    // Nút Lưu không bị disable, nên người dùng phải được đưa tới ô sai (form-error 3 tầng).
    expect(screen.getByRole("button", { name: /Available until/i })).toHaveFocus();
  });
});

describe("CourseEditor — error surfacing", () => {
  it("shows an error when a module create request fails", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: false,
      json: async () => ({ success: false, error: "Module blew up" }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    renderEditor(moduleFixture(), { l1: true });
    await user.click(screen.getAllByRole("button", { name: "Add module" })[0]);
    await screen.findByRole("heading", { name: "Add module" });
    await user.type(screen.getByRole("textbox", { name: /Title/ }), "X");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Module blew up")).toBeInTheDocument();
  });
});
