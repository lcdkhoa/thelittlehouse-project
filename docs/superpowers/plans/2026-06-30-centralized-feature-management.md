# Centralized Feature Management — Implementation Plan (Phase 1)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the boolean-only entitlement system into a single typed feature catalog (boolean / number / enum) with per-plan values stored in the DB and admin-editable, and migrate the hardcoded device-limit into it as proof.

**Architecture:** A code **registry** (`src/configs/features.ts`) is the compile-time source of truth (key + type + default + metadata). The DB extends the existing `Feature`/`PlanFeature` tables (Approach A — typed-value matrix). A pure core (`entitlements-core.ts`) resolves a user's value for any feature; server accessors (`requireFeature` / `getLimit` / `getFeatureValue` / `requireWithin`) and client hooks (`useFeature` / `useLimit` / `useFeatureValue`) are the only access points. No code reads `user.tier` directly or gates on a raw string.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9, Prisma 7 (Postgres/Supabase, schema `littlehouse`), Better Auth, zod, tsx test script.

**Spec:** `docs/superpowers/specs/2026-06-30-centralized-feature-management-design.md`

## Global Constraints

- **i18n hard rule:** every user-facing string uses i18n with BOTH `vi` and `en` entries (`src/i18n/messages/{vi,en}.ts`). Never hardcode display text.
- **No hardcoded colors/sizes:** pull from `theme.palette.*` / `theme.typography.*` / `tokens` (`@/styles/color`).
- **Server-only modules** import `"server-only"` at the top (`entitlements.ts`); never import them into client components. `entitlements-core.ts` stays pure (no `"server-only"`, no DB, no request).
- **API routes** that hit the DB set `export const runtime = "nodejs"` and `export const dynamic = "force-dynamic"`, wrap handler bodies in try/catch → `handleApiError(err, context)`, and route writes through `requireAdmin`.
- **No test runner exists.** Pure logic is tested via `scripts/test-entitlements.ts` (run with `npx tsx`). Everything else is verified with `npm run lint` and `npm run build` (delete `.next` and rebuild if stale routes error).
- **Fail-closed:** any resolution failure (missing row, bad parse, unknown tier, globally-disabled feature) returns the registry default = the free baseline.
- **Migrations:** additive only here (new nullable/defaulted columns). Apply with `npm run db:migrate`, then `npm run db:generate`.

---

### Task 1: Code registry (`src/configs/features.ts`)

**Files:**

- Modify: `src/configs/features.ts` (full rewrite)

**Interfaces:**

- Produces: `FEATURE_REGISTRY`, `FEATURES` (string-key map, back-compat), `FeatureKey` type, `FeatureValueType` type, `FeatureDef` interface, `featureDef(key): FeatureDef | undefined`, `registryDefault(key): boolean|number|string`, `PLAN_KEYS`, `PlanKey`. Consumed by `entitlements.ts` (server), `entitlements-core.ts` (pure), and all gating call sites.

- [ ] **Step 1: Rewrite the file**

```ts
/**
 * Single source of truth for every gated capability. Each feature is declared
 * exactly once with its value type, fail-closed default, and light metadata.
 * WHICH plan unlocks/sets each one lives in the DB (admin-editable); the type
 * and default live here for compile-time safety. Keep keys in sync with the
 * seed and the DB Feature rows.
 */

export type FeatureValueType = "boolean" | "number" | "enum";

export interface FeatureDef {
  /** Stable key — mirrored as a Feature.key row in the DB. */
  key: string;
  type: FeatureValueType;
  /** Fail-closed value: anonymous users, unknown tier, or missing DB row.
   *  MUST equal the free/baseline value. boolean→false, number→free limit, enum→base option. */
  default: boolean | number | string;
  /** enum only — allowed values (a DB value must be one of these). */
  options?: readonly string[];
  /** number only — display unit on /pricing (e.g. "lần", "thiết bị", "MB"). */
  unit?: string;
  category?: string;
}

export const FEATURE_REGISTRY = {
  rich_editor_math: {
    key: "rich_editor_math",
    type: "boolean",
    default: false,
    category: "authoring",
  },
  device_limit: {
    key: "device_limit",
    type: "number",
    default: 2,
    unit: "device",
    category: "account",
  },
} as const satisfies Record<string, FeatureDef>;

export type FeatureKey = keyof typeof FEATURE_REGISTRY;

/** Back-compat string-key map: FEATURES.RICH_EDITOR_MATH === "rich_editor_math". */
export const FEATURES = Object.fromEntries(
  Object.values(FEATURE_REGISTRY).map((f) => [f.key.toUpperCase(), f.key]),
) as { [K in FeatureKey as Uppercase<string & K>]: K };

export function featureDef(key: string): FeatureDef | undefined {
  return (FEATURE_REGISTRY as Record<string, FeatureDef>)[key];
}

/** Fail-closed default for a key. Falls back by type when the key is unknown. */
export function registryDefault(key: string): boolean | number | string {
  return featureDef(key)?.default ?? false;
}

/** Canonical plan keys (hierarchical). */
export const PLAN_KEYS = ["free", "premium", "ultra"] as const;
export type PlanKey = (typeof PLAN_KEYS)[number];
```

