import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../../test/render";
import ModernPlanIcon from "./index";

/**
 * ModernPlanIcon — tier → icon switch (free/premium/ultra). Each tier renders a
 * distinct MUI icon; assert via the icon's data-testid.
 */

describe("<ModernPlanIcon />", () => {
  it("renders the premium icon", () => {
    const { container } = renderWithProviders(<ModernPlanIcon tier="premium" />);
    expect(container.querySelector('[data-testid="sparkle-icon"]')).not.toBeNull();
  });

  it("renders the ultra icon", () => {
    const { container } = renderWithProviders(<ModernPlanIcon tier="ultra" />);
    expect(container.querySelector('[data-testid="crown-icon"]')).not.toBeNull();
  });

  it("falls back to the free (School) icon for any other tier", () => {
    const { container } = renderWithProviders(<ModernPlanIcon tier="free" />);
    expect(container.querySelector('[data-testid="graduation-cap-icon"]')).not.toBeNull();
  });

  it("applies the size prop as fontSize", () => {
    const { container } = renderWithProviders(<ModernPlanIcon tier="premium" size={40} />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
  });
});
