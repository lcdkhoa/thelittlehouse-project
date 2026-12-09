import { fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "@mui/material/styles";
import { describe, expect, it, vi } from "vitest";
import { nhaNho } from "@/brands/nha-nho";
import { buildPagePattern } from "@/styles/page-pattern";
import { createThemeSkin } from "@/styles/theme";
import { mucTim } from "@/themes/skins/muc-tim";

vi.mock("@/contexts/LocaleContext", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

import ThemeSkinCard from "./ThemeSkinCard";

/** Bọc trong theme MUI của bộ `wrapper` để chứng minh thẻ KHÔNG đọc theme đó. */
function renderCard(
  props: Parameters<typeof ThemeSkinCard>[0],
  wrapper: Parameters<typeof createThemeSkin>[0] = "nha-nho",
) {
  return render(
    <ThemeProvider theme={createThemeSkin(wrapper)}>
      <ThemeSkinCard {...props} />
    </ThemeProvider>,
  );
}

describe("ThemeSkinCard", () => {
  // Bẫy số 1 của spec: theme MUI hiện hành là bộ ĐANG DÙNG, còn thẻ phải vẽ bộ
  // mà CHÍNH NÓ đại diện. Lấy nhầm `useTheme()` thì cả 6 thẻ trông y hệt nhau và
  // trang mất sạch lý do tồn tại.
  it("vẽ màu của CHÍNH bộ nó đại diện, không phải của theme đang bọc ngoài", () => {
    renderCard({ id: "hop-mau", selected: false, onSelect: vi.fn() }, "nha-nho");

    // hop-mau primary[600] = #0C7A6F (src/themes/skins/hop-mau.ts:20)
    expect(screen.getByTestId("skin-thumb-cta")).toHaveStyle({
      backgroundColor: "#0C7A6F",
    });
    // nha-nho primary[600] = #1F5C43 — màu của theme bọc ngoài, KHÔNG được xuất hiện.
    expect(screen.getByTestId("skin-thumb-cta")).not.toHaveStyle({
      backgroundColor: "#1F5C43",
    });
  });

  it("vẽ hoa văn của chính bộ đó, không phải hoa văn của bộ khác", () => {
    renderCard({ id: "muc-tim", selected: false, onSelect: vi.fn() }, "nha-nho");

    const pattern = screen.getByTestId("skin-thumb-pattern");
    const ruled = buildPagePattern("ruled", mucTim.ramps); // "Vở kẻ ngang"
    const linen = buildPagePattern("linen", nhaNho.ramps); // hoa văn của theme bọc ngoài

    const normalizeBg = (v: string) => {
      const el = document.createElement("div");
      el.style.backgroundImage = v;
      return el.style.backgroundImage;
    };
    expect(pattern.style.backgroundImage).toBe(normalizeBg(ruled.image));
    expect(pattern).toHaveStyle({ backgroundSize: ruled.size });
    expect(pattern.style.backgroundImage).not.toBe(normalizeBg(linen.image));
  });

  // Bẫy số 4: `null` (chưa đặt gì) và `"nha-nho"` (đã chọn Nhà nhỏ) là HAI trạng
  // thái khác nhau, dù trên máy chủ Nhà Nhỏ chúng cho ra cùng một skin.
  it('phân biệt "Mặc định hệ thống" với bộ trùng skin của host', () => {
    const { unmount } = renderCard({ id: null, selected: true, onSelect: vi.fn() });
    expect(screen.getByRole("button")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("themes.default")).toBeInTheDocument();
    unmount();

    renderCard({ id: "nha-nho", selected: false, onSelect: vi.fn() });
    expect(screen.getByRole("button")).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("themes.names.nha-nho")).toBeInTheDocument();
  });

  it("thẻ mặc định lấy skin của thương hiệu host để vẽ, không để trống", () => {
    renderCard({ id: null, selected: false, onSelect: vi.fn() }, "bang-xanh");

    // Host mặc định là Nhà Nhỏ (#1F5C43) — KHÔNG phải bộ đang bọc ngoài.
    expect(screen.getByTestId("skin-thumb-cta")).toHaveStyle({
      backgroundColor: "#1F5C43",
    });
  });

  it("gắn nhãn cấp học của bộ đó", () => {
    renderCard({ id: "bang-xanh", selected: false, onSelect: vi.fn() });
    expect(screen.getByText("themes.page.tags.high")).toBeInTheDocument();
  });

  it("gọi onSelect đúng một lần khi bấm", async () => {
    const onSelect = vi.fn();
    renderCard({ id: "hoc-vui", selected: false, onSelect });

    fireEvent.click(screen.getByRole("button"));

    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("shows the display font name", () => {
    const { unmount } = renderCard({ id: "tia-sang", selected: false, onSelect: vi.fn() });
    expect(screen.getByTestId("theme-card-font")).toHaveTextContent("Space Grotesk");
    unmount();

    renderCard({ id: "hoc-vui", selected: false, onSelect: vi.fn() });
    expect(screen.getByTestId("theme-card-font")).toHaveTextContent("Comfortaa");
  });

  it("has no tier label", () => {
    renderCard({ id: "hop-mau", selected: false, onSelect: vi.fn() });
    const card = screen.getByRole("button");
    expect(card).not.toHaveTextContent("Premium");
    expect(card).not.toHaveTextContent("Ultra");
  });
});
