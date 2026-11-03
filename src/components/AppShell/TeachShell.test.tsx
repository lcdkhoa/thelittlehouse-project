import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePathname } from "next/navigation";
import { renderWithProviders, screen, within } from "../../../test/render";
import TeachShell, { TEACH_RAIL_WIDTH } from "./TeachShell";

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

  it("exports TEACH_RAIL_WIDTH as 240px", () => {
    expect(TEACH_RAIL_WIDTH).toBe(240);
  });

  it("renders a root container with data-mode='teach'", () => {
    const { container } = renderWithProviders(
      <TeachShell>
        <div>Child content</div>
      </TeachShell>,
    );
    const root = container.querySelector('[data-mode="teach"]');
    expect(root).toBeInTheDocument();
    expect(screen.getByText("Child content")).toBeInTheDocument();
  });

  it("renders an aside with aria-label from i18n containing the 6 teach items", () => {
    renderWithProviders(
      <TeachShell>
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
      <TeachShell>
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
      <TeachShell>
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
      <TeachShell>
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
      <TeachShell>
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
      <TeachShell>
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
      <TeachShell>
        <div>Content</div>
      </TeachShell>,
      { locale: "vi" },
    );
    expect(screen.queryByRole("link", { name: /bảng giá/i })).not.toBeInTheDocument();
  });

  it("renders search box and account utility controls in header", () => {
    renderWithProviders(
      <TeachShell>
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
      <TeachShell>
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
      <TeachShell>
        <div>Content</div>
      </TeachShell>,
      { locale: "vi" },
    );
    expect(screen.queryByRole("link", { name: /bảng giá/i })).not.toBeInTheDocument();
  });

  it("rail giáo viên cho phép cuộn dọc trên desktop (overflowY: auto) khi màn thấp (F14)", () => {
    const { container } = renderWithProviders(
      <TeachShell>
        <div>Content</div>
      </TeachShell>,
    );
    const aside = container.querySelector("aside");
    expect(aside).toBeTruthy();
    // Emotion generates styles in document.head
    const styles = Array.from(document.querySelectorAll("style"))
      .map((s) => s.textContent || "")
      .join("\n");
    expect(styles).toMatch(/@media \(min-width:\s*900px\)[^{]*\{[^}]*overflow-y:\s*auto/);
  });
});
