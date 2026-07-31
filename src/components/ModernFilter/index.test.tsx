import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import ModernFilter from "./index";
import type { FilterGroup } from "./types";

const CONFIG: FilterGroup[] = [
  {
    name: "status",
    label: "Trạng thái",
    type: "multiselect",
    options: [
      { value: "PENDING", label: "Chờ" },
      { value: "PAID", label: "Đã trả" },
    ],
  },
  { name: "created", label: "Thời gian", type: "dateRange" },
];

const openPopup = async () => {
  await userEvent.click(screen.getByRole("button", { name: /bộ lọc|filters/i }));
};

describe("ModernFilter", () => {
  it("Apply gửi đúng giá trị đã chọn", async () => {
    const onApply = vi.fn();
    renderWithProviders(<ModernFilter config={CONFIG} value={{}} onApply={onApply} />, {
      locale: "vi",
    });
    await openPopup();
    await userEvent.click(screen.getByRole("button", { name: "Đã trả" }));
    await userEvent.click(screen.getByRole("button", { name: "Áp dụng" }));
    expect(onApply).toHaveBeenCalledWith({ status: ["PAID"] });
  });

  it("nhóm bỏ chọn hết KHÔNG được gửi mảng rỗng — khoá phải biến mất", async () => {
    const onApply = vi.fn();
    renderWithProviders(
      <ModernFilter config={CONFIG} value={{ status: ["PAID"] }} onApply={onApply} />,
      { locale: "vi" },
    );
    await openPopup();
    await userEvent.click(screen.getByRole("button", { name: "Đã trả" }));
    await userEvent.click(screen.getByRole("button", { name: "Áp dụng" }));
    expect(onApply).toHaveBeenCalledWith({});
  });

  it("đóng popup mà KHÔNG bấm Apply thì onApply không được gọi", async () => {
    const onApply = vi.fn();
    renderWithProviders(<ModernFilter config={CONFIG} value={{}} onApply={onApply} />, {
      locale: "vi",
    });
    await openPopup();
    await userEvent.click(screen.getByRole("button", { name: "Đã trả" }));
    await userEvent.keyboard("{Escape}");
    expect(onApply).not.toHaveBeenCalled();
  });

  it("mở lại popup sau khi bỏ dở thì draft đã reset về giá trị đang áp dụng", async () => {
    renderWithProviders(
      <ModernFilter config={CONFIG} value={{ status: ["PENDING"] }} onApply={vi.fn()} />,
      { locale: "vi" },
    );
    await openPopup();
    await userEvent.click(screen.getByRole("button", { name: "Đã trả" }));
    await userEvent.keyboard("{Escape}");
    await openPopup();
    expect(screen.getByRole("button", { name: "Đã trả" })).toHaveAttribute("aria-pressed", "false");
  });

  it("Reset xoá hết VÀ áp dụng ngay (không bắt bấm thêm Apply)", async () => {
    const onApply = vi.fn();
    renderWithProviders(
      <ModernFilter config={CONFIG} value={{ status: ["PAID"] }} onApply={onApply} />,
      { locale: "vi" },
    );
    await openPopup();
    await userEvent.click(screen.getByRole("button", { name: "Xoá lọc" }));
    expect(onApply).toHaveBeenCalledWith({});
  });

  it("badge đếm theo giá trị ĐÃ áp dụng, không theo draft", async () => {
    renderWithProviders(
      <ModernFilter config={CONFIG} value={{ status: ["PAID"] }} onApply={vi.fn()} />,
      { locale: "vi" },
    );
    expect(screen.getByText("1")).toBeInTheDocument();
    await openPopup();
    await userEvent.click(screen.getByRole("button", { name: "Chờ" }));
    // Draft giờ có 1 nhóm/2 giá trị nhưng badge vẫn phản ánh cái đã áp dụng.
    expect(screen.getByText("1")).toBeInTheDocument();
  });

  it("không có filter nào thì KHÔNG hiện badge", () => {
    renderWithProviders(<ModernFilter config={CONFIG} value={{}} onApply={vi.fn()} />, {
      locale: "vi",
    });
    expect(screen.queryByText("0")).toBeNull();
  });

  it("Reset bị vô hiệu khi chưa có filter nào", async () => {
    renderWithProviders(<ModernFilter config={CONFIG} value={{}} onApply={vi.fn()} />, {
      locale: "vi",
    });
    await openPopup();
    expect(screen.getByRole("button", { name: "Xoá lọc" })).toBeDisabled();
  });
});

// Bấm "Tuỳ chỉnh" chỉ để mở ô chọn khoảng ngày — chưa chọn ngày nào thì
// `dateRangeFromValue` trả {} , tức KHÔNG lọc gì. Nếu nhóm đó vẫn được gửi ra
// ngoài, người dùng thấy badge "1" và trang nhảy về 1 trong khi danh sách y nguyên.
describe("ModernFilter — nhóm ngày 'Tuỳ chỉnh' chưa chọn mốc", () => {
  it("Apply KHÔNG tạo bộ lọc nào", async () => {
    const onApply = vi.fn();
    renderWithProviders(<ModernFilter config={CONFIG} value={{}} onApply={onApply} />, {
      locale: "vi",
    });
    await openPopup();
    await userEvent.click(screen.getByRole("button", { name: "Tuỳ chỉnh" }));
    await userEvent.click(screen.getByRole("button", { name: "Áp dụng" }));
    expect(onApply).toHaveBeenCalledWith({});
  });

  it("vẫn giữ các nhóm khác khi Apply", async () => {
    const onApply = vi.fn();
    renderWithProviders(<ModernFilter config={CONFIG} value={{}} onApply={onApply} />, {
      locale: "vi",
    });
    await openPopup();
    await userEvent.click(screen.getByRole("button", { name: "Đã trả" }));
    await userEvent.click(screen.getByRole("button", { name: "Tuỳ chỉnh" }));
    await userEvent.click(screen.getByRole("button", { name: "Áp dụng" }));
    expect(onApply).toHaveBeenCalledWith({ status: ["PAID"] });
  });

  it("badge KHÔNG đếm nó", () => {
    renderWithProviders(
      <ModernFilter config={CONFIG} value={{ created: ["custom", "", ""] }} onApply={vi.fn()} />,
      { locale: "vi" },
    );
    expect(screen.queryByText("1")).toBeNull();
  });

  it("Reset vẫn bị vô hiệu", async () => {
    renderWithProviders(
      <ModernFilter config={CONFIG} value={{ created: ["custom", "", ""] }} onApply={vi.fn()} />,
      { locale: "vi" },
    );
    await openPopup();
    expect(screen.getByRole("button", { name: "Xoá lọc" })).toBeDisabled();
  });

  it("khoảng ngày CÓ mốc thì vẫn được đếm và gửi ra", () => {
    renderWithProviders(
      <ModernFilter
        config={CONFIG}
        value={{ created: ["custom", "2026-07-01", ""] }}
        onApply={vi.fn()}
      />,
      { locale: "vi" },
    );
    expect(screen.getByText("1")).toBeInTheDocument();
  });
});
