# Subscription Feature-Gating — Design Spec

**Date:** 2026-06-29
**Status:** Approved (brainstorming) → ready for implementation plan
**Scope owner:** Subscription/entitlements system for the Littlehouse course platform

---

## 1. Problem & Goal

The app has many features but no centralized way to decide which features belong to
which subscription tier, and no mechanism to gate access by a user's current plan.

**Goal:** Build a centralized feature catalog that maps features → plans, gate access
both client- and server-side, and — when a user's plan lacks a feature — show an
upgrade prompt that links to the matching plan on a public pricing page.

**Out of scope (deferred):** Real payment gateway / billing (VNPay/Stripe), webhooks,
automatic tier upgrade after payment, multiple price variants per plan (12-month /
1-month / per-device). Upgrade CTAs route to a placeholder upgrade page for now; the
real checkout flow is built later. _(Implemented in [2026-06-30-payment-integration-design.md](./2026-06-30-payment-integration-design.md) and [2026-07-01-payment-integration-fe-design.md](./2026-07-01-payment-integration-fe-design.md))_

---

## 2. Decisions (locked during brainstorming)

| #   | Decision           | Choice                                                                                                                      |
| --- | ------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| 1   | Tier vs role       | **Tier is independent of role.** Role = "what your job allows"; tier = "which features are unlocked". Applies to all users. |
| 2   | Plan set           | **3 hierarchical plans: `free → premium → ultra`** (rank 0/1/2). New plan variants added later as extra `Plan` rows.        |
| 3   | Catalog data model | **Hướng B — explicit `PlanFeature` join matrix** (admin ticks which plan has which feature).                                |
| 4   | Scope              | Catalog + gating + upgrade UI + **public pricing/comparison page**. No real payment gateway.                                |
| 5   | Enforcement        | **Both client and server.** UI hides/locks + modal; API rejects via `requireFeature` chokepoint.                            |
| 6   | Catalog storage    | **DB, admin-editable via UI.** Feature _keys_ live in code (type-safety); enable/mapping lives in DB.                       |
| 7   | Upgrade UX         | **Inline lock badge + detail modal on click.**                                                                              |
| 8   | Price              | **Single price field per plan** for now.                                                                                    |
| 9   | Pricing route      | **`/pricing`** (public). `/account/payment` shows current plan + links to `/pricing`.                                       |
| 10  | Admin & tier       | **Admin bypasses tier (full entitlement).** Teacher/student gated by tier.                                                  |
| 11  | Test               | **Yes** — a small `tsx` test script for `getEntitlements` / `requireFeature`.                                               |

---

## 3. Data Model (Prisma — schema `littlehouse`)

> NOTE: actual DB schema is **`littlehouse`** (`schema.prisma:20`), table maps are
> plural snake_case (`users`, `courses`, …). CLAUDE.md is stale (says `mayguy`) and
> will be corrected as part of this work.

```prisma
model Plan {
  id          String        @id @default(cuid())
  key         String        @unique          // "free" | "premium" | "ultra"
  name        String                         // "Gói Premium"
  rank        Int                            // 0/1/2 — used to pick cheapest plan that unlocks a feature
  description String?
  priceAmount Int?                           // VNĐ; null = free
  badge       String?                        // "Tiết kiệm nhất" / "Phổ biến"
  order       Int           @default(0)      // display order on /pricing
  isActive    Boolean       @default(true)
  features    PlanFeature[]
  @@map("plans")
  @@schema("littlehouse")
}

model Feature {
  id          String        @id @default(cuid())
  key         String        @unique          // "download_excel" — stable, referenced by code
  name        String                         // "Tải Excel kết quả thi"
  description String?
  icon        String?                         // MUI icon name
  category    String?
  order       Int           @default(0)
  enabled     Boolean       @default(true)   // global soft-disable (locks for ALL plans incl. ultra)
  plans       PlanFeature[]
  @@map("features")
  @@schema("littlehouse")
}

model PlanFeature {
  id        String  @id @default(cuid())
  planId    String
  featureId String
  enabled   Boolean @default(true)           // the matrix tick
  plan      Plan    @relation(fields: [planId], references: [id], onDelete: Cascade)
  feature   Feature @relation(fields: [featureId], references: [id], onDelete: Cascade)
  @@unique([planId, featureId])
  @@map("plan_features")
  @@schema("littlehouse")
}
```