- [ ] **Step 2: Verify it compiles and existing references still resolve**

Run: `npx tsc --noEmit -p tsconfig.json 2>&1 | grep -E "features.ts|MathButton|FeatureGate" || echo "no errors in feature refs"`
Expected: `no errors in feature refs` (the existing `FEATURES.RICH_EDITOR_MATH` usage in `MathButton.tsx` still resolves).

- [ ] **Step 3: Commit**

```bash
git add src/configs/features.ts
git commit -m "feat(subs): typed feature registry as single source of truth"
```

---

### Task 2: Pure core — typed value resolution (`src/lib/entitlements-core.ts`)

**Files:**

- Modify: `src/lib/entitlements-core.ts` (full rewrite)
- Test: `scripts/test-entitlements.ts` (rewrite for the new API)

**Interfaces:**

- Consumes: `registryDefault`, `featureDef` from `@/configs/features` (Task 1).
- Produces:
  - Types `PlanInfo`, `FeatureMeta`, `Cell`, `Catalog`, `EntitlementSnapshot`, `FeatureCatalogEntry`, class `FeatureError`.
  - `resolveValue(catalog, featureKey, user): boolean | number | string`
  - `hasFeature(catalog, featureKey, user): boolean`
  - `resolveRequiredPlan(catalog, featureKey): { key, name } | null`
  - `buildSnapshot(catalog, user): EntitlementSnapshot`
  - `user` everywhere is `{ planKey: string; isAdmin: boolean }`.

- [ ] **Step 1: Write the failing tests first (`scripts/test-entitlements.ts`)**

```ts
import assert from "node:assert/strict";
import {
  buildSnapshot,
  hasFeature,
  resolveRequiredPlan,
  resolveValue,
  type Catalog,
} from "../src/lib/entitlements-core";

// math = boolean (premium+), retries = number (free 5 / premium 10 / ultra none→default),
// quality = enum (free 720p / ultra 1080p). "retries" & "quality" are not in the code
// registry here, so their default falls back by type via registryDefault → false-ish;
// we therefore give them explicit defaults through the catalog meta below.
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
```

- [ ] **Step 2: Run the test, confirm it fails (old core API)**

Run: `npx tsx scripts/test-entitlements.ts`
Expected: FAIL — `resolveValue`/`hasFeature` not exported, or import/type errors against the old core.

- [ ] **Step 3: Rewrite `src/lib/entitlements-core.ts`**

```ts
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
  constructor(
    public readonly feature: string,
    public readonly requiredPlan: { key: string; name: string } | null,
    details?: { message?: string; limit?: number; current?: number },
  ) {
    super(details?.message ?? "This feature requires a higher plan");
    this.name = "FeatureError";
    this.limit = details?.limit;
    this.current = details?.current;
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
```

- [ ] **Step 4: Run the tests, confirm they pass**

Run: `npx tsx scripts/test-entitlements.ts`
Expected: `9 entitlement checks passed.`

- [ ] **Step 5: Commit**

```bash
git add src/lib/entitlements-core.ts scripts/test-entitlements.ts
git commit -m "feat(subs): typed value resolution in pure entitlement core"
```

---

### Task 3: Prisma schema + migration

**Files:**

- Modify: `prisma/schema.prisma` (`Feature` ~`:90`, `PlanFeature` ~`:106`)
- Create: `prisma/migrations/<timestamp>_typed_feature_values/migration.sql`

**Interfaces:**

- Produces: DB columns `features.value_type` (default `'boolean'`), `features.enum_options` (text[]), `features.unit` (nullable), `plan_features.value` (nullable). Note: Prisma maps camelCase fields to snake_case only if `@map` is used; this project uses plural `@@map` for tables but **camelCase column names** (see existing `priceAmount`, `createdAt`). So new columns are camelCase in SQL too.

- [ ] **Step 1: Edit `Feature` model — add three fields after `enabled`**

```prisma
  enabled     Boolean       @default(true)   // global soft-disable (locks for ALL plans)
  valueType   String        @default("boolean") // "boolean" | "number" | "enum"
  enumOptions String[]      @default([])      // enum only: admin-editable allowed values
  unit        String?                          // number only: display unit on /pricing
```

- [ ] **Step 2: Edit `PlanFeature` model — add `value` after `enabled`**

```prisma
  enabled   Boolean @default(true)
  value     String?                            // number/enum per-plan value; null for boolean
```

- [ ] **Step 3: Create the migration SQL by hand (additive, safe)**

Create `prisma/migrations/<timestamp>_typed_feature_values/migration.sql` (use a timestamp later than the latest existing migration folder, format `YYYYMMDDHHMMSS_typed_feature_values`):

