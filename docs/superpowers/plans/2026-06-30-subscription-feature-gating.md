# Subscription Feature-Gating Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a centralized, admin-editable feature catalog that maps features → subscription plans, gates access on both client and server, and shows an upgrade prompt linking to a public pricing page when a user's plan lacks a feature.

**Architecture:** Three new Prisma models (`Plan`, `Feature`, `PlanFeature` join matrix) in the `littlehouse` schema. A pure logic core (`entitlements-core.ts`) resolves which feature keys a plan unlocks; a server wrapper (`entitlements.ts`) adds a DB-backed, TTL-cached catalog plus a `requireFeature` chokepoint. The client receives a server-resolved entitlement snapshot via a React context; `<FeatureGate>` renders a lock badge and an `UpgradeModal` for blocked features, and an `apiFetch` wrapper auto-opens the same modal on a `FEATURE_LOCKED` 403.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9 + Emotion, Prisma 7 (driver adapter, PostgreSQL/Supabase), Better Auth, zod, tsx (for the entitlements test script). i18n via the project's `vi`/`en` catalogs.

## Global Constraints

- DB schema is **`littlehouse`** (`prisma/schema.prisma:20`). All new models use `@@schema("littlehouse")` and **plural snake_case** `@@map` names (`plans`, `features`, `plan_features`).
- Server-only modules start with `import "server-only";` (e.g. `entitlements.ts`). Pure/shared logic (`entitlements-core.ts`) must NOT be server-only — the tsx test imports it.
- DB-touching route handlers set `export const runtime = "nodejs"` and `export const dynamic = "force-dynamic"`.
- Every route handler body is wrapped in `try/catch` delegating to `handleApiError(err, context)`. Success uses `jsonOk(data)`, errors use `jsonError(status, msg)`.
- All writes validate through a zod schema in `src/lib/validation.ts` before touching the DB.
- Admin write endpoints go through `requireAdmin(req)` and record `logAdminAction(...)`.
- Path alias `@/*` → `src/*`.
- No hardcoded colors/sizes — pull from `theme.palette.*` / `theme.typography.*` or `tokens` from `@/styles/color`. MUI 9: no system props on `Box`/`Grid`/`Stack`/`Typography` — use `sx`.
- User-facing strings go through i18n (`getT()`/`t()` server, `useTranslation()` client). `vi` is the canonical catalog; `en` must mirror its shape (compile-time enforced).
- No test runner exists. Only `scripts/test-entitlements.ts` (run via `tsx`) is automated; all other tasks verify with `npm run lint` + `npm run build` + manual steps.
- Plans are **hierarchical** (`free` rank 0 → `premium` 1 → `ultra` 2) but the `PlanFeature` matrix is **explicit** (each enabled cell is a row) per the spec's Hướng B.
- Admin role bypasses tier (full entitlement). `user.tier` is a string equal to a `Plan.key`; unknown/missing tier falls back to `free` (fail-closed).

---

### Task 1: Prisma models + migration + device-limit

**Files:**
- Modify: `prisma/schema.prisma` (add 3 models after the `User` model block, ~line 65)
- Modify: `src/lib/device-limit.ts:9`
- Create (generated): `prisma/migrations/<timestamp>_subscription_plans/migration.sql`

**Interfaces:**
- Produces: Prisma models `Plan`, `Feature`, `PlanFeature` with the fields below; `DEVICE_LIMITS` gains an `ultra` entry.

- [ ] **Step 1: Add the three models to `prisma/schema.prisma`**

Add after the `User` model (before `Account`, or at the end of the file — placement is cosmetic):

```prisma
// ─── Subscription plans & feature catalog (D-XX) ──────────────────────────────
// Tier is independent of role: role = what your job allows, tier = which features
// are unlocked. Plans are hierarchical (rank), but the PlanFeature matrix is
// explicit. user.tier (String) equals a Plan.key. See docs/superpowers/specs/
// 2026-06-29-subscription-feature-gating-design.md.

model Plan {
  id          String        @id @default(cuid())
  key         String        @unique          // "free" | "premium" | "ultra"
  name        String
  rank        Int                            // 0/1/2 — picks cheapest plan that unlocks a feature
  description String?
  priceAmount Int?                           // VNĐ; null = free
  badge       String?
  order       Int           @default(0)
  isActive    Boolean       @default(true)
  features    PlanFeature[]
  createdAt   DateTime      @default(now())
  updatedAt   DateTime      @updatedAt
  @@map("plans")
  @@schema("littlehouse")
}

model Feature {
  id          String        @id @default(cuid())
  key         String        @unique          // stable, referenced by code (FEATURES const)
  name        String
  description String?
  icon        String?
  category    String?
  order       Int           @default(0)
  enabled     Boolean       @default(true)   // global soft-disable (locks for ALL plans)
  plans       PlanFeature[]
  createdAt   DateTime      @default(now())
  updatedAt   DateTime      @updatedAt
  @@map("features")
  @@schema("littlehouse")
}

model PlanFeature {
  id        String  @id @default(cuid())
  planId    String
  featureId String
  enabled   Boolean @default(true)
  plan      Plan    @relation(fields: [planId], references: [id], onDelete: Cascade)
  feature   Feature @relation(fields: [featureId], references: [id], onDelete: Cascade)
  @@unique([planId, featureId])
  @@index([featureId])
  @@map("plan_features")
  @@schema("littlehouse")
}
```

- [ ] **Step 2: Create + apply the migration (non-destructive — 3 new tables)**

Run: `npm run db:migrate -- --name subscription_plans`
Expected: a new folder `prisma/migrations/<timestamp>_subscription_plans/` with `CREATE TABLE "littlehouse"."plans" ...` etc., and "Your database is now in sync with your schema." (No drop prompt — these are additive.)

- [ ] **Step 3: Regenerate the Prisma client**

Run: `npm run db:generate`
Expected: "Generated Prisma Client". `prisma.plan`, `prisma.feature`, `prisma.planFeature` are now typed.

- [ ] **Step 4: Add the `ultra` device limit**

In `src/lib/device-limit.ts:9`, replace the `DEVICE_LIMITS` line:

```ts
export const DEVICE_LIMITS: Record<string, number> = { free: 2, premium: 5, ultra: 10 };
```

- [ ] **Step 5: Verify build + commit**

Run: `npm run build`
Expected: build succeeds (no type errors).

```bash
git add prisma/schema.prisma prisma/migrations src/lib/device-limit.ts
git commit -m "feat(subs): add Plan/Feature/PlanFeature models + ultra device limit"
```

---

### Task 2: Feature-key constants + seed data + seed wiring

**Files:**
- Create: `src/configs/features.ts`
- Create: `prisma/seed-content/plans.ts`
- Modify: `prisma/seed.ts`

**Interfaces:**
- Produces: `FEATURES` const (string-literal map) + `FeatureKey` type from `src/configs/features.ts`; `SEED_PLANS`, `SEED_FEATURES`, `SEED_MATRIX` from `prisma/seed-content/plans.ts`; `seedPlans()` wired into `prisma/seed.ts`.

- [ ] **Step 1: Create the feature-key constants**

Create `src/configs/features.ts`:

```ts
/**
 * Stable feature keys referenced by code (requireFeature / FeatureGate / useFeature).
 * The keys live here for type-safety; which plan unlocks each one lives in the DB
 * (PlanFeature matrix, admin-editable). Keep keys in sync with the seed and the DB.
 */
export const FEATURES = {
  AD_FREE: "ad_free",
  OFFLINE_DOWNLOAD: "offline_download",
  CERTIFICATES: "certificates",
  UNLIMITED_ATTEMPTS: "unlimited_attempts",
  DISCUSSIONS: "discussions",
  PRIORITY_SUPPORT: "priority_support",
  CREATE_COURSE: "create_course",
  UNLIMITED_COURSES: "unlimited_courses",
  VIDEO_LESSONS: "video_lessons",
  RICH_EDITOR_MATH: "rich_editor_math",
  ADVANCED_QUIZ: "advanced_quiz",
  MODULE_GATING: "module_gating",
  BULK_STUDENT_MGMT: "bulk_student_mgmt",
  ANALYTICS_BASIC: "analytics_basic",
  ANALYTICS_ADVANCED: "analytics_advanced",
  EXPORT_EXCEL: "export_excel",
  EXPORT_DOCX_PDF: "export_docx_pdf",
  REMOVE_BRANDING: "remove_branding",
} as const;

export type FeatureKey = (typeof FEATURES)[keyof typeof FEATURES];

/** Canonical plan keys (hierarchical). */
export const PLAN_KEYS = ["free", "premium", "ultra"] as const;
export type PlanKey = (typeof PLAN_KEYS)[number];
```

