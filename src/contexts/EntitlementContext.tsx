"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { EntitlementSnapshot, FeatureCatalogEntry } from "@/lib/entitlements-core";
import UpgradeModal from "@/components/UpgradeModal";

/**
 * EntitlementContext — client view of the user's resolved feature values. The
 * snapshot is resolved server-side (src/lib/entitlements.ts) and injected via
 * Providers, so SSR and the first client render agree (no mounted guard needed).
 * Also owns the global UpgradeModal and listens for "feature-locked" events
 * dispatched by the apiFetch wrapper when the server returns FEATURE_LOCKED.
 */

interface UpgradeTarget {
  feature: string;
  requiredPlan: { key: string; name: string } | null;
  limit?: number | null;
  current?: number | null;
}

interface EntitlementContextValue {
  planKey: string;
  isAdmin: boolean;
  has: (key: string) => boolean;
  valueOf: (key: string) => boolean | number | string | undefined;
  requiredPlanFor: (key: string) => { key: string; name: string } | null;
  openUpgrade: (feature: string) => void;
}

const EntitlementContext = createContext<EntitlementContextValue | null>(null);

export function EntitlementProvider({
  snapshot,
  children,
}: {
  snapshot: EntitlementSnapshot;
  children: ReactNode;
}) {
  const [target, setTarget] = useState<UpgradeTarget | null>(null);

  const values = useMemo(() => snapshot.values, [snapshot.values]);
  const byKey = useMemo(() => {
    const m = new Map<string, FeatureCatalogEntry>();
    for (const e of snapshot.catalog) m.set(e.key, e);
    return m;
  }, [snapshot.catalog]);

  const has = useCallback((key: string) => values[key] === true, [values]);
  const valueOf = useCallback((key: string) => values[key], [values]);

  const requiredPlanFor = useCallback(
    (key: string) => {
      const e = byKey.get(key);
      return e?.requiredPlanKey
        ? { key: e.requiredPlanKey, name: e.requiredPlanName ?? e.requiredPlanKey }
        : null;
    },
    [byKey],
  );

  const openUpgrade = useCallback(
    (feature: string) => setTarget({ feature, requiredPlan: requiredPlanFor(feature) }),
    [requiredPlanFor],
  );

  // Server-side gate fallback: apiFetch dispatches this when an API returns 403
  // FEATURE_LOCKED, so the modal still appears even if the UI didn't gate.
  useEffect(() => {
    function handler(e: Event) {
      const detail = (e as CustomEvent<UpgradeTarget>).detail;
      if (detail?.feature)
        setTarget({
          feature: detail.feature,
          requiredPlan: detail.requiredPlan,
          limit: detail.limit ?? null,
          current: detail.current ?? null,
        });
    }
    window.addEventListener("feature-locked", handler);
    return () => window.removeEventListener("feature-locked", handler);
  }, []);

  const value = useMemo<EntitlementContextValue>(
    () => ({
      planKey: snapshot.planKey,
      isAdmin: snapshot.isAdmin,
      has,
      valueOf,
      requiredPlanFor,
      openUpgrade,
    }),
    [snapshot.planKey, snapshot.isAdmin, has, valueOf, requiredPlanFor, openUpgrade],
  );

  return (
    <EntitlementContext.Provider value={value}>
      {children}
      <UpgradeModal
        open={target !== null}
        feature={target?.feature ?? null}
        requiredPlan={target?.requiredPlan ?? null}
        onClose={() => setTarget(null)}
      />
    </EntitlementContext.Provider>
  );
}

export function useEntitlements(): EntitlementContextValue {
  const ctx = useContext(EntitlementContext);
  if (!ctx) throw new Error("useEntitlements must be used within EntitlementProvider");
  return ctx;
}

export function useFeature(key: string): {
  allowed: boolean;
  requiredPlan: { key: string; name: string } | null;
} {
  const { has, requiredPlanFor } = useEntitlements();
  return { allowed: has(key), requiredPlan: requiredPlanFor(key) };
}

export function useLimit(key: string): number {
  const { valueOf } = useEntitlements();
  const v = valueOf(key);
  return typeof v === "number" ? v : 0;
}

export function useFeatureValue(key: string): string {
  const { valueOf } = useEntitlements();
  const v = valueOf(key);
  return typeof v === "string" ? v : "";
}