```sql
-- Typed feature values (boolean/number/enum) on the catalog.
ALTER TABLE "littlehouse"."features"
  ADD COLUMN "valueType" TEXT NOT NULL DEFAULT 'boolean',
  ADD COLUMN "enumOptions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "unit" TEXT;

ALTER TABLE "littlehouse"."plan_features"
  ADD COLUMN "value" TEXT;
```

- [ ] **Step 4: Apply the migration and regenerate the client**

Run: `npm run db:migrate:deploy && npm run db:generate`
Expected: migration applied with no error; Prisma client regenerated. (If `db:migrate:deploy` reports the migration as already-resolved or applies cleanly, proceed.)

- [ ] **Step 5: Verify the client types include the new fields**

Run: `npx tsc --noEmit -p tsconfig.json 2>&1 | grep -E "valueType|enumOptions|plan_features|PlanFeature" || echo "schema types ok"`
Expected: `schema types ok`.

- [ ] **Step 6: Commit**

```bash
git add prisma/schema.prisma prisma/migrations
git commit -m "feat(subs): add typed-value columns to feature/plan_feature"
```

---

### Task 4: Seed the typed catalog (`device_limit` + matrix values)

**Files:**

- Modify: `prisma/seed-content/plans.ts`
- Modify: `prisma/seed.ts` (`seedPlans`, ~`:67-92`)

**Interfaces:**

- Consumes: schema columns from Task 3.
- Produces: seed shapes — `SEED_FEATURES` entries carry `valueType`/`enumOptions`/`unit`; `SEED_MATRIX` is `Record<planKey, Record<featureKey, { enabled: boolean; value?: string }>>`.

- [ ] **Step 1: Rewrite `prisma/seed-content/plans.ts`**

```ts
/** Reference subscription catalog. Admin-editable later via /admin/plans. */

export const SEED_PLANS = [
  {
    key: "free",
    name: "Gói Miễn phí",
    rank: 0,
    priceAmount: null,
    badge: null,
    order: 0,
    isActive: true,
    description: "Bắt đầu học và dạy miễn phí.",
  },
  {
    key: "premium",
    name: "Gói Premium",
    rank: 1,
    priceAmount: 99000,
    badge: "Phổ biến",
    order: 1,
    isActive: true,
    description: "Mở khóa toàn bộ công cụ học tập và giảng dạy.",
  },
  {
    key: "ultra",
    name: "Gói Ultra",
    rank: 2,
    priceAmount: 199000,
    badge: "Tốt nhất",
    order: 2,
    isActive: true,
    description: "Tất cả của Premium, cộng phân tích nâng cao và xuất dữ liệu.",
  },
] as const;

export const SEED_FEATURES = [
  {
    key: "rich_editor_math",
    name: "Soạn nội dung nâng cao (công thức toán / ký hiệu / màu)",
    category: "Giảng dạy",
    icon: "FunctionsOutlined",
    order: 0,
    valueType: "boolean",
    enumOptions: [] as string[],
    unit: null as string | null,
  },
  {
    key: "device_limit",
    name: "Số thiết bị đăng nhập đồng thời",
    category: "Tài khoản",
    icon: "DevicesOutlined",
    order: 1,
    valueType: "number",
    enumOptions: [] as string[],
    unit: "thiết bị",
  },
] as const;

/** Explicit matrix. boolean → { enabled }. number/enum → { enabled, value }. */
export const SEED_MATRIX: Record<string, Record<string, { enabled: boolean; value?: string }>> = {
  free: { device_limit: { enabled: true, value: "2" } },
  premium: { rich_editor_math: { enabled: true }, device_limit: { enabled: true, value: "5" } },
  ultra: { rich_editor_math: { enabled: true }, device_limit: { enabled: true, value: "10" } },
};
```

- [ ] **Step 2: Update `seedPlans()` in `prisma/seed.ts` to write the new fields**

Replace the feature upsert and the matrix loop (currently ~`:72` and ~`:78-90`) with:

```ts
for (const f of SEED_FEATURES) {
  const data = {
    name: f.name,
    category: f.category,
    icon: f.icon,
    order: f.order,
    valueType: f.valueType,
    enumOptions: [...f.enumOptions],
    unit: f.unit ?? null,
  };
  await prisma.feature.upsert({
    where: { key: f.key },
    create: { key: f.key, ...data },
    update: data,
  });
}
const plans = await prisma.plan.findMany({ select: { id: true, key: true } });
const features = await prisma.feature.findMany({ select: { id: true, key: true } });
const planId = new Map(plans.map((p) => [p.key, p.id]));
const featureId = new Map(features.map((f) => [f.key, f.id]));

for (const [pKey, cells] of Object.entries(SEED_MATRIX)) {
  const pid = planId.get(pKey);
  if (!pid) continue;
  for (const [fKey, cell] of Object.entries(cells)) {
    const fid = featureId.get(fKey);
    if (!fid) continue;
    const data = { enabled: cell.enabled, value: cell.value ?? null };
    await prisma.planFeature.upsert({
      where: { planId_featureId: { planId: pid, featureId: fid } },
      create: { planId: pid, featureId: fid, ...data },
      update: data,
    });
  }
}
```

