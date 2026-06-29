import assert from "node:assert/strict";
import {
  buildSnapshot,
  resolveFeatureKeys,
  resolveRequiredPlan,
  type Catalog,
} from "../src/lib/entitlements-core";

const catalog: Catalog = {
  plans: [
    { key: "free", name: "Free", rank: 0 },
    { key: "premium", name: "Premium", rank: 1 },
    { key: "ultra", name: "Ultra", rank: 2 },
  ],
  matrix: {
    free: ["a"],
    premium: ["a", "b"],
    ultra: ["a", "b", "c"],
  },
};
const features = [
  { key: "a", name: "A" },
  { key: "b", name: "B" },
  { key: "c", name: "C" },
];

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

check("free plan unlocks only a", () => {
  assert.deepEqual(resolveFeatureKeys(catalog, { planKey: "free", isAdmin: false }).sort(), ["a"]);
});
check("premium plan unlocks a,b", () => {
  assert.deepEqual(resolveFeatureKeys(catalog, { planKey: "premium", isAdmin: false }).sort(), ["a", "b"]);
});
check("admin unlocks everything regardless of plan", () => {
  assert.deepEqual(resolveFeatureKeys(catalog, { planKey: "free", isAdmin: true }).sort(), ["a", "b", "c"]);
});
check("unknown plan key falls back to free", () => {
  assert.deepEqual(resolveFeatureKeys(catalog, { planKey: "ghost", isAdmin: false }).sort(), ["a"]);
});
check("requiredPlan for b is the cheapest plan that has it (premium)", () => {
  assert.deepEqual(resolveRequiredPlan(catalog, "b"), { key: "premium", name: "Premium" });
});
check("requiredPlan for c is ultra", () => {
  assert.deepEqual(resolveRequiredPlan(catalog, "c"), { key: "ultra", name: "Ultra" });
});
check("requiredPlan for an unmapped feature is null", () => {
  assert.equal(resolveRequiredPlan(catalog, "zzz"), null);
});
check("snapshot for premium user marks b as held and c as needing ultra", () => {
  const snap = buildSnapshot(catalog, features, { planKey: "premium", isAdmin: false });
  assert.equal(snap.planKey, "premium");
  assert.deepEqual(snap.featureKeys.sort(), ["a", "b"]);
  const cEntry = snap.catalog.find((e) => e.key === "c");
  assert.equal(cEntry?.requiredPlanKey, "ultra");
});

console.log(`\n${passed} entitlement checks passed.`);
