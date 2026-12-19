import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import ModernFilter from "./index";
import type { FilterGroup } from "./types";

vi.mock("@/components/ModernDateTimePicker", () => ({
  default: ({
    id,
    label,
    onChange,
  }: {
    id?: string;
    label?: string;
    onChange?: (value: Date | null) => void;
  }) => (
    <div>
      <span>{label}</span>
      <button
        type="button"
        aria-label={`pick-${id}`}
        onClick={() => onChange?.(new Date(2026, 6, 15))}
      >
        pick
      </button>
    </div>
  ),
}));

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
    await userEvent.click(screen.getByRole("button", { name: "Đặt lại" }));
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
    expect(screen.getByRole("button", { name: "Đặt lại" })).toBeDisabled();
  });

  it("trigger shows the applied count, not the draft count", async () => {
    renderWithProviders(
      <ModernFilter config={CONFIG} value={{ status: ["PAID"] }} onApply={vi.fn()} />,
      { locale: "vi" },
    );
    expect(screen.getByText("1")).toBeInTheDocument();
    await openPopup();
    await userEvent.click(screen.getByRole("button", { name: "Chờ" }));
    expect(screen.getByText("1")).toBeInTheDocument();
  });

  it("reset is disabled when nothing is applied", async () => {
    renderWithProviders(<ModernFilter config={CONFIG} value={{}} onApply={vi.fn()} />, {
      locale: "vi",
    });
    await openPopup();
    expect(screen.getByRole("button", { name: "Đặt lại" })).toBeDisabled();
  });

  it("single group: choosing a chip unselects the previous one", async () => {
    const onApply = vi.fn();
    const config: FilterGroup[] = [
      {
        name: "seat",
        label: "Ghế",
        type: "single",
        options: [
          { value: "A", label: "A" },
          { value: "B", label: "B" },
        ],
      },
    ];
    renderWithProviders(<ModernFilter config={config} value={{}} onApply={onApply} />, {
      locale: "vi",
    });
    await openPopup();
    await userEvent.click(screen.getByRole("button", { name: "A" }));
    await userEvent.click(screen.getByRole("button", { name: "B" }));
    await userEvent.click(screen.getByRole("button", { name: "Áp dụng" }));
    expect(onApply).toHaveBeenCalledWith({ seat: ["B"] });
  });

  it("apply never emits an empty array", async () => {
    const onApply = vi.fn();
    renderWithProviders(
      <ModernFilter config={CONFIG} value={{ status: ["PAID"] }} onApply={onApply} />,
      { locale: "vi" },
    );
    await openPopup();
    await userEvent.click(screen.getByRole("button", { name: "Đã trả" }));
    await userEvent.click(screen.getByRole("button", { name: "Áp dụng" }));
    expect(onApply).toHaveBeenCalledWith({});
    expect(onApply.mock.calls[0][0]).not.toHaveProperty("status");
  });

  // Vì ModernDateTimePicker bị mock trong jsdom, test này không chứng minh được popover lồng thật mà chỉ kiểm tra nháp ngày được giữ tới khi bấm Áp dụng.
  it("a date picked inside the popup stays in the draft until Apply", async () => {
    const onApply = vi.fn();
    renderWithProviders(<ModernFilter config={CONFIG} value={{}} onApply={onApply} />, {
      locale: "vi",
    });
    await openPopup();
    await userEvent.click(screen.getByRole("button", { name: "pick-created-from" }));
    expect(screen.getByRole("button", { name: "Áp dụng" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Áp dụng" }));
    expect(onApply).toHaveBeenCalledWith({ created: ["custom", "2026-07-15", ""] });
  });
});

// Bấm "Tuỳ chỉnh" chỉ để mở ô chọn khoảng ngày — chưa chọn ngày nào thì
// `dateRangeFromValue` trả {} , tức KHÔNG lọc gì. Nếu nhóm đó vẫn được gửi ra
// ngoài, người dùng thấy badge "1" và trang nhảy về 1 trong khi danh sách y nguyên.
describe("ModernFilter — nhóm ngày 'Tuỳ chỉnh' chưa chọn mốc", () => {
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
    expect(screen.getByRole("button", { name: "Đặt lại" })).toBeDisabled();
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

  it("an applied custom range with no dates is dropped on Apply", async () => {
    const onApply = vi.fn();
    const config: FilterGroup[] = [{ name: "created", label: "Thời gian", type: "dateRange" }];
    renderWithProviders(
      <ModernFilter config={config} value={{ created: ["custom", "", ""] }} onApply={onApply} />,
      { locale: "vi" },
    );
    await openPopup();
    await userEvent.click(screen.getByRole("button", { name: "Áp dụng" }));
    expect(onApply).toHaveBeenCalledWith({});
  });

  it("includes the active count after the label in the trigger name when count > 0, and omits 0", () => {
    const { rerender } = renderWithProviders(
      <ModernFilter
        config={CONFIG}
        value={{ status: ["PAID"], created: ["custom", "2026-07-01", ""] }}
        onApply={vi.fn()}
      />,
      { locale: "vi" },
    );
    expect(screen.getByRole("button", { name: "Bộ lọc 2" })).toBeInTheDocument();

    rerender(<ModernFilter config={CONFIG} value={{}} onApply={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Bộ lọc" })).toBeInTheDocument();
  });
});
