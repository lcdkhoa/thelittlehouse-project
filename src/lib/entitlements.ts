import "server-only";
import type { NextRequest } from "next/server";
import { getTenantDb } from "@/lib/tenant/db";
import { getAuthContext, type AuthUser } from "@/lib/auth";
import { FEATURE_REGISTRY, type FeatureDef } from "@/configs/features";
import { effectiveTier } from "./subscription-core";
import {
  buildSnapshot,
  FeatureError,
  hasFeature,
  resolveRequiredPlan,
  resolveValue,
  type Catalog,
  type EntitlementSnapshot,
  type FeatureMeta,
  type User,
} from "@/lib/entitlements-core";

/**
 * Server entitlement layer. Loads the typed plan/feature/value catalog from the
 * DB (TTL-cached per serverless instance), then resolves a user's value for any
 * feature via the pure core. requireFeature / getLimit / getFeatureValue /
 * requireWithin are the API chokepoints. See
 * docs/superpowers/specs/2026-06-30-centralized-feature-management-design.md.
 */

const TTL_MS = 60_000;
let cache: { value: Catalog; expiresAt: number } | null = null;

/** Load active plans + globally-enabled features + their per-plan cells. */
export async function getCatalog(): Promise<{ catalog: Catalog }> {
  const now = Date.now();
  if (cache && cache.expiresAt > now) return { catalog: cache.value };

  const [plans, features] = await Promise.all([
    getTenantDb().plan.findMany({
      where: { isActive: true },
      orderBy: { rank: "asc" },
      select: {
        key: true,
        name: true,
        rank: true,
        features: {
          where: { feature: { enabled: true } },
          select: { enabled: true, value: true, feature: { select: { key: true } } },
        },
      },
    }),
    getTenantDb().feature.findMany({
      where: { enabled: true },
      orderBy: { order: "asc" },
      select: { key: true, name: true, valueType: true, enumOptions: true },
    }),
  ]);

  // The code registry (FEATURE_REGISTRY) is the single source of truth for WHICH
  // features exist and their type/default. The DB only supplies admin-editable
  // display metadata (name/enumOptions) and the per-plan value matrix. Building
  // the feature list from the registry — not the DB rows — means a feature that
  // is deleted/disabled/renamed in the DB still resolves to its registry default
  // (the free baseline) instead of vanishing and failing a numeric gate to 0.
  const dbByKey = new Map(features.map((f) => [f.key, f]));
  const featureMetas: FeatureMeta[] = (Object.values(FEATURE_REGISTRY) as FeatureDef[]).map(
    (def) => {
      const db = dbByKey.get(def.key);
      return {
        key: def.key,
        name: db?.name ?? def.key,
        valueType: def.type,
        options: [...(def.options ?? db?.enumOptions ?? [])],
        default: def.default,
      };
    },
  );

  const cells: Catalog["cells"] = {};
  for (const p of plans) {
    cells[p.key] = {};
    for (const pf of p.features) {
      cells[p.key][pf.feature.key] = { enabled: pf.enabled, value: pf.value ?? null };
    }
  }

  const catalog: Catalog = {
    plans: plans.map((p) => ({ key: p.key, name: p.name, rank: p.rank })),
    features: featureMetas,
    cells,
  };
  cache = { value: catalog, expiresAt: now + TTL_MS };
  return { catalog };
}

/** Drop the cache after an admin edits plans/features/matrix. */
export function invalidateEntitlements(): void {
  cache = null;
}

function userFrom(user: AuthUser | null): User {
  const tier = user ? effectiveTier(user.tier, user.tierExpiresAt, new Date()) : "free";
  return { planKey: tier, isAdmin: user?.role === "admin" };
}

/** Build the serializable snapshot the client provider consumes. */
export async function getEntitlementSnapshot(user: AuthUser | null): Promise<EntitlementSnapshot> {
  const { catalog } = await getCatalog();
  return buildSnapshot(catalog, userFrom(user));
}

