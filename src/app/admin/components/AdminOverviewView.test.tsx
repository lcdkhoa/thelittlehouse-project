import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../../test/render";
import { SIGNAL_ORDER, signalTone, type SignalKey } from "@/lib/admin-overview-core";
import type { AdminOverview } from "@/lib/admin-overview";
import AdminOverviewView from "./AdminOverviewView";

const refreshMock = vi.fn();
vi.mock("next/navigation", async () => {
  const actual = await vi.importActual("next/navigation");
  return {
    ...actual,
    useRouter: () => ({
      refresh: refreshMock,
      push: vi.fn(),
      replace: vi.fn(),
      back: vi.fn(),
      forward: vi.fn(),
      prefetch: vi.fn(),
    }),
  };
});

const mockSampleOverview: AdminOverview = {
  generatedAt: "2026-11-12T02:42:00.000Z",
  system: null,
  kpis: {
    signups7d: { total: 22, student: 21, teacher: 1 },
    signups30d: { total: 33, student: 30, teacher: 3 },
    demo30d: 5,
    paid30d: 2,
    canceled30d: 3,
    pendingOrders: 0,
    users: 210,
    courses: 21,
  },
  recentSignups: [
    {
      id: "u-teacher",
      name: "Lê Thu Hà",
      email: "ha@truong.edu.vn",
      role: "teacher",
      createdAt: new Date().toISOString(),
      emailVerified: true,
      roleChosen: true,
      courseCount: 1,
      hasPaid: false,
    },
    {
      id: "u-student",
      name: "Trần Minh Khang",
      email: "khang@gmail.com",
      role: "student",
      createdAt: new Date().toISOString(),
      emailVerified: true,
      roleChosen: true,
      courseCount: null,
      hasPaid: null,
    },
    {
      id: "u-unverified",
      name: "Võ Quang",
      email: "quang@gmail.com",
      role: "student",
      createdAt: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000).toISOString(),
      emailVerified: false,
      roleChosen: true,
      courseCount: null,
      hasPaid: null,
    },
    {
      id: "u-norole",
      name: "Nguyễn An",
      email: "an@gmail.com",
      role: "student",
      createdAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString(),
      emailVerified: true,
      roleChosen: false,
      courseCount: null,
      hasPaid: null,
    },
  ],
  teacherFunnel30d: { signedUp: 3, withCourse: 1, paid: 0 },
  recentAdminActions: [
    {
      id: "a-1",
      action: "impersonate.start",
      actorEmail: "admin@test.com",
      targetLabel: "ha@truong.edu.vn",
      createdAt: new Date().toISOString(),
    },
  ],
  todo: {
    stalePendingOrders: 0,
    certRevocationsPending: 0,
  },
  signals: SIGNAL_ORDER.map((key: SignalKey) => ({
    key,
    count: key === "banned" ? 5 : key === "unverified" ? 1 : 0,
    tone: signalTone(key, key === "banned" ? 5 : key === "unverified" ? 1 : 0),
  })),
  deviceOverLimitTop: [],
};

const mockEmptyOverview: AdminOverview = {
  generatedAt: "2026-11-12T00:00:00.000Z",
  system: null,
  kpis: {
    signups7d: { total: 0, student: 0, teacher: 0 },
    signups30d: { total: 0, student: 0, teacher: 0 },
    demo30d: 0,
    paid30d: 0,
    canceled30d: 0,
    pendingOrders: 0,
    users: 0,
    courses: 0,
  },
  recentSignups: [],
  teacherFunnel30d: { signedUp: 0, withCourse: 0, paid: 0 },
  recentAdminActions: [],
  todo: { stalePendingOrders: 0, certRevocationsPending: 0 },
  signals: SIGNAL_ORDER.map((key) => ({ key, count: 0, tone: signalTone(key, 0) })),
  deviceOverLimitTop: [],
};

