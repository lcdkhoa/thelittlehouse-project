# Admin bypasses owner-tier gates (#35) — implementation plan

Owner decision 2026-12-11 (issue triage): **admin bypasses `MODULE_ACCESS_LOCK`**; add an `isAdmin`
parameter to `requireFeatureForTier`. Decision Log entry: D-487.

## Why

`requireFeatureForTier` (`src/lib/entitlements.ts:148`) resolves on `{ planKey: ownerTier, isAdmin: false }`.
An admin who sets a password or a date window on a free-tier owner's course or class gets 403
`FEATURE_LOCKED`. CLAUDE.md says admin bypasses tier checks, and the co-teacher quota (F-005) and
`live_sessions` (F-006) already skip the gate for `role === "admin"`. Specs: OQ-004-1 (F-004),
OQ-009-1 (F-009).

## Scope

**Widened by the owner on 2026-12-11**, after Tasks 1–4 were done ("Mọi cổng chủ khoá"): admin
bypasses **every** gate resolved on the course owner's tier through `requireFeatureForTier` /
`requireWithinForTier`, on the server and in the client padlocks. Tasks 1–4 (module_access_lock,
commits a42be4a3..068c2d1b) stay; Tasks 5–8 extend them. Specs: also OQ-013-1 (F-013), OQ-017-1 (F-017).

Gates that already bypass admin at the call site (`if (role !== "admin")`) keep their wrapper:
co-teacher quota, `max_private_courses`, `live_sessions` POST, `announcement_email`,
`gradebook_export` (export + submission files), `quiz_proctoring`.

**Excluded on purpose: class seats** (`src/lib/class-seats.ts`, its own resolver; decision S8 in its
header: a seat cap belongs to the owner's plan even when an admin admits). Seats do not go through
these two functions and stay as they are.

The owner and an ACCEPTED co-teacher keep resolving on the owner's tier (D-219). Only the actor's
admin role changes the result.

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
`const { user } = useAuth()` (`src/contexts/AuthContext.tsx`). (Superseded by Task 7: the
bypass moves into the page snapshots.)
Tests in the components' existing test files: free-owner snapshot + admin user ⇒ fields enabled /
no upgrade prompt; free-owner snapshot + teacher user ⇒ padlocked as today.

### Task 4 — fix a false comment

`src/app/api/lessons/[id]/quiz/route.ts:291` says "Admin bypasses inside requireFeatureForTier",
which is false for the quiz gates. Replace with: "No admin bypass here: these gates resolve on the
owner's tier for every actor, admin included (only module_access_lock opts in, D-487)." Code
unchanged.

### Task 5 — `requireWithinForTier` takes the same opt-in

`src/lib/entitlements.ts#requireWithinForTier(tier, key, current, opts?: { isAdmin?: boolean })`:
`resolveValue(..., { planKey, isAdmin: opts?.isAdmin === true })`. Read what `resolveValue` returns
for admin on a numeric feature and make sure the cap never throws for admin (if it returns something
that is not a number, treat admin as unlimited explicitly). Tests in `src/lib/entitlements.test.ts`:
at the cap, `{ isAdmin: true }` resolves; no opts throws; `{ isAdmin: false }` throws.

### Task 6 — the gates that still block admin pass the flag

- `src/app/api/lessons/[id]/quiz/route.ts` PUT, the five gates (`quiz_random_pool`, `quiz_media`,
  `interactive_chart`, `interactive_classification`, `question_groups`):
  `{ isAdmin: perm.user?.role === "admin" }`. Rewrite the comment above them (the D-487 sentence
  from Task 4) to say admin bypasses, owner and co-teacher resolve on the owner's tier.
- `src/app/api/lessons/[id]/assignment/route.ts` (`grading_rubric`): same.
- `src/app/api/modules/[id]/lessons/route.ts` and `src/app/api/lessons/[id]/route.ts`
  (`max_assignments_per_course` via `requireWithinForTier`): same.
- `src/lib/course-backup-access.ts#requireCourseBackupAccess` (`course_backup_restore`):
  `{ isAdmin: user.role === "admin" }`.

Tests (D-213), in each existing test file: on a free-tier owner, **admin** ⇒ success and the write
happens; **owner** and **ACCEPTED co-teacher** (where the route admits one) ⇒ 403 `FEATURE_LOCKED`,
nothing written. Backup: admin on a free owner's course ⇒ passes; owner ⇒ 403.

### Task 7 — the client padlock comes from the snapshot, in one place

- `src/lib/entitlements-core.ts`: new export
  `buildOwnerSnapshot(catalog, ownerTier: string | null | undefined, viewerRole: string | null | undefined)`
  = `buildSnapshot(catalog, { planKey: ownerTier ?? "free", isAdmin: viewerRole === "admin" })`.
  Unit tests (its existing test file): admin viewer on a free owner ⇒ a premium feature is true;
  teacher viewer ⇒ false; null viewer ⇒ false.
- The four pages that build the owner snapshot call it with the signed-in viewer's role:
  `src/app/teach/classroom/[courseId]/gradebook/page.tsx`, `.../schedule/page.tsx`,
  `src/app/teach/courses/[id]/page.tsx`, `src/app/teach/lessons/[id]/page.tsx`. Extend the existing
  `page.test.tsx` of gradebook and lessons with one admin assertion each if their mocks allow it;
  do not create page tests for the other two.
- Revert the Task 3 `|| user?.role === "admin"` in `AccessLockFields.tsx` and
  `ClassOverrideDialog.tsx` (and the `useAuth` import): the snapshot now carries the bypass, and two
  mechanisms would drift apart. Delete the two Task 3 component tests or rewrite them to drive the
  scenario through an owner snapshot that has the feature; say which you did and why.

### Task 8 — comments that are now false

Update to the new rule (admin bypasses owner-tier gates; owner and co-teacher resolve on the owner's
tier; D-487): the header of `src/contexts/OwnerEntitlementContext.tsx`,
`src/app/teach/components/QuizEditor.tsx` (~line 2446, "with no actor/admin bypass"),
`src/app/teach/components/AssignmentConfigPanel.tsx` (~line 108),
`src/app/teach/courses/[id]/page.tsx` (~line 80), `src/app/teach/lessons/[id]/page.tsx` (~line 64).
In `src/lib/class-seats.ts` keep S8 and add one sentence: seats stay excluded from the D-487 admin
bypass. Comments only.

## Out of scope

- Class seats (see Scope).
- Removing the existing `role !== "admin"` wrappers (behaviour already correct).
- `docs/` — the controller updates specs F-004 / F-009, the Decision Log and `docs/api`.

## Gates

Vitest on every changed test file plus `src/app/teach/classroom`, `src/app/teach/components/AccessLockFields*`;
`npx tsc --noEmit`; `npm run lint`; `npm run test:i18n` if any i18n file changes (none expected).