- [ ] **Step 2: Create the seed data module**

Create `prisma/seed-content/plans.ts` (mirrors the `seed-content/categories.ts` shape — plain data, imported by `seed.ts`):

```ts
/** Reference subscription catalog. Admin-editable later via /admin/plans. */

export const SEED_PLANS = [
  { key: "free", name: "Gói Miễn phí", rank: 0, priceAmount: null, badge: null, order: 0, isActive: true,
    description: "Bắt đầu học và dạy miễn phí." },
  { key: "premium", name: "Gói Premium", rank: 1, priceAmount: 99000, badge: "Phổ biến", order: 1, isActive: true,
    description: "Mở khóa toàn bộ công cụ học tập và giảng dạy." },
  { key: "ultra", name: "Gói Ultra", rank: 2, priceAmount: 199000, badge: "Tốt nhất", order: 2, isActive: true,
    description: "Tất cả của Premium, cộng phân tích nâng cao và xuất dữ liệu." },
] as const;

export const SEED_FEATURES = [
  { key: "ad_free", name: "Học không quảng cáo", category: "Học tập", icon: "BlockOutlined", order: 0 },
  { key: "offline_download", name: "Tải tài liệu học offline", category: "Học tập", icon: "DownloadOutlined", order: 1 },
  { key: "certificates", name: "Nhận chứng chỉ hoàn thành", category: "Học tập", icon: "WorkspacePremiumOutlined", order: 2 },
  { key: "unlimited_attempts", name: "Làm quiz không giới hạn lượt", category: "Học tập", icon: "ReplayOutlined", order: 3 },
  { key: "discussions", name: "Thảo luận trong bài học", category: "Học tập", icon: "ForumOutlined", order: 4 },
  { key: "priority_support", name: "Hỗ trợ ưu tiên", category: "Hỗ trợ", icon: "SupportAgentOutlined", order: 5 },
  { key: "create_course", name: "Tạo khóa học", category: "Giảng dạy", icon: "AddCircleOutlineOutlined", order: 6 },
  { key: "unlimited_courses", name: "Tạo khóa học không giới hạn", category: "Giảng dạy", icon: "AllInclusiveOutlined", order: 7 },
  { key: "video_lessons", name: "Bài giảng video", category: "Giảng dạy", icon: "OndemandVideoOutlined", order: 8 },
  { key: "rich_editor_math", name: "Soạn nội dung nâng cao (công thức toán / ký hiệu / màu)", category: "Giảng dạy", icon: "FunctionsOutlined", order: 9 },
  { key: "advanced_quiz", name: "Quiz nâng cao (nhiều dạng câu hỏi)", category: "Giảng dạy", icon: "QuizOutlined", order: 10 },
  { key: "module_gating", name: "Khóa module theo mật khẩu / lịch", category: "Giảng dạy", icon: "LockClockOutlined", order: 11 },
  { key: "bulk_student_mgmt", name: "Tạo & quản lý tài khoản học viên hàng loạt", category: "Giảng dạy", icon: "GroupAddOutlined", order: 12 },
  { key: "analytics_basic", name: "Thống kê tiến độ cơ bản", category: "Phân tích", icon: "InsightsOutlined", order: 13 },
  { key: "analytics_advanced", name: "Phân tích năng lực học viên nâng cao", category: "Phân tích", icon: "AnalyticsOutlined", order: 14 },
  { key: "export_excel", name: "Xuất kết quả học viên ra Excel / CSV", category: "Xuất dữ liệu", icon: "TableViewOutlined", order: 15 },
  { key: "export_docx_pdf", name: "Xuất nội dung khóa học ra Docx / PDF", category: "Xuất dữ liệu", icon: "PictureAsPdfOutlined", order: 16 },
  { key: "remove_branding", name: "Gỡ thương hiệu / tùy biến giao diện", category: "Thương hiệu", icon: "BrushOutlined", order: 17 },
] as const;

/** Explicit matrix: which feature keys each plan unlocks (Hướng B). */
export const SEED_MATRIX: Record<string, string[]> = {
  free: ["discussions", "create_course", "analytics_basic"],
  premium: [
    "discussions", "create_course", "analytics_basic",
    "ad_free", "offline_download", "certificates", "unlimited_attempts",
    "video_lessons", "rich_editor_math", "advanced_quiz", "module_gating",
    "bulk_student_mgmt", "export_excel",
  ],
  ultra: [
    "discussions", "create_course", "analytics_basic",
    "ad_free", "offline_download", "certificates", "unlimited_attempts",
    "video_lessons", "rich_editor_math", "advanced_quiz", "module_gating",
    "bulk_student_mgmt", "export_excel",
    "priority_support", "unlimited_courses", "analytics_advanced",
    "export_docx_pdf", "remove_branding",
  ],
};
```

- [ ] **Step 3: Wire `seedPlans()` into `prisma/seed.ts`**

Add the import near the top (after the existing `SEED_CATEGORIES` import):

```ts
import { SEED_FEATURES, SEED_MATRIX, SEED_PLANS } from "./seed-content/plans";
```

Add this function above `main()`:

```ts
/** Upsert the subscription catalog (plans, features, and the enable matrix). */
async function seedPlans() {
  for (const p of SEED_PLANS) {
    await prisma.plan.upsert({ where: { key: p.key }, create: p, update: p });
  }
  for (const f of SEED_FEATURES) {
    await prisma.feature.upsert({ where: { key: f.key }, create: f, update: f });
  }
  const plans = await prisma.plan.findMany({ select: { id: true, key: true } });
  const features = await prisma.feature.findMany({ select: { id: true, key: true } });
  const planId = new Map(plans.map((p) => [p.key, p.id]));
  const featureId = new Map(features.map((f) => [f.key, f.id]));

  for (const [pKey, fKeys] of Object.entries(SEED_MATRIX)) {
    const pid = planId.get(pKey);
    if (!pid) continue;
    for (const fKey of fKeys) {
      const fid = featureId.get(fKey);
      if (!fid) continue;
      await prisma.planFeature.upsert({
        where: { planId_featureId: { planId: pid, featureId: fid } },
        create: { planId: pid, featureId: fid, enabled: true },
        update: { enabled: true },
      });
    }
  }
  console.log(`✓ Seeded ${SEED_PLANS.length} plans, ${SEED_FEATURES.length} features`);
}
```

Add the call inside `main()`:

```ts
async function main() {
  await seedAdmin();
  await seedCategories();
  await seedPlans();
}
```

- [ ] **Step 4: Run the seed**

Run: `npm run db:seed`
Expected: logs include `✓ Seeded 3 plans, 18 features`. (Idempotent — safe to re-run.)

- [ ] **Step 5: Verify + commit**

Run: `npm run lint`
Expected: no errors.

```bash
git add src/configs/features.ts prisma/seed-content/plans.ts prisma/seed.ts
git commit -m "feat(subs): feature-key constants + seed plans/features/matrix"
```

---

### Task 3: Entitlements core (pure logic) + tsx test [TDD]

**Files:**
- Create: `scripts/test-entitlements.ts`
- Create: `src/lib/entitlements-core.ts`

