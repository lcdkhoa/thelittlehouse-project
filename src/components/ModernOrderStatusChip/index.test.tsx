import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import ModernOrderStatusChip from "./index";

// Sample component test. Renders inside the real MUI theme + LocaleProvider
// (via renderWithProviders) so the translated label and the status→tone map
// are both exercised. `next/navigation` is mocked globally in test/setup.ts.
// ModernChip sets `data-tone` on the rendered Chip — assert that rather than
// MUI's `.MuiChip-color*` classes (D-174 recompose to ModernChip).

describe("<ModernOrderStatusChip />", () => {
  it("renders the translated label for a known status", () => {
    renderWithProviders(<ModernOrderStatusChip status="PAID" />);
    expect(screen.getByText("PAID")).toBeInTheDocument();
  });

  it.each([
    ["PAID", "success"],
    ["PENDING", "warning"],
    ["CANCELED", "error"],
    ["FAILED", "error"],
    ["EXPIRED", "neutral"],
  ])("maps status %s to the %s tone", (status, tone) => {
    const { container } = renderWithProviders(<ModernOrderStatusChip status={status} />);
    expect(container.querySelector(`[data-tone="${tone}"]`)).not.toBeNull();
  });

  it("falls back to the neutral tone for an unknown status", () => {
    const { container } = renderWithProviders(<ModernOrderStatusChip status="WEIRD" />);
    expect(container.querySelector('[data-tone="neutral"]')).not.toBeNull();
  });
});
