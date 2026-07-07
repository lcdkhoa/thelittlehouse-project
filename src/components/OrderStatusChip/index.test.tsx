import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import OrderStatusChip from "./index";

// Sample component test. Renders inside the real MUI theme + LocaleProvider
// (via renderWithProviders) so the translated label and the status→color map
// are both exercised. `next/navigation` is mocked globally in test/setup.ts.

describe("<OrderStatusChip />", () => {
  it("renders the translated label for a known status", () => {
    renderWithProviders(<OrderStatusChip status="PAID" />);
    expect(screen.getByText("PAID")).toBeInTheDocument();
  });

  it.each([
    ["PAID", "MuiChip-colorSuccess"],
    ["PENDING", "MuiChip-colorWarning"],
    ["CANCELED", "MuiChip-colorError"],
    ["FAILED", "MuiChip-colorError"],
    ["EXPIRED", "MuiChip-colorDefault"],
  ])("maps status %s to the %s color", (status, colorClass) => {
    const { container } = renderWithProviders(<OrderStatusChip status={status} />);
    expect(container.querySelector(`.${colorClass}`)).not.toBeNull();
  });

  it("falls back to the default color for an unknown status", () => {
    const { container } = renderWithProviders(<OrderStatusChip status="WEIRD" />);
    expect(container.querySelector(".MuiChip-colorDefault")).not.toBeNull();
  });
});