**Interfaces:**
- Produces (from `entitlements-core.ts`):
  - `interface Catalog { plans: PlanInfo[]; matrix: Record<string, string[]> }` where `PlanInfo = { key: string; name: string; rank: number }` and `matrix` maps `planKey → enabled featureKeys`.
  - `class FeatureError extends Error { status: 403; feature: string; requiredPlan: { key: string; name: string } | null }`
  - `resolveFeatureKeys(catalog, { planKey, isAdmin }): string[]`
  - `resolveRequiredPlan(catalog, featureKey): { key: string; name: string } | null`
  - `interface FeatureCatalogEntry { key: string; name: string; requiredPlanKey: string | null; requiredPlanName: string | null }`
  - `buildSnapshot(catalog, features: { key: string; name: string }[], { planKey, isAdmin }): EntitlementSnapshot` where `EntitlementSnapshot = { planKey: string; isAdmin: boolean; featureKeys: string[]; catalog: FeatureCatalogEntry[] }`.

- [ ] **Step 1: Write the failing test**

Create `scripts/test-entitlements.ts`:

```ts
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx tsx scripts/test-entitlements.ts`
Expected: FAIL — `Cannot find module '../src/lib/entitlements-core'` (file does not exist yet).

- [ ] **Step 3: Implement the pure core**

Create `src/lib/entitlements-core.ts` (NOT server-only — imported by the tsx test and by client-safe code paths):

```ts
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
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx tsx scripts/test-entitlements.ts`
Expected: PASS — `8 entitlement checks passed.`

- [ ] **Step 5: Commit**

```bash
git add scripts/test-entitlements.ts src/lib/entitlements-core.ts
git commit -m "feat(subs): entitlement core logic + tsx test"
```

---

### Task 4: Entitlements server wrapper + FeatureError handling

**Files:**
- Create: `src/lib/entitlements.ts`
- Modify: `src/lib/api-helpers.ts` (add a `FeatureError` branch to `handleApiError`)

**Interfaces:**
- Consumes: `Catalog`, `FeatureError`, `buildSnapshot`, `resolveFeatureKeys`, `resolveRequiredPlan`, `EntitlementSnapshot` from `entitlements-core.ts`; `prisma` from `@/lib/prisma`; `AuthUser`, `getAuthContext` from `@/lib/auth`.
- Produces:
  - `getCatalog(): Promise<{ catalog: Catalog; features: { key: string; name: string }[] }>` (TTL-cached)
  - `invalidateEntitlements(): void`
  - `getEntitlementSnapshot(user: AuthUser | null): Promise<EntitlementSnapshot>`
  - `requireFeature(req: NextRequest, featureKey: string): Promise<void>` (throws `FeatureError` on denial)

- [ ] **Step 1: Create the server wrapper**

Create `src/lib/entitlements.ts`:

```ts
import "server-only";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthContext, type AuthUser } from "@/lib/auth";
import {
  buildSnapshot,
  FeatureError,
  resolveFeatureKeys,
  resolveRequiredPlan,
  type Catalog,
  type EntitlementSnapshot,
} from "@/lib/entitlements-core";

/**
 * Server entitlement layer. Loads the plan/feature/matrix catalog from the DB
 * (TTL-cached per serverless instance), then resolves a user's unlocked feature
 * keys via the pure core. `requireFeature` is the API chokepoint parallel to
 * requirePermission. See docs/superpowers/specs/2026-06-29-...-design.md.
 */

const TTL_MS = 60_000;
let cache: { value: CatalogBundle; expiresAt: number } | null = null;

interface CatalogBundle {
  catalog: Catalog;
  features: { key: string; name: string }[];
}

/** Load active plans + globally-enabled features + enabled matrix cells. */
export async function getCatalog(): Promise<CatalogBundle> {
  const now = Date.now();
  if (cache && cache.expiresAt > now) return cache.value;

  const [plans, features] = await Promise.all([
    prisma.plan.findMany({
      where: { isActive: true },
      orderBy: { rank: "asc" },
      select: {
        key: true,
        name: true,
        rank: true,
        features: {
          where: { enabled: true, feature: { enabled: true } },
          select: { feature: { select: { key: true } } },
        },
      },
    }),
    prisma.feature.findMany({
      where: { enabled: true },
      orderBy: { order: "asc" },
      select: { key: true, name: true },
    }),
  ]);

  const matrix: Record<string, string[]> = {};
  for (const p of plans) {
    matrix[p.key] = p.features.map((pf) => pf.feature.key);
  }

  const value: CatalogBundle = {
    catalog: { plans: plans.map((p) => ({ key: p.key, name: p.name, rank: p.rank })), matrix },
    features,
  };
  cache = { value, expiresAt: now + TTL_MS };
  return value;
}

/** Drop the cache after an admin edits plans/features/matrix. */
export function invalidateEntitlements(): void {
  cache = null;
}

/** Build the serializable snapshot the client provider consumes. */
export async function getEntitlementSnapshot(user: AuthUser | null): Promise<EntitlementSnapshot> {
  const { catalog, features } = await getCatalog();
  return buildSnapshot(catalog, features, {
    planKey: user?.tier ?? "free",
    isAdmin: user?.role === "admin",
  });
}

/** API chokepoint. Throws FeatureError(403) when the user's plan lacks the feature. */
export async function requireFeature(req: NextRequest, featureKey: string): Promise<void> {
  const { user } = await getAuthContext(req);
  const { catalog } = await getCatalog();
  const keys = resolveFeatureKeys(catalog, {
    planKey: user?.tier ?? "free",
    isAdmin: user?.role === "admin",
  });
  if (!keys.includes(featureKey)) {
    throw new FeatureError(featureKey, resolveRequiredPlan(catalog, featureKey));
  }
}
```

> NOTE: `getAuthContext` currently returns `AuthUser` without `tier`. Add `tier` to the auth context in Step 2 so `user?.tier` resolves.

- [ ] **Step 2: Expose `tier` on the auth context**

In `src/lib/auth.ts`, add `tier` to `AuthUser` and populate it in `getAuthContext` and `getCurrentUser`.

Add to the `AuthUser` interface (after `role: Role;`, ~line 21):

```ts
  /** Subscription tier (Plan.key). Defaults to "free". */
  tier: string;
```

In `getAuthContext` (the returned `user` object, ~line 77) add:

```ts
      tier: (session.user as { tier?: string }).tier ?? "free",
```

In `getCurrentUser` (the returned object, ~line 152) add the same line:

```ts
    tier: (session.user as { tier?: string }).tier ?? "free",
```

> If `tier` is not present on the Better Auth session user, confirm it is included in the session — search `src/lib/auth-server.ts` for `additionalFields`/`user` config; if `tier` isn't surfaced there, add it so the session carries it. (Better Auth must expose custom user columns explicitly.)

- [ ] **Step 3: Add the `FeatureError` branch to `handleApiError`**

In `src/lib/api-helpers.ts`, import `FeatureError` and add a branch at the top of `handleApiError` (before the `AuthError` branch):

```ts
import { FeatureError } from "./entitlements-core";
```

```ts
  if (error instanceof FeatureError) {
    return NextResponse.json(
      {
        success: false,
        error: error.message,
        code: "FEATURE_LOCKED",
        feature: error.feature,
        requiredPlan: error.requiredPlan,
      },
      { status: 403 },
    );
  }
```

- [ ] **Step 4: Verify build + commit**

Run: `npm run build`
Expected: build succeeds.

```bash
git add src/lib/entitlements.ts src/lib/api-helpers.ts src/lib/auth.ts
git commit -m "feat(subs): server entitlement layer + requireFeature + FEATURE_LOCKED mapping"
```

---

### Task 5: Validation schemas + tier enum fix

**Files:**
- Modify: `src/lib/validation.ts`

**Interfaces:**
- Produces: `planCreateSchema`, `planUpdateSchema`, `featureCreateSchema`, `featureUpdateSchema`, `planFeatureSetSchema`; `adminUpdateUserSchema.tier` accepts `ultra`.

- [ ] **Step 1: Fix the `tier` enum on `adminUpdateUserSchema`**

In `src/lib/validation.ts`, change the `tier` line (~line 321) inside `adminUpdateUserSchema`:

```ts
    tier: z.enum(["free", "premium", "ultra"]),
```

- [ ] **Step 2: Add the subscription schemas**

Append to `src/lib/validation.ts`:

```ts
// ─── Subscription plans & features (admin console) ────────────────────────────
const planKeyRe = /^[a-z0-9_]+$/;

export const planCreateSchema = z.object({
  key: z.string().trim().regex(planKeyRe, "key: lowercase letters, digits, underscore"),
  name: z.string().trim().min(1, "name is required"),
  rank: z.number().int().min(0),
  description: z.string().trim().min(1).nullable().optional(),
  priceAmount: z.number().int().min(0).nullable().optional(),
  badge: z.string().trim().min(1).nullable().optional(),
  order: z.number().int().optional(),
  isActive: z.boolean().optional(),
});
export const planUpdateSchema = planCreateSchema.partial();

export const featureCreateSchema = z.object({
  key: z.string().trim().regex(planKeyRe, "key: lowercase letters, digits, underscore"),
  name: z.string().trim().min(1, "name is required"),
  description: z.string().trim().min(1).nullable().optional(),
  icon: z.string().trim().min(1).nullable().optional(),
  category: z.string().trim().min(1).nullable().optional(),
  order: z.number().int().optional(),
  enabled: z.boolean().optional(),
});
export const featureUpdateSchema = featureCreateSchema.partial();

// Toggle one matrix cell (planId + featureId from the body).
export const planFeatureSetSchema = z.object({
  planId: z.string().min(1),
  featureId: z.string().min(1),
  enabled: z.boolean(),
});
```

- [ ] **Step 3: Verify build + commit**

Run: `npm run build`
Expected: build succeeds.

```bash
git add src/lib/validation.ts
git commit -m "feat(subs): validation schemas for plans/features/matrix + ultra tier"
```

---

### Task 6: Admin API routes

**Files:**
- Create: `src/app/api/admin/plans/route.ts` (GET list, POST create)
- Create: `src/app/api/admin/plans/[id]/route.ts` (PATCH, DELETE)
- Create: `src/app/api/admin/features/route.ts` (GET list, POST create)
- Create: `src/app/api/admin/features/[id]/route.ts` (PATCH, DELETE)
- Create: `src/app/api/admin/plan-features/route.ts` (PUT set cell)

**Interfaces:**
- Consumes: `requireAdmin`, `handleApiError`, `jsonOk`, `jsonError`, `prisma`, `logAdminAction`, `invalidateEntitlements`, and the schemas from Task 5.
- Produces: REST endpoints. Every mutation calls `invalidateEntitlements()` and `logAdminAction(...)`.

- [ ] **Step 1: Plans collection route**

Create `src/app/api/admin/plans/route.ts`:

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { logAdminAction } from "@/lib/admin-audit";
import { invalidateEntitlements } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { planCreateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req);
    const plans = await prisma.plan.findMany({ orderBy: { rank: "asc" } });
    return jsonOk(plans);
  } catch (error) {
    return handleApiError(error, "GET /api/admin/plans");
  }
}

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin(req);
    const data = planCreateSchema.parse(await req.json());
    const plan = await prisma.plan.create({ data });
    invalidateEntitlements();
    await logAdminAction({ actor: admin, action: "plan.create", detail: { plan: plan.key } });
    return jsonOk(plan, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/admin/plans");
  }
}
```

- [ ] **Step 2: Plan item route**

Create `src/app/api/admin/plans/[id]/route.ts`:

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { logAdminAction } from "@/lib/admin-audit";
import { invalidateEntitlements } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { planUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    const data = planUpdateSchema.parse(await req.json());
    const plan = await prisma.plan.update({ where: { id }, data });
    invalidateEntitlements();
    await logAdminAction({ actor: admin, action: "plan.update", detail: { plan: plan.key, changed: data } });
    return jsonOk(plan);
  } catch (error) {
    return handleApiError(error, "PATCH /api/admin/plans/[id]");
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    const plan = await prisma.plan.delete({ where: { id } });
    invalidateEntitlements();
    await logAdminAction({ actor: admin, action: "plan.delete", detail: { plan: plan.key } });
    return jsonOk({ id });
  } catch (error) {
    return handleApiError(error, "DELETE /api/admin/plans/[id]");
  }
}
```

- [ ] **Step 3: Features collection route**

Create `src/app/api/admin/features/route.ts` (same shape as plans, with `featureCreateSchema`):

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { logAdminAction } from "@/lib/admin-audit";
import { invalidateEntitlements } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { featureCreateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await requireAdmin(req);
    const features = await prisma.feature.findMany({ orderBy: { order: "asc" } });
    return jsonOk(features);
  } catch (error) {
    return handleApiError(error, "GET /api/admin/features");
  }
}

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin(req);
    const data = featureCreateSchema.parse(await req.json());
    const feature = await prisma.feature.create({ data });
    invalidateEntitlements();
    await logAdminAction({ actor: admin, action: "feature.create", detail: { feature: feature.key } });
    return jsonOk(feature, 201);
  } catch (error) {
    return handleApiError(error, "POST /api/admin/features");
  }
}
```

- [ ] **Step 4: Feature item route**

Create `src/app/api/admin/features/[id]/route.ts`:

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { logAdminAction } from "@/lib/admin-audit";
import { invalidateEntitlements } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { featureUpdateSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    const data = featureUpdateSchema.parse(await req.json());
    const feature = await prisma.feature.update({ where: { id }, data });
    invalidateEntitlements();
    await logAdminAction({ actor: admin, action: "feature.update", detail: { feature: feature.key, changed: data } });
    return jsonOk(feature);
  } catch (error) {
    return handleApiError(error, "PATCH /api/admin/features/[id]");
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const admin = await requireAdmin(req);
    const feature = await prisma.feature.delete({ where: { id } });
    invalidateEntitlements();
    await logAdminAction({ actor: admin, action: "feature.delete", detail: { feature: feature.key } });
    return jsonOk({ id });
  } catch (error) {
    return handleApiError(error, "DELETE /api/admin/features/[id]");
  }
}
```

- [ ] **Step 5: Matrix-cell route (upsert one cell)**

Create `src/app/api/admin/plan-features/route.ts`:

```ts
import type { NextRequest } from "next/server";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAdmin } from "@/lib/auth";
import { logAdminAction } from "@/lib/admin-audit";
import { invalidateEntitlements } from "@/lib/entitlements";
import { prisma } from "@/lib/prisma";
import { planFeatureSetSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// PUT — set one matrix cell on/off (idempotent upsert).
export async function PUT(req: NextRequest) {
  try {
    const admin = await requireAdmin(req);
    const { planId, featureId, enabled } = planFeatureSetSchema.parse(await req.json());
    const cell = await prisma.planFeature.upsert({
      where: { planId_featureId: { planId, featureId } },
      create: { planId, featureId, enabled },
      update: { enabled },
    });
    invalidateEntitlements();
    await logAdminAction({
      actor: admin,
      action: "plan_feature.set",
      detail: { planId, featureId, enabled },
    });
    return jsonOk(cell);
  } catch (error) {
    return handleApiError(error, "PUT /api/admin/plan-features");
  }
}
```

- [ ] **Step 6: Verify build + commit**

Run: `npm run build`
Expected: build succeeds.

```bash
git add src/app/api/admin/plans src/app/api/admin/features src/app/api/admin/plan-features
git commit -m "feat(subs): admin CRUD APIs for plans/features/matrix"
```

---

### Task 7: Admin UI — plans/features/matrix editor + nav + i18n

**Files:**
- Create: `src/app/admin/plans/page.tsx` (server: fetch + render)
- Create: `src/app/admin/plans/PlansManager.tsx` (client: matrix toggles + plan/feature lists)
- Modify: `src/app/admin/components/AdminNav.tsx` (add the Plans tab)
- Modify: `src/i18n/messages/vi.ts` and `src/i18n/messages/en.ts` (add `admin.nav.plans` + `admin.plans.*`)

**Interfaces:**
- Consumes: admin APIs from Task 6.
- Produces: an `/admin/plans` screen where an admin toggles matrix cells (writes go through `PUT /api/admin/plan-features`).

- [ ] **Step 1: Add i18n keys**

In `src/i18n/messages/vi.ts`, inside the `admin` object add to `nav`:

```ts
    nav: { /* existing keys */ plans: "Gói & tính năng" },
```

and add a `plans` block inside `admin`:

