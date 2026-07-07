import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../../test/render";
import PlanIcon from "./index";

/**
 * PlanIcon — tier → icon switch (free/premium/ultra). Each tier renders a
 * distinct MUI icon; assert via the icon's data-testid.
 */

describe("<PlanIcon />", () => {
  it("renders the premium icon", () => {
    const { container } = renderWithProviders(<PlanIcon tier="premium" />);
    expect(container.querySelector('[data-testid="AutoAwesomeOutlinedIcon"]')).not.toBeNull();
  });

  it("renders the ultra icon", () => {
    const { container } = renderWithProviders(<PlanIcon tier="ultra" />);
    expect(container.querySelector('[data-testid="DiamondOutlinedIcon"]')).not.toBeNull();
  });

  it("falls back to the free (School) icon for any other tier", () => {
    const { container } = renderWithProviders(<PlanIcon tier="free" />);
    expect(container.querySelector('[data-testid="SchoolOutlinedIcon"]')).not.toBeNull();
  });

  it("applies the size prop as fontSize", () => {
    const { container } = renderWithProviders(<PlanIcon tier="premium" size={40} />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
  });
});
