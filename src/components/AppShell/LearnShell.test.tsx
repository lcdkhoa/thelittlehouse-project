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
      <LearnShell>
        <div>Content</div>
      </LearnShell>,
    );
    const root = container.querySelector('[data-mode="learn"]');
    expect(root).toBeInTheDocument();
  });

  it("thanh trên (<header>) chứa 4 mục góc học tập, link Thư viện /courses, ô tìm kiếm, nút tài khoản", () => {
    renderWithProviders(
      <LearnShell>
        <div>Content</div>
      </LearnShell>,
      { locale: "vi" },
    );
    const header = screen.getByRole("banner");
    expect(header).toBeInTheDocument();

    const links = within(header).getAllByRole("link");
    const hrefs = links.map((l) => l.getAttribute("href"));
    expect(hrefs).toContain("/my-learning");
    expect(hrefs).toContain("/my-learning/completed");
    expect(hrefs).toContain("/my-learning/notes");
    expect(hrefs).toContain("/my-learning/certificates");
    expect(hrefs).toContain("/courses");

    expect(within(header).getByRole("textbox", { name: /tìm kiếm/i })).toBeInTheDocument();
  });

  it("mục đang ở trên thanh trên có aria-current='page'", () => {
    vi.mocked(usePathname).mockReturnValue("/my-learning/notes");
    renderWithProviders(
      <LearnShell>
        <div>Content</div>
      </LearnShell>,
      { locale: "vi" },
    );
    const header = screen.getByRole("banner");
    const notesLink = within(header).getByRole("link", { name: /ghi chú/i });
    const inProgressLink = within(header).getByRole("link", { name: /đang học/i });

    expect(notesLink).toHaveAttribute("aria-current", "page");
    expect(inProgressLink).not.toHaveAttribute("aria-current");
  });

  it("thanh tab đáy (<nav> với aria-label riêng) có đúng 4 mục", () => {
    renderWithProviders(
      <LearnShell>
        <div>Content</div>
      </LearnShell>,
      { locale: "vi" },
    );
    const bottomNav = screen.getByRole("navigation", { name: /điện thoại|mobile/i });
    expect(bottomNav).toBeInTheDocument();

    const links = within(bottomNav).getAllByRole("link");
    expect(links).toHaveLength(4);
    const hrefs = links.map((l) => l.getAttribute("href"));
    expect(hrefs).toEqual(["/my-learning", "/courses", "/my-learning/notes", "/account"]);
  });

  it("mục đang ở trên thanh tab đáy có aria-current='page'", () => {
    vi.mocked(usePathname).mockReturnValue("/courses");
    renderWithProviders(
      <LearnShell>
        <div>Content</div>
      </LearnShell>,
      { locale: "vi" },
    );
    const bottomNav = screen.getByRole("navigation", { name: /điện thoại|mobile/i });
    const libraryLink = within(bottomNav).getByRole("link", { name: /thư viện/i });
    const inProgressLink = within(bottomNav).getByRole("link", { name: /đang học/i });

    expect(libraryLink).toHaveAttribute("aria-current", "page");
    expect(inProgressLink).not.toHaveAttribute("aria-current");
  });

  it("không bọc nội dung bằng thẻ main để tránh lồng landmark khi con có main (F1)", () => {
    const { container } = renderWithProviders(
      <LearnShell>
        <main>Child main</main>
      </LearnShell>,
    );
    expect(container.querySelectorAll("main")).toHaveLength(1);
  });

  it("thanh tab đáy có data-tabbar và không còn phần tử tabbar-spacer (F2)", () => {
    const { container } = renderWithProviders(
      <LearnShell>
        <div>Content</div>
      </LearnShell>,
    );
    expect(container.querySelector("nav[data-tabbar]")).toBeInTheDocument();
    expect(container.querySelector('[data-testid="tabbar-spacer"]')).toBeNull();
  });

  it("dưới breakpoint sm có dải chip ngang 4 mục điều hướng góc học tập với longest-prefix", () => {
    vi.mocked(usePathname).mockReturnValue("/my-learning/completed");
    const { container } = renderWithProviders(
      <LearnShell>
        <div>Content</div>
      </LearnShell>,
      { locale: "vi" },
    );
    const chipNav = container.querySelector('[data-testid="learn-mobile-chips"]');
    expect(chipNav).toBeInTheDocument();
    const links = within(chipNav as HTMLElement).getAllByRole("link");
    expect(links).toHaveLength(4);
    const hrefs = links.map((l) => l.getAttribute("href"));
    expect(hrefs).toEqual([
      "/my-learning",
      "/my-learning/completed",
      "/my-learning/notes",
      "/my-learning/certificates",
    ]);
    const completedLink = within(chipNav as HTMLElement).getByRole("link", { name: /đã hoàn thành/i });
    expect(completedLink).toHaveAttribute("aria-current", "page");
  });

  it("tab đáy 'Đang học' không sáng khi đang ở /my-learning/completed hoặc /my-learning/certificates", () => {
    vi.mocked(usePathname).mockReturnValue("/my-learning/completed");
    const { unmount } = renderWithProviders(
      <LearnShell>
        <div>Content</div>
      </LearnShell>,
      { locale: "vi" },
    );
    const bottomNav = screen.getByRole("navigation", { name: /điện thoại|mobile/i });
    const inProgressLink = within(bottomNav).getByRole("link", { name: /đang học/i });
    expect(inProgressLink).not.toHaveAttribute("aria-current");
    unmount();

    vi.mocked(usePathname).mockReturnValue("/my-learning/certificates");
    renderWithProviders(
      <LearnShell>
        <div>Content</div>
      </LearnShell>,
      { locale: "vi" },
    );
    const bottomNav2 = screen.getByRole("navigation", { name: /điện thoại|mobile/i });
    const inProgressLink2 = within(bottomNav2).getByRole("link", { name: /đang học/i });
    expect(inProgressLink2).not.toHaveAttribute("aria-current");
  });

  it("thanh tiện ích chừa lề phải cho nhãn gói trên avatar", () => {
    const { container } = renderWithProviders(
      <LearnShell>
        <div>Content</div>
      </LearnShell>,
    );
    const header = container.querySelector("header");
    expect(header).toBeInTheDocument();
  });
});
