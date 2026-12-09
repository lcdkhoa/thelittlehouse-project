import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePathname } from "next/navigation";
import { fireEvent, renderWithProviders, screen, waitFor, within } from "../../../test/render";
import TeachShell from "./TeachShell";

vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({
    planKey: "free",
    isAdmin: false,
    has: () => true,
    valueOf: () => true,
    requiredPlanFor: () => null,
    openUpgrade: vi.fn(),
  }),
}));

const mockAuth = vi.fn();
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => mockAuth() }));

const brandStore = vi.hoisted(() => ({ billing: null as boolean | null }));
vi.mock("@/brands/BrandContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/brands/BrandContext")>();
  return {
    ...actual,
    useBrand: () => {
      const brand = actual.useBrand();
      if (brandStore.billing === null) return brand;
      return { ...brand, flags: { ...brand.flags, billing: brandStore.billing } };
    },
  };
});

describe("TeachShell", () => {
  beforeEach(() => {
    brandStore.billing = null;
    mockAuth.mockReturnValue({ user: { role: "teacher" } });
    vi.mocked(usePathname).mockReturnValue("/teach");
  });

  it("renders a root container with data-mode='teach'", () => {
    const { container } = renderWithProviders(
      <TeachShell crumbs={<span>Crumb</span>} initialRail="expanded">
        <div>Child content</div>
      </TeachShell>,
    );
    const root = container.querySelector('[data-mode="teach"]');
    expect(root).toBeInTheDocument();
    expect(screen.getByText("Child content")).toBeInTheDocument();
  });

  it("renders an aside with aria-label from i18n containing the 6 teach items", () => {
    renderWithProviders(
      <TeachShell crumbs={<span>Crumb</span>} initialRail="expanded">
        <div>Content</div>
      </TeachShell>,
      { locale: "vi" },
    );
    const aside = screen.getByRole("complementary", {
      name: /điều hướng giảng dạy|giảng dạy|teacher navigation/i,
    });
    expect(aside).toBeInTheDocument();
    expect(screen.getByTestId("teach-rail")).toBe(aside);

    const links = within(aside).getAllByRole("link");
    const hrefs = links.map((l) => l.getAttribute("href"));
    expect(hrefs).toContain("/teach");
    expect(hrefs).toContain("/teach/courses");
    expect(hrefs).toContain("/teach/classroom");
    expect(hrefs).toContain("/teach/questions");
    expect(hrefs).toContain("/teach/multimedia");
    expect(hrefs).toContain("/teach/usage");
  });

  it("marks exact /teach as active for Hôm nay, not for Khoá học", () => {
    vi.mocked(usePathname).mockReturnValue("/teach");
    renderWithProviders(
      <TeachShell crumbs={<span>Crumb</span>} initialRail="expanded">
        <div>Content</div>
      </TeachShell>,
      { locale: "vi" },
    );
    const aside = screen.getByRole("complementary", {
      name: /điều hướng giảng dạy|giảng dạy|teacher navigation/i,
    });
    const todayLink = within(aside).getByRole("link", { name: /hôm nay/i });
    const coursesLink = within(aside).getByRole("link", { name: /^khoá học$/i });

    expect(todayLink).toHaveAttribute("aria-current", "page");
    expect(coursesLink).not.toHaveAttribute("aria-current");
  });

  it("marks /teach/courses/abc as active for Khoá học, not for Hôm nay", () => {
    vi.mocked(usePathname).mockReturnValue("/teach/courses/abc");
    renderWithProviders(
      <TeachShell crumbs={<span>Crumb</span>} initialRail="expanded">
        <div>Content</div>
      </TeachShell>,
      { locale: "vi" },
    );
    const aside = screen.getByRole("complementary", {
      name: /điều hướng giảng dạy|giảng dạy|teacher navigation/i,
    });
    const todayLink = within(aside).getByRole("link", { name: /hôm nay/i });
    const coursesLink = within(aside).getByRole("link", { name: /^khoá học$/i });

    expect(coursesLink).toHaveAttribute("aria-current", "page");
    expect(todayLink).not.toHaveAttribute("aria-current");
  });

  it("activates Khoá học for /teach/lessons/x but leaves Hôm nay inactive", () => {
    vi.mocked(usePathname).mockReturnValue("/teach/lessons/les-1");
    renderWithProviders(
      <TeachShell crumbs={<span>Crumb</span>} initialRail="expanded">
        <div>Content</div>
      </TeachShell>,
      { locale: "vi" },
    );
    const aside = screen.getByRole("complementary", {
      name: /điều hướng giảng dạy|giảng dạy|teacher navigation/i,
    });
    const coursesLink = within(aside).getByRole("link", { name: /^khoá học$/i });
    const todayLink = within(aside).getByRole("link", { name: /hôm nay/i });
    expect(coursesLink).toHaveAttribute("aria-current", "page");
    expect(todayLink).not.toHaveAttribute("aria-current");
  });

  it("does not activate any rail item for /teach/transfers/x", () => {
    vi.mocked(usePathname).mockReturnValue("/teach/transfers/x");
    renderWithProviders(
      <TeachShell crumbs={<span>Crumb</span>} initialRail="expanded">
        <div>Content</div>
      </TeachShell>,
      { locale: "vi" },
    );
    const aside = screen.getByRole("complementary", {
      name: /điều hướng giảng dạy|giảng dạy|teacher navigation/i,
    });
    const links = within(aside).getAllByRole("link");
    const active = links.filter((l) => l.getAttribute("aria-current") === "page");
    expect(active).toHaveLength(0);
  });

  it("marks longest-prefix active item with aria-current='page'", () => {
    vi.mocked(usePathname).mockReturnValue("/teach/classroom/abc");
    renderWithProviders(
      <TeachShell crumbs={<span>Crumb</span>} initialRail="expanded">
        <div>Content</div>
      </TeachShell>,
      { locale: "vi" },
    );
    const aside = screen.getByRole("complementary", {
      name: /điều hướng giảng dạy|giảng dạy|teacher navigation/i,
    });
    const classroomLink = within(aside).getByRole("link", { name: /lớp học/i });
    const coursesLink = within(aside).getByRole("link", { name: /^khoá học$/i });

    expect(classroomLink).toHaveAttribute("aria-current", "page");
    expect(coursesLink).not.toHaveAttribute("aria-current");
  });

  it("renders pricing link at bottom of rail when flags.billing is true, hides when false", () => {
    brandStore.billing = true;
    const { unmount } = renderWithProviders(
      <TeachShell>
        <div>Content</div>
      </TeachShell>,
      { locale: "vi" },
    );
    expect(screen.getByRole("link", { name: /bảng giá/i })).toHaveAttribute("href", "/pricing");
    unmount();

    brandStore.billing = false;
    renderWithProviders(
      <TeachShell crumbs={<span>Crumb</span>} initialRail="expanded">
        <div>Content</div>
      </TeachShell>,
      { locale: "vi" },
    );
    expect(screen.queryByRole("link", { name: /bảng giá/i })).not.toBeInTheDocument();
  });

  it("renders search box and account utility controls in header", () => {
    renderWithProviders(
      <TeachShell crumbs={<span>Crumb</span>} initialRail="expanded">
        <div>Content</div>
      </TeachShell>,
      { locale: "vi" },
    );
    expect(screen.getByRole("textbox", { name: /tìm kiếm/i })).toBeInTheDocument();
    expect(screen.getByRole("banner")).toBeInTheDocument();
  });

  it("không bọc nội dung bằng thẻ main để tránh lồng landmark khi con có main (F1)", () => {
    const { container } = renderWithProviders(
      <TeachShell>
        <main>Child main</main>
      </TeachShell>,
    );
    expect(container.querySelectorAll("main")).toHaveLength(1);
  });

  it("mục Thư viện khoá học tới /courses luôn hiện ở đáy rail kể cả khi flags.billing bật hay tắt (F2)", () => {
    brandStore.billing = false;
    const { unmount } = renderWithProviders(
      <TeachShell>
        <div>Content</div>
      </TeachShell>,
      { locale: "vi" },
    );
    const aside = screen.getByRole("complementary", {
      name: /điều hướng giảng dạy|giảng dạy|teacher navigation/i,
    });
    const libraryLink = within(aside).getByRole("link", { name: /thư viện khoá học/i });
    expect(libraryLink).toHaveAttribute("href", "/courses");
    unmount();

    brandStore.billing = true;
    renderWithProviders(
      <TeachShell crumbs={<span>Crumb</span>} initialRail="expanded">
        <div>Content</div>
      </TeachShell>,
      { locale: "vi" },
    );
    const aside2 = screen.getByRole("complementary", {
      name: /điều hướng giảng dạy|giảng dạy|teacher navigation/i,
    });
    expect(within(aside2).getByRole("link", { name: /thư viện khoá học/i })).toHaveAttribute(
      "href",
      "/courses",
    );
    expect(within(aside2).getByRole("link", { name: /bảng giá/i })).toBeInTheDocument();
  });

  it("admin thấy Bảng giá khi billing bật, không thấy khi billing tắt (F12)", () => {
    mockAuth.mockReturnValue({ user: { role: "admin" } });
    brandStore.billing = true;
    const { unmount } = renderWithProviders(
      <TeachShell>
        <div>Content</div>
      </TeachShell>,
      { locale: "vi" },
    );
    expect(screen.getByRole("link", { name: /bảng giá/i })).toBeInTheDocument();
    unmount();

    brandStore.billing = false;
    renderWithProviders(
      <TeachShell crumbs={<span>Crumb</span>} initialRail="expanded">
        <div>Content</div>
      </TeachShell>,
      { locale: "vi" },
    );
    expect(screen.queryByRole("link", { name: /bảng giá/i })).not.toBeInTheDocument();
  });

  it("rail giáo viên cho phép cuộn dọc trên desktop (overflowY: auto) khi màn thấp (F14)", () => {
    renderWithProviders(
      <TeachShell crumbs={<span>Crumb</span>} initialRail="expanded">
        <div>Content</div>
      </TeachShell>,
    );
    const aside = screen.getByTestId("teach-rail");
    const nav = within(aside).getByRole("navigation");
    expect(["auto", "scroll"]).toContain(getComputedStyle(nav).overflowY);
  });

  it("renders 3 group labels in order", () => {
    renderWithProviders(
      <TeachShell crumbs={<span>Crumb</span>} initialRail="expanded">
        <div>Content</div>
      </TeachShell>,
      { locale: "vi" },
    );
    const aside = screen.getByTestId("teach-rail");
    const text = aside.textContent ?? "";
    const i1 = text.indexOf("Dạy học");
    const i2 = text.indexOf("Học liệu");
    const i3 = text.indexOf("Gói của tôi");
    expect(i1).toBeGreaterThan(-1);
    expect(i2).toBeGreaterThan(i1);
    expect(i3).toBeGreaterThan(i2);
  });

  it("respects initialRail='collapsed'", () => {
    renderWithProviders(
      <TeachShell crumbs={<span>Crumb</span>} initialRail="collapsed">
        <div>Content</div>
      </TeachShell>,
    );
    expect(screen.getByTestId("teach-rail")).toHaveAttribute("data-rail", "collapsed");
  });

  it("forces collapsed on /teach/lessons/x even when initialRail='expanded'", () => {
    vi.mocked(usePathname).mockReturnValue("/teach/lessons/x");
    renderWithProviders(
      <TeachShell crumbs={<span>Crumb</span>} initialRail="expanded">
        <div>Content</div>
      </TeachShell>,
    );
    expect(screen.getByTestId("teach-rail")).toHaveAttribute("data-rail", "collapsed");
  });

  it("renders crumbs prop inside header", () => {
    renderWithProviders(
      <TeachShell crumbs={<span data-testid="my-crumbs">My Crumb</span>} initialRail="expanded">
        <div>Content</div>
      </TeachShell>,
    );
    const header = screen.getByRole("banner");
    expect(within(header).getByTestId("my-crumbs")).toBeInTheDocument();
  });

  it("opens mobile drawer with 6 items + library (+ pricing), closes on item click and on Escape", async () => {
    renderWithProviders(
      <TeachShell crumbs={<span>Crumb</span>} initialRail="expanded">
        <div>Content</div>
      </TeachShell>,
      { locale: "vi" },
    );
    // Hiển thị trên mobile được đo ở e2e/layout/responsive-entry-points.spec.ts (jsdom 31 khoá 1024×768).
    const menuBtn = screen.getByRole("button", { name: /mở menu|open menu/i, hidden: true });
    screen.getByTestId("shell-topbar-mobile").style.display = "flex";
    menuBtn.focus();
    fireEvent.click(menuBtn);

    const drawer = await screen.findByRole("presentation");
    const drawerRail = within(drawer).getByTestId("teach-rail-drawer");
    const links = within(drawerRail).getAllByRole("link");
    const hrefs = links.map((l) => l.getAttribute("href"));
    expect(hrefs).toEqual([
      "/",
      "/teach",
      "/teach/courses",
      "/teach/classroom",
      "/teach/questions",
      "/teach/multimedia",
      "/teach/usage",
      "/courses",
      "/pricing",
    ]);

    fireEvent.click(within(drawerRail).getByRole("link", { name: /^khoá học$/i }));
    await waitFor(() => {
      expect(screen.queryByTestId("teach-rail-drawer")).not.toBeInTheDocument();
    });

    menuBtn.focus();
    fireEvent.click(menuBtn);
    await screen.findByTestId("teach-rail-drawer");
    fireEvent.keyDown(document.activeElement ?? drawer, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByTestId("teach-rail-drawer")).not.toBeInTheDocument();
    });
    expect(document.activeElement).toBe(menuBtn);
  });

  it("[cầu chì] TeachShell, AdminShell, LearnShell dùng minmax(0, 1fr) thay vì 1fr", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    for (const file of ["TeachShell.tsx", "AdminShell.tsx", "LearnShell.tsx"]) {
      const src = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/AppShell", file),
        "utf8",
      );
      expect(src, `${file} phải dùng minmax(0, 1fr)`).toMatch(
        /gridTemplateColumns:\s*\{\s*xs:\s*"minmax\(0, 1fr\)",\s*md:\s*"auto minmax\(0, 1fr\)"/,
      );
    }
  });
});
