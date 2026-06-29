import "server-only";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthContext, type AuthUser } from "@/lib/auth";
import {
  buildSnapshot,
  FeatureError,
  resolveFeatureKeys,
  resolveRequiredPlan,
  type Catalog,
  type EntitlementSnapshot,
} from "@/lib/entitlements-core";

/**
 * Server entitlement layer. Loads the plan/feature/matrix catalog from the DB
 * (TTL-cached per serverless instance), then resolves a user's unlocked feature
 * keys via the pure core. `requireFeature` is the API chokepoint parallel to
 * requirePermission. See docs/superpowers/specs/2026-06-29-subscription-feature-gating-design.md.
 */

const TTL_MS = 60_000;
let cache: { value: CatalogBundle; expiresAt: number } | null = null;

interface CatalogBundle {
  catalog: Catalog;
  features: { key: string; name: string }[];
}

/** Load active plans + globally-enabled features + enabled matrix cells. */
export async function getCatalog(): Promise<CatalogBundle> {
  const now = Date.now();
  if (cache && cache.expiresAt > now) return cache.value;

  const [plans, features] = await Promise.all([
    prisma.plan.findMany({
      where: { isActive: true },
      orderBy: { rank: "asc" },
      select: {
        key: true,
        name: true,
        rank: true,
        features: {
          where: { enabled: true, feature: { enabled: true } },
          select: { feature: { select: { key: true } } },
        },
      },
    }),
    prisma.feature.findMany({
      where: { enabled: true },
      orderBy: { order: "asc" },
      select: { key: true, name: true },
    }),
  ]);

  const matrix: Record<string, string[]> = {};
  for (const p of plans) {
    matrix[p.key] = p.features.map((pf) => pf.feature.key);
  }

  const value: CatalogBundle = {
    catalog: { plans: plans.map((p) => ({ key: p.key, name: p.name, rank: p.rank })), matrix },
    features,
  };
  cache = { value, expiresAt: now + TTL_MS };
  return value;
}

/** Drop the cache after an admin edits plans/features/matrix. */
export function invalidateEntitlements(): void {
  cache = null;
}

/** Build the serializable snapshot the client provider consumes. */
export async function getEntitlementSnapshot(user: AuthUser | null): Promise<EntitlementSnapshot> {
  const { catalog, features } = await getCatalog();
  return buildSnapshot(catalog, features, {
    planKey: user?.tier ?? "free",
    isAdmin: user?.role === "admin",
  });
}

/** API chokepoint. Throws FeatureError(403) when the user's plan lacks the feature. */
export async function requireFeature(req: NextRequest, featureKey: string): Promise<void> {
  const { user } = await getAuthContext(req);
  const { catalog } = await getCatalog();
  const keys = resolveFeatureKeys(catalog, {
    planKey: user?.tier ?? "free",
    isAdmin: user?.role === "admin",
  });
  if (!keys.includes(featureKey)) {
    throw new FeatureError(featureKey, resolveRequiredPlan(catalog, featureKey));
  }
}
