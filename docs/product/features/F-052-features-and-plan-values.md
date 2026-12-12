# F-052 Features & Plan Values

Domain: Commercial
Status: as-is (verified 2026-12-12)

## Summary

Gated capabilities follow a split ownership model (`D-99`, `D-200`): `FEATURE_REGISTRY` in `src/configs/features.ts` is the code-owned source of truth for which features exist, their `valueType` (`boolean | number | enum`), fail-closed `default`, `options`, `unit`, and `FeatureCategory` grouping (`FEATURE_CATEGORY_ORDER`), while `PlansManager` (`/admin/plans`) reads labels from i18n (`features.names.*`). The database (`Feature` and `PlanFeature`) owns per-plan overrides and global `enabled` flags, editable by admins via `PUT /api/admin/plan-features` and `/api/admin/features*`; however, `/pricing` (`PricingPage`) still reads `Feature.name` and `order` from the DB (`OQ-052-1`). For server/client gates (`getCatalog()`), deleting or disabling a DB `Feature` row degrades `number`/`enum` plans to `meta.default` (and `boolean` plans to `false` via `cell?.enabled === true`) rather than vanishing (`D-99`), whereas `/pricing` filters `enabled: true` so a disabled row vanishes from the comparison table. `DELETE /api/admin/features/{id}` refuses with `409` for any key still in `FEATURE_REGISTRY`. On `/admin/plans` (`PlansManager`), feature definitions are read-only; per-plan cells are editable.

## Roles

| Role          | Access                                                                                                                                                                         |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| student       | see S-052-5, S-052-12, S-052-16 (403 on `/api/admin/features*` and `/api/admin/plan-features`; subject to `getCatalog` / `/pricing` visibility)                                |
| teacher-owner | not applicable — course ownership grants no admin feature-catalog access; see teacher                                                                                          |
| co-teacher    | not applicable — co-teacher status grants no admin feature-catalog access; see teacher                                                                                         |
| admin         | see S-052-1, S-052-2, S-052-3, S-052-4, S-052-6, S-052-7, S-052-8, S-052-9, S-052-10, S-052-11, S-052-13, S-052-14, S-052-15, S-052-17, S-052-18, S-052-19, S-052-20, S-052-21 |
| teacher       | see S-052-5, S-052-12, S-052-16 (403 on `/api/admin/features*` and `/api/admin/plan-features`; subject to `getCatalog` / `/pricing` visibility)                                |
| anonymous     | see S-052-5 (401 unpinned on `/api/admin/features*` and `/api/admin/plan-features`)                                                                                            |

## Rules

- **BR-052-1:** `FEATURE_REGISTRY` (`src/configs/features.ts`) is the authoritative list of gated features (`boolean | number | enum`, fail-closed `default` equal to the free baseline, `category: FeatureCategory`, optional `options` and `unit`); adding a key requires updating `FEATURE_REGISTRY`, `prisma/seed-content/plans.ts`, and `features.names` (plus `features.units` if `unit` is set) in both `vi.ts` and `en.ts`. Compile-time `satisfies Record<FeatureKey, string>` is enforced via typecheck, while no `.github/` workflow runs `npm run test:features` (`scripts/check-feature-sync.ts`) in CI (`OQ-052-2`).
  Evidence:
  - decision: D-99
  - decision: D-200
  - code: src/configs/features.ts#FEATURE_REGISTRY
  - code: scripts/check-feature-sync.ts#registryKeys
- **BR-052-2:** `GET /api/admin/features` and `POST /api/admin/features` run `requireAdmin(req)` (`401`/`403`) first; `GET` returns `Feature` rows ordered by `order` ascending, while `POST` parses `featureCreateSchema` (`400` on invalid `key` `/^[a-z0-9_]+$/` or empty `name`; `409 P2002` on duplicate `key` — field routing to `field: "key"` depends on Prisma `meta.target`, which the Prisma 7 driver adapter omits, see `#49`), creates the row, calls `invalidateEntitlements()`, and logs `feature.create` to `AdminAuditLog`.
  Evidence:
  - endpoint: GET /api/admin/features
  - endpoint: POST /api/admin/features
  - code: src/app/api/admin/features/route.ts#GET
  - code: src/app/api/admin/features/route.ts#POST
  - code: src/lib/validation.ts#featureCreateSchema
  - test: src/app/api/admin/features/route.test.ts › GET /api/admin/features › lists features by order
  - test: src/app/api/admin/features/route.test.ts › POST /api/admin/features › creates a feature and invalidates entitlements