describe("AdminOverviewView", () => {
  it("todo empty shows the all-clear line", () => {
    renderWithProviders(<AdminOverviewView data={mockSampleOverview} />, { locale: "vi" });
    expect(screen.getByText("Không có việc nào đang chờ")).toBeInTheDocument();
  });

  it("todo with counts links to orders and certificates", () => {
    const dataWithTodo: AdminOverview = {
      ...mockSampleOverview,
      todo: { stalePendingOrders: 3, certRevocationsPending: 2 },
    };
    renderWithProviders(<AdminOverviewView data={dataWithTodo} />, { locale: "vi" });

    expect(screen.queryByText("Không có việc nào đang chờ")).not.toBeInTheDocument();

    const orderLink = screen.getByRole("link", { name: /Xem đơn hàng/i });
    expect(orderLink).toHaveAttribute("href", "/admin/orders");
    expect(screen.getByText(/3 đơn chuyển khoản chờ quá 24 giờ/i)).toBeInTheDocument();

    const certLink = screen.getByRole("link", { name: /Xem chứng chỉ/i });
    expect(certLink).toHaveAttribute("href", "/admin/certificates");
    expect(screen.getByText(/2 yêu cầu thu hồi chứng chỉ/i)).toBeInTheDocument();
  });

  it("teacher signup shows course and plan chips, student does not", () => {
    renderWithProviders(<AdminOverviewView data={mockSampleOverview} />, { locale: "vi" });

    // Teacher chips
    expect(screen.getByText("Đã tạo 1 khoá")).toBeInTheDocument();
    expect(screen.getByText("Chưa mua gói")).toBeInTheDocument();

    // Verify links to user detail
    const teacherLink = screen.getByRole("link", { name: /Lê Thu Hà/i });
    expect(teacherLink).toHaveAttribute("href", "/admin/users/u-teacher");
    const studentLink = screen.getByRole("link", { name: /Trần Minh Khang/i });
    expect(studentLink).toHaveAttribute("href", "/admin/users/u-student");
  });

  it("unverified shows days", () => {
    renderWithProviders(<AdminOverviewView data={mockSampleOverview} />, { locale: "vi" });
    expect(screen.getByText(/Chưa xác minh email · 4 ngày/i)).toBeInTheDocument();
    expect(screen.getByText("Chưa chọn vai trò")).toBeInTheDocument();
  });

  it("signals render in SIGNAL_ORDER with tone", () => {
    const { container } = renderWithProviders(<AdminOverviewView data={mockSampleOverview} />, {
      locale: "vi",
    });

    const signalItems = container.querySelectorAll("[data-testid^='signal-item-']");
    expect(signalItems.length).toBe(SIGNAL_ORDER.length);

    SIGNAL_ORDER.forEach((key, index) => {
      const item = signalItems[index];
      expect(item).toHaveAttribute("data-testid", `signal-item-${key}`);
    });

    // Check banned has info tone, unverified has warn tone, others ok
    const bannedItem = screen.getByTestId("signal-item-banned");
    expect(bannedItem).toHaveAttribute("data-tone", "info");

    const unverifiedItem = screen.getByTestId("signal-item-unverified");
    expect(unverifiedItem).toHaveAttribute("data-tone", "warn");

    const paidPastExpiryItem = screen.getByTestId("signal-item-paidPastExpiry");
    expect(paidPastExpiryItem).toHaveAttribute("data-tone", "ok");
  });

  it("empty overview renders without crashing", () => {
    renderWithProviders(<AdminOverviewView data={mockEmptyOverview} />, { locale: "vi" });
    expect(screen.getByRole("heading", { level: 1, name: /Hôm nay|Today/i })).toBeInTheDocument();
    expect(screen.getByText("Không có việc nào đang chờ")).toBeInTheDocument();
  });

  it("header date formats with locale in vi and en", () => {
    const fixedData: AdminOverview = {
      ...mockSampleOverview,
      generatedAt: "2026-11-11T20:05:00.000Z",
    };
    const { unmount } = renderWithProviders(<AdminOverviewView data={fixedData} />, {
      locale: "vi",
    });
    expect(screen.getByText("Thứ Năm, 12/11/2026 · cập nhật lúc 03:05")).toBeInTheDocument();
    unmount();

    renderWithProviders(<AdminOverviewView data={fixedData} />, {
      locale: "en",
    });
    expect(screen.getByText("Thursday, 11/12/2026 · updated at 03:05")).toBeInTheDocument();
  });

  it("refresh button calls router.refresh", async () => {
    refreshMock.mockClear();
    renderWithProviders(<AdminOverviewView data={mockSampleOverview} />, { locale: "vi" });

    const refreshButton = screen.getByRole("button", { name: /Làm mới/i });
    await userEvent.click(refreshButton);

    expect(refreshMock).toHaveBeenCalled();
  });

  it("renders system card when system is null with unreadable message", () => {
    const data: AdminOverview = {
      ...mockEmptyOverview,
      system: null,
    };
    renderWithProviders(<AdminOverviewView data={data} />, { locale: "vi" });
    expect(screen.getByText("Chưa đọc được trạng thái hệ thống")).toBeInTheDocument();
  });

  it("renders system card with cron failed showing red dot and cron name", () => {
    const data: AdminOverview = {
      ...mockEmptyOverview,
      system: {
        checkedAt: "2026-11-13T02:30:00.000Z",
        version: "prod-v1.11.0",
        db: { ok: true, ms: 15 },
        logDir: { ok: true, usedBytes: 100, freeBytes: 1000 },
        crons: [
          {
            name: "media-purge",
            state: "failed",
            lastStartedAt: "2026-11-13T02:00:00.000Z",
            nextRunAt: "2026-11-14T02:00:00.000Z",
          },
          {
            name: "unverified-accounts",
            state: "overdue",
            lastStartedAt: "2026-11-12T02:00:00.000Z",
            nextRunAt: "2026-11-13T02:00:00.000Z",
          },
          {
            name: "health-check",
            state: "ok",
            lastStartedAt: "2026-11-13T02:30:00.000Z",
            nextRunAt: "2026-11-13T02:45:00.000Z",
          },
        ],
        openIncidents: ["cron:media-purge:failed"],
        errors24h: { needsAttention: 3, regressed: 1, occurrences: 10, warnings: 2 },
        alertEmailsConfigured: true,
        bulletinSent: 0,
        purged: { cronRuns: 0, loginEvents: 0 },
      },
    };
    renderWithProviders(<AdminOverviewView data={data} />, { locale: "vi" });
    expect(screen.getByText("media-purge hỏng · unverified-accounts quá giờ")).toBeInTheDocument();
    expect(screen.getByText("2 mới · 1 tái phát")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Sức khoẻ hệ thống/i })).toHaveAttribute(
      "href",
      "/admin/health",
    );
  });

  it("renders deviceOverLimitTop links to /admin/users/<id>?tab=devices with device count", () => {
    const data: AdminOverview = {
      ...mockEmptyOverview,
      signals: SIGNAL_ORDER.map((key) => ({
        key,
        count: key === "deviceOverLimit" ? 2 : 0,
        tone: key === "deviceOverLimit" ? "warn" : "ok",
      })),
      deviceOverLimitTop: [
        {
          id: "u-1",
          name: "Nguyễn Văn A",
          email: "a@test.com",
          deviceCount: 3,
          ipCount: 2,
          limit: 1,
          tier: "free",
        },
        {
          id: "u-2",
          name: null,
          email: "b@test.com",
          deviceCount: 4,
          ipCount: 3,
          limit: 3,
          tier: "premium",
        },
      ],
    };
    renderWithProviders(<AdminOverviewView data={data} />, { locale: "vi" });
    const link1 = screen.getByRole("link", { name: "Nguyễn Văn A" });
    expect(link1).toHaveAttribute("href", "/admin/users/u-1?tab=devices");
    const link2 = screen.getByRole("link", { name: "b@test.com" });
    expect(link2).toHaveAttribute("href", "/admin/users/u-2?tab=devices");
    expect(screen.getByText(/3 thiết bị/)).toBeInTheDocument();
    expect(screen.getByText(/4 thiết bị/)).toBeInTheDocument();
  });

  it("renders inside ModernAppPage (single main[data-app-page=list], h1, no breadcrumb)", () => {
    const { container } = renderWithProviders(<AdminOverviewView data={mockSampleOverview} />, {
      locale: "vi",
    });
    const mains = container.querySelectorAll("main[data-app-page='list']");
    expect(mains).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Hôm nay");
    expect(container.querySelector('nav[aria-label="breadcrumb"]')).toBeNull();
  });
});
