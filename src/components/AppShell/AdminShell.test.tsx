import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePathname } from "next/navigation";
import { fireEvent, renderWithProviders, screen, waitFor, within } from "../../../test/render";
import AdminShell from "./AdminShell";
import { adminRailGroups } from "./admin-nav-items";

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
      <AdminShell
        badges={{ certificates: 0, orders: 0, health: 0 }}
        crumbs={<span>Admin Crumb</span>}
        initialRail="expanded"
      >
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
      <AdminShell
        badges={{ certificates: 3, orders: 0, health: 2 }}
        crumbs={<span>Admin Crumb</span>}
        initialRail="expanded"
      >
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
      <AdminShell
        badges={{ certificates: 0, orders: 0, health: 0 }}
        crumbs={<span>Admin Crumb</span>}
        initialRail="expanded"
      >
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
      <AdminShell
        badges={{ certificates: 0, orders: 0, health: 0 }}
        crumbs={<span>Admin Crumb</span>}
        initialRail="expanded"
      >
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
      <AdminShell
        badges={{ certificates: 2, orders: 1, health: 0 }}
        crumbs={<span>Admin Crumb</span>}
        initialRail="expanded"
      >
        <div>Content</div>
      </AdminShell>,
      { locale: "vi" },
    );

    // Hiển thị trên mobile được đo ở e2e/layout/responsive-entry-points.spec.ts (jsdom 31 khoá 1024×768).
    const menuBtn = screen.getByRole("button", { name: /menu|mở/i, hidden: true });
    expect(menuBtn).toBeInTheDocument();

    fireEvent.click(menuBtn);

    const drawers = screen.getAllByRole("presentation");
    expect(drawers.length).toBeGreaterThan(0);
  });

  it("does not render a <main> landmark (ModernAppPage owns <main>)", () => {
    const { container } = renderWithProviders(
      <AdminShell
        badges={{ certificates: 0, orders: 0, health: 0 }}
        crumbs={<span>Admin Crumb</span>}
        initialRail="expanded"
      >
        <div>Content</div>
      </AdminShell>,
      { locale: "vi" },
    );
    expect(container.querySelector("main")).toBeNull();
  });

  it("renders group labels without uppercase transform", () => {
    renderWithProviders(
      <AdminShell
        badges={{ certificates: 0, orders: 0, health: 0 }}
        crumbs={<span>Admin Crumb</span>}
        initialRail="expanded"
      >
        <div>Content</div>
      </AdminShell>,
      { locale: "vi" },
    );
    const rail = screen.getByTestId("admin-rail");
    const groupLabel = within(rail).getByText("Tổng quan");
    expect(getComputedStyle(groupLabel).textTransform).not.toBe("uppercase");
  });

  it("applies initialRail='collapsed' to admin-rail data-rail attribute", () => {
    renderWithProviders(
      <AdminShell
        badges={{ certificates: 0, orders: 0, health: 0 }}
        crumbs={<span>Admin Crumb</span>}
        initialRail="collapsed"
      >
        <div>Content</div>
      </AdminShell>,
      { locale: "vi" },
    );
    expect(screen.getByTestId("admin-rail")).toHaveAttribute("data-rail", "collapsed");
  });

  it("adminRailGroups maps badges to the right items", () => {
    const groups = adminRailGroups({ certificates: 5, orders: 2, health: 1 });
    const items = groups.flatMap((g) => g.items);
    expect(items.find((i) => i.href === "/admin/certificates")?.badge).toBe(5);
    expect(items.find((i) => i.href === "/admin/orders")?.badge).toBe(2);
    expect(items.find((i) => i.href === "/admin/health")?.badge).toBe(1);
    expect(items.find((i) => i.href === "/admin/users")?.badge).toBeUndefined();
  });

  it("closes mobile drawer on Esc and returns focus to menu button", async () => {
    renderWithProviders(
      <AdminShell
        badges={{ certificates: 0, orders: 0, health: 0 }}
        crumbs={<span>Admin Crumb</span>}
        initialRail="expanded"
      >
        <div>Content</div>
      </AdminShell>,
      { locale: "vi", device: "mobile" },
    );

    const menuBtn = screen.getByRole("button", { name: /mở menu|menu/i, hidden: true });
    // jsdom 31 evaluates @media (min-width: 900px) at 1024px; display:none on shell-topbar-mobile blocks focus().
    screen.getByTestId("shell-topbar-mobile").style.display = "flex";
    menuBtn.focus();
    fireEvent.click(menuBtn);
    const drawer = await screen.findByTestId("admin-rail-drawer");
    fireEvent.keyDown(document.activeElement ?? drawer, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByTestId("admin-rail-drawer")).not.toBeInTheDocument();
    });
    expect(document.activeElement).toBe(menuBtn);
  });
});