**`User.tier` linkage:** keep the existing `tier` string field; treat it as `Plan.key`
(default `"free"`). No column type change / user migration needed. Validate that `tier`
maps to an existing `Plan.key`.

**Migration:** non-destructive (3 new tables only) → apply with `npm run db:migrate`.
Run `npm run db:generate` after schema edit.

---

## 4. Server Core — `src/lib/entitlements.ts` (`"server-only"`)

- `getEntitlements(user): Promise<Set<string>>` — resolve `user.tier → Plan.key →
enabled PlanFeature.feature.key`, intersected with globally-`enabled` features.
  - **Admin bypass:** if `user.role === "admin"` → return all enabled feature keys.
  - **Anonymous / unknown tier:** fall back to the `free` plan (fail-closed).
- **Cache:** in-memory `Map<planKey, {keys, expiresAt}>` with short **TTL (60s)** +
  `invalidateEntitlements()` called by admin matrix writes. Avoids per-request DB hits;
  good enough for rarely-changing data on Vercel serverless (each instance self-heals
  within TTL). Redis upgrade path noted but not built.
- `requireFeature(req, featureKey)` — chokepoint parallel to `requirePermission`.
  - Allowed → returns context.
  - Denied → throws `FeatureError(403, { feature, requiredPlanKey })`, where
    `requiredPlanKey` = lowest-`rank` plan whose `PlanFeature.enabled` is true for that
    feature (the plan to upsell).
- `src/lib/api-helpers.ts`: `handleApiError` gains a `FeatureError` branch → HTTP 403,
  body `{ success: false, error, code: "FEATURE_LOCKED", feature, requiredPlan }`.

---

## 5. Client Core

- **Feature keys (type-safety):** `src/configs/features.ts` exports
  `FEATURES = { DOWNLOAD_EXCEL: "download_excel", … } as const` — _keys only_, not the
  mapping. Code calls `requireFeature(req, FEATURES.DOWNLOAD_EXCEL)`.
- **Entitlement provider:** server resolves the user's entitlement key set and injects it
  via an `EntitlementProvider` (mirrors how `AuthProvider` injects the user). Guards
  hydration with the project's `mounted` pattern.
- `useFeature(key) → { allowed, requiredPlan }`.
- `<FeatureGate feature={FEATURES.X}>…</FeatureGate>`:
  - allowed → render children.
  - locked → render **inline lock badge** (lock icon + plan label). Click → opens
    `<UpgradeModal feature requiredPlan />` linking to `/pricing?highlight=<planKey>&feature=<key>`.
- **API interceptor:** a shared fetch wrapper detects `code === "FEATURE_LOCKED"` in a
  403 body and auto-opens `UpgradeModal`. So even if a UI surface forgets to gate, the
  server still blocks and the same modal still appears.

---

## 6. Pricing Page — `/pricing` (public)

- `src/app/pricing/page.tsx` reads active `Plan`s (by `order`) + `Feature`s +
  `PlanFeature` → renders an **Azota-style comparison matrix**: one column per plan, one
  row per feature, ✓/– from `PlanFeature.enabled`. The user's current plan is marked
  "Gói của bạn".
- All `UpgradeModal` CTAs route here, optionally with `?highlight=<planKey>&feature=<key>`.
- "Nâng cấp" button → routes to a **placeholder upgrade/payment page** (real checkout
  built later). For now: a simple "coming soon / contact admin" screen.
- `/account/payment`: shows the user's current plan + a link to `/pricing` (stays a
  placeholder for the future checkout flow).

---

## 7. Admin — `src/app/admin/plans/` (`AuthGuard roles={["admin"]}`)

- CRUD `Plan` (name, rank, price, badge, order, active).
- CRUD `Feature` (key, name, description, icon, category, order, enabled).
- **Plan × Feature tick matrix** → writes `PlanFeature`; on save calls
  `invalidateEntitlements()`.