```ts
    plans: {
      title: "Gói & tính năng",
      subtitle: "Quản lý gói đăng ký và tính năng nào thuộc gói nào.",
      matrix: "Ma trận tính năng",
      feature: "Tính năng",
      saved: "Đã lưu",
      saveFailed: "Lưu thất bại",
    },
```

Mirror the exact same keys in `src/i18n/messages/en.ts` (`nav.plans: "Plans & features"`, and a `plans` block with English strings: `title: "Plans & features"`, `subtitle: "Manage subscription plans and which features each plan unlocks."`, `matrix: "Feature matrix"`, `feature: "Feature"`, `saved: "Saved"`, `saveFailed: "Save failed"`).

- [ ] **Step 2: Add the nav tab**

In `src/app/admin/components/AdminNav.tsx`, add to the `items` array:

```ts
        { href: "/admin/plans", label: t("admin.nav.plans") },
```

- [ ] **Step 3: Server page — fetch plans, features, and current matrix**

Create `src/app/admin/plans/page.tsx`:

```tsx
import type { Metadata } from "next";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import PlansManager from "./PlansManager";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("admin.plans.title");
}

// Admin plans/features/matrix editor. Guarded by the admin layout's AuthGuard;
// every write re-checks requireAdmin server-side.
export default async function AdminPlansPage() {
  const t = await getT();
  const [plans, features] = await Promise.all([
    prisma.plan.findMany({ orderBy: { rank: "asc" }, include: { features: true } }),
    prisma.feature.findMany({ orderBy: { order: "asc" } }),
  ]);

  // Build the set of enabled (planId, featureId) cells for the client grid.
  const enabled = new Set<string>();
  for (const p of plans) {
    for (const pf of p.features) {
      if (pf.enabled) enabled.add(`${p.id}:${pf.featureId}`);
    }
  }

  return (
    <PageContainer tier="wide">
      <PageHeader title={t("admin.plans.title")} subtitle={t("admin.plans.subtitle")} />
      <PlansManager
        plans={plans.map((p) => ({ id: p.id, key: p.key, name: p.name, rank: p.rank }))}
        features={features.map((f) => ({ id: f.id, key: f.key, name: f.name, category: f.category }))}
        enabledCells={[...enabled]}
      />
    </PageContainer>
  );
}
```

- [ ] **Step 4: Client matrix editor**

Create `src/app/admin/plans/PlansManager.tsx`:

```tsx
"use client";

import { useState } from "react";
import { Box, Checkbox, Paper, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";
import { useSnackbar } from "@/contexts/SnackbarContext";

interface PlanRow { id: string; key: string; name: string; rank: number }
interface FeatureRow { id: string; key: string; name: string; category: string | null }

export default function PlansManager({
  plans,
  features,
  enabledCells,
}: {
  plans: PlanRow[];
  features: FeatureRow[];
  enabledCells: string[];
}) {
  const { t } = useTranslation();
  const { notify } = useSnackbar();
  const [cells, setCells] = useState<Set<string>>(new Set(enabledCells));
  const [saving, setSaving] = useState<string | null>(null);

  async function toggle(planId: string, featureId: string, next: boolean) {
    const cellKey = `${planId}:${featureId}`;
    setSaving(cellKey);
    // Optimistic update.
    setCells((prev) => {
      const copy = new Set(prev);
      if (next) copy.add(cellKey);
      else copy.delete(cellKey);
      return copy;
    });
    try {
      const res = await fetch("/api/admin/plan-features", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId, featureId, enabled: next }),
      });
      if (!res.ok) throw new Error("save failed");
      notify(t("admin.plans.saved"), "success");
    } catch {
      // Roll back on failure.
      setCells((prev) => {
        const copy = new Set(prev);
        if (next) copy.delete(cellKey);
        else copy.add(cellKey);
        return copy;
      });
      notify(t("admin.plans.saveFailed"), "error");
    } finally {
      setSaving(null);
    }
  }

  return (
    <Paper sx={{ p: 2, overflowX: "auto" }}>
      <Typography variant="h6" sx={{ mb: 2 }}>
        {t("admin.plans.matrix")}
      </Typography>
      <Box sx={{ minWidth: 480 }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>{t("admin.plans.feature")}</TableCell>
              {plans.map((p) => (
                <TableCell key={p.id} align="center">
                  {p.name}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {features.map((f) => (
              <TableRow key={f.id} hover>
                <TableCell>
                  <Typography variant="body2">{f.name}</Typography>
                  {f.category && (
                    <Typography variant="caption" color="text.secondary">
                      {f.category}
                    </Typography>
                  )}
                </TableCell>
                {plans.map((p) => {
                  const cellKey = `${p.id}:${f.id}`;
                  return (
                    <TableCell key={p.id} align="center">
                      <Checkbox
                        checked={cells.has(cellKey)}
                        disabled={saving === cellKey}
                        onChange={(e) => toggle(p.id, f.id, e.target.checked)}
                      />
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
    </Paper>
  );
}
```

> NOTE: confirm `useSnackbar` exposes `notify(message, severity)` — check `src/contexts/SnackbarContext.tsx` and match its actual API (it may be `enqueue`/`show`). Adjust the two `notify(...)` calls to the real signature.
>
> This task ships the **matrix editor** (the core deliverable). Plan/feature *create/edit/delete* forms reuse the Task 6 APIs and can be added later; the seed already provides plans + features to toggle. If you want CRUD forms now, add them as a follow-up — they are not required for gating to work.

- [ ] **Step 5: Verify + commit**

Run: `npm run build`
Expected: build succeeds.

Manual check: as an admin, visit `/admin/plans` → toggle a cell → snackbar confirms save → reload → state persists.

```bash
git add src/app/admin/plans src/app/admin/components/AdminNav.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(subs): admin plans/features matrix editor + nav + i18n"
```

---

### Task 8: Client entitlement provider + layout wiring

**Files:**
- Create: `src/contexts/EntitlementContext.tsx`
- Modify: `src/app/layout.tsx` (resolve user + snapshot server-side, pass to Providers)
- Modify: `src/app/Providers.tsx` (accept `entitlements` prop, mount `EntitlementProvider`)

**Interfaces:**
- Consumes: `EntitlementSnapshot` from `entitlements-core.ts`; `getCurrentUser` from `@/lib/auth`; `getEntitlementSnapshot` from `@/lib/entitlements`.
- Produces:
  - `EntitlementProvider({ snapshot, children })`
  - `useEntitlements(): { planKey, isAdmin, has(key), requiredPlanFor(key), openUpgrade(feature) }`
  - `useFeature(key): { allowed: boolean; requiredPlan: { key: string; name: string } | null }`

- [ ] **Step 1: Create the context (provider + hooks + upgrade-event listener)**

Create `src/contexts/EntitlementContext.tsx`:

```tsx
"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { EntitlementSnapshot, FeatureCatalogEntry } from "@/lib/entitlements-core";
import UpgradeModal from "@/components/UpgradeModal";

/**
 * EntitlementContext — client view of the user's unlocked features. The snapshot
 * is resolved server-side (src/lib/entitlements.ts) and injected via Providers,
 * so SSR and the first client render agree (no mounted guard needed). Also owns
 * the global UpgradeModal and listens for "feature-locked" events dispatched by
 * the apiFetch wrapper when the server returns FEATURE_LOCKED.
 */

interface UpgradeTarget {
  feature: string;
  requiredPlan: { key: string; name: string } | null;
}

interface EntitlementContextValue {
  planKey: string;
  isAdmin: boolean;
  has: (key: string) => boolean;
  requiredPlanFor: (key: string) => { key: string; name: string } | null;
  openUpgrade: (feature: string) => void;
}

const EntitlementContext = createContext<EntitlementContextValue | null>(null);

export function EntitlementProvider({
  snapshot,
  children,
}: {
  snapshot: EntitlementSnapshot;
  children: ReactNode;
}) {
  const [target, setTarget] = useState<UpgradeTarget | null>(null);

  const held = useMemo(() => new Set(snapshot.featureKeys), [snapshot.featureKeys]);
  const byKey = useMemo(() => {
    const m = new Map<string, FeatureCatalogEntry>();
    for (const e of snapshot.catalog) m.set(e.key, e);
    return m;
  }, [snapshot.catalog]);

  const has = useCallback((key: string) => held.has(key), [held]);

  const requiredPlanFor = useCallback(
    (key: string) => {
      const e = byKey.get(key);
      return e?.requiredPlanKey ? { key: e.requiredPlanKey, name: e.requiredPlanName ?? e.requiredPlanKey } : null;
    },
    [byKey],
  );

  const openUpgrade = useCallback(
    (feature: string) => setTarget({ feature, requiredPlan: requiredPlanFor(feature) }),
    [requiredPlanFor],
  );

  // Server-side gate fallback: apiFetch dispatches this when an API returns 403
  // FEATURE_LOCKED, so the modal still appears even if the UI didn't gate.
  useEffect(() => {
    function handler(e: Event) {
      const detail = (e as CustomEvent<UpgradeTarget>).detail;
      if (detail?.feature) setTarget({ feature: detail.feature, requiredPlan: detail.requiredPlan });
    }
    window.addEventListener("feature-locked", handler);
    return () => window.removeEventListener("feature-locked", handler);
  }, []);

  const value = useMemo<EntitlementContextValue>(
    () => ({ planKey: snapshot.planKey, isAdmin: snapshot.isAdmin, has, requiredPlanFor, openUpgrade }),
    [snapshot.planKey, snapshot.isAdmin, has, requiredPlanFor, openUpgrade],
  );

  return (
    <EntitlementContext.Provider value={value}>
      {children}
      <UpgradeModal
        open={target !== null}
        feature={target?.feature ?? null}
        requiredPlan={target?.requiredPlan ?? null}
        onClose={() => setTarget(null)}
      />
    </EntitlementContext.Provider>
  );
}

export function useEntitlements(): EntitlementContextValue {
  const ctx = useContext(EntitlementContext);
  if (!ctx) throw new Error("useEntitlements must be used within EntitlementProvider");
  return ctx;
}

export function useFeature(key: string): {
  allowed: boolean;
  requiredPlan: { key: string; name: string } | null;
} {
  const { has, requiredPlanFor } = useEntitlements();
  return { allowed: has(key), requiredPlan: requiredPlanFor(key) };
}
```

> This imports `@/components/UpgradeModal`, created in Task 9. Implement Task 9's `UpgradeModal` before building, or stub it first. (subagent-driven execution: do Task 9's UpgradeModal file in the same review cycle, or accept a build break until Task 9.)

- [ ] **Step 2: Resolve snapshot in the root layout**

In `src/app/layout.tsx`, add imports:

```ts
import { getCurrentUser } from "@/lib/auth";
import { getEntitlementSnapshot } from "@/lib/entitlements";
```

In `RootLayout`, after `const locale = await getLocale();`:

```ts
  const user = await getCurrentUser();
  const entitlements = await getEntitlementSnapshot(user);
```

Pass it to `Providers`:

```tsx
        <Providers initialLocale={locale} entitlements={entitlements}>{children}</Providers>
```

- [ ] **Step 3: Mount the provider in `Providers.tsx`**

In `src/app/Providers.tsx`, add the import and prop, and wrap children inside `AuthProvider`:

```tsx
import { EntitlementProvider } from "@/contexts/EntitlementContext";
import type { EntitlementSnapshot } from "@/lib/entitlements-core";
```

Change the signature:

```tsx
export default function Providers({
  children,
  initialLocale,
  entitlements,
}: {
  children: React.ReactNode;
  initialLocale: Locale;
  entitlements: EntitlementSnapshot;
}) {
```

Wrap the existing `LocaleProvider` subtree with `EntitlementProvider` (inside `AuthProvider`):

```tsx
              <AuthProvider>
                <EntitlementProvider snapshot={entitlements}>
                  <LocaleProvider initialLocale={initialLocale}>
                    {/* ...existing Grid/Header/ClientWrapper... */}
                  </LocaleProvider>
                </EntitlementProvider>
              </AuthProvider>
```