- [ ] **Step 3: Run the seed**

Run: `npm run db:seed`
Expected: `✓ Seeded 3 plans, 2 features` (no error).

- [ ] **Step 4: Commit**

```bash
git add prisma/seed.ts prisma/seed-content/plans.ts
git commit -m "feat(subs): seed device_limit as a numeric tiered feature"
```

---

### Task 5: Server entitlements + error payload (`entitlements.ts`, `api-helpers.ts`, `api-fetch.ts`)

**Files:**

- Modify: `src/lib/entitlements.ts` (full rewrite of catalog build + accessors)
- Modify: `src/lib/api-helpers.ts` (`FeatureError` branch ~`:33-44`)
- Modify: `src/lib/api-fetch.ts` (event detail ~`:17-21`)

**Interfaces:**

- Consumes: `Catalog`, `FeatureMeta`, `resolveValue`, `hasFeature`, `resolveRequiredPlan`, `buildSnapshot`, `FeatureError` (Task 2); `FEATURE_REGISTRY`, `registryDefault` (Task 1).
- Produces:
  - `getCatalog(): Promise<{ catalog: Catalog }>`
  - `invalidateEntitlements(): void`
  - `getEntitlementSnapshot(user): Promise<EntitlementSnapshot>`
  - `requireFeature(req, key): Promise<void>`
  - `getLimit(req, key): Promise<number>`
  - `getLimitForTier(tier, key): Promise<number>` (no-request variant for Better Auth hooks)
  - `getFeatureValue(req, key): Promise<string>`
  - `requireWithin(req, key, current): Promise<void>`

- [ ] **Step 1: Rewrite `src/lib/entitlements.ts`**

```ts
import "server-only";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthContext, type AuthUser } from "@/lib/auth";
import { registryDefault } from "@/configs/features";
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
    prisma.plan.findMany({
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
    prisma.feature.findMany({
      where: { enabled: true },
      orderBy: { order: "asc" },
      select: { key: true, name: true, valueType: true, enumOptions: true },
    }),
  ]);

  const featureMetas: FeatureMeta[] = features.map((f) => ({
    key: f.key,
    name: f.name,
    valueType: (f.valueType as FeatureMeta["valueType"]) ?? "boolean",
    options: f.enumOptions ?? [],
    default: registryDefault(f.key),
  }));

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
  return { planKey: user?.tier ?? "free", isAdmin: user?.role === "admin" };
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

/** Enum/string value for the requesting user's plan. */
export async function getFeatureValue(req: NextRequest, featureKey: string): Promise<string> {
  const { user } = await getAuthContext(req);
  const { catalog } = await getCatalog();
  const v = resolveValue(catalog, featureKey, userFrom(user));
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
```

- [ ] **Step 2: Extend the `FeatureError` branch in `src/lib/api-helpers.ts`**

Replace the existing branch body (`:33-44`) with:

```ts
if (error instanceof FeatureError) {
  return NextResponse.json(
    {
      success: false,
      error: error.message,
      code: "FEATURE_LOCKED",
      feature: error.feature,
      requiredPlan: error.requiredPlan,
      ...(error.limit != null ? { limit: error.limit } : {}),
      ...(error.current != null ? { current: error.current } : {}),
    },
    { status: 403 },
  );
}
```

- [ ] **Step 3: Pass limit/current through the client event in `src/lib/api-fetch.ts`**

Replace the `detail` object (`:18-20`) with:

```ts
          detail: {
            feature: data.feature,
            requiredPlan: data.requiredPlan ?? null,
            limit: data.limit ?? null,
            current: data.current ?? null,
          },
```

- [ ] **Step 4: Re-run the pure tests (unchanged) and the build**

Run: `npx tsx scripts/test-entitlements.ts && npm run build`
Expected: `9 entitlement checks passed.` then a successful build. (If build fails on a stale `.next`, delete it and rebuild.)

- [ ] **Step 5: Commit**

```bash
git add src/lib/entitlements.ts src/lib/api-helpers.ts src/lib/api-fetch.ts
git commit -m "feat(subs): typed server accessors (getLimit/getFeatureValue/requireWithin)"
```

---

### Task 6: Client context hooks (`EntitlementContext.tsx`)

**Files:**

- Modify: `src/contexts/EntitlementContext.tsx`

**Interfaces:**

- Consumes: new `EntitlementSnapshot` shape (`values` + `catalog`) from Task 2.
- Produces (kept/added React hooks): `useFeature(key): { allowed, requiredPlan }` (unchanged signature), `useLimit(key): number`, `useFeatureValue(key): string`, `useEntitlements()` (adds `valueOf(key)`).

- [ ] **Step 1: Update the provider to read `values` and expose typed getters**

Replace the `held`/`has` memo block and the context value/hooks. Key changes:

```tsx
const values = useMemo(() => snapshot.values, [snapshot.values]);
const byKey = useMemo(() => {
  const m = new Map<string, FeatureCatalogEntry>();
  for (const e of snapshot.catalog) m.set(e.key, e);
  return m;
}, [snapshot.catalog]);

const has = useCallback((key: string) => values[key] === true, [values]);
const valueOf = useCallback((key: string) => values[key], [values]);
```