- **BR-052-3:** `PATCH /api/admin/features/{id}` runs `requireAdmin(req)`, parses `featureUpdateSchema` (`400`), updates `Feature` (`404 P2025` if missing; `409 P2002` on duplicate `key` — field routing depends on Prisma `meta.target`, which the Prisma 7 driver adapter omits, see `#49`), calls `invalidateEntitlements()`, and logs `feature.update` to `AdminAuditLog`. Changing `name` or `order` changes the public `/pricing` label and row order (`PricingPage` queries `prisma.feature.findMany({ where: { enabled: true }, orderBy: { order: "asc" } })` and passes `name: f.name`, which is seeded in Vietnamese), and setting `enabled: false` removes the row from `/pricing` (`OQ-052-1`), whereas `PlansManager` reads ``t(`features.names.${key}`)`` and ignores DB `name`/`icon`/`order`/`category`. `PATCH` `key` on a registry feature orphans its cells; the gate falls back to `false`/`meta.default`. `PATCH` `valueType` leaves gates unchanged (`getCatalog` uses `def.type`) but changes `PUT /api/admin/plan-features` validation and `/pricing` cell rendering.
  Evidence:
  - decision: D-200
  - endpoint: PATCH /api/admin/features/{id}
  - code: src/app/api/admin/features/[id]/route.ts#PATCH
  - code: src/app/pricing/page.tsx#PricingPage
  - code: src/app/pricing/PricingTable.tsx#PricingTable
  - code: src/app/admin/plans/PlansManager.tsx#PlansManager
  - test: src/app/api/admin/features/[id]/route.test.ts › PATCH /api/admin/features/[id] › updates a feature
- **BR-052-4:** `DELETE /api/admin/features/{id}` runs `requireAdmin(req)`, loads the `Feature` (`404` if missing), checks `featureDef(existing.key)` and returns `409` if the key is still declared in `FEATURE_REGISTRY`, and otherwise deletes the row (cascading `PlanFeature` rows via `onDelete: Cascade`), calls `invalidateEntitlements()`, and logs `feature.delete` to `AdminAuditLog`.
  Evidence:
  - endpoint: DELETE /api/admin/features/{id}
  - code: src/app/api/admin/features/[id]/route.ts#DELETE
  - test: src/app/api/admin/features/[id]/route.test.ts › DELETE /api/admin/features/[id] › refuses (409) to delete a code-referenced feature key
  - test: src/app/api/admin/features/[id]/route.test.ts › DELETE /api/admin/features/[id] › deletes a feature whose key is NOT in the registry
- **BR-052-5:** `PUT /api/admin/plan-features` runs `requireAdmin(req)`, parses `planFeatureSetSchema` (`400`), loads `Feature` (`404` if missing — `planId` is not pre-checked, so a missing `planId` fails on FK constraint `P2003` as `500`), validates `value` by `valueType` (`number` checks `Number.isFinite(Number.parseInt(value, 10))`, which accepts `"12abc"`, `"1.5"`, and negative strings such as `"-5"`, storing the raw string; `enum` checks DB `enumOptions.includes(value)` rather than `FEATURE_REGISTRY.options`; `boolean` normalizes `value` to `null`), upserts `PlanFeature` on `(planId, featureId)`, calls `invalidateEntitlements()`, and logs `plan_feature.set` to `AdminAuditLog`. `invalidateEntitlements()` clears only the current serverless instance's 60s cache (`getCatalog`), so other instances can remain stale for up to `60_000` ms.
  Evidence:
  - endpoint: PUT /api/admin/plan-features
  - code: src/app/api/admin/plan-features/route.ts#PUT
  - code: src/lib/validation.ts#planFeatureSetSchema
  - code: src/lib/entitlements.ts#invalidateEntitlements
  - test: src/app/api/admin/plan-features/route.test.ts › PUT /api/admin/plan-features › upserts a boolean cell (value normalized to null)
  - test: src/app/api/admin/plan-features/route.test.ts › PUT /api/admin/plan-features › rejects a non-integer number value (400)
  - test: src/app/api/admin/plan-features/route.test.ts › PUT /api/admin/plan-features › rejects an enum value outside the feature's options (400)
