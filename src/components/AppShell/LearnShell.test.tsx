import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePathname } from "next/navigation";
import { renderWithProviders, screen, within } from "../../../test/render";
import LearnShell from "./LearnShell";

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

describe("LearnShell", () => {
  beforeEach(() => {
    mockAuth.mockReturnValue({ user: { role: "student" } });
    vi.mocked(usePathname).mockReturnValue("/my-learning");
  });

  it("gốc khung có data-mode='learn'", () => {
    const { container } = renderWithProviders(
      <LearnShell initialRail="expanded">
        <div>Content</div>
      </LearnShell>,
    );
    const root = container.querySelector('[data-mode="learn"]');
    expect(root).toBeInTheDocument();
  });

  it("thanh trên (<header>) chứa 5 mục điều hướng trong vùng shell-topbar-mobile, ô tìm kiếm, nút tài khoản", () => {
    renderWithProviders(
      <LearnShell initialRail="expanded">
        <div>Content</div>
      </LearnShell>,
      { locale: "vi" },
    );
    const header = screen.getByRole("banner");
    expect(header).toBeInTheDocument();

    const mobileTopbar = within(header).getByTestId("shell-topbar-mobile");
    // Hiển thị trên mobile được đo ở e2e/layout/responsive-entry-points.spec.ts (jsdom 31 khoá 1024×768).
    const links = within(mobileTopbar).getAllByRole("link", { hidden: true });
    const hrefs = links.map((l) => l.getAttribute("href"));
    expect(hrefs).toContain("/my-learning");
    expect(hrefs).toContain("/courses");
    expect(hrefs).toContain("/my-learning/schedule");
    expect(hrefs).toContain("/my-learning/notes");
    expect(hrefs).toContain("/my-learning/certificates");

    expect(within(header).getByRole("textbox", { name: /tìm kiếm/i })).toBeInTheDocument();
  });

  it("mục đang ở trên thanh trên có aria-current='page'", () => {
    vi.mocked(usePathname).mockReturnValue("/my-learning/notes");
    renderWithProviders(
      <LearnShell initialRail="expanded">
        <div>Content</div>
      </LearnShell>,
      { locale: "vi" },
    );
    const header = screen.getByRole("banner");
    const notesLink = within(header).getByRole("link", { name: /ghi chú/i, hidden: true });
    const todayLink = within(header).getByRole("link", { name: /hôm nay/i, hidden: true });

    expect(notesLink).toHaveAttribute("aria-current", "page");
    expect(todayLink).not.toHaveAttribute("aria-current");
  });

  it("thanh tab đáy (<nav> với aria-label riêng) có đúng 4 mục", () => {
    renderWithProviders(
      <LearnShell initialRail="expanded">
        <div>Content</div>
      </LearnShell>,
      { locale: "vi" },
    );
    const bottomNav = screen
      .getAllByRole("navigation", { hidden: true })
      .find((el) => /điện thoại|mobile/i.test(el.getAttribute("aria-label") ?? "")) as HTMLElement;
    expect(bottomNav).toBeInTheDocument();

    const links = within(bottomNav).getAllByRole("link", { hidden: true });
    expect(links).toHaveLength(4);
    const hrefs = links.map((l) => l.getAttribute("href"));
    expect(hrefs).toEqual(["/my-learning", "/courses", "/my-learning/schedule", "/account"]);
  });

  it("mục đang ở trên thanh tab đáy có aria-current='page'", () => {
    vi.mocked(usePathname).mockReturnValue("/courses");
    renderWithProviders(
      <LearnShell initialRail="expanded">
        <div>Content</div>
      </LearnShell>,
      { locale: "vi" },
    );
    const bottomNav = screen
      .getAllByRole("navigation", { hidden: true })
      .find((el) => /điện thoại|mobile/i.test(el.getAttribute("aria-label") ?? "")) as HTMLElement;
    const coursesLink = within(bottomNav).getByRole("link", { name: /khoá học/i, hidden: true });
    const todayLink = within(bottomNav).getByRole("link", { name: /hôm nay/i, hidden: true });

    expect(coursesLink).toHaveAttribute("aria-current", "page");
    expect(todayLink).not.toHaveAttribute("aria-current");
  });

  it("không bọc nội dung bằng thẻ main để tránh lồng landmark khi con có main (F1)", () => {
    const { container } = renderWithProviders(
      <LearnShell initialRail="expanded">
        <main>Child main</main>
      </LearnShell>,
    );
    expect(container.querySelectorAll("main")).toHaveLength(1);
  });

  it("thanh tab đáy có data-tabbar và không còn phần tử tabbar-spacer (F2)", () => {
    const { container } = renderWithProviders(
      <LearnShell initialRail="expanded">
        <div>Content</div>
      </LearnShell>,
    );
    expect(container.querySelector("nav[data-tabbar]")).toBeInTheDocument();
    expect(container.querySelector('[data-testid="tabbar-spacer"]')).toBeNull();
  });

  it("dưới breakpoint sm có dải chip ngang 4 mục điều hướng góc học tập với longest-prefix", () => {
    vi.mocked(usePathname).mockReturnValue("/my-learning/schedule");
    const { container } = renderWithProviders(
      <LearnShell initialRail="expanded">
        <div>Content</div>
      </LearnShell>,
      { locale: "vi" },
    );
    const chipNav = container.querySelector('[data-testid="learn-mobile-chips"]');
    expect(chipNav).toBeInTheDocument();
    const links = within(chipNav as HTMLElement).getAllByRole("link", { hidden: true });
    expect(links).toHaveLength(4);
    const hrefs = links.map((l) => l.getAttribute("href"));
    expect(hrefs).toEqual([
      "/my-learning",
      "/my-learning/schedule",
      "/my-learning/notes",
      "/my-learning/certificates",
    ]);
    const scheduleLink = within(chipNav as HTMLElement).getByRole("link", {
      name: /lịch/i,
      hidden: true,
    });
    expect(scheduleLink).toHaveAttribute("aria-current", "page");
  });

  it("tab đáy 'Hôm nay' không sáng khi đang ở /my-learning/schedule hoặc /my-learning/certificates", () => {
    vi.mocked(usePathname).mockReturnValue("/my-learning/schedule");
    const { unmount } = renderWithProviders(
      <LearnShell initialRail="expanded">
        <div>Content</div>
      </LearnShell>,
      { locale: "vi" },
    );
    const bottomNav = screen
      .getAllByRole("navigation", { hidden: true })
      .find((el) => /điện thoại|mobile/i.test(el.getAttribute("aria-label") ?? "")) as HTMLElement;
    const todayLink = within(bottomNav).getByRole("link", { name: /hôm nay/i, hidden: true });
    expect(todayLink).not.toHaveAttribute("aria-current");
    unmount();

    vi.mocked(usePathname).mockReturnValue("/my-learning/certificates");
    renderWithProviders(
      <LearnShell initialRail="expanded">
        <div>Content</div>
      </LearnShell>,
      { locale: "vi" },
    );
    const bottomNav2 = screen
      .getAllByRole("navigation", { hidden: true })
      .find((el) => /điện thoại|mobile/i.test(el.getAttribute("aria-label") ?? "")) as HTMLElement;
    const todayLink2 = within(bottomNav2).getByRole("link", { name: /hôm nay/i, hidden: true });
    expect(todayLink2).not.toHaveAttribute("aria-current");
  });

  it("hiển thị learn-rail với 4 mục học tập và liên kết Thư viện khoá học", () => {
    vi.mocked(usePathname).mockReturnValue("/my-learning");
    renderWithProviders(
      <LearnShell initialRail="expanded">
        <div>Content</div>
      </LearnShell>,
      { locale: "vi" },
    );
    const rail = screen.getByTestId("learn-rail");
    expect(rail).toBeInTheDocument();
    expect(rail).toHaveAttribute("data-rail", "expanded");

    const links = within(rail).getAllByRole("link");
    const hrefs = links.map((l) => l.getAttribute("href"));
    expect(hrefs).toEqual([
      "/",
      "/my-learning",
      "/my-learning/schedule",
      "/my-learning/notes",
      "/my-learning/certificates",
      "/courses",
    ]);
    expect(within(rail).getByRole("link", { name: /thư viện khoá học/i })).toHaveAttribute(
      "href",
      "/courses",
    );
    expect(within(rail).getByRole("link", { name: /hôm nay/i })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("initialRail='collapsed' truyền xuống data-rail='collapsed' trên learn-rail", () => {
    renderWithProviders(
      <LearnShell initialRail="collapsed">
        <div>Content</div>
      </LearnShell>,
      { locale: "vi" },
    );
    expect(screen.getByTestId("learn-rail")).toHaveAttribute("data-rail", "collapsed");
  });
});
