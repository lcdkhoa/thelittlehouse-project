import assert from "node:assert/strict";
import {
  buildSnapshot,
  hasFeature,
  resolveRequiredPlan,
  resolveValue,
  type Catalog,
} from "../src/lib/entitlements-core";

// math = boolean (premium+), retries = number (free 5 / premium 10 / ultra none→default),
// quality = enum (free 720p / ultra 1080p). Defaults are provided through the catalog meta.
const catalog: Catalog = {
  plans: [
    { key: "free", name: "Free", rank: 0 },
    { key: "premium", name: "Premium", rank: 1 },
    { key: "ultra", name: "Ultra", rank: 2 },
  ],
  features: [
    { key: "math", name: "Math", valueType: "boolean", options: [], default: false },
    { key: "retries", name: "Retries", valueType: "number", options: [], default: 5 },
    {
      key: "quality",
      name: "Quality",
      valueType: "enum",
      options: ["720p", "1080p"],
      default: "720p",
    },
  ],
  cells: {
    free: { retries: { enabled: true, value: "5" }, quality: { enabled: true, value: "720p" } },
    premium: { math: { enabled: true, value: null }, retries: { enabled: true, value: "10" } },
    ultra: { math: { enabled: true, value: null }, quality: { enabled: true, value: "1080p" } },
  },
};

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

check("boolean: free lacks math, premium has it", () => {
  assert.equal(hasFeature(catalog, "math", { planKey: "free", isAdmin: false }), false);
  assert.equal(hasFeature(catalog, "math", { planKey: "premium", isAdmin: false }), true);
});
check("number: free=5, premium=10", () => {
  assert.equal(resolveValue(catalog, "retries", { planKey: "free", isAdmin: false }), 5);
  assert.equal(resolveValue(catalog, "retries", { planKey: "premium", isAdmin: false }), 10);
});
check("number: ultra has no cell → falls back to default 5", () => {
  assert.equal(resolveValue(catalog, "retries", { planKey: "ultra", isAdmin: false }), 5);
});
check("enum: free=720p, ultra=1080p, premium(no cell)=default 720p", () => {
  assert.equal(resolveValue(catalog, "quality", { planKey: "free", isAdmin: false }), "720p");
  assert.equal(resolveValue(catalog, "quality", { planKey: "ultra", isAdmin: false }), "1080p");
  assert.equal(resolveValue(catalog, "quality", { planKey: "premium", isAdmin: false }), "720p");
});
check("unknown tier falls back to free baseline", () => {
  assert.equal(resolveValue(catalog, "retries", { planKey: "ghost", isAdmin: false }), 5);
});
check("admin: boolean union true, number max, enum top-rank", () => {
  assert.equal(resolveValue(catalog, "math", { planKey: "free", isAdmin: true }), true);
  assert.equal(resolveValue(catalog, "retries", { planKey: "free", isAdmin: true }), 10);
  assert.equal(resolveValue(catalog, "quality", { planKey: "free", isAdmin: true }), "1080p");
});
check("invalid enum value in a cell → default", () => {
  const bad: Catalog = { ...catalog, cells: { free: { quality: { enabled: true, value: "4k" } } } };
  assert.equal(resolveValue(bad, "quality", { planKey: "free", isAdmin: false }), "720p");
});
check("requiredPlan for math is cheapest plan that enables it (premium)", () => {
  assert.deepEqual(resolveRequiredPlan(catalog, "math"), { key: "premium", name: "Premium" });
});
check("snapshot carries resolved values + boolean catalog entry", () => {
  const snap = buildSnapshot(catalog, { planKey: "premium", isAdmin: false });
  assert.equal(snap.values.math, true);
  assert.equal(snap.values.retries, 10);
  const mathEntry = snap.catalog.find((e) => e.key === "math");
  assert.equal(mathEntry?.requiredPlanKey, "premium");
});

console.log(`\n${passed} entitlement checks passed.`);
