import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * EntitlementContext — client view of resolved feature values + the gate hooks
 * useFeature/useLimit/useFeatureValue. The brand context and the ModernUpgradeModal are
 * mocked so the provider renders without pulling the whole brand/theme tree.
 */

const brand = vi.hoisted(() => ({ billing: true }));
vi.mock("@/brands/BrandContext", () => ({
  useBrand: () => ({ flags: { billing: brand.billing } }),
}));

// Override the global next/navigation mock (test/setup.ts) with a per-file one
// whose `refresh` is a stable, inspectable spy — the visibility/BroadcastChannel
// refresh tests below need to assert it was (or wasn't) called.
const mockRouter = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  back: vi.fn(),
  forward: vi.fn(),
  prefetch: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => mockRouter,
  usePathname: vi.fn(() => "/"),
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));
vi.mock("@/components/ModernUpgradeModal", () => ({
  default: ({
    open,
    feature,
    onClose,
  }: {
    open: boolean;
    feature: string | null;
    onClose: () => void;
  }) =>
    open ? (
      <div data-testid="upgrade" data-feature={feature ?? ""}>
        <button onClick={onClose}>close</button>
      </div>
    ) : null,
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
  mockRouter.refresh.mockClear();
});

const snapshot = {
  planKey: "premium",
  isAdmin: false,
  values: { autosave: true, device_limit: 5, cert_theme: "modern" },
  catalog: [
    { key: "autosave", requiredPlanKey: "premium", requiredPlanName: "Premium" },
    { key: "quiz_media", requiredPlanKey: "ultra", requiredPlanName: "Ultra" },
    { key: "co_teachers_per_course", requiredPlanKey: "ultra" },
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

  it("ignores a feature-locked event whose detail carries no feature", () => {
    render(
      <EntitlementProvider snapshot={snapshot}>
        <div />
      </EntitlementProvider>,
    );
    act(() => {
      window.dispatchEvent(new CustomEvent("feature-locked", { detail: { feature: "" } }));
    });
    expect(screen.queryByTestId("upgrade")).toBeNull();
  });

  it("still opens the modal when the feature-locked event omits limit/current", () => {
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
    expect(screen.getByTestId("upgrade")).toHaveAttribute("data-feature", "device_limit");
  });

  it("closes the upgrade modal via its onClose callback", () => {
    render(
      <EntitlementProvider snapshot={snapshot}>
        <OpenButton />
      </EntitlementProvider>,
    );
    fireEvent.click(screen.getByText("open"));
    expect(screen.getByTestId("upgrade")).toBeInTheDocument();
    fireEvent.click(screen.getByText("close"));
    expect(screen.queryByTestId("upgrade")).toBeNull();
  });

  it("falls back to the plan key as the display name when the catalog omits requiredPlanName", () => {
    const { result } = renderHook(() => useFeature("co_teachers_per_course"), { wrapper });
    expect(result.current.requiredPlan).toEqual({ key: "ultra", name: "ultra" });
  });

  describe("visibility-driven refresh", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    function setVisibility(state: "visible" | "hidden") {
      Object.defineProperty(document, "visibilityState", { value: state, configurable: true });
    }

    // Regression for a real bug: the visibilitychange event is dispatched at
    // `document` and never bubbles to `window` (unlike the sibling hook
    // useQuizProctor, which correctly listens on `document`). A listener
    // attached to `window` never fires in a real browser, so the "refresh
    // entitlements when the tab regains focus" feature was silently dead —
    // hence dispatching on `document` here, the way a real browser does.
    it("does not refresh while the tab is hidden", () => {
      render(
        <EntitlementProvider snapshot={snapshot}>
          <div />
        </EntitlementProvider>,
      );
      setVisibility("hidden");
      document.dispatchEvent(new Event("visibilitychange"));
      expect(mockRouter.refresh).not.toHaveBeenCalled();
    });

    it("refreshes once on regaining visibility, throttled to once per 60s", () => {
      vi.useFakeTimers();
      render(
        <EntitlementProvider snapshot={snapshot}>
          <div />
        </EntitlementProvider>,
      );

      setVisibility("visible");
      act(() => {
        document.dispatchEvent(new Event("visibilitychange"));
      });
      expect(mockRouter.refresh).toHaveBeenCalledTimes(1);

      // Second regain within 60s: throttled, no extra refresh.
      act(() => {
        document.dispatchEvent(new Event("visibilitychange"));
      });
      expect(mockRouter.refresh).toHaveBeenCalledTimes(1);

      // Past the 60s throttle window: refreshes again.
      act(() => {
        vi.advanceTimersByTime(60_001);
        document.dispatchEvent(new Event("visibilitychange"));
      });
      expect(mockRouter.refresh).toHaveBeenCalledTimes(2);
    });
  });

  describe("cross-tab BroadcastChannel sync", () => {
    it("refreshes when another tab broadcasts a tier-changed message", async () => {
      render(
        <EntitlementProvider snapshot={snapshot}>
          <div />
        </EntitlementProvider>,
      );
      const channel = new BroadcastChannel("subscription-updated");
      await act(async () => {
        channel.postMessage({ type: "tier-changed" });
        await new Promise((r) => setTimeout(r, 10));
      });
      expect(mockRouter.refresh).toHaveBeenCalled();
      channel.close();
    });

    it("ignores a broadcast message of a different type", async () => {
      render(
        <EntitlementProvider snapshot={snapshot}>
          <div />
        </EntitlementProvider>,
      );
      const channel = new BroadcastChannel("subscription-updated");
      await act(async () => {
        channel.postMessage({ type: "something-else" });
        await new Promise((r) => setTimeout(r, 10));
      });
      expect(mockRouter.refresh).not.toHaveBeenCalled();
      channel.close();
    });

    it("does not throw when BroadcastChannel is unsupported (older browsers)", () => {
      const orig = globalThis.BroadcastChannel;
      // @ts-expect-error -- simulate an older browser lacking BroadcastChannel
      delete globalThis.BroadcastChannel;
      expect(() =>
        render(
          <EntitlementProvider snapshot={snapshot}>
            <div />
          </EntitlementProvider>,
        ),
      ).not.toThrow();
      globalThis.BroadcastChannel = orig;
    });
  });
});