Add `valueOf` to `EntitlementContextValue` and to the `value` memo. The `requiredPlanFor`, `openUpgrade`, the `feature-locked` listener, and the `UpgradeModal` mount stay as-is. Update the `UpgradeTarget` interface to also carry `limit`/`current` (optional) and pass them through in the event handler so the modal can show a limit message.

```tsx
interface UpgradeTarget {
  feature: string;
  requiredPlan: { key: string; name: string } | null;
  limit?: number | null;
  current?: number | null;
}
```

In the `feature-locked` handler set them: `setTarget({ feature: detail.feature, requiredPlan: detail.requiredPlan, limit: detail.limit ?? null, current: detail.current ?? null });`

- [ ] **Step 2: Replace the exported hooks at the bottom of the file**

```tsx
export function useFeature(key: string): {
  allowed: boolean;
  requiredPlan: { key: string; name: string } | null;
} {
  const { has, requiredPlanFor } = useEntitlements();
  return { allowed: has(key), requiredPlan: requiredPlanFor(key) };
}

export function useLimit(key: string): number {
  const { valueOf } = useEntitlements();
  const v = valueOf(key);
  return typeof v === "number" ? v : 0;
}

export function useFeatureValue(key: string): string {
  const { valueOf } = useEntitlements();
  const v = valueOf(key);
  return typeof v === "string" ? v : "";
}
```

- [ ] **Step 3: Verify build (FeatureGate + MathButton still compile against `useFeature`)**

Run: `npm run build`
Expected: successful build.

- [ ] **Step 4: Commit**

```bash
git add src/contexts/EntitlementContext.tsx
git commit -m "feat(subs): client useLimit/useFeatureValue hooks on typed snapshot"
```

---

### Task 7: Validation + admin API (features & plan-features values)

**Files:**

- Modify: `src/lib/validation.ts` (`featureCreateSchema` ~`:355`, `planFeatureSetSchema` ~`:367`)
- Modify: `src/app/api/admin/features/route.ts` (POST — pass new fields)
- Modify: `src/app/api/admin/features/[id]/route.ts` (PATCH — pass new fields)
- Modify: `src/app/api/admin/plan-features/route.ts` (PUT — accept `value`, validate vs valueType)

**Interfaces:**

- Consumes: schema columns (Task 3), `invalidateEntitlements` (Task 5).
- Produces: `featureCreateSchema`/`featureUpdateSchema` accept `valueType`/`enumOptions`/`unit`; `planFeatureSetSchema` accepts optional `value`.

- [ ] **Step 1: Extend the zod schemas in `src/lib/validation.ts`**

Replace `featureCreateSchema` and `planFeatureSetSchema`:

```ts
export const featureCreateSchema = z.object({
  key: z.string().trim().regex(planKeyRe, "key: lowercase letters, digits, underscore"),
  name: z.string().trim().min(1, "name is required"),
  description: z.string().trim().min(1).nullable().optional(),
  icon: z.string().trim().min(1).nullable().optional(),
  category: z.string().trim().min(1).nullable().optional(),
  order: z.number().int().optional(),
  enabled: z.boolean().optional(),
  valueType: z.enum(["boolean", "number", "enum"]).optional(),
  enumOptions: z.array(z.string().trim().min(1)).optional(),
  unit: z.string().trim().min(1).nullable().optional(),
});
export const featureUpdateSchema = featureCreateSchema.partial();

// Set one matrix cell. value is null for boolean; a number-string or enum option otherwise.
export const planFeatureSetSchema = z.object({
  planId: z.string().min(1),
  featureId: z.string().min(1),
  enabled: z.boolean(),
  value: z.string().trim().min(1).nullable().optional(),
});
```

- [ ] **Step 2: Pass the new fields through the features POST/PATCH routes**

In `src/app/api/admin/features/route.ts` (POST) and `.../[id]/route.ts` (PATCH), the handlers already `parse` with the schema and spread into `prisma.feature.create/update`. Confirm the parsed object is passed wholesale (e.g. `data: parsed`). If a field is enumerated explicitly, add `valueType`, `enumOptions`, `unit`. No behavior change beyond persisting the new fields. Keep `invalidateEntitlements()` + audit log.

- [ ] **Step 3: Accept + validate `value` in the plan-features PUT route**

Rewrite the body of `src/app/api/admin/plan-features/route.ts` PUT:

```ts
const admin = await requireAdmin(req);
const { planId, featureId, enabled, value } = planFeatureSetSchema.parse(await req.json());

// Validate value against the feature's valueType.
const feature = await prisma.feature.findUnique({
  where: { id: featureId },
  select: { valueType: true, enumOptions: true },
});
if (!feature) return handleApiError(new Error("feature not found"), "PUT /api/admin/plan-features");

let normalized: string | null = null;
if (feature.valueType === "number") {
  if (value != null && !Number.isFinite(Number.parseInt(value, 10))) {
    return jsonError(400, "value must be an integer");
  }
  normalized = value ?? null;
} else if (feature.valueType === "enum") {
  if (value != null && !feature.enumOptions.includes(value)) {
    return jsonError(400, "value must be one of the feature's options");
  }
  normalized = value ?? null;
} // boolean → normalized stays null

const cell = await prisma.planFeature.upsert({
  where: { planId_featureId: { planId, featureId } },
  create: { planId, featureId, enabled, value: normalized },
  update: { enabled, value: normalized },
});
invalidateEntitlements();
await logAdminAction({
  actor: admin,
  action: "plan_feature.set",
  detail: { planId, featureId, enabled, value: normalized },
});
return jsonOk(cell);
```

Add `jsonError` to the import from `@/lib/api-helpers`.

- [ ] **Step 4: Verify build**

Run: `npm run build`
Expected: successful build.

- [ ] **Step 5: Commit**

```bash
git add src/lib/validation.ts src/app/api/admin/features src/app/api/admin/plan-features
git commit -m "feat(subs): admin API persists typed feature values"
```

---

### Task 8: Admin UI — type-aware feature form & matrix

**Files:**

- Modify: `src/app/admin/plans/FeatureFormDialog.tsx` (`FeatureData` + form fields)
- Modify: `src/app/admin/plans/PlansManager.tsx` (matrix cell rendering + `toggle`/`setValue`)
- Modify: `src/app/admin/plans/page.tsx` (pass `valueType`/`enumOptions`/`unit` + per-cell values)
- Modify: `src/i18n/messages/vi.ts` and `src/i18n/messages/en.ts` (new admin.plans keys)

**Interfaces:**

- Consumes: schema fields (Task 3), plan-features PUT accepting `value` (Task 7).
- Produces: `FeatureData` gains `valueType: "boolean"|"number"|"enum"`, `enumOptions: string[]`, `unit: string | null`. `PlansManager` props gain `cellValues: Record<string,string>` (key `planId:featureId` → value).

- [ ] **Step 1: Extend `FeatureData` + form in `FeatureFormDialog.tsx`**

Add to `FeatureData`: `valueType: "boolean" | "number" | "enum"; enumOptions: string[]; unit: string | null;`. Add to `EMPTY`: `valueType: "boolean", enumOptions: [] as string[], unit: ""`. In `save()`'s payload add:

```ts
        valueType: form.valueType,
        enumOptions: form.valueType === "enum" ? form.enumOptions : [],
        unit: form.valueType === "number" ? form.unit.trim() || null : null,
```

Add form controls after the category field: a `TextField select` for `valueType` (options boolean/number/enum, labels via `t("admin.plans.fType*")`); when `number`, a `unit` `TextField`; when `enum`, an `enumOptions` editor (comma-separated `TextField` that splits/joins on `,` — `value={form.enumOptions.join(", ")}`, `onChange` → `setForm({...form, enumOptions: e.target.value.split(",").map(s=>s.trim()).filter(Boolean)})`). Use the existing `useState`/`setForm` pattern; populate from `initial` in the `useEffect`.

- [ ] **Step 2: Pass typed data + cell values from `page.tsx`**

In `src/app/admin/plans/page.tsx`, build a values map alongside `enabled`:

```ts
const enabled = new Set<string>();
const cellValues: Record<string, string> = {};
for (const p of plans) {
  for (const pf of p.features) {
    if (pf.enabled) enabled.add(`${p.id}:${pf.featureId}`);
    if (pf.value != null) cellValues[`${p.id}:${pf.featureId}`] = pf.value;
  }
}
```

Add to the `features={...}` map: `valueType: f.valueType as "boolean"|"number"|"enum", enumOptions: f.enumOptions, unit: f.unit`. Pass `cellValues={cellValues}` to `PlansManager`.

- [ ] **Step 3: Render type-aware cells in `PlansManager.tsx`**

Add `cellValues` to props and seed a `values` state (`useState<Record<string,string>>(cellValues)`). Add a `setValue(planId, featureId, value)` that PUTs `{ planId, featureId, enabled: value !== "", value: value || null }` (mirror the existing optimistic `toggle`). In the matrix body, switch on `f.valueType`:

```tsx
{
  f.valueType === "boolean" && (
    <Checkbox
      checked={cells.has(cellKey)}
      disabled={saving.has(cellKey)}
      onChange={(e) => toggle(p.id, f.id, e.target.checked)}
    />
  );
}
{
  f.valueType === "number" && (
    <TextField
      type="number"
      size="small"
      sx={{ width: 80 }}
      value={values[cellKey] ?? ""}
      disabled={saving.has(cellKey)}
      placeholder={t("admin.plans.inherit")}
      onChange={(e) => setLocalValue(cellKey, e.target.value)}
      onBlur={(e) => setValue(p.id, f.id, e.target.value)}
    />
  );
}
{
  f.valueType === "enum" && (
    <TextField
      select
      size="small"
      sx={{ minWidth: 100 }}
      value={values[cellKey] ?? ""}
      disabled={saving.has(cellKey)}
      onChange={(e) => setValue(p.id, f.id, e.target.value)}
    >
      <MenuItem value="">{t("admin.plans.inherit")}</MenuItem>
      {f.enumOptions.map((o) => (
        <MenuItem key={o} value={o}>
          {o}
        </MenuItem>
      ))}
    </TextField>
  );
}
```