- **BR-052-6:** `PlansManager` (`/admin/plans`) pairs each `FEATURE_REGISTRY` entry (ordered by `FEATURE_CATEGORY_ORDER`) with its DB `Feature` row by `key`, skips unseeded registry keys, and renders only per-plan cell editors (`ModernToggle` for booleans with optimistic update + rollback on error; `ModernTextField` on `onBlur` for numbers; `ModernTextField` `select` for enums, where clearing sets `enabled: false, value: null` to inherit the default).
  Evidence:
  - decision: D-99
  - code: src/app/admin/plans/PlansManager.tsx#PlansManager
  - test: src/app/admin/plans/PlansManager.test.tsx › PlansManager › toggles a boolean feature cell for a plan
  - test: src/app/admin/plans/PlansManager.test.tsx › PlansManager › edits a number feature cell on blur
  - test: src/app/admin/plans/PlansManager.test.tsx › PlansManager › edits an enum feature cell via select

## Scenarios

### S-052-1 Admin lists features on GET /api/admin/features

Role: admin
Given an authenticated `admin`
When requesting `GET /api/admin/features`
Then `requireAdmin` passes and the route returns `200` with all `Feature` rows ordered by `order` ascending
Evidence:

- code: src/app/api/admin/features/route.ts#GET
- test: src/app/api/admin/features/route.test.ts › GET /api/admin/features › lists features by order

### S-052-2 Admin creates a feature row on POST /api/admin/features

Role: admin
Given an authenticated `admin`
When posting valid `{ key, name, ... }` to `POST /api/admin/features` (`400` on invalid `key` or missing `name`; `409 P2002` on duplicate `key` — field routing depends on `meta.target`, omitted by the Prisma 7 driver adapter, see `#49`)
Then `Feature` is created, `invalidateEntitlements()` runs, `AdminAuditLog` records `feature.create`, and `201` is returned
Evidence:

- code: src/app/api/admin/features/route.ts#POST
- test: src/app/api/admin/features/route.test.ts › POST /api/admin/features › creates a feature and invalidates entitlements
- test: src/app/api/admin/features/route.test.ts › POST /api/admin/features › returns 400 on an invalid key (zod)

### S-052-3 Admin updates a feature row on PATCH /api/admin/features/{id}

Role: admin
Given an existing `Feature` and an authenticated `admin`
When sending valid `featureUpdateSchema` fields to `PATCH /api/admin/features/{id}` (`404 P2025` if missing)
Then `Feature` is updated, `invalidateEntitlements()` runs, `AdminAuditLog` records `feature.update`, and `200` is returned
Evidence:

- code: src/app/api/admin/features/[id]/route.ts#PATCH
- test: src/app/api/admin/features/[id]/route.test.ts › PATCH /api/admin/features/[id] › updates a feature

### S-052-4 Admin cannot delete a code-referenced feature (409), checked after 404

Role: admin
Given an authenticated `admin` calling `DELETE /api/admin/features/{id}`
When `id` is missing (`404` checked first), the feature's `key` is present in `FEATURE_REGISTRY` (`409`), or the `key` is absent from `FEATURE_REGISTRY` (`200`)
Then missing rows return `404`, registry-referenced features return `409`, and orphan rows are deleted (cascading `PlanFeature`), calling `invalidateEntitlements()` and logging `feature.delete`
Evidence:

- code: src/app/api/admin/features/[id]/route.ts#DELETE
- test: src/app/api/admin/features/[id]/route.test.ts › DELETE /api/admin/features/[id] › refuses (409) to delete a code-referenced feature key
- test: src/app/api/admin/features/[id]/route.test.ts › DELETE /api/admin/features/[id] › returns 404 when the feature is missing
- test: src/app/api/admin/features/[id]/route.test.ts › DELETE /api/admin/features/[id] › deletes a feature whose key is NOT in the registry

### S-052-5 Non-admin or anonymous caller rejected on /api/admin/features* and /api/admin/plan-features (401 unpinned / 403)

Role: anonymous, student, teacher
Given an unauthenticated caller or a `student`/`teacher` requesting `/api/admin/features*` or `PUT /api/admin/plan-features`
When `requireAdmin` runs before validation or DB reads
Then the route returns `401` (anonymous; unpinned in tests — cited tests only mock `403` from `requireAdmin`) or `403` (`student`/`teacher`)
Evidence:

- code: src/app/api/admin/features/route.ts#GET
- code: src/app/api/admin/features/[id]/route.ts#PATCH
- code: src/app/api/admin/plan-features/route.ts#PUT
- test: src/app/api/admin/features/route.test.ts › GET /api/admin/features › maps a 403 from requireAdmin
- test: src/app/api/admin/features/[id]/route.test.ts › PATCH /api/admin/features/[id] › maps a 403 from requireAdmin

### S-052-6 Admin sets a boolean cell on PUT /api/admin/plan-features (idempotent upsert)

Role: admin
Given an authenticated `admin` and an existing boolean `Feature`
When calling `PUT /api/admin/plan-features` with `{ planId, featureId, enabled, value }`
Then `value` is normalized to `null`, `PlanFeature` is upserted on `(planId, featureId)`, `invalidateEntitlements()` runs, `AdminAuditLog` records `plan_feature.set`, and `200` is returned
Evidence:

- code: src/app/api/admin/plan-features/route.ts#PUT
- test: src/app/api/admin/plan-features/route.test.ts › PUT /api/admin/plan-features › upserts a boolean cell (value normalized to null)

### S-052-7 Admin sets a number cell on PUT /api/admin/plan-features

Role: admin
Given an authenticated `admin` and an existing `number` `Feature`
When calling `PUT /api/admin/plan-features` with `{ planId, featureId, enabled: true, value: "30" }` (or `value: null` to clear)
Then `PlanFeature` is upserted with `value: "30"` (or `null`), `invalidateEntitlements()` runs, and `200` is returned
Evidence:

- code: src/app/api/admin/plan-features/route.ts#PUT
- test: src/app/api/admin/plan-features/route.test.ts › PUT /api/admin/plan-features › upserts a number cell with an integer-string value

### S-052-8 Admin sets an enum cell on PUT /api/admin/plan-features

Role: admin
Given an authenticated `admin` and an existing `enum` `Feature` with `enumOptions`
When calling `PUT /api/admin/plan-features` with a `value` inside `enumOptions` (or `null`)
Then `PlanFeature` is upserted with that `value`, `invalidateEntitlements()` runs, and `200` is returned
Evidence:

- code: src/app/api/admin/plan-features/route.ts#PUT

### S-052-9 Invalid number/enum value, missing fields, or missing feature on PUT /api/admin/plan-features (400 / 404)

Role: admin
Given an authenticated `admin` calling `PUT /api/admin/plan-features`
When `planId` or `featureId` is missing (`400` zod), `featureId` does not exist (`404`), a `number` feature receives non-integer `"abc"` (`400`), or an `enum` feature receives a value outside `enumOptions` (`400`)
Then the route rejects before upserting `PlanFeature`
Evidence:

- code: src/app/api/admin/plan-features/route.ts#PUT
- test: src/app/api/admin/plan-features/route.test.ts › PUT /api/admin/plan-features › rejects a non-integer number value (400)
- test: src/app/api/admin/plan-features/route.test.ts › PUT /api/admin/plan-features › rejects an enum value outside the feature's options (400)
- test: src/app/api/admin/plan-features/route.test.ts › PUT /api/admin/plan-features › returns 404 when the feature is missing
- test: src/app/api/admin/plan-features/route.test.ts › PUT /api/admin/plan-features › returns 400 on a missing planId (zod)

### S-052-10 Admin toggles boolean cells in PlansManager with rollback on failure

Role: admin
Given an `admin` on `/admin/plans` (`PlansManager`)
When toggling a boolean feature cell
Then `PlansManager` optimistically updates the switch, sends `PUT /api/admin/plan-features`, shows a success toast on `200`, and rolls the switch back on failure
Evidence:

- code: src/app/admin/plans/PlansManager.tsx#PlansManager
- test: src/app/admin/plans/PlansManager.test.tsx › PlansManager › toggles a boolean feature cell for a plan

### S-052-11 Admin edits numeric or enum cells in PlansManager

Role: admin
Given an `admin` on `/admin/plans` (`PlansManager`)
When changing a numeric cell (persisted on `onBlur`, cleared when empty) or selecting an enum option (persisted immediately)
Then `PlansManager` sends `PUT /api/admin/plan-features` with `enabled: trimmed !== ""` and `value: trimmed || null`
Evidence:

- code: src/app/admin/plans/PlansManager.tsx#PlansManager
- test: src/app/admin/plans/PlansManager.test.tsx › PlansManager › edits a number feature cell on blur
- test: src/app/admin/plans/PlansManager.test.tsx › PlansManager › clears a number feature cell's value (blur to empty) to fall back to inherit
- test: src/app/admin/plans/PlansManager.test.tsx › PlansManager › edits an enum feature cell via select

### S-052-12 Disabled DB feature degrades to baseline in gates and vanishes on /pricing

Role: student, teacher
Given a `Feature` row with `enabled: false` in Postgres
When `getCatalog()` loads gates vs `PricingPage` renders `/pricing`
Then `getCatalog()` excludes its `PlanFeature` cells so `planValue` returns `false` for booleans (`cell?.enabled === true`) and `meta.default` for numbers/enums without dropping the key from `Catalog`, while `PricingPage` (`where: { enabled: true }`) hides the row completely
Evidence:

- decision: D-99
- code: src/lib/entitlements.ts#getCatalog
- code: src/lib/entitlements-core.ts#resolveValue
- code: src/app/pricing/page.tsx#PricingPage

### S-052-13 Non-registry feature created by admin is advertised on /pricing but never enforced (OQ-052-1)

Role: admin
Given an `admin` creates an enabled `Feature` whose `key` is not in `FEATURE_REGISTRY` and assigns it to plans
When `/pricing` renders and server/client gates run
Then `PricingPage` displays the non-registry feature row on `/pricing`, while `getCatalog()` (built from `FEATURE_REGISTRY`) omits it so no gate enforces it (`OQ-052-1`)
Evidence:

- code: src/app/pricing/page.tsx#PricingPage
- code: src/lib/entitlements.ts#getCatalog

### S-052-14 PATCH /api/admin/features/{id} name changes public /pricing label (OQ-052-1)

Role: admin
Given an `admin` calling `PATCH /api/admin/features/{id}` with `{ name: "Custom Label", order: 1 }`
When `PricingPage` renders `/pricing`
Then `/pricing` renders `"Custom Label"` at the updated `order`, while `PlansManager` continues reading `t("features.names.${key}")` (`OQ-052-1`)
Evidence:

- code: src/app/api/admin/features/[id]/route.ts#PATCH
- code: src/app/pricing/page.tsx#PricingPage
- code: src/app/admin/plans/PlansManager.tsx#PlansManager

### S-052-15 PATCH /api/admin/features/{id} key orphans cells; valueType leaves gates unchanged

Role: admin
Given an existing `Feature` whose `key` is in `FEATURE_REGISTRY`
When an `admin` updates `key` or `valueType` via `PATCH /api/admin/features/{id}`
Then `PATCH` `key` on a registry feature orphans its cells; the gate falls back to `false`/`meta.default`. `PATCH` `valueType` leaves gates unchanged (`getCatalog` uses `def.type`) but changes `PUT /api/admin/plan-features` validation and `/pricing` cell rendering
Evidence:

- code: src/app/api/admin/features/[id]/route.ts#PATCH
- code: src/lib/entitlements.ts#getCatalog

### S-052-16 Disabled DB feature locks paid users at gates and disappears from /pricing

Role: student, teacher
Given a `Feature` updated to `enabled: false` via `PATCH /api/admin/features/{id}`
When a paid user hits a server gate and visits `/pricing`
Then the gate locks/falls back to `false` or `meta.default` and `/pricing` omits the feature row
Evidence:

- code: src/app/api/admin/features/[id]/route.ts#PATCH
- code: src/lib/entitlements.ts#getCatalog
- code: src/app/pricing/page.tsx#PricingPage

### S-052-17 PUT /api/admin/plan-features with unknown planId returns 500 (P2003)

Role: admin
Given an authenticated `admin` calling `PUT /api/admin/plan-features` with an existing `featureId` and a non-existent `planId`
When `prisma.planFeature.upsert` executes without pre-checking `planId`
Then Postgres throws FK constraint `P2003`, which `handleApiError` does not map and returns `500`
Evidence:

- code: src/app/api/admin/plan-features/route.ts#PUT
- code: src/lib/api-helpers.ts#handleApiError