/** Boolean gate. Throws FeatureError(403) when the user's plan lacks the feature. */
export async function requireFeature(req: NextRequest, featureKey: string): Promise<void> {
  const { user } = await getAuthContext(req);
  const { catalog } = await getCatalog();
  if (!hasFeature(catalog, featureKey, userFrom(user))) {
    throw new FeatureError(featureKey, resolveRequiredPlan(catalog, featureKey));
  }
}

/** Numeric value for the requesting user's plan (0 if not a number feature). */
export async function getLimit(req: NextRequest, featureKey: string): Promise<number> {
  const { user } = await getAuthContext(req);
  const { catalog } = await getCatalog();
  const v = resolveValue(catalog, featureKey, userFrom(user));
  return typeof v === "number" ? v : 0;
}

/** Numeric value resolved from a tier string directly (for Better Auth hooks w/o a request). */
export async function getLimitForTier(
  tier: string | null | undefined,
  featureKey: string,
): Promise<number> {
  const { catalog } = await getCatalog();
  const v = resolveValue(catalog, featureKey, { planKey: tier ?? "free", isAdmin: false });
  return typeof v === "number" ? v : 0;
}

/** Boolean value resolved from a tier string directly (no request; e.g. owner-tier gates). */
export async function hasFeatureForTier(
  tier: string | null | undefined,
  featureKey: string,
): Promise<boolean> {
  const { catalog } = await getCatalog();
  return hasFeature(catalog, featureKey, { planKey: tier ?? "free", isAdmin: false });
}

/**
 * Boolean gate resolved on a specific tier (e.g. the course OWNER's), not the
 * requester's. Throws FeatureError(403) when that tier lacks the feature. Used
 * by owner-tier gates (announcement_email, live_sessions) so a premium/free
 * co-teacher inherits the owner's plan rather than being blocked by their own.
 */
export async function requireFeatureForTier(
  tier: string | null | undefined,
  featureKey: string,
): Promise<void> {
  const { catalog } = await getCatalog();
  if (!hasFeature(catalog, featureKey, { planKey: tier ?? "free", isAdmin: false })) {
    throw new FeatureError(featureKey, resolveRequiredPlan(catalog, featureKey));
  }
}

/** Quota gate resolved on a specific tier (owner-tier); throws FEATURE_LOCKED at the cap. */
export async function requireWithinForTier(
  tier: string | null | undefined,
  featureKey: string,
  current: number,
): Promise<void> {
  const { catalog } = await getCatalog();
  const v = resolveValue(catalog, featureKey, { planKey: tier ?? "free", isAdmin: false });
  const limit = typeof v === "number" ? v : 0;
  if (current >= limit) {
    throw new FeatureError(featureKey, resolveRequiredPlan(catalog, featureKey), {
      message: "You have reached your plan limit",
      limit,
      current,
    });
  }
}

/** Enum/string value for the requesting user's plan. */
export async function getFeatureValue(req: NextRequest, featureKey: string): Promise<string> {
  const { user } = await getAuthContext(req);
  const { catalog } = await getCatalog();
  const v = resolveValue(catalog, featureKey, userFrom(user));
  return typeof v === "string" ? v : String(v);
}

/** Enum/string value resolved from a tier string directly (owner-tier gates). */
export async function getFeatureValueForTier(
  tier: string | null | undefined,
  featureKey: string,
): Promise<string> {
  const { catalog } = await getCatalog();
  const v = resolveValue(catalog, featureKey, { planKey: tier ?? "free", isAdmin: false });
  return typeof v === "string" ? v : String(v);
}

/** Quota gate: throws FEATURE_LOCKED when `current` would meet/exceed the user's limit. */
export async function requireWithin(
  req: NextRequest,
  featureKey: string,
  current: number,
): Promise<void> {
  const { user } = await getAuthContext(req);
  const { catalog } = await getCatalog();
  const v = resolveValue(catalog, featureKey, userFrom(user));
  const limit = typeof v === "number" ? v : 0;
  if (current >= limit) {
    throw new FeatureError(featureKey, resolveRequiredPlan(catalog, featureKey), {
      message: "You have reached your plan limit",
      limit,
      current,
    });
  }
}
