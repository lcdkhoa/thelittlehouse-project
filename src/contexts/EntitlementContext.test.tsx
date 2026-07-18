import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * EntitlementContext — client view of resolved feature values + the gate hooks
 * useFeature/useLimit/useFeatureValue. The brand context and the UpgradeModal are
 * mocked so the provider renders without pulling the whole brand/theme tree.
 */

const brand = vi.hoisted(() => ({ billing: true }));
vi.mock("@/brands/BrandContext", () => ({ useBrand: () => ({ flags: { billing: brand.billing } }) }));
vi.mock("@/components/UpgradeModal", () => ({
  default: ({ open, feature }: { open: boolean; feature: string | null }) =>
    open ? <div data-testid="upgrade" data-feature={feature ?? ""} /> : null,
}));

import {
  EntitlementProvider,
  useEntitlements,
  useFeature,
  useFeatureValue,
  useLimit,
} from "./EntitlementContext";

beforeEach(() => {
  brand.billing = true;
});

const snapshot = {
  planKey: "premium",
  isAdmin: false,
  values: { autosave: true, device_limit: 5, cert_theme: "modern" },
  catalog: [
    { key: "autosave", requiredPlanKey: "premium", requiredPlanName: "Premium" },
    { key: "quiz_media", requiredPlanKey: "ultra", requiredPlanName: "Ultra" },
  ],
} as never;

function wrapper({ children }: { children: ReactNode }) {
  return <EntitlementProvider snapshot={snapshot}>{children}</EntitlementProvider>;
}

describe("EntitlementContext", () => {
  it("throws when used outside a provider", () => {
    expect(() => renderHook(() => useEntitlements())).toThrow(/within EntitlementProvider/);
  });

  it("useFeature reports allowed + required plan", () => {
    const { result } = renderHook(() => useFeature("autosave"), { wrapper });
    expect(result.current.allowed).toBe(true);
    expect(result.current.requiredPlan).toEqual({ key: "premium", name: "Premium" });
  });

  it("useFeature reports a locked feature with its required plan", () => {
    const { result } = renderHook(() => useFeature("quiz_media"), { wrapper });
    expect(result.current.allowed).toBe(false); // not present in values
    expect(result.current.requiredPlan).toEqual({ key: "ultra", name: "Ultra" });
  });

  it("useLimit returns the numeric value (0 when not a number)", () => {
    const limit = renderHook(() => useLimit("device_limit"), { wrapper });
    expect(limit.result.current).toBe(5);
    const missing = renderHook(() => useLimit("autosave"), { wrapper });
    expect(missing.result.current).toBe(0); // boolean → 0
  });

  it("useFeatureValue returns the enum string ('' when not a string)", () => {
    const val = renderHook(() => useFeatureValue("cert_theme"), { wrapper });
    expect(val.result.current).toBe("modern");
    const missing = renderHook(() => useFeatureValue("device_limit"), { wrapper });
    expect(missing.result.current).toBe(""); // number → ''
  });

  it("exposes planKey and isAdmin", () => {
    const { result } = renderHook(() => useEntitlements(), { wrapper });
    expect(result.current.planKey).toBe("premium");
    expect(result.current.isAdmin).toBe(false);
  });

  it("requiredPlanFor is null for a feature that has no gating plan", () => {
    const { result } = renderHook(() => useFeature("unknown_feature"), { wrapper });
    expect(result.current.requiredPlan).toBeNull();
  });

  function OpenButton() {
    const { openUpgrade } = useEntitlements();
    return <button onClick={() => openUpgrade("quiz_media")}>open</button>;
  }

  it("openUpgrade shows the modal when billing is visible", () => {
    render(
      <EntitlementProvider snapshot={snapshot}>
        <OpenButton />
      </EntitlementProvider>,
    );
    fireEvent.click(screen.getByText("open"));
    expect(screen.getByTestId("upgrade")).toHaveAttribute("data-feature", "quiz_media");
  });

  it("openUpgrade is a no-op for a billing-hidden (white-label) brand", () => {
    brand.billing = false;
    render(
      <EntitlementProvider snapshot={snapshot}>
        <OpenButton />
      </EntitlementProvider>,
    );
    fireEvent.click(screen.getByText("open"));
    expect(screen.queryByTestId("upgrade")).toBeNull();
  });

  it("opens the modal in response to a feature-locked event (server gate fallback)", () => {
    render(
      <EntitlementProvider snapshot={snapshot}>
        <div />
      </EntitlementProvider>,
    );
    act(() => {
      window.dispatchEvent(
        new CustomEvent("feature-locked", {
          detail: { feature: "device_limit", requiredPlan: null, limit: 2, current: 3 },
        }),
      );
    });
    expect(screen.getByTestId("upgrade")).toHaveAttribute("data-feature", "device_limit");
  });

  it("ignores a feature-locked event when billing is hidden", () => {
    brand.billing = false;
    render(
      <EntitlementProvider snapshot={snapshot}>
        <div />
      </EntitlementProvider>,
    );
    act(() => {
      window.dispatchEvent(
        new CustomEvent("feature-locked", { detail: { feature: "device_limit" } }),
      );
    });
    expect(screen.queryByTestId("upgrade")).toBeNull();
  });
});
