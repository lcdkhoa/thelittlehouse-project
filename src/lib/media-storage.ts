import "server-only";
import { getTenantDb } from "@/lib/tenant/db";
import { getLimitForTier } from "@/lib/entitlements";
import { FeatureError } from "@/lib/entitlements-core";

/** Total bytes an owner's media already occupies (excludes FAILED rows). */
export async function usedBytesForOwner(ownerId: string): Promise<number> {
  const agg = await getTenantDb().mediaAsset.aggregate({
    where: { ownerId, status: { not: "FAILED" } },
    _sum: { sizeBytes: true },
  });
  return agg._sum.sizeBytes ?? 0;
}

/**
 * Throw FeatureError (→ FEATURE_LOCKED upsell via handleApiError) when adding
 * `addBytes` would push the owner over their storage_max_mb cap. A byte-sum vs
 * cap, not the count-based requireWithin. `requiredPlan` is left null — the
 * upsell keys off `code`/`feature`, and storage isn't a single "unlock at plan X".
 */
export async function assertStorageWithin(opts: {
  ownerId: string;
  ownerTier: string | null;
  addBytes: number;
}): Promise<void> {
  const capMb = await getLimitForTier(opts.ownerTier, "storage_max_mb");
  const capBytes = capMb * 1024 * 1024;
  const used = await usedBytesForOwner(opts.ownerId);
  if (used + opts.addBytes > capBytes) {
    throw new FeatureError("storage_max_mb", null, {
      message: "Storage limit reached",
      limit: capMb,
      current: Math.round(used / (1024 * 1024)),
    });
  }
}
