import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../../test/render";
import HeaderHelpMenu from "./HeaderHelpMenu";

const mockBrand = vi.fn();
vi.mock("@/brands/BrandContext", () => ({ useBrand: () => mockBrand() }));

describe("HeaderHelpMenu", () => {
  it("brand chưa khai kênh hỗ trợ ⇒ đúng 2 mục, KHÔNG có mục nhắn tin chết", async () => {
    mockBrand.mockReturnValue({ flags: { billing: true } });
    const user = userEvent.setup();
    renderWithProviders(<HeaderHelpMenu />, { locale: "vi" });

    await user.click(screen.getByRole("button", { name: "Hướng dẫn" }));
    expect(screen.getByRole("menuitem", { name: "Trung tâm hướng dẫn" })).toHaveAttribute(
      "href",
      "/help",
    );
    expect(screen.getByRole("menuitem", { name: "Bắt đầu nhanh" })).toHaveAttribute(
      "href",
      "/help/getStarted",
    );
    expect(screen.queryByRole("menuitem", { name: "Nhắn cho đội hỗ trợ" })).not.toBeInTheDocument();
  });

  it("brand có support.messengerUrl ⇒ mục thứ 3 mở tab mới, có rel chống tabnabbing", async () => {
    mockBrand.mockReturnValue({
      flags: { billing: true },
      support: { messengerUrl: "https://m.me/nhanho" },
    });
    const user = userEvent.setup();
    renderWithProviders(<HeaderHelpMenu />, { locale: "vi" });

    await user.click(screen.getByRole("button", { name: "Hướng dẫn" }));
    const item = screen.getByRole("menuitem", { name: "Nhắn cho đội hỗ trợ" });
    expect(item).toHaveAttribute("href", "https://m.me/nhanho");
    expect(item).toHaveAttribute("target", "_blank");
    expect(item).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });

  it("aria-expanded phản ánh trạng thái mở", async () => {
    mockBrand.mockReturnValue({ flags: { billing: true } });
    const user = userEvent.setup();
    renderWithProviders(<HeaderHelpMenu />, { locale: "vi" });
    const btn = screen.getByRole("button", { name: "Hướng dẫn" });
    expect(btn).toHaveAttribute("aria-expanded", "false");
    await user.click(btn);
    expect(btn).toHaveAttribute("aria-expanded", "true");
  });

  it("Escape đóng popover", async () => {
    mockBrand.mockReturnValue({ flags: { billing: true } });
    const user = userEvent.setup();
    renderWithProviders(<HeaderHelpMenu />, { locale: "vi" });
    await user.click(screen.getByRole("button", { name: "Hướng dẫn" }));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menuitem", { name: "Trung tâm hướng dẫn" })).not.toBeInTheDocument();
  });
});