### S-052-18 PUT /api/admin/plan-features accepts "12abc", "1.5", and negative number strings

Role: admin
Given an authenticated `admin` calling `PUT /api/admin/plan-features` on a `number` feature
When `value` is `"12abc"`, `"1.5"`, or `"-5"`
Then `Number.isFinite(Number.parseInt(value, 10))` passes, storing the raw string (`PricingTable` displays it raw; `"-5"` parsed as `-5` causes `requireWithin` to block at `current >= -5`)
Evidence:

- code: src/app/api/admin/plan-features/route.ts#PUT
- code: src/lib/entitlements.ts#requireWithin

### S-052-19 Enum value in DB enumOptions but absent from FEATURE_REGISTRY degrades at gate

Role: admin
Given an `enum` `Feature` whose DB `enumOptions` contains a value not present in `FEATURE_REGISTRY[key].options`
When an `admin` saves that value via `PUT /api/admin/plan-features`
Then `PUT` succeeds (`200`) because it validates against DB `enumOptions`, while `resolveValue` (`def.options ?? db?.enumOptions`) rejects it and degrades to `meta.default`
Evidence:

- code: src/app/api/admin/plan-features/route.ts#PUT
- code: src/lib/entitlements.ts#getCatalog
- code: src/lib/entitlements-core.ts#resolveValue
- test: src/lib/entitlements.test.ts › tier-string variants (auth hooks, no request) › degrades a stale enum DB value that the registry no longer offers

### S-052-20 DELETE /api/admin/features/{id} checks 404 before 409 registry guard

Role: admin
Given an authenticated `admin` calling `DELETE /api/admin/features/{id}`
When the row does not exist
Then `findUnique` returns `null` and the route returns `404` before calling `featureDef()`
Evidence:

- code: src/app/api/admin/features/[id]/route.ts#DELETE
- test: src/app/api/admin/features/[id]/route.test.ts › DELETE /api/admin/features/[id] › returns 404 when the feature is missing

### S-052-21 Multi-instance catalog cache stays stale for up to 60s after admin edit

Role: admin
Given multiple serverless instances caching `getCatalog()` with `TTL_MS = 60_000`
When an `admin` mutates a plan, feature, or matrix cell on one instance
Then `invalidateEntitlements()` clears only that instance's in-memory `cache`; other instances keep serving the previous catalog for up to `60_000` ms
Evidence:

- code: src/lib/entitlements.ts#getCatalog
- code: src/lib/entitlements.ts#invalidateEntitlements

## Endpoints

| Method & Path                   | Purpose                                                         |
| ------------------------------- | --------------------------------------------------------------- |
| GET /api/admin/features         | List all `Feature` rows ordered by `order` ascending            |
| POST /api/admin/features        | Create a `Feature` row and invalidate entitlement cache         |
| PATCH /api/admin/features/{id}  | Update a `Feature` row and invalidate entitlement cache         |
| DELETE /api/admin/features/{id} | Delete an orphan `Feature` row (`409` if in `FEATURE_REGISTRY`) |
| PUT /api/admin/plan-features    | Idempotent upsert of one `(planId, featureId)` matrix cell      |

## UI surfaces

- **admin:** On `/admin/plans` (`AdminPlansPage` → `PlansManager`), feature definitions are read-only; per-plan cells are editable.
  Evidence:
  - code: src/app/admin/plans/page.tsx#AdminPlansPage
  - code: src/app/admin/plans/PlansManager.tsx#PlansManager

## Data

- `Feature`
- `PlanFeature`

## Open questions

- **OQ-052-1:** `/pricing` (`PricingPage`) reads `Feature.name`, `order`, and fallback `category` from the DB (seeded in Vietnamese, so `en` visitors see Vietnamese labels), and an admin-created non-registry `Feature` is advertised on `/pricing` even though `getCatalog()` builds from `FEATURE_REGISTRY` and never enforces it. Contradicts `.agents/skills/entitlements/SKILL.md` (DB `name/icon/order/category` columns are legacy/unused by the UI; names live in i18n `features.names.*`) and `decision: D-200`. Tracked in #120.
- **OQ-052-2:** `decision: D-200` states that CI runs `check-feature-sync.ts` (`npm run test:features`), but no workflow in `.github/` runs `npm run test:features`. Tracked in #121.
