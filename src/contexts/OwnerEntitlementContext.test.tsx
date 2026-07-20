import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import type { EntitlementSnapshot } from "@/lib/entitlements-core";
import {
  OwnerEntitlementProvider,
  useOwnerFeature,
  useOwnerLimit,
} from "./OwnerEntitlementContext";

/**
 * OwnerEntitlementContext — client view of the course OWNER's resolved feature
 * values (D-203/BUG#5 follow-up). Distinct from EntitlementContext (the acting
 * user's own entitlements): an ACCEPTED co-teacher authors under the course
 * owner's plan, not their own, so client-side padlocks must mirror the
 * server's requireFeatureForTier(ownerTier, ...) — no admin/actor bypass here.
 */

const snapshot: EntitlementSnapshot = {
  planKey: "ultra",
  isAdmin: false,
  values: { quiz_media: true, quiz_random_pool: false, device_limit: 10, cert_theme: "modern" },
  catalog: [],
};

function wrapper({ children }: { children: ReactNode }) {
  return <OwnerEntitlementProvider snapshot={snapshot}>{children}</OwnerEntitlementProvider>;
}

describe("OwnerEntitlementContext", () => {
  it("useOwnerFeature reports true when the owner snapshot has the feature", () => {
    const { result } = renderHook(() => useOwnerFeature("quiz_media"), { wrapper });
    expect(result.current).toBe(true);
  });

  it("useOwnerFeature reports false when the owner snapshot lacks the feature", () => {
    const { result } = renderHook(() => useOwnerFeature("quiz_random_pool"), { wrapper });
    expect(result.current).toBe(false);
  });

  it("useOwnerFeature fails closed (false) for an unknown key", () => {
    const { result } = renderHook(() => useOwnerFeature("unknown_feature"), { wrapper });
    expect(result.current).toBe(false);
  });

  it("useOwnerFeature fails closed (false) with no provider in the tree", () => {
    const { result } = renderHook(() => useOwnerFeature("quiz_media"));
    expect(result.current).toBe(false);
  });

  it("useOwnerLimit returns the numeric value from the owner snapshot", () => {
    const { result } = renderHook(() => useOwnerLimit("device_limit"), { wrapper });
    expect(result.current).toBe(10);
  });

  it("useOwnerLimit returns 0 when the value is not a number", () => {
    const { result } = renderHook(() => useOwnerLimit("cert_theme"), { wrapper });
    expect(result.current).toBe(0);
  });

  it("useOwnerLimit fails closed (0) with no provider in the tree", () => {
    const { result } = renderHook(() => useOwnerLimit("device_limit"));
    expect(result.current).toBe(0);
  });
});
