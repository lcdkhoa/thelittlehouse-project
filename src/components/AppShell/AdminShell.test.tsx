import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePathname } from "next/navigation";
import { fireEvent, renderWithProviders, screen, within } from "../../../test/render";
import AdminShell from "./AdminShell";

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({
    planKey: "ultra",
    isAdmin: true,
    has: () => true,
    valueOf: () => true,
    requiredPlanFor: () => null,
    openUpgrade: vi.fn(),
  }),
}));

const mockAuth = vi.fn();
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => mockAuth() }));

describe("AdminShell", () => {
  beforeEach(() => {
    mockAuth.mockReturnValue({ user: { role: "admin", name: "Admin User" } });
    vi.mocked(usePathname).mockReturnValue("/admin");
  });

  it("renders group labels and items", () => {
    const { container } = renderWithProviders(
      <AdminShell badges={{ certificates: 0, orders: 0, health: 0 }}>
        <div>Admin Dashboard Content</div>
      </AdminShell>,
      { locale: "vi" },
    );

    const root = container.querySelector('[data-mode="admin"]');
    expect(root).toBeInTheDocument();
    expect(screen.getByText("Admin Dashboard Content")).toBeInTheDocument();

    const rail = screen.getByTestId("admin-rail");
    expect(rail).toBeInTheDocument();

    // Verify 5 group labels are rendered
    expect(within(rail).getByText("Tổng quan")).toBeInTheDocument();
    expect(within(rail).getByText("Người dùng & nội dung")).toBeInTheDocument();
    expect(within(rail).getByText("Doanh thu")).toBeInTheDocument();
    expect(within(rail).getByText("Truyền thông")).toBeInTheDocument();
    expect(within(rail).getByText("Hệ thống")).toBeInTheDocument();

    // Verify items
    const links = within(rail).getAllByRole("link");
    const hrefs = links.map((l) => l.getAttribute("href"));
    expect(hrefs).toContain("/admin");
    expect(hrefs).toContain("/admin/users");
    expect(hrefs).toContain("/admin/courses");
    expect(hrefs).toContain("/admin/certificates");
    expect(hrefs).toContain("/admin/orders");
    expect(hrefs).toContain("/admin/plans");
    expect(hrefs).toContain("/admin/discounts");
    expect(hrefs).toContain("/admin/notifications");
    expect(hrefs).toContain("/admin/audits");
  });

  it("shows the badge only when count > 0", () => {
    renderWithProviders(
      <AdminShell badges={{ certificates: 3, orders: 0, health: 2 }}>
        <div>Content</div>
      </AdminShell>,
      { locale: "vi" },
    );

    const rail = screen.getByTestId("admin-rail");
    const certLink = within(rail).getByRole("link", { name: /chứng chỉ/i });
    const ordersLink = within(rail).getByRole("link", { name: /đơn hàng/i });
    const healthLink = within(rail).getByRole("link", { name: /sức khoẻ hệ thống/i });

    expect(within(certLink).getByText("3")).toBeInTheDocument();
    expect(within(ordersLink).queryByText("0")).not.toBeInTheDocument();
    expect(within(healthLink).getByText("2")).toBeInTheDocument();
  });

  it("marks the active item with aria-current", () => {
    vi.mocked(usePathname).mockReturnValue("/admin");
    const { unmount } = renderWithProviders(
      <AdminShell badges={{ certificates: 0, orders: 0, health: 0 }}>
        <div>Content</div>
      </AdminShell>,
      { locale: "vi" },
    );

    const rail1 = screen.getByTestId("admin-rail");
    const todayLink = within(rail1).getByRole("link", { name: /hôm nay/i });
    const usersLink = within(rail1).getByRole("link", { name: /người dùng/i });

    expect(todayLink).toHaveAttribute("aria-current", "page");
    expect(usersLink).not.toHaveAttribute("aria-current");

    unmount();

    vi.mocked(usePathname).mockReturnValue("/admin/users/123");
    renderWithProviders(
      <AdminShell badges={{ certificates: 0, orders: 0, health: 0 }}>
        <div>Content</div>
      </AdminShell>,
      { locale: "vi" },
    );

    const rail2 = screen.getByTestId("admin-rail");
    const todayLink2 = within(rail2).getByRole("link", { name: /hôm nay/i });
    const usersLink2 = within(rail2).getByRole("link", { name: /người dùng/i });

    expect(todayLink2).not.toHaveAttribute("aria-current");
    expect(usersLink2).toHaveAttribute("aria-current", "page");
  });

  it("opens mobile drawer when menu button is clicked", () => {
    renderWithProviders(
      <AdminShell badges={{ certificates: 2, orders: 1, health: 0 }}>
        <div>Content</div>
      </AdminShell>,
      { locale: "vi" },
    );

    const menuBtn = screen.getByRole("button", { name: /menu|điều hướng|nav/i });
    expect(menuBtn).toBeInTheDocument();

    fireEvent.click(menuBtn);

    const drawers = screen.getAllByRole("presentation");
    expect(drawers.length).toBeGreaterThan(0);
  });
});
