/**
 * Guards against drift between the code feature registry and the DB seed.
 *
 * FEATURE_REGISTRY (src/configs/features.ts) is the single source of truth for
 * which gated features exist. The seed (prisma/seed-content/plans.ts) creates
 * the matching DB rows a fresh database gates against. This check fails CI when
 * the two diverge — a registry feature not seeded, a type mismatch, or a matrix
 * cell referencing an unknown plan/feature — and warns on seed orphans (DB
 * features not in the registry, which can never be gated by code).
 *
 * Run: npm run test:features   (pure — no DB / env needed)
 */
import { FEATURE_REGISTRY, PLAN_KEYS } from "../src/configs/features";
import { SEED_FEATURES, SEED_MATRIX } from "../prisma/seed-content/plans";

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

if (failed) {
  console.error(`\n${failed} feature-sync error(s).`);
  process.exit(1);
}
console.log(`✓ feature registry ↔ seed in sync (${registryKeys.size} features).`);
