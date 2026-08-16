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

// ─── Trang học bài tự quản chiều cao (D-392) ────────────────────────────────
// `flex-basis: auto` bắt khối chứa lấy chiều cao THEO NỘI DUNG. Trình duyệt đo
// nội dung đó với chiều cao bất định, nên `height: 100%` của `PlayerShell` giải
// ra `auto`: thẻ bài cao bằng cả bài, `overflow-y: auto` bên trong nó mất tác
// dụng, và cả trang cuộn thay cho ruột bài. Đo trên production 16/08/2026:
// rãnh cuộn app clientHeight 720 / scrollHeight 3930, còn `lesson-scroll` có
// clientHeight === scrollHeight === 3662 (không cuộn nổi một pixel nào).
//
// jsdom KHÔNG tính layout flex, nên nó không dựng lại được cảnh đó. Thứ jsdom
// đọc được — và cũng đúng là cơ chế gây lỗi — là ba giá trị dưới đây. Bằng
// chứng thật nằm ở phép đo trình duyệt, ghi trong D-392.
describe("ClientWrapper — trang học bài tự quản chiều cao (D-392)", () => {
  beforeEach(() => {
    Element.prototype.scrollTo = vi.fn();
  });

  it("cho khối chứa một chiều cao XÁC ĐỊNH trên trang học bài", () => {
    path = "/courses/toan-9/learn";
    renderT();
    const holder = screen.getByTestId("child").parentElement as HTMLElement;
    const cs = getComputedStyle(holder);
    expect(cs.flexBasis).toBe("0%");
    expect(cs.flexShrink).toBe("1");
    expect(cs.minHeight).toBe("0px");
  });

  it("giữ nguyên khối co giãn theo nội dung ở những route có chân trang", () => {
    // Đảo chiều của test trên: sửa cho trang học bài KHÔNG được đổi hành vi của
    // các trang thường, nếu không chân trang lại treo lơ lửng (đúng lỗi D-390 đã sửa).
    path = "/courses";
    renderT();
    const cs = getComputedStyle(screen.getByTestId("child").parentElement as HTMLElement);
    expect(cs.flexBasis).toBe("auto");
    expect(cs.flexShrink).toBe("0");
  });
});
