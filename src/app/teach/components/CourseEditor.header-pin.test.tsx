import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { GuardedLink, ShellLeaveGuardProvider } from "@/components/AppShell/leave-guard";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import type { SafeCourseDetail } from "@/utils/get-course";
import type { LessonReadiness } from "@/utils/get-course-readiness";
import CourseEditor from "./CourseEditor";

const routerMock = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  back: vi.fn(),
}));

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => routerMock,
}));

const searchParamsMock = vi.hoisted(() => ({
  current: new URLSearchParams(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: vi.fn(() => "/teach/courses/c1"),
  useSearchParams: () => searchParamsMock.current,
  useParams: () => ({ id: "c1" }),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));

vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {}, version: "test" }));

const authMock = vi.hoisted(() => ({
  user: { id: "owner-1", role: "teacher" } as { id: string; role: string } | null,
}));

vi.mock("@/contexts/AuthContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/contexts/AuthContext")>();
  return {
    ...actual,
    useAuth: () => ({
      user: authMock.user,
      loading: false,
      refresh: vi.fn(),
      signOut: vi.fn(),
    }),
  };
});

vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({
    planKey: "ultra",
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
  useOwnerLimit: () => 999,
}));

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

function courseFixture(overrides: Record<string, unknown> = {}): SafeCourseDetail {
  return {
    id: "c1",
    title: "Khoá học mẫu",
    slug: "khoa-hoc-mau",
    excerpt: "",
    description: null,
    coverImage: null,
    coverPosition: null,
    categoryId: null,
    level: "BEGINNER",
    tags: [],
    visibility: "DRAFT",
    ownerId: "owner-1",
    accentKey: null,
    outcomes: [],
    seriesId: null,
    seriesOrder: 0,
    modules: [
      {
        id: "m1",
        title: "Chương 1",
        sortOrder: 0,
        locked: true,
        lockReasons: ["SCHEDULE"],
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
            optional: false,
            estimatedMinutes: 15,
            sectionId: null,
            locked: false,
            lockReasons: [],
            hasPassword: false,
            availableFrom: null,
            availableUntil: null,
          },
          {
            id: "l2",
            title: "Bài 2",
            type: "VIDEO",
            sortOrder: 1,
            optional: false,
            estimatedMinutes: 30,
            sectionId: null,
            locked: true,
            lockReasons: ["PASSWORD"],
            hasPassword: true,
            availableFrom: null,
            availableUntil: null,
          },
        ],
      },
      {
        id: "m2",
        title: "Chương 2",
        sortOrder: 1,
        locked: false,
        lockReasons: [],
        hasPassword: false,
        availableFrom: null,
        availableUntil: null,
        sections: [],
        lessons: [],
      },
    ],
    ...overrides,
  } as unknown as SafeCourseDetail;
}

function renderEditor(
  course: SafeCourseDetail = courseFixture(),
  readiness: LessonReadiness | null = null,
  activeClassCount = 0,
) {
  return renderWithProviders(
    withSnackbar(
      <CourseEditor
        course={course}
        readiness={readiness}
        categories={[]}
        activeClassCount={activeClassCount}
      />,
    ),
    { locale: "vi" },
  );
}

/**
 * Helper duy nhất để mở menu quản lí / cài đặt khoá.
 * Task 4 chỉ cần sửa helper này nếu nút mở đổi nhãn.
 */
function openSettings() {
  fireEvent.click(screen.getByRole("button", { name: /^Cài đặt/i }));
}

function openInfo() {
  openSettings();
  fireEvent.click(screen.getByText(/Cài đặt chung/i));
}

function openFiles() {
  openSettings();
  fireEvent.click(screen.getByText(/Quản l[iíý] tệp/i));
}

function closeOverlay() {
  const modal = document.querySelector(".MuiModal-root");
  if (modal) {
    fireEvent.keyDown(modal, { key: "Escape", code: "Escape" });
  }
}