- APIs: `/api/admin/plans`, `/api/admin/features`, `/api/admin/plan-features` — all via
  `requireAdmin` + `handleApiError`, **writing `AdminAuditLog`** on matrix changes.
  Routes set `runtime = "nodejs"` and `dynamic = "force-dynamic"` per convention.

---

## 8. Seed — `prisma/seed.ts`

Seed 3 plans (`free`/`premium`/`ultra`, ranks 0/1/2) + a reference feature set + the
default tick matrix. **This list is reference-only** — tailored to a Coursera-style
course platform (not Azota), illustrative so the admin UI has realistic data. Add/edit/
remove freely later via the admin matrix.

> **Superseded (2026-06-30):** quantitative limits ARE now supported — features are typed
> (`boolean | number | enum`) with per-plan values in `PlanFeature.value`. The device limit
> moved from `src/lib/device-limit.ts` into the catalog as the numeric `device_limit` feature.
> See `docs/superpowers/specs/2026-06-30-centralized-feature-management-design.md`. The note
> below describes the original boolean-only model.
>
> The `PlanFeature` matrix is **boolean** (✓ = has / – = doesn't). Purely _quantitative_
> limits (e.g. max number of courses, device count) are NOT expressed as matrix cells —
> device limits already live in `src/lib/device-limit.ts` keyed by tier
> (`free: 2, premium: 5, ultra: 10` suggested). Where a quantity matters, model it as a
> discrete boolean feature instead (e.g. `unlimited_courses`).

**Reference plans**

| key       | name         | rank | priceAmount | badge    |
| --------- | ------------ | ---- | ----------- | -------- |
| `free`    | Gói Miễn phí | 0    | `null`      | –        |
| `premium` | Gói Premium  | 1    | 99 000      | Phổ biến |
| `ultra`   | Gói Ultra    | 2    | 199 000     | Tốt nhất |

**Reference feature matrix** (key · category · free / premium / ultra)

> **Trimmed (D-98, 2026-06-30):** the seed and the `FEATURES` const were reduced to the
> single feature **actually gated in code** (`rich_editor_math`, used by the math toolbar
> button). The larger illustrative catalog that originally lived here was removed — extra
> catalog/display-only features are added at runtime via the admin matrix (`/admin/plans`),
> not in the seed or `features.ts`. See the original list in git history if needed.

| key                | category  | feature (vi)                                                      | free | premium | ultra |
| ------------------ | --------- | ----------------------------------------------------------------- | :--: | :-----: | :---: |
| `rich_editor_math` | Giảng dạy | Soạn nội dung nâng cao: công thức toán / ký hiệu / màu sắc (D-89) |  –   |    ✓    |   ✓   |

Every `Feature.key` **gated in code** is also added to the `FEATURES` const in
`src/configs/features.ts` for type-safe references. Display-only catalog features (no code
branch) live only in the DB and do not need a `FEATURES` entry.

---

## 9. Edge Cases & Fallbacks

- `user.tier` → missing `Plan.key` ⇒ treat as `free` (fail-closed).
- Anonymous ⇒ `free` entitlements.
- `Feature.enabled = false` ⇒ locked for **all** plans, incl. ultra.
- Admin role ⇒ full entitlement (bypass tier).
- Serverless cache: 60s TTL + write-time invalidation on the writing instance.

---

## 10. Testing

- No test runner in the project. Keep `npm run lint` + `npm run build` green.
- Add a `tsx` test script (e.g. `scripts/test-entitlements.ts`) exercising
  `getEntitlements` and `requireFeature`: free/premium/ultra resolution, admin bypass,
  anonymous fallback, globally-disabled feature, and `requiredPlanKey` selection.

---

## 11. Documentation Updates (part of this work)

- Correct `CLAUDE.md` to current reality (schema `littlehouse`, current models — at least
  the sections touched).
- Add a **Decision Log** entry in `docs/learning-platform-redesign.md` for this system.
- Update `docs/auth.md` to distinguish **role-based RBAC** vs **tier-based entitlement**.
