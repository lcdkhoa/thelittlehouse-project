# F-053 Effective Tier & Gate Mechanism

Domain: Commercial
Status: as-is (verified 2026-12-12)

## Summary

`effectiveTier` (`src/lib/subscription-core.ts`) resolves a user's active plan key from `User.tier` and `User.tierExpiresAt`: paid tiers remain effective while `now < tierExpiresAt` (`"active"`) and through the 7-day Vietnam-time grace period (`"grace"`, ending `23:59:59.999` on day `+7`), then fall back to `"free"` (`D-472`; see `OQ-051-1` if the underlying `Plan` is deactivated, deleted, or renamed). Server gates in `src/lib/entitlements.ts` and `withFeature` (`src/lib/with-feature.ts`) load a 60-second TTL-cached `Catalog` (`getCatalog`), resolve typed values (`resolveValue` / `hasFeature` in `src/lib/entitlements-core.ts`), and throw `FeatureError` (`403`, `code: "FEATURE_LOCKED"` via `handleApiError`). Authoring capabilities resolve on the course **owner's** tier via `requireFeatureForTier` / `requireWithinForTier` with opt-in `{ isAdmin }` (`D-487`), mirrored on `/teach` pages by `OwnerEntitlementProvider` + `buildOwnerSnapshot` (`D-219`), while actor-scoped gates use `requireFeature` / `requireWithin` and `EntitlementProvider` (`useFeature`, `useLimit`, `useFeatureValue`, `FeatureGate`, `ModernPremiumFeature`, `UpgradeModal`). Disable/clear paths stay ungated for `module_access_lock`, `quiz_proctoring`, and `customize_appearance` (`bgType: "none"`), with `course_certificate` as the known exception (`F-035 OQ-035-2` / `#83`).

## Roles

