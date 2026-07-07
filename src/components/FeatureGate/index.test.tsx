import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";

/**
 * FeatureGate — allowed → children; locked → a clickable upgrade Chip; a custom
 * `fallback` overrides the badge. Rendered inside a real EntitlementProvider
 * (brand + UpgradeModal mocked) so useFeature/useEntitlements resolve.
 */

vi.mock("@/brands/BrandContext", () => ({ useBrand: () => ({ flags: { billing: true } }) }));
vi.mock("@/components/UpgradeModal", () => ({ default: () => null }));

import FeatureGate from "./index";
import { EntitlementProvider } from "@/contexts/EntitlementContext";

const snapshot = {
  planKey: "free",
  isAdmin: false,
  values: { autosave: true }, // quiz_media absent → locked
  catalog: [{ key: "quiz_media", requiredPlanKey: "ultra", requiredPlanName: "Ultra" }],
} as never;

function render(ui: ReactNode) {
  return renderWithProviders(<EntitlementProvider snapshot={snapshot}>{ui}</EntitlementProvider>);
}

describe("<FeatureGate />", () => {
  it("renders children when the feature is allowed", () => {
    render(
      <FeatureGate feature="autosave">
        <span data-testid="gated">content</span>
      </FeatureGate>,
    );
    expect(screen.getByTestId("gated")).toBeInTheDocument();
  });

  it("renders a lock chip when the feature is locked", () => {
    const { container } = render(
      <FeatureGate feature="quiz_media">
        <span data-testid="gated">content</span>
      </FeatureGate>,
    );
    expect(screen.queryByTestId("gated")).toBeNull();
    expect(container.querySelector(".MuiChip-root")).not.toBeNull();
    expect(container.querySelector('[data-testid="LockOutlinedIcon"]')).not.toBeNull();
  });

  it("renders a custom fallback instead of the badge when provided", () => {
    render(
      <FeatureGate feature="quiz_media" fallback={<span data-testid="fb">nope</span>}>
        <span data-testid="gated">content</span>
      </FeatureGate>,
    );
    expect(screen.getByTestId("fb")).toBeInTheDocument();
    expect(screen.queryByTestId("gated")).toBeNull();
  });
});
