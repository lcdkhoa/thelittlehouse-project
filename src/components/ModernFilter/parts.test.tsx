import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import { FilterActions, FilterChip, FilterTrigger } from "./parts";

describe("ModernFilter parts", () => {
  it("selected chip has aria-pressed=true and a check icon", () => {
    renderWithProviders(
      <FilterChip selected onClick={vi.fn()}>
        Đã chọn
      </FilterChip>,
    );
    const chip = screen.getByRole("button", { name: "Đã chọn" });
    expect(chip).toHaveAttribute("aria-pressed", "true");
    expect(chip.querySelector("svg")).not.toBeNull();
  });

  it("trigger shows the badge only when count > 0", () => {
    const { rerender } = renderWithProviders(
      <FilterTrigger count={0} open={false} label="Bộ lọc" onClick={vi.fn()} />,
    );
    expect(screen.queryByText("0")).toBeNull();

    rerender(<FilterTrigger count={2} open={false} label="Bộ lọc" onClick={vi.fn()} />);
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Bộ lọc 2" }).textContent).toContain("Bộ lọc 2");
  });

  it("reset is disabled when resetDisabled", () => {
    renderWithProviders(<FilterActions onReset={vi.fn()} onApply={vi.fn()} resetDisabled />, {
      locale: "vi",
    });
    expect(screen.getByRole("button", { name: "Đặt lại" })).toBeDisabled();
  });
});
