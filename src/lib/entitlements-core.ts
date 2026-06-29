/**
 * Pure entitlement logic — no DB, no request, no "server-only". Resolves which
 * feature keys a plan unlocks from an in-memory catalog. The DB/cache/request
 * wrappers live in entitlements.ts; these functions are unit-tested by
 * scripts/test-entitlements.ts.
 */

export interface PlanInfo {
  key: string;
  name: string;
  rank: number;
}

export interface Catalog {
  /** Active plans (any order; sorted by rank where needed). */
  plans: PlanInfo[];
  /** planKey → enabled feature keys (already filtered to globally-enabled features). */
  matrix: Record<string, string[]>;
}

const FREE = "free";

/** Thrown by requireFeature when a user's plan lacks a feature. */
export class FeatureError extends Error {
  readonly status = 403 as const;
  constructor(
    public readonly feature: string,
    public readonly requiredPlan: { key: string; name: string } | null,
    message = "This feature requires a higher plan",
  ) {
    super(message);
    this.name = "FeatureError";
  }
}

/** Feature keys a user can use. Admins get every key present in the matrix. */
export function resolveFeatureKeys(
  catalog: Catalog,
  user: { planKey: string; isAdmin: boolean },
): string[] {
  if (user.isAdmin) {
    return [...new Set(Object.values(catalog.matrix).flat())];
  }
  const key = catalog.matrix[user.planKey] ? user.planKey : FREE;
  return [...(catalog.matrix[key] ?? [])];
}

/** Cheapest (lowest-rank) plan whose matrix includes the feature, or null. */
export function resolveRequiredPlan(
  catalog: Catalog,
  featureKey: string,
): { key: string; name: string } | null {
  const candidates = catalog.plans
    .filter((p) => (catalog.matrix[p.key] ?? []).includes(featureKey))
    .sort((a, b) => a.rank - b.rank);
  const winner = candidates[0];
  return winner ? { key: winner.key, name: winner.name } : null;
}

export interface FeatureCatalogEntry {
  key: string;
  name: string;
  requiredPlanKey: string | null;
  requiredPlanName: string | null;
}

export interface EntitlementSnapshot {
  planKey: string;
  isAdmin: boolean;
  featureKeys: string[];
  catalog: FeatureCatalogEntry[];
}

/** Serializable snapshot for the client provider. */
export function buildSnapshot(
  catalog: Catalog,
  features: { key: string; name: string }[],
  user: { planKey: string; isAdmin: boolean },
): EntitlementSnapshot {
  const featureKeys = resolveFeatureKeys(catalog, user);
  return {
    planKey: user.planKey,
    isAdmin: user.isAdmin,
    featureKeys,
    catalog: features.map((f) => {
      const req = resolveRequiredPlan(catalog, f.key);
      return {
        key: f.key,
        name: f.name,
        requiredPlanKey: req?.key ?? null,
        requiredPlanName: req?.name ?? null,
      };
    }),
  };
}