| Role          | Access                                                                                                                                                        |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-053-1, S-053-3, S-053-10, S-053-12 (actor-tier gates; `device_limit` via Better Auth hooks)                                                             |
| teacher-owner | see S-053-1, S-053-3, S-053-4, S-053-7, S-053-8, S-053-9, S-053-10, S-053-11, S-053-12, S-053-13, S-053-15, S-053-17, S-053-19 (owner + actor + disable open) |
| co-teacher    | see S-053-6, S-053-7, S-053-11, S-053-12, S-053-14 (authoring gates resolve on course owner's tier via `requireFeatureForTier` + `OwnerEntitlementContext`)   |
| admin         | see S-053-5, S-053-6, S-053-7, S-053-12, S-053-16, S-053-18 (actor/owner boolean gates use `adminValue`; `requireWithinForTier` returns early; seats exempt)  |
| teacher       | see S-053-1, S-053-3, S-053-4, S-053-10, S-053-12, S-053-13, S-053-15, S-053-19 (actor-tier gates on `/api/courses` and bank)                                 |
| anonymous     | see S-053-2, S-053-3 (null session resolves to `"free"` baseline)                                                                                             |

## Rules

- **BR-053-1:** `subscriptionPhase(tier, expiresAt, now)` (`src/lib/subscription-core.ts`) returns `"free"` when `tier` is null/`"free"` or `now > graceEndsAt(expiresAt)`, `"active"` when `expiresAt` is null (legacy/perpetual defensive arm; new paid grants always set `tierExpiresAt` per `D-184`, while the unwrapped `/api/auth/admin/update-user` bypass is tracked in `#114`, see F-049) or `now < expiresAt`, and `"grace"` for `expiresAt <= now <= graceEndsAt(expiresAt)` (`GRACE_DAYS = 7`, ending `23:59:59.999` `Asia/Ho_Chi_Minh` on day `+7`, `D-472`). `subscriptionPhase` has no `isDemo` arm, so a demo user reads `"grace"` until the cron downgrades them. `effectiveTier` returns `"free"` when phase is `"free"` and `tier` otherwise.
  Evidence:
  - decision: D-184
  - decision: D-472
  - code: src/lib/subscription-core.ts#subscriptionPhase
  - code: src/lib/subscription-core.ts#effectiveTier
  - code: src/lib/subscription-core.ts#graceEndsAt
  - test: src/lib/subscription-core.test.ts › subscriptionPhase / effectiveTier — biên ân hạn › free / null tier ⇒ free; tier trả phí + expiresAt null ⇒ active
  - test: src/lib/subscription-core.test.ts › ân hạn cuối ngày giờ VN (D-472) › subscriptionPhase tại biên 23:59:59.999 và 00:00:00.000 giờ VN
- **BR-053-2:** `getCatalog()` (`src/lib/entitlements.ts`) caches active `Plan`s, globally-enabled `Feature`s, and `PlanFeature` cells in memory for `60_000` ms (`TTL_MS`); admin writes call `invalidateEntitlements()` to drop the cache on the current instance. Unknown `planKey`s fall back to `"free"`, and unknown `featureKey`s fail closed to `false`.
  Evidence:
  - decision: D-99
  - code: src/lib/entitlements.ts#getCatalog
  - code: src/lib/entitlements.ts#invalidateEntitlements
  - code: src/lib/entitlements-core.ts#resolveValue
  - test: src/lib/entitlements.test.ts › getCatalog › caches within the TTL — a second call does not re-query
  - test: src/lib/entitlements.test.ts › getCatalog › re-queries after invalidateEntitlements
  - test: src/lib/entitlements-core.test.ts › resolveValue — fallbacks › unknown plan key falls back to the free baseline
- **BR-053-3:** Actor-tier server gates (`requireFeature`, `getLimit`, `getFeatureValue`, `requireWithin`, and `withFeature` HOF) resolve on `userFrom(user)` (`effectiveTier` + `isAdmin: user?.role === "admin"`); for `admin`, `resolveValue` computes `adminValue` (boolean union across active plans, number max at least `default`, enum top-rank plan) — so if no active plan enables a feature or the feature is disabled, even `admin` is blocked — and blocked requests throw `FeatureError`, mapped by `handleApiError` to `403 { success: false, error, code: "FEATURE_LOCKED", feature, requiredPlan, limit?, current?, trashedMb? }`.
  Evidence:
  - decision: D-99
  - code: src/lib/entitlements.ts#requireFeature
  - code: src/lib/entitlements.ts#requireWithin
  - code: src/lib/with-feature.ts#withFeature
  - code: src/lib/api-helpers.ts#handleApiError
  - test: src/lib/entitlements.test.ts › requireFeature (boolean gate) › admin bypasses the gate
  - test: src/lib/entitlements.test.ts › requireWithin (quota gate) › throws FEATURE_LOCKED at or above the limit with limit/current details
- **BR-053-4:** Owner-tier server gates (`requireFeatureForTier(tier, key, opts?)`, `requireWithinForTier(tier, key, current, opts?)`) resolve on the course owner's effective tier (`D-219`) and opt into admin handling **only** when the caller explicitly passes `{ isAdmin: true }` (`D-487`); omitting `opts.isAdmin` blocks admins. On `requireFeatureForTier`, `{ isAdmin: true }` resolves `adminValue` (most generous across active plans — still blocked if disabled or enabled on no active plan), whereas `requireWithinForTier` returns early when `opts?.isAdmin === true`. Requestless helpers (`getLimitForTier`, `hasFeatureForTier`, `getFeatureValueForTier`) take no `isAdmin` flag, and class seats (`src/lib/class-seats.ts`, F-001) intentionally remain capped on the owner's plan even for admins. Examples of owner-tier gates live in their own domain specs (F-006 `live_sessions`, F-009 `module_access_lock`, F-013 `quiz_media` / `interactive_chart` / `quiz_random_pool`, F-017 `grading_rubric` / `max_assignments_per_course`, F-025 `course_backup_restore`, F-032 `announcement_email`; `course_certificate` is actor-tier via `requireCertOwner`, F-035).
  Evidence:
  - decision: D-219
  - decision: D-487
  - code: src/lib/cert-config.ts#requireCertOwner
- code: src/lib/entitlements.ts#requireFeature
  - code: src/lib/entitlements.ts#requireWithinForTier
  - test: src/lib/entitlements.test.ts › tier-string variants (auth hooks, no request) › requireFeatureForTier opts into admin bypass only when { isAdmin: true }
  - test: src/lib/entitlements.test.ts › tier-string variants (auth hooks, no request) › requireWithinForTier opts into admin bypass only when { isAdmin: true }
- **BR-053-5:** Enabling a paid feature is gated, while disabling or clearing an existing paid configuration stays ungated for `module_access_lock` (`resolveLockWrite` in `src/lib/access-lock-write.ts`), `quiz_proctoring` (`PUT /api/courses/{id}/proctor`), and `customize_appearance` (`bgType: "none"` in `PATCH /api/courses/{id}`). Exception: `course_certificate` — `requireCertOwner` gates even `PUT`-disable (`F-035 OQ-035-2` / `#83`).
  Evidence:
  - decision: D-182
  - decision: D-278
  - decision: D-410
  - code: src/lib/access-lock-write.ts#resolveLockWrite
  - code: src/app/api/courses/[id]/proctor/route.ts#PUT
  - test: src/lib/access-lock-write.test.ts › resolveLockWrite (BR-8) › gỡ mật khẩu ⇒ không gác, ghi null
  - test: src/lib/access-lock-write.test.ts › resolveLockWrite (BR-8) › form gửi lại mốc đã có + gỡ mốc kia ⇒ KHÔNG gác (chủ đã hạ gói vẫn gỡ được)
- **BR-053-6:** Client UI uses `EntitlementProvider` (`useFeature`, `useLimit`, `useFeatureValue`, `openUpgrade`) for actor-scoped surfaces and `OwnerEntitlementProvider` (`useOwnerFeature`, `useOwnerLimit`, fail-closed when absent, seeded via `buildOwnerSnapshot(catalog, ownerTier, viewerRole)` on `/teach` pages) for owner-scoped authoring surfaces (`D-219`, `D-487`). `EntitlementProvider` listens for `"feature-locked"` events from `apiFetch` to open `UpgradeModal`, suppresses `UpgradeModal` when `brand.flags.billing` is `false` (`D-154`), and refreshes the router on `BroadcastChannel("subscription-updated")` (`tier-changed`) and 60s-throttled `visibilitychange`.
  Evidence:
  - decision: D-154
  - decision: D-219
  - decision: D-487
  - code: src/contexts/EntitlementContext.tsx#EntitlementProvider
  - code: src/contexts/OwnerEntitlementContext.tsx#OwnerEntitlementProvider
  - code: src/lib/entitlements-core.ts#buildOwnerSnapshot
  - test: src/contexts/EntitlementContext.test.tsx › EntitlementContext › opens the modal in response to a feature-locked event (server gate fallback)
  - test: src/contexts/EntitlementContext.test.tsx › EntitlementContext › ignores a feature-locked event when billing is hidden
  - test: src/contexts/OwnerEntitlementContext.test.tsx › OwnerEntitlementContext › useOwnerFeature fails closed (false) with no provider in the tree

## Scenarios

### S-053-1 Paid tier stays active before expiry and during the 7-day grace period, then drops to free

Role: student, teacher-owner, teacher
Given a user with `tier = "premium"` and a non-null `tierExpiresAt`
When `now` is before `tierExpiresAt` (`"active"`), between `tierExpiresAt` and `23:59:59.999` Vietnam time on day `+7` (`"grace"`), or after day `+7` (`"free"`)
Then `effectiveTier` returns `"premium"` during `"active"` and `"grace"`, and `"free"` once grace ends
Evidence:

- decision: D-472
- code: src/lib/subscription-core.ts#effectiveTier
- code: src/lib/subscription-core.ts#subscriptionPhase
- test: src/lib/subscription-core.test.ts › ân hạn cuối ngày giờ VN (D-472) › subscriptionPhase tại biên 23:59:59.999 và 00:00:00.000 giờ VN
- test: src/lib/entitlements.test.ts › requireFeature (boolean gate) › falls back to the free plan once a paid tier's tierExpiresAt has lapsed

### S-053-2 Anonymous or null-session caller resolves to free baseline

Role: anonymous
Given a request with no authenticated session (`user === null`)
When `requireFeature`, `getEntitlementSnapshot`, or `getLimitForTier(null, key)` runs
Then `userFrom(null)` resolves to `{ planKey: "free", isAdmin: false }`, returning `FEATURE_REGISTRY` defaults or throwing `FeatureError(403)` for paid features
Evidence:

- code: src/lib/entitlements.ts#getEntitlementSnapshot
- code: src/lib/entitlements.ts#requireFeature
- test: src/lib/entitlements.test.ts › requireFeature (boolean gate) › treats a user with no session as an anonymous free user, not a throw
- test: src/lib/entitlements.test.ts › getEntitlementSnapshot › builds a free-tier snapshot for an anonymous (null) user

### S-053-3 Entitlement catalog caches for 60s and invalidates on admin edit

Role: anonymous, student, teacher-owner, teacher
Given `getCatalog()` has loaded plans and features into the per-instance cache
When a second call occurs within `60_000` ms, or after `invalidateEntitlements()` is called
Then the second call reuses the cached `Catalog` without querying Prisma, and a call after `invalidateEntitlements()` re-queries Postgres
Evidence:

- code: src/lib/entitlements.ts#getCatalog
- code: src/lib/entitlements.ts#invalidateEntitlements
- test: src/lib/entitlements.test.ts › getCatalog › caches within the TTL — a second call does not re-query
- test: src/lib/entitlements.test.ts › getCatalog › re-queries after invalidateEntitlements

### S-053-4 Actor-tier boolean and quota gates enforce plan limits and return FEATURE_LOCKED (403)

Role: teacher-owner, teacher
Given a non-admin user whose effective plan lacks a boolean feature or has reached `current >= limit`
When `requireFeature`, `withFeature`, or `requireWithin` runs and `handleApiError` catches `FeatureError`
Then the route returns `403` with `code: "FEATURE_LOCKED"`, `feature`, `requiredPlan` (cheapest enabling plan by `rank`), and `limit`/`current` on quota errors
Evidence:

- code: src/lib/entitlements.ts#requireFeature
- code: src/lib/entitlements.ts#requireWithin
- code: src/lib/api-helpers.ts#handleApiError
- test: src/lib/entitlements.test.ts › requireFeature (boolean gate) › throws FeatureError for a plan that lacks it
- test: src/lib/entitlements.test.ts › requireWithin (quota gate) › throws FEATURE_LOCKED at or above the limit with limit/current details

### S-053-5 Admin receives most-generous plan values on actor-tier gates

Role: admin
Given an authenticated `admin` regardless of `User.tier`
When `resolveValue`, `requireFeature`, `getLimit`, or `requireWithin` evaluates entitlements
Then `adminValue` grants `true` if any active plan enables a boolean feature, the max across plans (at least `default`) for numbers, and the highest-ranked plan's option for enums
Evidence:

- decision: D-99
- code: src/lib/entitlements-core.ts#resolveValue
- test: src/lib/entitlements-core.test.ts › resolveValue — admin gets the most-generous value › boolean = union across plans, number = max, enum = top-rank plan
- test: src/lib/entitlements.test.ts › requireFeature (boolean gate) › admin bypasses the gate

### S-053-6 Owner-tier gates resolve on course owner's tier for co-teachers and opt into admin handling

Role: co-teacher, admin
Given a course owned by a `free` or `ultra` `teacher-owner`
When `requireFeatureForTier` or `requireWithinForTier` runs for an `ACCEPTED` `co-teacher` (`isAdmin: false`) or an `admin` (`{ isAdmin: true }`)
Then the `co-teacher` inherits the owner's tier, while `{ isAdmin: true }` resolves `adminValue` on `requireFeatureForTier` and returns early on `requireWithinForTier` (`D-487`)
Evidence:

- decision: D-219
- decision: D-487
- code: src/lib/cert-config.ts#requireCertOwner
- code: src/lib/entitlements.ts#requireFeature
- code: src/lib/entitlements.ts#requireWithinForTier
- test: src/lib/entitlements.test.ts › tier-string variants (auth hooks, no request) › requireFeatureForTier opts into admin bypass only when { isAdmin: true }
- test: src/lib/entitlements.test.ts › tier-string variants (auth hooks, no request) › requireWithinForTier opts into admin bypass only when { isAdmin: true }

### S-053-7 Client OwnerEntitlementProvider mirrors owner-tier and admin bypass on /teach pages

Role: teacher-owner, co-teacher, admin
Given a `/teach` page building a snapshot via `buildOwnerSnapshot(catalog, ownerTier, viewerRole)`
When `OwnerEntitlementProvider` supplies `useOwnerFeature` / `useOwnerLimit`
Then `teacher-owner` and `co-teacher` see locks matching `ownerTier` (`D-219`), `admin` sees unlocked `adminValue`s (`D-487`), and components outside a provider fail closed (`false` / `0`)
Evidence:

- decision: D-219
- decision: D-487
- code: src/lib/entitlements-core.ts#buildOwnerSnapshot
- code: src/contexts/OwnerEntitlementContext.tsx#OwnerEntitlementProvider
- test: src/lib/entitlements-core.test.ts › buildOwnerSnapshot › admin viewer on a free owner gets true for premium features; teacher and null get false
- test: src/contexts/OwnerEntitlementContext.test.tsx › OwnerEntitlementContext › useOwnerFeature fails closed (false) with no provider in the tree

### S-053-8 Downgraded owner can disable or clear module locks, proctoring, and backgrounds

Role: teacher-owner
Given a `teacher-owner` now on `"free"` who previously enabled `module_access_lock`, `quiz_proctoring`, or a course background (`customize_appearance`)
When clearing the module password/schedule (`resolveLockWrite`), setting `enabled: false` on `PUT /api/courses/{id}/proctor`, or setting `bgType: "none"`
Then the tier gate is skipped so the clear/disable write succeeds
Evidence:

- decision: D-182
- decision: D-278
- decision: D-410
- code: src/lib/access-lock-write.ts#resolveLockWrite
- code: src/app/api/courses/[id]/proctor/route.ts#PUT
- test: src/lib/access-lock-write.test.ts › resolveLockWrite (BR-8) › gỡ mật khẩu ⇒ không gác, ghi null
- test: src/lib/access-lock-write.test.ts › resolveLockWrite (BR-8) › form gửi lại mốc đã có + gỡ mốc kia ⇒ KHÔNG gác (chủ đã hạ gói vẫn gỡ được)

### S-053-9 FeatureGate and ModernPremiumFeature display lock affordances

Role: teacher-owner
Given a client component wrapped in `<FeatureGate feature="...">` or `<ModernPremiumFeature allowed={...}>`
When the feature is locked (`allowed === false`)
Then `FeatureGate` renders a clickable lock `Chip` (or custom `fallback`) that calls `openUpgrade(feature)`, while `ModernPremiumFeature` overlays a warning `LockIcon` badge
Evidence:

- decision: D-101
- code: src/components/FeatureGate/index.tsx#FeatureGate
- code: src/components/ModernPremiumFeature/index.tsx#ModernPremiumFeature

### S-053-10 UpgradeModal opens on feature-locked event and navigates to /pricing

Role: student, teacher-owner, teacher
Given a billing-enabled brand (`flags.billing === true`)
When `openUpgrade(feature)` is called or `apiFetch` dispatches a `"feature-locked"` `CustomEvent`
Then `EntitlementProvider` opens `UpgradeModal` showing the required plan name, and clicking View Plans navigates to `/pricing?highlight=<planKey>&feature=<feature>`
Evidence:

- code: src/contexts/EntitlementContext.tsx#EntitlementProvider
- code: src/components/UpgradeModal/index.tsx#UpgradeModal
- test: src/contexts/EntitlementContext.test.tsx › EntitlementContext › opens the modal in response to a feature-locked event (server gate fallback)
- test: src/components/UpgradeModal/index.test.tsx › <UpgradeModal /> › navigates (via onClose then router.push) from view plans

### S-053-11 White-label brand with flags.billing: false suppresses UpgradeModal

Role: teacher-owner, co-teacher
Given a brand with `flags.billing === false` (`D-154`)
When `openUpgrade(feature)` is called or a `"feature-locked"` event fires
Then `EntitlementProvider` ignores the event and does not open `UpgradeModal` (while server-side gates continue to enforce `403 FEATURE_LOCKED`)
Evidence:

- decision: D-154
- code: src/contexts/EntitlementContext.tsx#EntitlementProvider
- test: src/contexts/EntitlementContext.test.tsx › EntitlementContext › openUpgrade is a no-op for a billing-hidden (white-label) brand
- test: src/contexts/EntitlementContext.test.tsx › EntitlementContext › ignores a feature-locked event when billing is hidden

### S-053-12 EntitlementProvider refreshes on BroadcastChannel tier-changed and throttled visibilitychange

Role: student, teacher-owner, co-teacher, admin, teacher
Given an active browser tab mounting `EntitlementProvider`
When another tab posts `{ type: "tier-changed" }` on `BroadcastChannel("subscription-updated")` or the tab becomes visible (throttled to once per 60s)
Then `EntitlementProvider` calls `router.refresh()` to pick up the updated server snapshot
Evidence:

- code: src/contexts/EntitlementContext.tsx#EntitlementProvider
- test: src/contexts/EntitlementContext.test.tsx › EntitlementContext › cross-tab BroadcastChannel sync › refreshes when another tab broadcasts a tier-changed message
- test: src/contexts/EntitlementContext.test.tsx › EntitlementContext › visibility-driven refresh › refreshes once on regaining visibility, throttled to once per 60s

### S-053-13 Malformed or removed DB values fall back to FEATURE_REGISTRY defaults

Role: teacher-owner, teacher
Given a `PlanFeature` row holding a non-finite number string or an enum option no longer in `FEATURE_REGISTRY.options`
When `resolveValue` or `getFeatureValueForTier` resolves the cell
Then it degrades to `meta.default` from `FEATURE_REGISTRY`
Evidence:

- code: src/lib/entitlements-core.ts#resolveValue
- test: src/lib/entitlements-core.test.ts › resolveValue — number features › falls back to the default when the stored value is not a finite number
- test: src/lib/entitlements.test.ts › tier-string variants (auth hooks, no request) › degrades a stale enum DB value that the registry no longer offers

### S-053-14 Co-teacher inherits owner's paid tier while owner is in grace

Role: co-teacher
Given a course whose `teacher-owner` is in the 7-day grace period (`tierExpiresAt < now <= graceEndsAt`)
When `effectiveTier(owner.tier, owner.tierExpiresAt, now)` resolves the owner's tier for `requireFeatureForTier` or `buildOwnerSnapshot`
Then the `co-teacher` continues to receive the owner's paid tier until `graceEndsAt` passes
Evidence:

- decision: D-219
- decision: D-472
- code: src/lib/subscription-core.ts#effectiveTier
- code: src/lib/cert-config.ts#requireCertOwner
- code: src/lib/entitlements.ts#requireFeature

### S-053-15 Demo teacher reads grace phase before cron runs

Role: teacher-owner, teacher
Given an `isDemo: true` teacher whose `tierExpiresAt` has passed (`now >= tierExpiresAt`) before the daily cron executes
When `subscriptionPhase` and `effectiveTier` evaluate the user
Then `subscriptionPhase` returns `"grace"` and `effectiveTier` keeps `"ultra"` until `expireDueSubscriptions` downgrades them (because `subscriptionPhase` has no `isDemo` arm)
Evidence:

- decision: D-470
- code: src/lib/subscription-core.ts#subscriptionPhase
- code: src/lib/subscription-core.ts#effectiveTier
- test: src/lib/subscription.test.ts › getSubscriptionStatus › demo user in grace (expired 1h ago) returns phase='grace' and graceEndsAt=null

### S-053-16 Globally disabled feature blocks even admin under requireFeature and requireFeatureForTier

Role: admin
Given a boolean `Feature` with `enabled: false` (or enabled on zero active plans)
When an `admin` calls `requireFeature` or `requireFeatureForTier(..., { isAdmin: true })`
Then `adminValue` evaluates `catalog.plans.some(...)` to `false` and throws `FeatureError(403)`
Evidence:

- code: src/lib/entitlements-core.ts#resolveValue
- code: src/lib/cert-config.ts#requireCertOwner
- code: src/lib/entitlements.ts#requireFeature

### S-053-17 Certificate disable path remains gated (F-035 OQ-035-2 / #83)

Role: teacher-owner
Given a downgraded `teacher-owner` attempting to disable `course_certificate` via `PUT /api/courses/{id}/certificate`
When `requireCertOwner` runs
Then the request is rejected with `403 FEATURE_LOCKED` (exception to `BR-053-5`; tracked in `#83`)
Evidence:

- code: src/lib/cert-config.ts#requireCertOwner
- code: src/lib/entitlements.ts#requireFeature

### S-053-18 Owner-tier gate without opts.isAdmin blocks admin (D-487)

Role: admin
Given an `admin` calling `requireFeatureForTier("free", key)` or `requireWithinForTier("free", key, current)` without `{ isAdmin: true }`
When the `"free"` tier lacks the feature or is at limit
Then the call throws `FeatureError(403)` because admin bypass is opt-in
Evidence:

- decision: D-487
- code: src/lib/cert-config.ts#requireCertOwner
- code: src/lib/entitlements.ts#requireFeature
- code: src/lib/entitlements.ts#requireWithinForTier
- test: src/lib/entitlements.test.ts › tier-string variants (auth hooks, no request) › requireFeatureForTier opts into admin bypass only when { isAdmin: true }
- test: src/lib/entitlements.test.ts › tier-string variants (auth hooks, no request) › requireWithinForTier opts into admin bypass only when { isAdmin: true }

### S-053-19 getLimitForTier with an unknown plan key falls back to free

Role: teacher-owner, teacher
Given a `User.tier` holding an unknown or deleted plan key
When `getLimitForTier("unknown_plan", key)` resolves via `cellFor`
Then `cellFor` falls back to `"free"` and returns the free tier's limit (or `meta.default`)
Evidence:

- code: src/lib/entitlements.ts#getLimitForTier
- code: src/lib/entitlements-core.ts#resolveValue
- test: src/lib/entitlements.test.ts › tier-string variants (auth hooks, no request) › getLimitForTier resolves without a request; unknown tier → free baseline

## Endpoints

None — library and UI gate mechanism (gated routes belong to their respective domain specs).

## UI surfaces

- **student / teacher / admin:** Global `EntitlementProvider` (mounted in `Providers`) provides `useFeature` / `useLimit` / `useFeatureValue` and `UpgradeModal`; `FeatureGate` and `ModernPremiumFeature` render inline lock badges.
  Evidence:
  - code: src/contexts/EntitlementContext.tsx#EntitlementProvider
  - code: src/components/UpgradeModal/index.tsx#UpgradeModal
  - code: src/components/FeatureGate/index.tsx#FeatureGate
  - code: src/components/ModernPremiumFeature/index.tsx#ModernPremiumFeature
- **teacher-owner / co-teacher / admin:** `OwnerEntitlementProvider` (`useOwnerFeature` / `useOwnerLimit`), seeded with `buildOwnerSnapshot`, wraps `/teach` authoring pages (`LessonEditor`, `CourseEditor`, classroom gradebook, classroom schedule).
  Evidence:
  - code: src/contexts/OwnerEntitlementContext.tsx#OwnerEntitlementProvider
  - code: src/lib/entitlements-core.ts#buildOwnerSnapshot

## Data

- `Plan`
- `Feature`
- `PlanFeature`
- `User` (`tier`, `tierExpiresAt` — owned by Identity & auth, F-047)

## Open questions

None (see F-051 for plan deactivation/deletion/rename dropping subscriber entitlements, and F-035 / `#83` for certificate disable).
