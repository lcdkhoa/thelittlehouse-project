import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import FilterDateGroup from "./FilterDateGroup";
import type { FilterGroup } from "./types";

const GROUP: FilterGroup = { name: "created", label: "Thời gian", type: "dateRange" };

describe("FilterDateGroup", () => {
  it("chọn preset trả về mảng một phần tử", async () => {
    const onChange = vi.fn();
    renderWithProviders(<FilterDateGroup group={GROUP} value={[]} onChange={onChange} />, {
      locale: "vi",
    });
    await userEvent.click(screen.getByRole("button", { name: "Hôm nay" }));
    expect(onChange).toHaveBeenCalledWith(["today"]);
  });

  it("preset 'all' xoá hẳn nhóm (mảng rỗng), không lưu chuỗi 'all'", async () => {
    const onChange = vi.fn();
    renderWithProviders(<FilterDateGroup group={GROUP} value={["today"]} onChange={onChange} />, {
      locale: "vi",
    });
    await userEvent.click(screen.getByRole("button", { name: "Tất cả" }));
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it("chỉ hiện ô chọn khoảng khi preset là 'custom'", () => {
    const { rerender } = renderWithProviders(
      <FilterDateGroup group={GROUP} value={["today"]} onChange={vi.fn()} />,
      { locale: "vi" },
    );
    expect(screen.queryByLabelText(/khoảng|range/i)).toBeNull();
    rerender(<FilterDateGroup group={GROUP} value={["custom"]} onChange={vi.fn()} />);
    expect(screen.getByTestId("filter-date-range")).toBeInTheDocument();
  });

  it("bấm lại preset đang chọn thì tắt nó", async () => {
    const onChange = vi.fn();
    renderWithProviders(<FilterDateGroup group={GROUP} value={["today"]} onChange={onChange} />, {
      locale: "vi",
    });
    await userEvent.click(screen.getByRole("button", { name: "Hôm nay" }));
    expect(onChange).toHaveBeenCalledWith([]);
  });
});
