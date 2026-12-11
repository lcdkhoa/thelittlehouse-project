/**
 * Pure entitlement logic — no DB, no request, no "server-only". Resolves a
 * user's value (boolean | number | enum) for any feature from an in-memory
 * catalog. DB/cache/request wrappers live in entitlements.ts; tested by
 * scripts/test-entitlements.ts.
 */

const FREE = "free";

export interface PlanInfo {
  key: string;
  name: string;
  rank: number;
}

export interface FeatureMeta {
  key: string;
  name: string;
  valueType: "boolean" | "number" | "enum";
  /** enum allowed values; empty for boolean/number. */
  options: string[];
  /** fail-closed baseline (from the code registry). */
  default: boolean | number | string;
}

export interface Cell {
  enabled: boolean;
  /** number/enum only; null for boolean cells. */
  value: string | null;
}

export interface Catalog {
  plans: PlanInfo[];
  features: FeatureMeta[];
  /** planKey → featureKey → cell. */
  cells: Record<string, Record<string, Cell | undefined>>;
}

export interface User {
  planKey: string;
  isAdmin: boolean;
}

/** Thrown by requireFeature/requireWithin when a user's plan lacks/exceeds a feature. */
export class FeatureError extends Error {
  readonly status = 403 as const;
  readonly limit?: number;
  readonly current?: number;
  /**
   * Chỉ có nghĩa với `storage_max_mb`: bao nhiêu MB trong số đang chặn họ nằm
   * trong thùng rác của chính họ. > 0 ⇒ câu trả lời đúng là "dọn thùng rác",
   * không phải "trả thêm tiền" (spec 2026-08-08 §5.2).
   */
  readonly trashedMb?: number;
  constructor(
    public readonly feature: string,
    public readonly requiredPlan: { key: string; name: string } | null,
    details?: { message?: string; limit?: number; current?: number; trashedMb?: number },
  ) {
    super(details?.message ?? "This feature requires a higher plan");
    this.name = "FeatureError";
    this.limit = details?.limit;
    this.current = details?.current;
    this.trashedMb = details?.trashedMb;
  }
}

function metaFor(catalog: Catalog, key: string): FeatureMeta | undefined {
  return catalog.features.find((f) => f.key === key);
}

function cellFor(catalog: Catalog, planKey: string, featureKey: string): Cell | undefined {
  const key = catalog.cells[planKey] ? planKey : FREE;
  return catalog.cells[key]?.[featureKey];
}

/** Resolve a single plan's value for a feature (no admin handling). */
function planValue(
  catalog: Catalog,
  meta: FeatureMeta,
  planKey: string,
): boolean | number | string {
  const cell = cellFor(catalog, planKey, meta.key);
  if (meta.valueType === "boolean") return cell?.enabled === true;
  if (cell?.enabled && cell.value != null) {
    if (meta.valueType === "number") {
      const n = Number.parseInt(cell.value, 10);
      return Number.isFinite(n) ? n : (meta.default as number);
    }
    return meta.options.includes(cell.value) ? cell.value : (meta.default as string);
  }
  return meta.default;
}

/** Admins get the most-generous entitlement. */
function adminValue(catalog: Catalog, meta: FeatureMeta): boolean | number | string {
  if (meta.valueType === "boolean") {
    return catalog.plans.some((p) => cellFor(catalog, p.key, meta.key)?.enabled === true);
  }
  if (meta.valueType === "number") {
    const vals = catalog.plans.map((p) => planValue(catalog, meta, p.key) as number);
    return Math.max(meta.default as number, ...vals);
  }
  const top = [...catalog.plans].sort((a, b) => b.rank - a.rank)[0];
  return top ? planValue(catalog, meta, top.key) : meta.default;
}

/** The value a user gets for a feature. Unknown feature → false (fail-closed). */
export function resolveValue(
  catalog: Catalog,
  featureKey: string,
  user: User,
): boolean | number | string {
  const meta = metaFor(catalog, featureKey);
  if (!meta) return false;
  return user.isAdmin ? adminValue(catalog, meta) : planValue(catalog, meta, user.planKey);
}

/** Convenience boolean gate. */
export function hasFeature(catalog: Catalog, featureKey: string, user: User): boolean {
  return resolveValue(catalog, featureKey, user) === true;
}

/** Cheapest (lowest-rank) plan whose cell enables the feature, or null. */
export function resolveRequiredPlan(
  catalog: Catalog,
  featureKey: string,
): { key: string; name: string } | null {
  const winner = catalog.plans
    .filter((p) => cellFor(catalog, p.key, featureKey)?.enabled === true)
    .sort((a, b) => a.rank - b.rank)[0];
  return winner ? { key: winner.key, name: winner.name } : null;
}

export interface FeatureCatalogEntry {
  key: string;
  name: string;
  valueType: "boolean" | "number" | "enum";
  requiredPlanKey: string | null;
  requiredPlanName: string | null;
}

export interface EntitlementSnapshot {
  planKey: string;
  isAdmin: boolean;
  /** featureKey → the value resolved for THIS user. */
  values: Record<string, boolean | number | string>;
  catalog: FeatureCatalogEntry[];
}

/** Serializable snapshot for the client provider. */
export function buildSnapshot(catalog: Catalog, user: User): EntitlementSnapshot {
  const values: Record<string, boolean | number | string> = {};
  for (const f of catalog.features) values[f.key] = resolveValue(catalog, f.key, user);
  return {
    planKey: user.planKey,
    isAdmin: user.isAdmin,
    values,
    catalog: catalog.features.map((f) => {
      const req = resolveRequiredPlan(catalog, f.key);
      return {
        key: f.key,
        name: f.name,
        valueType: f.valueType,
        requiredPlanKey: req?.key ?? null,
        requiredPlanName: req?.name ?? null,
      };
    }),
  };
}

/**
 * Snapshot for an owner-scoped authoring surface: resolves on the course
 * owner's tier for owner and co-teacher (D-219), and grants the admin bypass
 * when the signed-in viewer is an admin (D-487).
 */
export function buildOwnerSnapshot(
  catalog: Catalog,
  ownerTier: string | null | undefined,
  viewerRole: string | null | undefined,
): EntitlementSnapshot {
  return buildSnapshot(catalog, {
    planKey: ownerTier ?? FREE,
    isAdmin: viewerRole === "admin",
  });
}
