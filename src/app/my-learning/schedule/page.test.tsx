import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen } from "@/../test/render";
import { getT } from "@/i18n/server";
import type { AuthUser } from "@/lib/auth";
import type { StudentToday } from "@/lib/student-today";

const mockCurrentUser = vi.fn<() => Promise<AuthUser | null>>();
const mockGetStudentToday = vi.fn<() => Promise<StudentToday>>();

vi.mock("@/lib/auth", () => ({
  getCurrentUser: () => mockCurrentUser(),
}));

vi.mock("@/lib/student-today", () => ({
  getStudentToday: (...args: unknown[]) => mockGetStudentToday(...(args as [])),
}));

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

describe("MyLearningSchedulePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCurrentUser.mockResolvedValue({
      id: "u1",
      email: "student@example.com",
      role: "student",
      tier: "free",
      createdAt: new Date(),
    } as AuthUser);
  });

  it("gọi getStudentToday với rangeDays=14, upcomingLimit=200 và hiển thị danh sách", async () => {
    const { default: MyLearningSchedulePage } = await import("./page");

    mockGetStudentToday.mockResolvedValue({
      overdue: [],
      overdueTotal: 0,
      upcoming: [
        {
          courseId: "c1",
          courseSlug: "toan-9",
          courseTitle: "Toán 9",
          className: null,
          lessonId: "l1",
          title: "Bài tập hệ phương trình",
          kind: "DUE",
          at: new Date("2026-11-12T13:00:00Z"),
          status: "NOT_SUBMITTED",
          liveUrl: null,
        },
      ],
      remarks: [],
      dueTodayCount: 0,
    });

    const jsx = await MyLearningSchedulePage();
    renderWithProviders(jsx, { locale: "vi" });

    expect(mockGetStudentToday).toHaveBeenCalledWith(
      "u1",
      expect.any(Date),
      expect.objectContaining({ rangeDays: 14, upcomingLimit: 200 }),
    );
    expect(screen.getByText("Bài tập hệ phương trình")).toBeInTheDocument();
  });

  it("người dùng chưa đăng nhập không báo lỗi mà hiện danh sách rỗng", async () => {
    mockCurrentUser.mockResolvedValue(null);
    const { default: MyLearningSchedulePage } = await import("./page");

    const jsx = await MyLearningSchedulePage();
    renderWithProviders(jsx, { locale: "vi" });

    expect(mockGetStudentToday).not.toHaveBeenCalled();
    expect(screen.getByText("14 ngày tới chưa có hạn nộp hay buổi học nào.")).toBeInTheDocument();
  });

  it("dùng ModernAppPage: đúng một main, heading cấp 1 đúng tiêu đề", async () => {
    const { default: MyLearningSchedulePage } = await import("./page");

    mockGetStudentToday.mockResolvedValue({
      overdue: [],
      overdueTotal: 0,
      upcoming: [],
      remarks: [],
      dueTodayCount: 0,
    });

    const jsx = await MyLearningSchedulePage();
    const { container } = renderWithProviders(jsx, { locale: "vi" });

    const mains = container.querySelectorAll("main");
    expect(mains).toHaveLength(1);
    expect(mains[0]).toHaveAttribute("data-app-page", "list");

    const t = await getT();
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading.textContent).toBe(t("myLearning.schedule.title"));
  });
});
