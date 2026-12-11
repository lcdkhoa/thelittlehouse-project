# Live session edit re-checks the `live_sessions` gate on the owner's tier (#37) — implementation plan

Owner decision 2026-12-11 (issue triage, accepted recommendation): gate `PATCH /api/sessions/{id}` on
`live_sessions`, resolved on the course **owner's** tier like the create route; DELETE stays open (the
disable/clear path is always open — CLAUDE.md, entitlements). Admin bypasses through `{ isAdmin }`
(D-487). Decision Log: D-491. Spec: F-006 OQ-006-1. OQ-006-2 (no student UI for live sessions) is
**out of scope** — it goes to the backlog; issue #37 stays open for it.

## Why

`POST /api/courses/{id}/sessions` calls `requireFeatureForTier(ownerTier, LIVE_SESSIONS)` (owner tier
through `effectiveTier(tier, tierExpiresAt, now)`, admin skipped). `PATCH /api/sessions/{id}` only calls
`requirePermission`. After the owner downgrades (or the grace period ends), the teaching team can still
edit every existing session — move it, change its link, retarget its class — and each edit re-upserts the
reminder notification. The client already disables the save button in edit mode when the owner lacks the
feature (`LiveSessionsPanel`: `disabled={… || !canCreate}`), so only the server is missing the check.

## Task 1 — server: owner-tier gate on PATCH

File: `src/app/api/sessions/[id]/route.ts`.

- `getSessionContext` already selects `course.owner.{tier, tierExpiresAt}`. In `PATCH`, keep the result of
  `requirePermission(req, "update", "course", { courseId })` as `perm`, then, **before** parsing the body
  and before any write:
  `await requireFeatureForTier(effectiveTier(session.course.owner?.tier, session.course.owner?.tierExpiresAt, new Date()), FEATURES.LIVE_SESSIONS, { isAdmin: perm.user?.role === "admin" })`.
  Copy the imports (`effectiveTier`, `FEATURES`, `requireFeatureForTier`) from
  `src/app/api/courses/[id]/sessions/route.ts`.
- Order: 404 (unknown session) → 401/403 (`requirePermission`) → 403 `FEATURE_LOCKED` (gate) → 400
  (zod / `STARTS_AT_FUTURE`) → update + reminder upsert.
- `DELETE` is **not** gated. Add a one-line comment there saying so (disable/clear path stays open).
- Update the PATCH header comment: owner, ACCEPTED co-teacher or admin; `live_sessions` on the course
  owner's tier, admin bypasses (D-487, D-491).
- Do not touch the POST route.

Tests — `src/app/api/sessions/[id]/route.test.ts`, behaviour not mock calls (D-213). Mock
`@/lib/entitlements` with a fake `requireFeatureForTier(tier, key, opts)` that throws the real
`FeatureError` (`src/lib/entitlements-core.ts`; check what `handleApiError` turns it into) unless `opts?.isAdmin === true` or `tier` is `"premium"`/`"ultra"`.
Existing fixtures use owner tier `"free"` for successful PATCHes: change those to `"premium"` so the old
tests keep their meaning. New cases (assert status + body code; on 403 assert `liveSession.update` and
`upsertLiveSessionReminder` were NOT called):

- (a) owner premium, actor = owner ⇒ 200;
- (b) owner free, actor = owner ⇒ 403 `FEATURE_LOCKED`;
- (c) owner premium, actor = ACCEPTED co-teacher on free ⇒ 200 (actor tier is irrelevant);
- (d) owner free, actor = co-teacher on premium ⇒ 403;
- (e) owner free, actor = admin ⇒ 200;
- (f) owner premium with `tierExpiresAt` 8 days ago (past grace ⇒ free) ⇒ 403; 2 days ago ⇒ 200 (use
  the real `effectiveTier`; check its grace length in `src/lib/` before choosing the days);
- (g) DELETE with owner free ⇒ 200, session deleted (pin that the clear path stays open);
- (h) owner free + invalid body ⇒ 403 (gate runs before validation, so a locked user learns nothing).

Write (b), (d), (f-expired), (h) first and show them RED on the current code, then GREEN.

## Gates

`npx vitest run "src/app/api/sessions" "src/app/api/courses/[id]/sessions" src/app/teach/components/classroom/LiveSessionsPanel`;
`npx tsc --noEmit`; `npm run lint`; prettier on changed files only.

## Docs (controller)

D-491; F-006: OQ-006-1 removed, PATCH business rule + test citation added, OQ-006-2 kept (backlog).