`setLocalValue` updates the `values` state without a network call (so typing is smooth); `onBlur` persists. Import `TextField`, `MenuItem` from `@mui/material`.

- [ ] **Step 4: Add i18n keys (both `vi` and `en`)**

Add under `admin.plans`: `fType` ("Loại giá trị" / "Value type"), `fTypeBoolean` ("Bật/tắt" / "On/off"), `fTypeNumber` ("Số" / "Number"), `fTypeEnum` ("Lựa chọn" / "Choice"), `fUnit` ("Đơn vị" / "Unit"), `fEnumOptions` ("Các lựa chọn (phân tách bằng dấu phẩy)" / "Options (comma-separated)"), `inherit` ("Mặc định" / "Default").

- [ ] **Step 5: Verify build**

Run: `npm run build`
Expected: successful build.

- [ ] **Step 6: Commit**

```bash
git add src/app/admin/plans src/i18n/messages
git commit -m "feat(subs): type-aware admin feature form + value matrix"
```

---

### Task 9: Pricing page renders typed values

**Files:**

- Modify: `src/app/pricing/PricingTable.tsx` (`FeatureRow` + cell render)
- Modify: `src/app/pricing/page.tsx` (pass `valueType`/`unit` + per-cell values)

**Interfaces:**

- Consumes: schema fields (Task 3).
- Produces: `FeatureRow` gains `valueType`, `unit`; `PricingTable` props gain `cellValues: Record<string,string>`.

- [ ] **Step 1: Pass typed data from `pricing/page.tsx`**

Mirror Task 8 Step 2: build `cellValues` from `pf.value`; add `valueType: f.valueType as "boolean"|"number"|"enum", unit: f.unit` to the `features` map; pass `cellValues={cellValues}`.

- [ ] **Step 2: Render per type in `PricingTable.tsx`**

Extend `FeatureRow` with `valueType: "boolean"|"number"|"enum"; unit: string | null`. Add `cellValues: Record<string,string>` to props (`const vals = cellValues`). Replace the cell body:

```tsx
{
  f.valueType === "boolean" ? (
    cells.has(`${p.id}:${f.id}`) ? (
      <CheckIcon color="success" fontSize="small" />
    ) : (
      <RemoveIcon color="disabled" fontSize="small" />
    )
  ) : (
    <Typography variant="body2">
      {vals[`${p.id}:${f.id}`] ? `${vals[`${p.id}:${f.id}`]}${f.unit ? ` ${f.unit}` : ""}` : "—"}
    </Typography>
  );
}
```

- [ ] **Step 3: Verify build**

Run: `npm run build`
Expected: successful build.

- [ ] **Step 4: Commit**

```bash
git add src/app/pricing
git commit -m "feat(subs): pricing table shows numeric/enum tier values"
```

---

### Task 10: Migrate device-limit into the system + remove ad-hoc tier checks

**Files:**

- Modify: `src/lib/auth-server.ts` (~`:115-147` device-limit hook)
- Delete: `src/lib/device-limit.ts`
- Modify: `src/app/admin/users/[id]/UserActionsPanel.tsx` (~`:187-196` tier dropdown)
- Modify: `src/app/api/admin/users/[id]/route.ts` (pass available plan keys if needed) and `src/lib/validation.ts` (`adminUpdateUserSchema.tier`)

**Interfaces:**

- Consumes: `getLimitForTier` (Task 5); `FEATURES.DEVICE_LIMIT` (Task 1); active `Plan` rows.

- [ ] **Step 1: Replace the device-limit lookup in `auth-server.ts`**

Change the import `import { deviceLimitForTier } from "./device-limit";` to `import { getLimitForTier } from "./entitlements";` and `import { FEATURES } from "@/configs/features";`. In the `session.create.after` hook, replace:

```ts
const limit = deviceLimitForTier(user?.tier);
```

with:

```ts
const limit = await getLimitForTier(user?.tier, FEATURES.DEVICE_LIMIT);
```

(The hook is already `async`.) Update the comment to note the limit now comes from the entitlement catalog.

- [ ] **Step 2: Delete the obsolete module**

Run: `git rm src/lib/device-limit.ts`
Then verify nothing else imports it: `grep -rn "device-limit" src || echo "no references"` → expect `no references`.

- [ ] **Step 3: Make the admin tier dropdown data-driven**

In `UserActionsPanel.tsx`, replace the two hardcoded `<MenuItem value="free">`/`"premium"` with a map over plan keys. The simplest correct source is `PLAN_KEYS` from `@/configs/features` (free/premium/ultra), labelled via `t("admin.tiers.<key>")`:

