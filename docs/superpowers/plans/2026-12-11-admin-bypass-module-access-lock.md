# Admin bypasses `module_access_lock` (#35) — implementation plan

Owner decision 2026-12-11 (issue triage): **admin bypasses `MODULE_ACCESS_LOCK`**; add an `isAdmin`
parameter to `requireFeatureForTier`. Decision Log entry: D-487.

## Why

`requireFeatureForTier` (`src/lib/entitlements.ts:148`) resolves on `{ planKey: ownerTier, isAdmin: false }`.
An admin who sets a password or a date window on a free-tier owner's course or class gets 403
`FEATURE_LOCKED`. CLAUDE.md says admin bypasses tier checks, and the co-teacher quota (F-005) and
`live_sessions` (F-006) already skip the gate for `role === "admin"`. Specs: OQ-004-1 (F-004),
OQ-009-1 (F-009).

## Scope

Only the `module_access_lock` gate. Other owner-tier gates (`quiz_*`, `grading_rubric`,
`gradebook_export`, `course_backup_restore`, `quiz_proctoring`, `announcement_email`, the
`requireWithinForTier` caps) keep today's behaviour; the new parameter defaults to "no bypass" so
they are untouched. The owner and an ACCEPTED co-teacher keep resolving on the owner's tier (D-219).

## Tasks

### Task 1 — `requireFeatureForTier` takes an opt-in admin bypass

`src/lib/entitlements.ts`: signature becomes
`requireFeatureForTier(tier, featureKey, opts?: { isAdmin?: boolean })` and passes
`isAdmin: opts?.isAdmin === true` to `hasFeature`. Default unchanged.
Tests (`src/lib/entitlements.test.ts`): free tier + `{ isAdmin: true }` ⇒ resolves; free tier, no
opts ⇒ throws `FEATURE_LOCKED` (pins the default); free tier + `{ isAdmin: false }` ⇒ throws.

### Task 2 — every `module_access_lock` caller passes the actor's admin flag

- `src/lib/access-lock-write.ts#resolveLockWrite`: `opts` gains a **required** `isAdmin: boolean`
  (required so every caller has to decide), forwarded to `requireFeatureForTier`.
  Callers pass `perm.user?.role === "admin"` (or `ctx.user?.role` — whatever the route's
  `requirePermission` result is called): `src/app/api/lessons/[id]/route.ts`,
  `src/app/api/modules/[id]/route.ts`, `src/app/api/modules/[id]/sections/route.ts`,
  `src/app/api/sections/[id]/route.ts`.
- `src/lib/class-schedule-write.ts`: `setClassOverride` and `shiftClassSchedule` inputs gain
  `isAdmin: boolean`; `setClassOverride` forwards it to `resolveLockWrite`, `shiftClassSchedule` to
  `requireFeatureForTier`. Routes `src/app/api/classes/[id]/schedule/[scope]/[targetId]/route.ts` and
  `.../schedule/shift/route.ts` pass `ctx.user?.role === "admin"`.
- `src/app/api/courses/[id]/modules/route.ts` POST: `requireFeatureForTier(course.ownerTier,
  FEATURES.MODULE_ACCESS_LOCK, { isAdmin: perm.user?.role === "admin" })`. Read where `perm` is
  declared; the gate must still run after `requirePermission`.

Tests (D-213, observable behaviour): for each route above, on a **free-tier owner**, setting a
password or window as **admin** ⇒ success status and the write happens; as **owner** and as
**ACCEPTED co-teacher** ⇒ 403 `FEATURE_LOCKED`, nothing written. Use the existing test files beside
each route and `src/lib/access-lock-write.test.ts`, `src/lib/class-schedule-write.test.ts`; extend the
existing fixtures, do not build new harnesses. One admin + one non-admin case per route is enough
where a lib test already covers the full matrix.

### Task 3 — the client padlock mirrors the server for admin

`src/app/teach/components/AccessLockFields.tsx:111` and
`src/app/teach/classroom/[courseId]/schedule/ClassOverrideDialog.tsx:47`:
`const canLock = useOwnerFeature(FEATURES.MODULE_ACCESS_LOCK) || user?.role === "admin"` with
`const { user } = useAuth()` (`src/contexts/AuthContext.tsx`). Do NOT change
`OwnerEntitlementContext` or the page snapshots (other owner-tier gates have no admin bypass).
Tests in the components' existing test files: free-owner snapshot + admin user ⇒ fields enabled /
no upgrade prompt; free-owner snapshot + teacher user ⇒ padlocked as today.

### Task 4 — fix a false comment

`src/app/api/lessons/[id]/quiz/route.ts:291` says "Admin bypasses inside requireFeatureForTier",
which is false for the quiz gates. Replace with: "No admin bypass here: these gates resolve on the
owner's tier for every actor, admin included (only module_access_lock opts in, D-487)." Code
unchanged.

## Out of scope

- Admin bypass for the other owner-tier gates (owner may decide later; listed in D-487).
- `docs/` — the controller updates specs F-004 / F-009, the Decision Log and `docs/api`.

## Gates

Vitest on every changed test file plus `src/app/teach/classroom`, `src/app/teach/components/AccessLockFields*`;
`npx tsc --noEmit`; `npm run lint`; `npm run test:i18n` if any i18n file changes (none expected).