describe("CourseEditor header pin (Task 3)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    searchParamsMock.current = new URLSearchParams();
    authMock.user = { id: "owner-1", role: "teacher" };
  });

  it("nút Công khai khoá theo quyền (owner+draft, co-teacher, admin+draft, public) và gọi API publish", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { visibility: "PUBLIC" } }),
    } as Response);

    // Owner + DRAFT -> có nút và bấm gọi API
    renderEditor(courseFixture({ visibility: "DRAFT", ownerId: "owner-1" }));
    const publishBtn = screen.getByRole("button", { name: "Công khai khoá" });
    expect(publishBtn).toBeInTheDocument();
    fireEvent.click(publishBtn);
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        "/api/courses/c1",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ visibility: "PUBLIC" }),
        }),
      );
    });
    fetchSpy.mockRestore();

    // Co-teacher ACCEPTED (không phải owner) + DRAFT -> không có
    cleanup();
    authMock.user = { id: "co-teacher-1", role: "teacher" };
    renderEditor(courseFixture({ visibility: "DRAFT", ownerId: "owner-1" }));
    expect(screen.queryByRole("button", { name: "Công khai khoá" })).not.toBeInTheDocument();

    // Admin không phải chủ + DRAFT -> có
    cleanup();
    authMock.user = { id: "admin-1", role: "admin" };
    renderEditor(courseFixture({ visibility: "DRAFT", ownerId: "owner-1" }));
    expect(screen.getByRole("button", { name: "Công khai khoá" })).toBeInTheDocument();

    // Khoá đã công khai -> không có
    cleanup();
    authMock.user = { id: "owner-1", role: "teacher" };
    renderEditor(courseFixture({ visibility: "PUBLIC", ownerId: "owner-1" }));
    expect(screen.queryByRole("button", { name: "Công khai khoá" })).not.toBeInTheDocument();
  });

  it("link Xem như học sinh trỏ đúng preview href và target=_blank", () => {
    renderEditor(courseFixture({ slug: "khoa-hoc-mau" }));
    const previewLink = screen.getByRole("link", { name: "Xem như học sinh" });
    expect(previewLink).toHaveAttribute("href", "/courses/khoa-hoc-mau/learn?preview=1");
    expect(previewLink).toHaveAttribute("target", "_blank");
  });

  it("chủ khoá mở được đủ 6 hộp thoại: thông tin chung, tệp, lớp học, chứng chỉ, giám sát, sao lưu", async () => {
    // 1. Tệp
    renderEditor(courseFixture({ ownerId: "owner-1" }));
    openFiles();
    expect(await screen.findByRole("dialog")).toBeInTheDocument();

    // 2. Lớp học
    cleanup();
    renderEditor(courseFixture({ ownerId: "owner-1" }));
    openSettings();
    fireEvent.click(await screen.findByText(/Thông báo & giáo viên phụ/i));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();

    // 3. Chứng chỉ
    cleanup();
    renderEditor(courseFixture({ ownerId: "owner-1" }));
    openSettings();
    fireEvent.click(await screen.findByText(/Chứng chỉ/i));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();

    // 4. Giám sát
    cleanup();
    renderEditor(courseFixture({ ownerId: "owner-1" }));
    openSettings();
    fireEvent.click(await screen.findByText(/Giám sát/i));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();

    // 5. Sao lưu
    cleanup();
    renderEditor(courseFixture({ ownerId: "owner-1" }));
    openSettings();
    fireEvent.click(await screen.findByText(/Sao lưu/i));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();

    // 6. Thông tin chung
    cleanup();
    renderEditor(courseFixture({ ownerId: "owner-1" }));
    openInfo();
    expect((await screen.findAllByLabelText(/Tiêu đề/i)).length).toBeGreaterThan(0);
  });

  it("đồng giáo viên chỉ mở được thông tin chung, tệp, lớp học; 3 ô chủ khoá vắng mặt kèm dòng giải thích", async () => {
    authMock.user = { id: "co-teacher-1", role: "teacher" };
    renderEditor(courseFixture({ ownerId: "owner-1" }));

    openSettings();
    expect(await screen.findByText(/Cài đặt chung/i)).toBeInTheDocument();
    expect(screen.getByText(/Quản l[iíý] tệp/i)).toBeInTheDocument();
    expect(screen.getByText(/Thông báo & giáo viên phụ/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Chứng chỉ/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Giám sát/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Sao lưu/i })).not.toBeInTheDocument();
    expect(screen.getByText(/chủ khoá/i)).toBeInTheDocument();
  });

  it("hiện số thay đổi chưa lưu khi hasAttemptedLeave + metaDirty, và hiện số tệp khi ops.attachments > 0", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("ops-summary")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              coTeachers: 1,
              announcements: 0,
              certEnabled: false,
              certIssued: 0,
              proctorEnabled: false,
              attachments: 4,
            },
          }),
        } as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: [] }),
      } as Response;
    });

    renderWithProviders(
      <SnackbarProvider>
        <ShellLeaveGuardProvider>
          <GuardedLink href="/teach/classroom">Lớp học</GuardedLink>
          <CourseEditor
            course={courseFixture()}
            categories={[]}
            readiness={{ l1: true, l2: false }}
            activeClassCount={1}
          />
        </ShellLeaveGuardProvider>
      </SnackbarProvider>,
      { locale: "vi" },
    );

    // Chờ ops.attachments = 4 hiện trong menu Cài đặt
    openSettings();
    await waitFor(() => {
      expect(screen.getByText(/4 tệp/i)).toBeInTheDocument();
    });
    closeOverlay();

    // Làm bẩn meta (đổi tên khoá trong Cài đặt chung)
    openInfo();
    const titleInput = await screen.findByDisplayValue("Khoá học mẫu");
    fireEvent.change(titleInput, { target: { value: "Khoá học đã sửa" } });
    closeOverlay();

    // Thử rời trang để kích hoạt hasAttemptedLeave
    closeOverlay();
    fireEvent.click(await screen.findByRole("link", { name: "Lớp học" }));
    fireEvent.click(await screen.findByRole("button", { name: /Ở lại/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^Cài đặt.*1/i })).toBeInTheDocument();
    });

    fetchSpy.mockRestore();
  });

  it("hiện slug, số chương, số bài, số bài khoá, tổng thời lượng và độ hoàn thiện", () => {
    const readiness: LessonReadiness = {
      l1: true,
      l2: false,
    };
    renderEditor(courseFixture(), readiness);

    const meta = within(screen.getByTestId("page-header-meta"));
    expect(meta.getByText("/courses/khoa-hoc-mau")).toBeInTheDocument();
    expect(meta.getByText("2 chương")).toBeInTheDocument();
    expect(meta.getByText("2 bài học")).toBeInTheDocument(); // 2 chương & 2 bài
    expect(meta.getByText("45 phút")).toBeInTheDocument(); // 15 + 30
    expect(meta.getByText("1/2 bài học đã có nội dung")).toBeInTheDocument(); // readiness 1/2
  });
});
