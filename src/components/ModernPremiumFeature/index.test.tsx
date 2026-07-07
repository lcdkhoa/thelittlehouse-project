import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import ModernPremiumFeature from "./index";

/**
 * ModernPremiumFeature — wraps an icon with a lock badge when the feature is not
 * allowed for the current plan.
 */

describe("<ModernPremiumFeature />", () => {
  it("renders the icon alone when allowed (no lock badge)", () => {
    const { container } = renderWithProviders(
      <ModernPremiumFeature allowed icon={<span data-testid="the-icon">★</span>} />,
    );
    expect(screen.getByTestId("the-icon")).toBeInTheDocument();
    expect(container.querySelector('[data-testid="LockOutlinedIcon"]')).toBeNull();
  });

  it("overlays a lock badge when not allowed", () => {
    const { container } = renderWithProviders(
      <ModernPremiumFeature allowed={false} icon={<span data-testid="the-icon">★</span>} />,
    );
    expect(screen.getByTestId("the-icon")).toBeInTheDocument();
    expect(container.querySelector('[data-testid="LockOutlinedIcon"]')).not.toBeNull();
  });
});