```tsx
import { PLAN_KEYS } from "@/configs/features";
// ...
{
  PLAN_KEYS.map((k) => (
    <MenuItem key={k} value={k}>
      {t(`admin.tiers.${k}`)}
    </MenuItem>
  ));
}
```

Ensure `admin.tiers.ultra` exists in both `vi` and `en` i18n catalogs (add if missing).

- [ ] **Step 4: Confirm `adminUpdateUserSchema.tier` already allows all three keys**

`src/lib/validation.ts:321` is `z.enum(["free", "premium", "ultra"])` — already correct, no change needed. (No edit; this step is a verification.)

- [ ] **Step 5: Run the entitlement tests + build**

Run: `npx tsx scripts/test-entitlements.ts && npm run build`
Expected: `9 entitlement checks passed.` then a successful build with no remaining `device-limit` import.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat(subs): device limit resolved via entitlement catalog; drop hardcoded module"
```

---

### Task 11: Docs + final verification

**Files:**

- Modify: `CLAUDE.md` (Subscription / entitlements section)
- Modify: `docs/learning-platform-redesign.md` (Decision Log entry)
- Modify: `docs/superpowers/specs/2026-06-29-subscription-feature-gating-design.md` (note quantitative limits now supported → link the new spec)

- [ ] **Step 1: Update `CLAUDE.md`** — in the "Subscription / entitlements" paragraph, document that features are now typed (boolean/number/enum), values live per-plan in the DB, the registry is `src/configs/features.ts`, and the accessors are `requireFeature` / `getLimit` / `getFeatureValue` / `requireWithin` (server) and `useFeature` / `useLimit` / `useFeatureValue` (client).

- [ ] **Step 2: Add a Decision Log entry** in `docs/learning-platform-redesign.md` summarizing: typed feature catalog (Approach A), DB-stored per-plan values, admin most-generous rule, device-limit migrated.

- [ ] **Step 3: Add a note** to the 2026-06-29 spec section that previously said quantitative limits were out of scope → "Now supported; see 2026-06-30-centralized-feature-management-design.md."

- [ ] **Step 4: Full verification gate**

Run: `npm run lint && npm run build && npx tsx scripts/test-entitlements.ts`
Expected: lint clean, build success, `9 entitlement checks passed.`

- [ ] **Step 5: Commit**

```bash
git add CLAUDE.md docs
git commit -m "docs(subs): document typed centralized feature management"
```

---

## Phase 2 (separate plan — pending product confirmation)

Phase 2 wires concrete gates onto real surfaces. It is **not** in this plan because each gate needs a confirmed feature + per-tier values (a product decision). When confirmed, each gate is the same shape: (1) add a registry entry in `features.ts`; (2) add a `Feature` row + per-plan values to the seed/matrix; (3) call the matching accessor at the enforcement site (`requireFeature` / `requireWithin` / `getLimit` / `getFeatureValue`) wrapped in the route's existing try/catch; (4) on the client, gate the UI with `<FeatureGate>` / `useLimit` and call through `apiFetch` so the upgrade modal still appears.

Candidate gates (from the audit — confirm keys, types, values before building):

| key                | type    | suggested free / premium / ultra | enforcement site                                            |
| ------------------ | ------- | -------------------------------- | ----------------------------------------------------------- |
| `quiz_retries`     | number  | 5 / 10 / 999                     | quiz-attempt API (new attempt-count logic)                  |
| `upload_size_mb`   | number  | 2 / 5 / 10                       | avatar / discussion-image / docx-import routes              |
| `max_courses`      | number  | 3 / 20 / 100                     | course-create API (`requireWithin` on current course count) |
| `video_quality`    | enum    | 720p / 1080p / 1080p             | course player                                               |
| `priority_support` | boolean | – / – / ✓                        | display-only on /pricing                                    |

---

## Self-Review notes

- **Spec coverage:** Registry (Task 1 = spec §3), DB model (Task 3 = §4), seed (Task 4 = §6 Phase 1), server accessors + resolution + admin rule (Tasks 2,5 = §4–5), client hooks (Task 6 = §5), admin UI (Tasks 7,8 = §7), pricing (Task 9 = §7), device-limit migration + ad-hoc removal (Task 10 = §6 Phase 1), validation/conventions/i18n (Tasks 7,8,10 = §8), testing (Task 2 = §9), docs (Task 11 = §10). Phase 2 (§6) deferred to its own plan by the locked scope decision.
- **Type consistency:** `resolveValue`/`hasFeature`/`buildSnapshot`/`Catalog`/`FeatureMeta`/`Cell`/`FeatureError` defined in Task 2 are consumed with the same names/signatures in Tasks 5–6. `getLimitForTier` (Task 5) is the exact symbol imported in Task 10. `FEATURES.DEVICE_LIMIT` derives from the `device_limit` registry key (Task 1).
- **Fail-closed** baseline (registry default) is wired through `getCatalog` → `FeatureMeta.default` and exercised by the "unknown tier" + "ultra has no cell" tests.
