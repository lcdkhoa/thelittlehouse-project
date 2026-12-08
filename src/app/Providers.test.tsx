import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { EntitlementSnapshot } from "@/lib/entitlements-core";
import Providers from "./Providers";

vi.mock("@/lib/auth-client", () => ({
  authClient: {
    useSession: () => ({ data: null, isPending: false }),
    signOut: vi.fn(),
  },
}));

vi.mock("@/components/Header", () => ({
  default: () => <header data-testid="app-header" />,
}));

vi.mock("@/components/ImpersonationBanner", () => ({
  default: () => null,
}));

const entitlements: EntitlementSnapshot = {
  planKey: "free",
  isAdmin: false,
  values: { device_limit: 2 },
  catalog: [],
};

function renderProviders(locale: "en" | "vi" = "en") {
  return render(
    <Providers
      initialLocale={locale}
      entitlements={entitlements}
      brandId="nha-nho"
      themePreference={{ themePreset: null }}
      navCategories={[]}
    >
      <p data-testid="page-child">page content</p>
    </Providers>,
  );
}

describe("Providers", () => {
  it("mounts the app shell and renders route children inside ClientWrapper", () => {
    renderProviders();
    expect(screen.getByTestId("app-header")).toBeInTheDocument();
    expect(screen.getByTestId("page-child")).toHaveTextContent("page content");
  });

  it("threads initialLocale into the provider tree", () => {
    renderProviders("vi");
    expect(screen.getByTestId("page-child")).toBeInTheDocument();
  });

  // ── Cầu chì: gốc của chuỗi chiều cao (D-393) ───────────────────────────────
  // Khung ngoài cùng là thứ DUY NHẤT trong app có chiều cao tuyệt đối. Mọi thứ
  // dưới nó suy ra từ đây: `ClientWrapper` lấy `flex: 1` của khung này để có
  // chiều cao xác định, rồi trang học bài lấy `height: 100%` của `ClientWrapper`.
  // Bỏ `display: flex` hay đổi `100dvh` thành `auto` là cắt gốc — không lỗi nào
  // nổ ra, chỉ có trình phát lặng lẽ cao bằng cả bài học (đúng D-392).
  //
  // jsdom KHÔNG tính layout, nên cầu chì này chỉ chốt được KHAI BÁO. Bằng chứng
  // hành vi là `npm run test:layout` (đo trên trình duyệt thật).
  it("[cầu chì] khung ngoài cùng giữ chiều cao tuyệt đối + flex column", () => {
    renderProviders();
    const shell = screen.getByTestId("app-scroll").parentElement as HTMLElement;
    const cs = getComputedStyle(shell);
    // jsdom 31 resolves 100dvh to 100% of window.innerHeight (768px).
    expect(cs.height).toBe(`${window.innerHeight}px`);
    expect(cs.display).toBe("flex");
    expect(cs.flexDirection).toBe("column");
  });
});
