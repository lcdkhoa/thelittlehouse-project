"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { EntitlementSnapshot } from "@/lib/entitlements-core";

/**
 * OwnerEntitlementContext — client view of the course OWNER's resolved feature
 * values, distinct from EntitlementContext (the acting user's own plan).
 *
 * Some authoring capabilities are gated server-side on the course owner's tier,
 * not the actor's (D-203): an ACCEPTED co-teacher authors under the owner's
 * plan. requireFeatureForTier (src/lib/entitlements.ts) resolves on
 * `{ planKey: ownerTier, isAdmin: false }` with NO actor-admin bypass. The
 * client must mirror that exactly, or a co-teacher whose own tier differs from
 * the owner's sees the wrong padlocks (BUG #5): a free co-teacher on an Ultra
 * owner's course sees owner-gated authoring features locked when the server
 * would accept them, and an Ultra co-teacher on a lower-tier owner's course
 * sees them unlocked, authors, then eats a 403 on save.
 *
 * The snapshot consumed here is the same `EntitlementSnapshot` shape as
 * EntitlementContext, but built server-side from the OWNER's tier
 * (`buildSnapshot(catalog, { planKey: ownerTier, isAdmin: false })`) rather
 * than the requester's. Fail-closed (false / 0) with no provider or an unknown
 * key — matching the server's fail-closed default.
 */

interface OwnerEntitlementContextValue {
  has: (key: string) => boolean;
  valueOf: (key: string) => boolean | number | string | undefined;
}

const OwnerEntitlementContext = createContext<OwnerEntitlementContextValue | null>(null);

export function OwnerEntitlementProvider({
  snapshot,
  children,
}: {
  snapshot: EntitlementSnapshot;
  children: ReactNode;
}) {
  const values = snapshot.values;
  const value = useMemo<OwnerEntitlementContextValue>(
    () => ({
      has: (key: string) => values[key] === true,
      valueOf: (key: string) => values[key],
    }),
    [values],
  );

  return (
    <OwnerEntitlementContext.Provider value={value}>{children}</OwnerEntitlementContext.Provider>
  );
}

/** Boolean gate resolved on the course OWNER's tier. False with no provider (fail-closed). */
export function useOwnerFeature(key: string): boolean {
  const ctx = useContext(OwnerEntitlementContext);
  if (!ctx) return false;
  return ctx.has(key);
}

/** Numeric value resolved on the course OWNER's tier. 0 with no provider (fail-closed). */
export function useOwnerLimit(key: string): number {
  const ctx = useContext(OwnerEntitlementContext);
  if (!ctx) return 0;
  const v = ctx.valueOf(key);
  return typeof v === "number" ? v : 0;
}
