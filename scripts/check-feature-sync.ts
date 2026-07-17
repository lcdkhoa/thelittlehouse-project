/**
 * Guards against drift between the code feature registry, the DB seed, and i18n.
 *
 * FEATURE_REGISTRY (src/configs/features.ts) is the single source of truth for
 * which gated features exist. The seed (prisma/seed-content/plans.ts) creates
 * the matching DB rows a fresh database gates against. This check fails CI when
 * the two diverge — a registry feature not seeded, a type mismatch, or a matrix
 * cell referencing an unknown plan/feature — and warns on seed orphans (DB
 * features not in the registry, which can never be gated by code).
 *
 * It also checks display labels, which the UI looks up by a DYNAMIC key
 * (t(`features.names.${key}`) in PlansManager/PlanBenefits/PricingTable), so
 * TypeScript cannot see those call sites. vi.ts constrains the catalogs to the
 * registry (`satisfies Record<FeatureKey, string>`), which catches a MISSING
 * key at build time; this catches what a type cannot — a present but empty
 * label, or a vi label left identical to the English one.
 *
 * Run: npm run test:features   (pure — no DB / env needed)
 */
import { FEATURE_REGISTRY, PLAN_KEYS, featureDef } from "../src/configs/features";
import { SEED_FEATURES, SEED_MATRIX } from "../prisma/seed-content/plans";
import { vi } from "../src/i18n/messages/vi";
import { en } from "../src/i18n/messages/en";

const registryKeys = new Set<string>(Object.keys(FEATURE_REGISTRY));
const seedKeys = new Set<string>(SEED_FEATURES.map((f) => f.key));
const planKeys = new Set<string>(PLAN_KEYS);

let failed = 0;
const fail = (msg: string) => {
  console.error(`  ✗ ${msg}`);
  failed++;
};

// 1. Every code-referenced feature must be seeded, so a fresh DB gates correctly.
for (const key of registryKeys) {
  if (!seedKeys.has(key)) fail(`registry feature "${key}" is missing from SEED_FEATURES`);
}

// 2. Seed features not in the registry are orphans — never gated by any code path.
for (const key of seedKeys) {
  if (!registryKeys.has(key)) {
    console.warn(
      `  ⚠ seed feature "${key}" is not in FEATURE_REGISTRY (orphan — never gated by code)`,
    );
  }
}

// 3. valueType must agree between registry and seed for shared keys.
for (const f of SEED_FEATURES) {
  const def = FEATURE_REGISTRY[f.key as keyof typeof FEATURE_REGISTRY];
  if (def && def.type !== f.valueType) {
    fail(`"${f.key}" type mismatch: registry=${def.type} seed=${f.valueType}`);
  }
}

// 4. The matrix must reference known plans and known (seeded) features.
for (const [plan, cells] of Object.entries(SEED_MATRIX)) {
  if (!planKeys.has(plan)) fail(`SEED_MATRIX plan "${plan}" is not a known plan`);
  for (const key of Object.keys(cells)) {
    if (!seedKeys.has(key)) fail(`SEED_MATRIX[${plan}] references unknown feature "${key}"`);
  }
}

// 5. Every feature needs a real, translated display name in both catalogs, and
//    every declared `unit` needs a label. Rendered via a dynamic i18n key, so
//    nothing else checks these at the call site.
const CATALOGS = { vi, en } as const;
const label = (catalog: keyof typeof CATALOGS, group: "names" | "units", key: string): string =>
  (CATALOGS[catalog].features[group] as Record<string, string>)[key] ?? "";

for (const key of registryKeys) {
  for (const catalog of ["vi", "en"] as const) {
    if (!label(catalog, "names", key).trim()) {
      fail(`feature "${key}" has no features.names label in ${catalog}.ts`);
    }
  }
  if (label("vi", "names", key) && label("vi", "names", key) === label("en", "names", key)) {
    console.warn(
      `  ⚠ feature "${key}" has the same features.names label in vi and en (untranslated?)`,
    );
  }
}

for (const key of registryKeys) {
  const unit = featureDef(key)?.unit;
  if (!unit) continue;
  for (const catalog of ["vi", "en"] as const) {
    if (!label(catalog, "units", unit).trim()) {
      fail(
        `feature "${key}" declares unit "${unit}" with no features.units label in ${catalog}.ts`,
      );
    }
  }
}

if (failed) {
  console.error(`\n${failed} feature-sync error(s).`);
  process.exit(1);
}
console.log(`✓ feature registry ↔ seed ↔ i18n in sync (${registryKeys.size} features).`);
