import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../test/render";
import FilterChipGroup from "./FilterChipGroup";
import type { FilterGroup } from "./types";

const MULTI: FilterGroup = {
  name: "status",
  label: "Trạng thái",
  type: "multiselect",
  options: [
    { value: "PENDING", label: "Chờ" },
    { value: "PAID", label: "Đã trả" },
    { value: "FAILED", label: "Lỗi" },
  ],
};

const SINGLE: FilterGroup = {
  name: "seat",
  label: "Ghế",
  type: "single",
  options: [{ value: "overSeats", label: "Vượt ghế" }],
};

describe("FilterChipGroup — multiselect", () => {
  it("chọn thêm một giá trị thì giữ nguyên giá trị đang có", async () => {
    const onChange = vi.fn();
    renderWithProviders(<FilterChipGroup group={MULTI} value={["PENDING"]} onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Đã trả" }));
    expect(onChange).toHaveBeenCalledWith(["PENDING", "PAID"]);
  });

  it("bấm lại chip đang chọn thì bỏ chọn nó", async () => {
    const onChange = vi.fn();
    renderWithProviders(
      <FilterChipGroup group={MULTI} value={["PENDING", "PAID"]} onChange={onChange} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Chờ" }));
    expect(onChange).toHaveBeenCalledWith(["PAID"]);
  });

  it("bỏ chọn giá trị cuối cùng trả về mảng rỗng (nơi gọi sẽ bỏ khoá đi)", async () => {
    const onChange = vi.fn();
    renderWithProviders(<FilterChipGroup group={MULTI} value={["PAID"]} onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Đã trả" }));
    expect(onChange).toHaveBeenCalledWith([]);
  });

  it("chip đang chọn có aria-pressed=true, chip khác false", () => {
    renderWithProviders(<FilterChipGroup group={MULTI} value={["PAID"]} onChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Đã trả" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Chờ" })).toHaveAttribute("aria-pressed", "false");
  });
});

describe("FilterChipGroup — single", () => {
  it("chọn một giá trị thì THAY THẾ giá trị cũ, không cộng dồn", async () => {
    const onChange = vi.fn();
    renderWithProviders(<FilterChipGroup group={SINGLE} value={[]} onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Vượt ghế" }));
    expect(onChange).toHaveBeenCalledWith(["overSeats"]);
  });

  it("bấm lại giá trị đang chọn thì tắt nó", async () => {
    const onChange = vi.fn();
    renderWithProviders(
      <FilterChipGroup group={SINGLE} value={["overSeats"]} onChange={onChange} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Vượt ghế" }));
    expect(onChange).toHaveBeenCalledWith([]);
  });
});

describe("FilterChipGroup — searchable", () => {
  const LONG: FilterGroup = {
    name: "category",
    label: "Chủ đề",
    type: "multiselect",
    searchable: true,
    options: [
      { value: "a", label: "Toán học" },
      { value: "b", label: "Vật lý" },
      { value: "c", label: "Ngữ văn" },
    ],
  };

  it("gõ vào ô tìm thì chỉ còn chip khớp", async () => {
    renderWithProviders(<FilterChipGroup group={LONG} value={[]} onChange={vi.fn()} />);
    await userEvent.type(screen.getByRole("textbox"), "lý");
    expect(screen.getByRole("button", { name: "Vật lý" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Toán học" })).toBeNull();
  });

  it("chip ĐANG CHỌN vẫn hiện dù không khớp từ khoá — nếu không sẽ không bỏ chọn được", async () => {
    renderWithProviders(<FilterChipGroup group={LONG} value={["a"]} onChange={vi.fn()} />);
    await userEvent.type(screen.getByRole("textbox"), "lý");
    expect(screen.getByRole("button", { name: "Toán học" })).toBeInTheDocument();
  });
});
