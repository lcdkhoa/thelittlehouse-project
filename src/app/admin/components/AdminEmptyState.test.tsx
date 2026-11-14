import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen, userEvent } from "../../../../test/render";
import AdminEmptyState from "./AdminEmptyState";

describe("AdminEmptyState", () => {
  it("AdminEmptyState shows the clear button only with a handler", async () => {
    const { unmount } = renderWithProviders(<AdminEmptyState message="No templates found" />);

    expect(screen.getByText("No templates found")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Clear filters" })).toBeNull();

    unmount();

    const onClearFilters = vi.fn();
    renderWithProviders(
      <AdminEmptyState message="No templates found" onClearFilters={onClearFilters} />,
    );

    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));

    expect(onClearFilters).toHaveBeenCalledTimes(1);
  });
});
