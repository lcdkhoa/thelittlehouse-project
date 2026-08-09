import { describe, expect, it } from "vitest";
import { SEED_FEATURES, SEED_MATRIX } from "../prisma/seed-content/plans";

/**
 * `backfill-subject-icon-pack-feature.ts` runs its side effect at top level (it
 * opens a real DB connection), so it cannot be imported and tested directly —
 * same shape as backfill-external-embed-feature.test.ts / backfill-storage-feature.ts.
 *
 * What actually breaks is the DATA the script reads: drop `subject_icon_pack`
 * from SEED_FEATURES or SEED_MATRIX and the script still "succeeds" while
 * enabling nothing — a silent no-op. These lock those invariants.
 */
const KEY = "subject_icon_pack";

describe("seed data that backfill-subject-icon-pack-feature.ts depends on", () => {
  it("SEED_FEATURES has a subject_icon_pack entry with every field the script reads", () => {
    const def = SEED_FEATURES.find((f) => f.key === KEY);
    expect(def).toBeDefined();
    expect(def?.valueType).toBe("boolean");
    expect(def?.name).toBeTruthy();
    expect(def?.category).toBeTruthy();
    expect(typeof def?.order).toBe("number");
  });

  it("its order collides with no other feature (both /pricing and /admin/plans sort by order)", () => {
    const def = SEED_FEATURES.find((f) => f.key === KEY);
    const sameOrder = SEED_FEATURES.filter((f) => f.order === def?.order);
    expect(sameOrder.map((f) => f.key)).toEqual([KEY]);
  });

  it("no two seeded features share an order at all — a tie renders in random order", () => {
    const byOrder = new Map<number, string[]>();
    for (const f of SEED_FEATURES) {
      byOrder.set(f.order, [...(byOrder.get(f.order) ?? []), f.key]);
    }
    const collisions = [...byOrder.entries()].filter(([, keys]) => keys.length > 1);
    expect(collisions).toEqual([]);
  });

  it("premium and ultra are both ON", () => {
    expect(SEED_MATRIX.premium?.[KEY]?.enabled).toBe(true);
    expect(SEED_MATRIX.ultra?.[KEY]?.enabled).toBe(true);
  });

  it("free has NO cell — the script skips it instead of writing a redundant disabled row", () => {
    expect(SEED_MATRIX.free?.[KEY]).toBeUndefined();
  });

  it("is a boolean feature, so it carries no per-plan value", () => {
    expect(SEED_MATRIX.premium?.[KEY]?.value ?? null).toBeNull();
    expect(SEED_MATRIX.ultra?.[KEY]?.value ?? null).toBeNull();
  });
});
