# Quiz import gate resolves on the course owner's tier (#46) — implementation plan

Owner decision 2026-12-11 (issue triage): move the lesson quiz import gate to the **owner tier**, like
every other quiz authoring gate (D-203, D-219). Decision Log: D-489 (reverses the "`quiz_import_docx`
stays actor-scoped" clause of D-219). Spec: F-013 OQ-013-2.

## Why

`POST /api/lessons/{id}/quiz/import-docx` and `…/import-json` are wrapped in
`withFeature(FEATURES.QUIZ_IMPORT_DOCX, …)`, which checks the **actor's** tier, while
`requirePermission(…, { courseId })` lets an ACCEPTED co-teacher in. The skill text that justified the
actor scope ("owner-only server-side, so the actor is the owner") is false. Effect today:

- a free co-teacher on an Ultra owner's course sees the padlock and gets 403;
- a premium co-teacher on a free owner's course can import, although the course's plan has no import.

`QuizEditor` reads the gate with the actor's `useFeature` (`QuizEditor.tsx` ~line 2448), so the padlock
follows the actor too.

## Scope

- **In:** the two lesson routes and the `QuizEditor` import buttons (`.docx` and JSON).
- **Out:** the bank import routes (`src/app/api/bank/questions/import-docx`, `…/import-json`) and
  `BankManager`'s import buttons. The question bank belongs to the actor (it is cross-course), so its
  gate stays on the actor's tier. Do not change them.

## Tasks

### Task 1 — server: owner-tier gate on both lesson import routes

Files: `src/app/api/lessons/[id]/quiz/import-docx/route.ts`, `…/import-json/route.ts`.

- Drop the `withFeature` wrapper. Export a plain `POST` with the repo's handler shape: `try { … } catch
  (e) { return handleApiError(e, "POST /api/lessons/[id]/quiz/import-docx", req) }` (read
  `src/lib/with-feature.ts` first and keep whatever error behaviour it gave — a locked feature must still
  produce the same 403 `FEATURE_LOCKED` envelope the client already handles).
- Order: `getLessonContext(id)` (404 when missing) → `requirePermission(req, "update", "quiz", {
  courseId: ctx.courseId })` → `await requireFeatureForTier(ctx.ownerTier, FEATURES.QUIZ_IMPORT_DOCX, {
  isAdmin: perm.user?.role === "admin" })` → the existing body, unchanged. Copy how the quiz PUT
  (`src/app/api/lessons/[id]/quiz/route.ts`, the gates after `requirePermission`) reads `isAdmin`.
- Update the header comments ("Owner/admin upload…", "Gated by withFeature…") to say: owner, ACCEPTED
  co-teacher or admin; the gate is on the course owner's tier (D-489).

Tests (`route.test.ts` beside each route; behaviour, not mock calls — D-213). For **each** route:
(a) free owner ⇒ 403 `FEATURE_LOCKED`; (b) premium owner ⇒ 200; (c) ACCEPTED co-teacher on **free**
tier, owner premium ⇒ 200; (d) co-teacher on premium, owner **free** ⇒ 403; (e) admin, owner free ⇒ 200;
(f) signed out ⇒ 401; (g) teacher not on the course ⇒ 403; (h) unknown lesson ⇒ 404. Write them first,
show RED against the current `withFeature` code for (c), (d) and (e), then GREEN.

### Task 2 — client: owner-tier padlock on the QuizEditor import buttons

File: `src/app/teach/components/QuizEditor.tsx`.

- `canImportDocx` comes from `useOwnerFeature(FEATURES.QUIZ_IMPORT_DOCX)` (already imported, used for
  `QUIZ_MEDIA` etc.), not the actor's `useFeature`. If `useFeature` then has no other use in the file,
  remove the import. Keep the locked behaviour exactly as it is (`locked` + `openUpgrade`).
- Tests in `src/app/teach/components/QuizEditor.owner-gate.test.tsx` (it already provides the owner
  context): co-teacher whose own tier lacks the feature but owner has it ⇒ both import options unlocked;
  co-teacher whose own tier has it but owner lacks it ⇒ both locked. RED first.

## Gates

Vitest on both route tests, `src/lib/with-feature.test.ts`, the bank import route tests (must stay
unchanged and green), all `src/app/teach/components/QuizEditor*.test.tsx`; `npx tsc --noEmit`;
`npm run lint`.

## Docs (controller)

D-489; F-013 OQ-013-2 removed and the import BR updated; both copies of the entitlements skill
(`.claude/skills/entitlements/SKILL.md`, `.agents/skills/entitlements/SKILL.md`) list `quiz_import_docx`
among the owner-scoped client gates and keep only `customize_appearance` as actor-scoped (true: those
edits are owner-only server-side), plus a line that bank import stays actor-scoped.
