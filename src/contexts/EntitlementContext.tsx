"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import type { EntitlementSnapshot, FeatureCatalogEntry } from "@/lib/entitlements-core";
import ModernUpgradeModal from "@/components/ModernUpgradeModal";
import { useBrand } from "@/brands/BrandContext";

/**
 * EntitlementContext — client view of the user's resolved feature values. The
 * snapshot is resolved server-side (src/lib/entitlements.ts) and injected via
 * Providers, so SSR and the first client render agree (no mounted guard needed).
 * Also owns the global ModernUpgradeModal and listens for "feature-locked" events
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
  // White-label brands never sell plans (D-154): the upgrade modal is a no-op
  // there — feature locks still apply, they just don't upsell. Brand hygiene
  // only; server-side gates are brand-agnostic.
  const { flags } = useBrand();
  const billingVisible = flags.billing;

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
    (feature: string) => {
      if (!billingVisible) return;
      setTarget({ feature, requiredPlan: requiredPlanFor(feature) });
    },
    [requiredPlanFor, billingVisible],
  );

  // Server-side gate fallback: apiFetch dispatches this when an API returns 403
  // FEATURE_LOCKED, so the modal still appears even if the UI didn't gate.
  useEffect(() => {
    function handler(e: Event) {
      if (!billingVisible) return;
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
  }, [billingVisible]);

  const router = useRouter();

  // Refresh entitlements when the tab regains visibility. Catches the case where
  // the user paid in another tab or completed checkout in a backgrounded window.
  // Throttled to at most once per 60s (the entitlement snapshot is itself cached
  // 60s server-side) and driven by visibilitychange only — a `focus` listener
  // double-fired with it and made every alt-tab do up to two full RSC refreshes
  // of the whole tree, for every user, on every page. The BroadcastChannel below
  // still gives an immediate refresh on the actual payment-completed event.
  const lastRefreshRef = useRef(0);
  useEffect(() => {
    function onVisibility() {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - lastRefreshRef.current < 60_000) return;
      lastRefreshRef.current = now;
      router.refresh();
    }
    // The visibilitychange event is dispatched at `document`, not `window`
    // (it never bubbles there) — matches the sibling useQuizProctor hook.
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [router]);

  // Cross-tab sync: when any tab finishes a successful payment (or downgrade)
  // it broadcasts "tier-changed" on a BroadcastChannel; other tabs refresh.
  // BroadcastChannel is supported in all modern browsers and degrades to no-op
  // when undefined (older browsers still get the focus refresh above).
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel("subscription-updated");
    function onMessage(e: MessageEvent) {
      if (e.data?.type === "tier-changed") router.refresh();
    }
    channel.addEventListener("message", onMessage);
    return () => {
      channel.removeEventListener("message", onMessage);
      channel.close();
    };
  }, [router]);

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
      <ModernUpgradeModal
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
