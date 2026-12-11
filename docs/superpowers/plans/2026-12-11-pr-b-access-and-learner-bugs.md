# PR B — access and learner bugs (issues #36, #33, #34, #39, #50, #13)

Owner approved on 2026-12-11 (issue triage, after PR A = #56 merged). Six defects. Each task is
**test first**: write the failing test, run it and see it **red**, then fix, then see it green.

Skills to load: `rbac` (Tasks 1–5), `auth` (Task 2), `legal-compliance` (Tasks 2, 3),
`entitlements` (Task 1), `learning-platform` (Tasks 4, 5, 6), `database` (Tasks 5, 6),
`component-reuse` (Tasks 1, 5 — client edits). No schema change, no migration.

Out of scope (do NOT do): translating notification text (see Task 3); rewriting existing RETURNED
rows in the database (Task 5 changes new writes only); any other refactor.

---

## Task 1 — #36: inviting an existing co-teacher must not drop their access

**Where:** `src/app/api/courses/[id]/teachers/route.ts` (POST);
`src/app/teach/components/classroom/CoTeachersManager.tsx` (`invite` error branch); i18n `vi` + `en`.

Today the upsert sets `status: "PENDING"` on any existing row, so a second invite of an ACCEPTED
co-teacher revokes their access. The quota also counts the existing row against itself.

**Rule.** After the invitee checks and **before** the quota gate, read the existing row
(`courseTeacher.findUnique({ where: { courseId_userId } , select: { status: true } })`):

- `ACCEPTED` ⇒ `jsonError(409, "ALREADY_CO_TEACHER")`; nothing written, no notification.
- `PENDING` ⇒ skip the quota gate (the row is already counted), keep `PENDING`, update
  `invitedById`, send the notification again (a reminder), 201 as today.
- `DECLINED` or no row ⇒ unchanged: quota gate (admin bypass as today), upsert `PENDING`, notify.

Client: in `CoTeachersManager` `invite`, `msg.includes("ALREADY_CO_TEACHER")` ⇒
`setErr(t("teach.classroom.coTeachers.alreadyCoTeacher"))`. Add the key to both locales
(vi: "Người này đã là giáo viên phụ của khoá.", en: "This person is already a co-teacher of the course.").

**Tests:** owner re-invites ACCEPTED ⇒ 409, row status unchanged (no update call), no notification;
admin re-invites ACCEPTED ⇒ 409; owner re-invites PENDING at the quota cap ⇒ 201, quota gate not
called, notification sent; owner re-invites DECLINED at the cap ⇒ 403 `FEATURE_LOCKED` (unchanged);
new invite under the cap ⇒ 201 (unchanged); co-teacher caller ⇒ 403 (unchanged). Component test:
the 409 shows the new message.

## Task 2 — #33: device-link status returns the requester's UA/IP only to a signed-in caller

**Where:** `src/app/api/device-link/[requestId]/route.ts`; annotation in
`scripts/docs/api-guards.ts` (the `/api/device-link/{requestId}` GET entry).

**Rule.** `const { user } = await getAuthContext(req)` (`src/lib/auth.ts`). Signed out ⇒
`jsonOk({ status })` only. Signed in ⇒ `{ status, userAgent, ipAddress, createdAt }` as today.
404 for an unknown id and the EXPIRED computation stay as they are, for both callers. Update the
annotation `reason`: status for anyone holding the unguessable requestId; user agent and IP only for
a signed-in caller (the approving device). Keep `kind: "public"`.

Callers stay working: `src/components/Auth/QrLogin.tsx` (signed out, reads only `status`);
`src/app/link-device/page.tsx` (signed in, reads `userAgent`/`ipAddress`).

**Tests:** anonymous ⇒ body has exactly `status` (no `userAgent`, `ipAddress`, `createdAt`);
signed-in ⇒ all four fields; anonymous on an expired PENDING row ⇒ `status: "EXPIRED"`; unknown id
⇒ 404 for both.

## Task 3 — #34: class invites share the hardened notify path of `/members`

**Where:** `src/app/api/classes/[id]/invites/route.ts` (POST); `src/app/api/classes/[id]/members/route.ts`
(invite block ~lines 165–217); new `src/lib/class-invite-notify.ts` + sibling test.

**Rule.**

- Extract the notify logic of `/members` (find users by email, **skip `role === "teacher"`**, load
  the course title, one `createTransactionalNotification` per invitee, per-invitee try/catch, outer
  try/catch) into `notifyClassInvitees({ emails, courseId, classId, createdBy })`. Same title, body,
  `ctaUrl: "/my-learning"`, icon, data, logs.
- `/members`: replace its inline block with `after(() => notifyClassInvitees(...))`. Behaviour
  unchanged.
- `/invites`: add `await enforceRateLimit(ctx.user!.id, { name: "class-invites", limit: 30, windowSec: 60 })`
  right after `requirePermission` (same place and numbers as `/members` line 45), and replace the
  awaited loop with `after(() => notifyClassInvitees(...))`, so the response no longer waits for it
  (H3 timing-oracle defence).

**Text stays Vietnamese on purpose.** The notification text is persisted in the DB and rendered
later without `t()`; `/members` documents the same precedent (comment above its admit
notification). Translating it needs a notification i18n system — not in this task.

**Tests:** helper — a teacher account gets no notification; a student account gets one; a failing
notification does not stop the others. `/invites` — owner, ACCEPTED co-teacher, admin ⇒ 201;
student ⇒ 403; rate limit exceeded ⇒ 429 and nothing written; the notify work is scheduled through
`after` (the response does not await it); a teacher email among the invitees gets an invite row but
no notification. `/members` existing tests stay green.

## Task 4 — #39: learners can save notes on AUDIO lessons

**Where:** `src/app/api/lessons/[id]/notes/route.ts` (POST).

**Rule (D-192: the notes engine is reused unchanged for audio).** Accept `timestampSec` on
`VIDEO` **and** `AUDIO` lessons. Message for other types:
`"Timestamped notes are only supported on video and audio lessons"`. `LessonPane` already sends
`timestampSec` for both (`hasMedia`), so no client change.

**Tests:** student, AUDIO + `timestampSec` ⇒ 201 and the stored note carries `timestampSec`;
READING + `timestampSec` ⇒ 400; VIDEO + `timestampSec` ⇒ 201 (unchanged); teacher ⇒ 403 (unchanged).

## Task 5 — #50: "Return for revision" stores no grade

**Where:** `src/lib/validation.ts#submissionGradeSchema`; `src/app/api/submissions/[id]/route.ts`
(PATCH); `src/app/teach/components/grading/grading-logic.ts#buildPatchBody`.

**Rule (D-440: a cell with no score shows "Chờ chấm" / "Đã trả lại"; the average counts graded work
only).**

- Schema: `grade: z.number().int().min(0).nullable().optional()`, plus a refinement: when `status`
  is `GRADED` (the default) `grade` must be a number, else a zod issue on path `["grade"]`.
- Route: `status === "RETURNED"` ⇒ store `grade: null` and `rubricScores: Prisma.JsonNull`, skip the
  `maxPoints` check and the rubric/question score validation; keep `feedback`, `gradedAt`,
  `gradedById`, the version mirror (`mirrorGradeToLatestVersion` receives the null grade) and the
  notification. `GRADED` path unchanged.
- `buildPatchBody`: for `RETURNED`, send only `{ feedback, status }` (no `grade`, no `rubricScores`).

Readers already handle `grade == null` (checked: `GradebookView` shows "Đã trả lại" when
`score == null`; `AssignmentSubmit`, `RemarksList` render the grade only when non-null). A RETURNED
submission with a typed score loses that score on purpose — the teacher re-grades after resubmit.

**Tests:** schema — RETURNED without grade passes; GRADED without grade fails on `grade`.
Route — owner RETURNED with `grade: 7` ⇒ stored `grade: null`, `rubricScores` JsonNull, version
mirror gets null; RETURNED with a grade above `maxPoints` ⇒ 200 (ignored); GRADED unchanged
(over-max ⇒ 400, rubric sum mismatch ⇒ 400); co-teacher and admin RETURNED ⇒ same as owner; student
⇒ 403 (unchanged). `buildPatchBody` — RETURNED has no `grade`/`rubricScores`. Gradebook
(`src/lib/gradebook.ts`) — a RETURNED submission with `grade: null` gives a cell with `score: null`,
`status: "RETURNED"`, and the learner's average ignores it.

## Task 6 — #13: course backup/restore carries `Lesson.discussionFields`

**Where:** `src/lib/course-backup-export.ts` (lesson select + payload), `src/lib/course-backup-schema.ts`
(`backupLessonSchema`), `src/lib/course-backup-restore.ts` (`lessonData`); check
`src/lib/course-backup-diff.ts` and add the field wherever lesson fields are compared.

**Rule (D-467).** Export the column. Schema:
`discussionFields: discussionFieldsSchema.nullable().optional()` (reuse `discussionFieldsSchema`
from `src/lib/validation.ts`; `.optional()` because older backups do not carry it). Restore writes
`discussionFields: lesson.discussionFields ?? Prisma.JsonNull` on both create and update (a backup
without the field restores to null). Keep `BACKUP_VERSION` unchanged (the field is optional).

**Tests:** export includes the field for a DISCUSSION lesson; schema accepts a backup without it
and rejects an invalid shape; restore writes it on create and on update; an old backup (no field)
restores `Prisma.JsonNull`; a round trip export → parse → restore keeps the fields.

---

## Gates (implementer runs them; the controller re-runs them)

- `npx vitest run <every changed or new test file>` green;
- `npx tsc --noEmit` clean; `npm run lint` clean;
- `npx prettier --write <changed files>` only.

Controller after implementation: mutation check per new test, `npm run docs:api`, update the
feature specs that describe these behaviours (F-002, F-005, F-011, F-018/F-019/F-020 as needed, the
auth/device-link spec if any) and README OQ counts, one Decision Log entry, reviewer (4 lenses).
