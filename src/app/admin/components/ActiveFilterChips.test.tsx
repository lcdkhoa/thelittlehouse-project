import { describe, expect, it, vi } from "vitest";
import type { FilterGroup } from "@/components/ModernFilter";
import { fireEvent, renderWithProviders, screen } from "../../../../test/render";
import ActiveFilterChips from "./ActiveFilterChips";

const config: FilterGroup[] = [
  {
    name: "status",
    label: "Status",
    type: "multiselect",
    options: [
      { value: "active", label: "Active" },
      { value: "paused", label: "Paused" },
    ],
  },
  {
    name: "owner",
    label: "Owner",
    type: "single",
    options: [{ value: "u1", label: "Alice" }],
  },
];

describe("ActiveFilterChips", () => {
  it("ActiveFilterChips removes only that group", () => {
    const onApply = vi.fn();

    renderWithProviders(
      <ActiveFilterChips
        config={config}
        value={{ status: ["active"], owner: ["u1"] }}
        onApply={onApply}
      />,
    );

    expect(screen.getByText("Status: Active")).toBeTruthy();
    expect(screen.getByText("Owner: Alice")).toBeTruthy();

    fireEvent.click(screen.getByLabelText("Remove filter Status"));

    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith({ owner: ["u1"] });
  });

  it("ActiveFilterChips renders nothing when no filter is active", () => {
    const { container } = renderWithProviders(
      <ActiveFilterChips config={config} value={{}} onApply={vi.fn()} />,
    );

    expect(container.firstChild).toBeNull();
  });
});