- [ ] **Step 4: Verify + commit** (build will pass once Task 9's UpgradeModal exists)

```bash
git add src/contexts/EntitlementContext.tsx src/app/layout.tsx src/app/Providers.tsx
git commit -m "feat(subs): client entitlement provider + layout wiring"
```

---

### Task 9: FeatureGate + UpgradeModal + apiFetch interceptor + i18n

**Files:**
- Create: `src/components/UpgradeModal/index.tsx`
- Create: `src/components/FeatureGate/index.tsx`
- Create: `src/lib/api-fetch.ts`
- Modify: `src/i18n/messages/vi.ts` and `src/i18n/messages/en.ts` (add `subscription.*`)

**Interfaces:**
- Consumes: `useEntitlements`/`useFeature` from `EntitlementContext`; `useTranslation` from LocaleContext.
- Produces:
  - `UpgradeModal({ open, feature, requiredPlan, onClose })`
  - `FeatureGate({ feature, children, fallback? })` — renders children when allowed, else a clickable lock badge
  - `apiFetch(input, init?)` — fetch wrapper that dispatches `feature-locked` on a `FEATURE_LOCKED` 403

- [ ] **Step 1: Add i18n keys**

In `src/i18n/messages/vi.ts`, add a top-level `subscription` block:

```ts
  subscription: {
    locked: "Tính năng nâng cao",
    needPlan: "Cần {plan}",
    upgradeTitle: "Nâng cấp để mở khóa",
    upgradeBody: "Tính năng này thuộc {plan}. Nâng cấp gói để sử dụng.",
    upgradeBodyGeneric: "Tính năng này cần gói cao hơn gói hiện tại của bạn.",
    viewPlans: "Xem các gói",
    cancel: "Để sau",
  },
```

Mirror in `src/i18n/messages/en.ts`:

```ts
  subscription: {
    locked: "Premium feature",
    needPlan: "Requires {plan}",
    upgradeTitle: "Upgrade to unlock",
    upgradeBody: "This feature is part of {plan}. Upgrade your plan to use it.",
    upgradeBodyGeneric: "This feature requires a higher plan than your current one.",
    viewPlans: "View plans",
    cancel: "Maybe later",
  },
```

- [ ] **Step 2: UpgradeModal**

Create `src/components/UpgradeModal/index.tsx`:

```tsx
"use client";

import { useRouter } from "next/navigation";
import { Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle } from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";

/** Global upgrade prompt. Mounted once by EntitlementProvider; opened either by
 *  a FeatureGate badge click or by a FEATURE_LOCKED API response. */
export default function UpgradeModal({
  open,
  feature,
  requiredPlan,
  onClose,
}: {
  open: boolean;
  feature: string | null;
  requiredPlan: { key: string; name: string } | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();

  function goToPlans() {
    const params = new URLSearchParams();
    if (requiredPlan) params.set("highlight", requiredPlan.key);
    if (feature) params.set("feature", feature);
    const qs = params.toString();
    onClose();
    router.push(`/pricing${qs ? `?${qs}` : ""}`);
  }

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{t("subscription.upgradeTitle")}</DialogTitle>
      <DialogContent>
        <DialogContentText>
          {requiredPlan
            ? t("subscription.upgradeBody", { plan: requiredPlan.name })
            : t("subscription.upgradeBodyGeneric")}
        </DialogContentText>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} color="inherit">
          {t("subscription.cancel")}
        </Button>
        <Button onClick={goToPlans} variant="contained">
          {t("subscription.viewPlans")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
```

- [ ] **Step 3: FeatureGate (+ inline lock badge)**

Create `src/components/FeatureGate/index.tsx`:

```tsx
"use client";

import type { ReactNode } from "react";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import { Chip, Tooltip } from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";
import { useEntitlements, useFeature } from "@/contexts/EntitlementContext";

/**
 * Gate a feature surface by the user's plan. Allowed → render children.
 * Locked → render a clickable lock badge that opens the UpgradeModal. Pass a
 * custom `fallback` to override the default badge.
 */
export default function FeatureGate({
  feature,
  children,
  fallback,
}: {
  feature: string;
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const { t } = useTranslation();
  const { openUpgrade } = useEntitlements();
  const { allowed, requiredPlan } = useFeature(feature);

  if (allowed) return <>{children}</>;
  if (fallback !== undefined) return <>{fallback}</>;

  const label = requiredPlan
    ? t("subscription.needPlan", { plan: requiredPlan.name })
    : t("subscription.locked");

  return (
    <Tooltip title={t("subscription.upgradeTitle")}>
      <Chip
        icon={<LockOutlinedIcon />}
        label={label}
        size="small"
        onClick={() => openUpgrade(feature)}
        sx={{ cursor: "pointer" }}
      />
    </Tooltip>
  );
}
```

- [ ] **Step 4: apiFetch interceptor**

Create `src/lib/api-fetch.ts`:

```ts
/**
 * Client fetch wrapper. On a 403 FEATURE_LOCKED response it dispatches a
 * "feature-locked" event that EntitlementProvider listens for, so the upgrade
 * modal appears even when the UI didn't pre-gate the action. Otherwise behaves
 * exactly like fetch. Use for any client call to a requireFeature-guarded API.
 */
export async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const res = await fetch(input, init);
  if (res.status === 403) {
    const data = await res
      .clone()
      .json()
      .catch(() => null);
    if (data && data.code === "FEATURE_LOCKED") {
      window.dispatchEvent(
        new CustomEvent("feature-locked", {
          detail: { feature: data.feature, requiredPlan: data.requiredPlan ?? null },
        }),
      );
    }
  }
  return res;
}
```

- [ ] **Step 5: Verify build + commit**

Run: `npm run build`
Expected: build succeeds (Task 8 + Task 9 now resolve each other).

Manual check: temporarily wrap any element in `<FeatureGate feature="export_excel">…</FeatureGate>` as a non-premium user → lock badge shows → click opens modal → "Xem các gói" navigates to `/pricing`. Remove the temporary wrap after checking (or keep if it's a real gating point).

```bash
git add src/components/UpgradeModal src/components/FeatureGate src/lib/api-fetch.ts src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(subs): FeatureGate + UpgradeModal + apiFetch interceptor + i18n"
```

---

### Task 10: Public pricing page + i18n

**Files:**
- Create: `src/app/pricing/page.tsx` (server: fetch catalog + current plan)
- Create: `src/app/pricing/PricingTable.tsx` (client: comparison matrix + CTAs)
- Modify: `src/i18n/messages/vi.ts` and `src/i18n/messages/en.ts` (add `pricing.*`)

**Interfaces:**
- Consumes: `prisma`, `getCurrentUser`. Renders the same Plan/Feature/PlanFeature data the admin edits.
- Produces: `/pricing` page (public; gets the app shell/header via the root layout).

- [ ] **Step 1: Add i18n keys**

In `src/i18n/messages/vi.ts`, add a top-level `pricing` block:

```ts
  pricing: {
    title: "Bảng giá",
    subtitle: "Chọn gói phù hợp với bạn.",
    free: "Miễn phí",
    perMonth: "/ tháng",
    currentPlan: "Gói của bạn",
    choose: "Nâng cấp",
    current: "Đang dùng",
  },
```

Mirror in `src/i18n/messages/en.ts` (`title: "Pricing"`, `subtitle: "Choose the plan that fits you."`, `free: "Free"`, `perMonth: "/ month"`, `currentPlan: "Your plan"`, `choose: "Upgrade"`, `current: "Current"`).

- [ ] **Step 2: Server page**

Create `src/app/pricing/page.tsx`:

```tsx
import type { Metadata } from "next";
import { getT } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import PricingTable from "./PricingTable";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("pricing.title");
}

// Public pricing/comparison page. Reads the same catalog the admin edits and
// renders an Azota-style matrix. Marks the signed-in user's current plan.
export default async function PricingPage() {
  const t = await getT();
  const user = await getCurrentUser();
  const [plans, features] = await Promise.all([
    prisma.plan.findMany({ where: { isActive: true }, orderBy: { order: "asc" }, include: { features: true } }),
    prisma.feature.findMany({ where: { enabled: true }, orderBy: { order: "asc" } }),
  ]);

  // (planId,featureId) → enabled
  const enabled = new Set<string>();
  for (const p of plans) for (const pf of p.features) if (pf.enabled) enabled.add(`${p.id}:${pf.featureId}`);

  return (
    <PageContainer tier="wide">
      <PageHeader title={t("pricing.title")} subtitle={t("pricing.subtitle")} />
      <PricingTable
        currentPlanKey={user?.tier ?? "free"}
        plans={plans.map((p) => ({
          id: p.id,
          key: p.key,
          name: p.name,
          rank: p.rank,
          priceAmount: p.priceAmount,
          badge: p.badge,
          description: p.description,
        }))}
        features={features.map((f) => ({ id: f.id, key: f.key, name: f.name, category: f.category }))}
        enabledCells={[...enabled]}
      />
    </PageContainer>
  );
}
```

- [ ] **Step 3: Client pricing table**

Create `src/app/pricing/PricingTable.tsx`:

```tsx
"use client";

import { useRouter } from "next/navigation";
import CheckIcon from "@mui/icons-material/Check";
import RemoveIcon from "@mui/icons-material/Remove";
import { Box, Button, Chip, Paper, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
import { useTranslation } from "@/contexts/LocaleContext";

interface PlanCol {
  id: string; key: string; name: string; rank: number;
  priceAmount: number | null; badge: string | null; description: string | null;
}
interface FeatureRow { id: string; key: string; name: string; category: string | null }

export default function PricingTable({
  currentPlanKey,
  plans,
  features,
  enabledCells,
}: {
  currentPlanKey: string;
  plans: PlanCol[];
  features: FeatureRow[];
  enabledCells: string[];
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const cells = new Set(enabledCells);

  function priceLabel(p: PlanCol) {
    if (p.priceAmount == null || p.priceAmount === 0) return t("pricing.free");
    return `${p.priceAmount.toLocaleString("vi-VN")}₫ ${t("pricing.perMonth")}`;
  }

  return (
    <Paper sx={{ p: 2, overflowX: "auto" }}>
      <Box sx={{ minWidth: 560 }}>
        <Table>
          <TableHead>
            <TableRow>
              <TableCell />
              {plans.map((p) => (
                <TableCell key={p.id} align="center">
                  <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                    {p.name}
                  </Typography>
                  {p.badge && <Chip label={p.badge} size="small" color="primary" sx={{ mt: 0.5 }} />}
                  <Typography variant="h6" sx={{ mt: 0.5 }}>
                    {priceLabel(p)}
                  </Typography>
                  {p.key === currentPlanKey ? (
                    <Chip label={t("pricing.current")} size="small" sx={{ mt: 1 }} />
                  ) : (
                    <Button
                      variant="contained"
                      size="small"
                      sx={{ mt: 1 }}
                      onClick={() => router.push(`/upgrade?plan=${p.key}`)}
                    >
                      {t("pricing.choose")}
                    </Button>
                  )}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {features.map((f) => (
              <TableRow key={f.id} hover>
                <TableCell>{f.name}</TableCell>
                {plans.map((p) => (
                  <TableCell key={p.id} align="center">
                    {cells.has(`${p.id}:${f.id}`) ? (
                      <CheckIcon color="success" fontSize="small" />
                    ) : (
                      <RemoveIcon color="disabled" fontSize="small" />
                    )}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
    </Paper>
  );
}
```

- [ ] **Step 4: Verify + commit**

Run: `npm run build`
Expected: build succeeds.

Manual check: visit `/pricing` (signed out → all CTAs show "Nâng cấp"; signed in → current plan shows "Đang dùng"). Matrix ✓/– matches the admin matrix.

```bash
git add src/app/pricing src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(subs): public /pricing comparison page + i18n"
```

---

### Task 11: Upgrade placeholder + /account/payment update + i18n

**Files:**
- Create: `src/app/upgrade/page.tsx` (public placeholder checkout)
- Modify: `src/app/account/payment/page.tsx` (show current plan + link to /pricing)
- Modify: `src/i18n/messages/vi.ts` and `src/i18n/messages/en.ts` (add `upgrade.*`)

**Interfaces:**
- Consumes: `getCurrentUser`, `prisma` (to resolve the user's plan name on the payment page).
- Produces: `/upgrade` placeholder; `/account/payment` shows the current plan.

- [ ] **Step 1: Add i18n keys**

In `src/i18n/messages/vi.ts`, add a top-level `upgrade` block:

```ts
  upgrade: {
    title: "Nâng cấp gói",
    comingSoon: "Cổng thanh toán sắp ra mắt.",
    contact: "Vui lòng liên hệ quản trị viên để nâng cấp gói {plan}.",
    contactGeneric: "Vui lòng liên hệ quản trị viên để nâng cấp.",
    backToPricing: "Xem lại bảng giá",
    currentPlan: "Gói hiện tại: {plan}",
  },
```

Mirror in `src/i18n/messages/en.ts` (`title: "Upgrade plan"`, `comingSoon: "Checkout is coming soon."`, `contact: "Please contact an administrator to upgrade to {plan}."`, `contactGeneric: "Please contact an administrator to upgrade."`, `backToPricing: "Back to pricing"`, `currentPlan: "Current plan: {plan}"`).

- [ ] **Step 2: Upgrade placeholder page**

Create `src/app/upgrade/page.tsx`:

```tsx
import type { Metadata } from "next";
import Link from "next/link";
import { Button, Paper, Typography } from "@mui/material";
import { getT } from "@/i18n/server";
import { pageTitleFromKey } from "@/lib/page-metadata";
import { prisma } from "@/lib/prisma";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return pageTitleFromKey("upgrade.title");
}

// Placeholder checkout. Real billing (payment gateway, webhook, auto-upgrade)
// lands later — for now this explains how to upgrade and links back to pricing.
export default async function UpgradePage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string }>;
}) {
  const t = await getT();
  const { plan: planKey } = await searchParams;
  const plan = planKey ? await prisma.plan.findUnique({ where: { key: planKey }, select: { name: true } }) : null;

  return (
    <PageContainer tier="narrow">
      <PageHeader title={t("upgrade.title")} subtitle={t("upgrade.comingSoon")} />
      <Paper sx={{ p: 3 }}>
        <Typography sx={{ mb: 2 }}>
          {plan ? t("upgrade.contact", { plan: plan.name }) : t("upgrade.contactGeneric")}
        </Typography>
        <Button component={Link} href="/pricing" variant="outlined">
          {t("upgrade.backToPricing")}
        </Button>
      </Paper>
    </PageContainer>
  );
}
```

> NOTE: confirm `PageContainer` accepts `tier="narrow"` — check its prop union in `src/components/PageContainer`. If not, use the existing equivalent (e.g. `"comfortable"` / default).

- [ ] **Step 3: Update /account/payment to show current plan**

Read `src/app/account/payment/page.tsx` first to match its existing structure, then render the user's current plan name + a link to `/pricing`. Minimal version (adapt to the file's current server/client split):

```tsx
import Link from "next/link";
import { Button, Paper, Typography } from "@mui/material";
import { getT } from "@/i18n/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// ...inside the page component (server):
const t = await getT();
const user = await getCurrentUser();
const plan = await prisma.plan.findUnique({ where: { key: user?.tier ?? "free" }, select: { name: true } });

// ...in the JSX:
<Paper sx={{ p: 3 }}>
  <Typography sx={{ mb: 2 }}>
    {t("upgrade.currentPlan", { plan: plan?.name ?? user?.tier ?? "free" })}
  </Typography>
  <Button component={Link} href="/pricing" variant="contained">
    {t("pricing.title")}
  </Button>
</Paper>
```

- [ ] **Step 4: Verify + commit**

Run: `npm run build`
Expected: build succeeds.

Manual check: `/pricing` → click "Nâng cấp" on premium → lands on `/upgrade?plan=premium` showing the contact message. `/account/payment` shows the current plan + link to `/pricing`.

```bash
git add src/app/upgrade src/app/account/payment/page.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(subs): upgrade placeholder + account/payment current-plan view + i18n"
```

---

### Task 12: Documentation refresh

**Files:**
- Modify: `CLAUDE.md` (correct stale schema/model facts)
- Modify: `docs/learning-platform-redesign.md` (add a Decision Log entry)
- Modify: `docs/auth.md` (role RBAC vs tier entitlement)

**Interfaces:** none (docs only).

- [ ] **Step 1: Correct CLAUDE.md**

In `CLAUDE.md`, fix the stale facts the spec identified:
- Replace mentions of the `mayguy` Postgres schema with **`littlehouse`** (search for `mayguy`).
- Replace the "schema now has just two models, `User` and `Learning`" description with the current reality: `User` plus the course-platform models (`Course`, `Module`, `Section`, `Lesson`, `Quiz`, …) and the new `Plan`, `Feature`, `PlanFeature`.
- Add a short "Subscription / entitlements" bullet under Architecture pointing at `src/lib/entitlements.ts`, `src/configs/features.ts`, `<FeatureGate>`, and `/pricing`.

- [ ] **Step 2: Add a Decision Log entry**

In `docs/learning-platform-redesign.md`, append a new decision (use the next D-number after the current highest) summarizing: tier independent of role; 3 hierarchical plans; explicit `PlanFeature` matrix (Hướng B); client+server enforcement via `requireFeature`/`FeatureGate`; admin bypasses tier; catalog DB-driven with 60s TTL cache; billing deferred. Link to `docs/superpowers/specs/2026-06-29-subscription-feature-gating-design.md`.

- [ ] **Step 3: Note the RBAC vs entitlement distinction in auth.md**

In `docs/auth.md`, add a short subsection: **role-based RBAC** (`requirePermission`, capability matrix — what a role may *do*) is orthogonal to **tier-based entitlement** (`requireFeature`, `PlanFeature` matrix — which *features* a plan unlocks). A request can pass RBAC but fail entitlement, and vice versa.

- [ ] **Step 4: Commit**

```bash
git add CLAUDE.md docs/learning-platform-redesign.md docs/auth.md
git commit -m "docs: refresh schema facts + subscription decision log + RBAC vs entitlement"
```

---

## Self-Review

**Spec coverage:**
- §3 Data model → Task 1 (+ Task 2 keys/seed). ✓
- §4 Server core (getEntitlements, cache+invalidate, requireFeature, FeatureError, handleApiError) → Tasks 3, 4. ✓
- §5 Client core (FEATURES const, provider, useFeature, FeatureGate, apiFetch interceptor) → Tasks 2, 8, 9. ✓
- §6 Pricing page → Task 10; placeholder upgrade + /account/payment → Task 11. ✓
- §7 Admin → Tasks 6 (APIs), 7 (UI + nav). ✓
- §8 Seed → Task 2. ✓
- §9 Edge cases (free fallback, anonymous, global disable, admin bypass, TTL cache) → encoded in `entitlements-core.ts` (Task 3) + `entitlements.ts` (Task 4); admin bypass tested in Task 3. ✓
- §10 Testing (tsx script) → Task 3. ✓
- §11 Docs → Task 12. ✓

**Placeholder scan:** No "TBD/TODO" steps. Three NOTE callouts ask the implementer to *confirm* an existing external API (`useSnackbar` signature, `tier` on the Better Auth session, `PageContainer` tier prop) rather than leaving logic unwritten — these are real integration-verification steps, not placeholders.

**Type consistency:** `EntitlementSnapshot` / `FeatureCatalogEntry` shapes match between `entitlements-core.ts` (Task 3), the server `getEntitlementSnapshot` (Task 4), the provider (Task 8), and the components (Task 9). `requiredPlan: { key, name } | null` is used consistently across `FeatureError`, the API body, the event detail, and `useFeature`. The `feature-locked` CustomEvent detail shape matches between `api-fetch.ts` (dispatch, Task 9) and `EntitlementContext` (listen, Task 8). Matrix cell key format `"${planId}:${featureId}"` is consistent across admin page (Task 7) and pricing page (Task 10).

**Ordering note:** Tasks 8 and 9 are mutually referential (`EntitlementContext` imports `UpgradeModal`; both ship before a clean build). Implement Task 9's `UpgradeModal` within the same review cycle as Task 8, or expect the build to pass only after Task 9 Step 5.
