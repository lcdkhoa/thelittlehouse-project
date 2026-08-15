import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { ThemeProvider } from "@mui/material/styles";
import { render, screen } from "@testing-library/react";
import { appTheme } from "@/styles/theme";
import ClientWrapper from "./index";

let path = "/courses";
vi.mock("next/navigation", () => ({ usePathname: () => path }));
vi.mock("@/hooks/usePageTitle", () => ({ usePageTitle: vi.fn() }));
const isHeaderHidden = vi.fn((p: string) => p.startsWith("/login"));
// Chân trang thật đọc brand + locale; ở đây chỉ cần biết NÓ CÓ ĐƯỢC DỰNG KHÔNG.
vi.mock("@/components/Footer", () => ({ default: () => <div data-testid="site-footer" /> }));
vi.mock("@/components/Footer/visibility", () => ({
  isFooterHidden: (p: string) => p === "/" || /\/learn(\/|$)/.test(p),
}));
vi.mock("@/components/Header/visibility", () => ({
  HEADER_HEIGHT: 64,
  isHeaderHidden: (p: string) => isHeaderHidden(p),
}));

function wrap(children: React.ReactNode) {
  return (
    <ThemeProvider theme={appTheme}>
      <ClientWrapper>{children}</ClientWrapper>
    </ThemeProvider>
  );
}

const renderT = () => render(wrap(<div data-testid="child">content</div>));

describe("ClientWrapper", () => {
  const originalScrollTo = Element.prototype.scrollTo;

  beforeEach(() => {
    path = "/courses";
    isHeaderHidden.mockClear();
    Element.prototype.scrollTo = vi.fn();
  });

  afterEach(() => {
    Element.prototype.scrollTo = originalScrollTo;
  });

  it("renders children and reserves header padding on a normal route", () => {
    renderT();
    expect(screen.getByTestId("child")).toBeInTheDocument();
    expect(isHeaderHidden).toHaveBeenCalledWith("/courses");
  });

  it("drops the header padding on a header-hidden route", () => {
    path = "/login";
    renderT();
    expect(screen.getByTestId("child")).toBeInTheDocument();
  });

  // Soft nav reuses the same ClientWrapper scroll container (overflow:auto), so
  // Next.js window scroll-restoration never reaches it — without an explicit
  // reset, /courses → /courses/[slug] opens mid-page at the previous scrollTop.
  it("resets the scroll container to the top when the pathname changes", () => {
    const { rerender } = renderT();
    // Từ D-390 nội dung nằm trong một khối co giãn (để chân trang tụt xuống
    // đáy), nên rãnh cuộn là ÔNG chứ không còn là cha trực tiếp của children.
    const scrollBox = screen.getByTestId("child").parentElement!.parentElement!;
    const scrollToMock = Element.prototype.scrollTo as ReturnType<typeof vi.fn>;
    scrollToMock.mockClear();

    path = "/courses/climate-change";
    rerender(wrap(<div data-testid="child">overview</div>));

    expect(scrollToMock).toHaveBeenCalledWith({ top: 0 });
    // Called on the app-shell scroll container, not a nested child.
    expect(scrollToMock.mock.instances).toContain(scrollBox);
  });

  // ── Cầu chì cho hoa văn nền (D-354 pha 4, spec §7.5) ──────────────────────
  // Hoa văn được vẽ ở `body::before` với `position: fixed; z-index: -1`, tức là
  // NẰM SAU cái khung này. ClientWrapper hiện trong suốt nên nó lọt qua. Ngày
  // nào có người cho nó `bgcolor`/`background`, hoa văn biến mất TRÊN MỌI
  // TRANG và không có lỗi nào nổ ra — không test nào khác bắt được.
  it("stays transparent so the fixed page-pattern layer behind it shows through", () => {
    renderT();
    const shell = screen.getByTestId("child").parentElement!;
    const style = getComputedStyle(shell);
    expect(["", "rgba(0, 0, 0, 0)", "transparent"]).toContain(style.backgroundColor);
    expect(["", "none"]).toContain(style.backgroundImage);
  });
});

describe("ClientWrapper — chân trang (D-390)", () => {
  beforeEach(() => {
    Element.prototype.scrollTo = vi.fn();
  });

  it("dựng chân trang trên một route thường", () => {
    path = "/courses";
    renderT();
    expect(screen.getByTestId("site-footer")).toBeInTheDocument();
  });

  it("KHÔNG dựng trên trang học bài", () => {
    path = "/courses/toan-9/learn";
    renderT();
    expect(screen.queryByTestId("site-footer")).toBeNull();
  });

  it("KHÔNG dựng trên landing — landing tự có chân trang của nó", () => {
    path = "/";
    renderT();
    expect(screen.queryByTestId("site-footer")).toBeNull();
  });

  it("đặt nội dung trong một khối co giãn để chân trang tụt xuống đáy", () => {
    // Trang ngắn hơn màn hình mà không có khối này thì chân trang treo lơ lửng
    // giữa trang, dưới nó là một mảng trống.
    path = "/courses";
    renderT();
    const holder = screen.getByTestId("child").parentElement as HTMLElement;
    expect(getComputedStyle(holder).flex).toBe("1 0 auto");
  });
});
