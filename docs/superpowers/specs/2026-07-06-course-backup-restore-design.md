# Design Spec: Course Backup & Restore

> Status: approved for planning (2026-07-06), pending implementation go-ahead.

## Goal

Let an **Ultra**-tier course **owner** download a single JSON file containing
everything they authored in a course (structure + content — not student data),
so they have a local backup, and later re-upload that same file to restore the
course to that snapshot if something breaks. This is a disaster-recovery tool,
not a routine "save as" — usage is intentionally rate-limited.

## Decisions (locked during Q&A)

1. **Scope = whole course**, all lesson types (READING/QUIZ/VIDEO/ASSIGNMENT).
2. **Content, not instance data.** The file contains only what the teacher
   authored: `Module`/`Section`/`Lesson`/`Quiz`/`Question`/`QuestionOption`/
   `Assignment` config + R2 lesson bodies. It never contains `Enrollment`,
   `LessonProgress`, `QuizAttempt`, `DiscussionMessage`, `ModuleUnlock`,
   `Submission`, or any other learner-generated data — matches the universal
   LMS convention (Moodle backup-settings split, Canvas Course Export vs
   Gradebook Export, Open edX OLX export).
3. **Media = URL reference only.** No binary bundling; the file assumes R2/
   Cloudinary assets it references still exist.
4. **Restore target = the same course only.** Importing into a different/new
   course (clone/migrate) is **out of scope — logged as a TODO** for later.
5. **Restore mechanism = diff-sync by ID inside one transaction**, not
   delete-then-recreate. IDs shared between the current course and the backup
   are updated in place (preserving learner FKs — `LessonProgress` /
   `QuizAttempt` / `DiscussionMessage` / `ModuleUnlock` all `onDelete: Cascade`
   off `Lesson`/`Module`, so recreating with fresh IDs would silently wipe
   every learner's progress). IDs only in the backup are re-inserted with
   their original id. IDs only in the current course are deleted — this is the
   intended "full-replace" semantics the owner asked for, and mirrors Moodle's
   "merge backup into this course" restore mode.
6. **Draft-review before commit.** Uploading a file first returns a diff
   summary (what will be added/updated/removed); the teacher confirms before
   anything is written — mirrors the existing docx-quiz-import
   parse-then-review pattern.
7. **RBAC = course OWNER only** (not co-teachers), gated on the **owner's**
   effective tier being Ultra — same pattern as `customize_appearance` /
   `gradebook_export`. Admin bypasses.
8. **No encryption/obfuscation of the file.** Not industry practice — SCORM/
   Common Cartridge/OLX packages are plain zip/XML/JSON by design (portability
   over secrecy); security is enforced by who can trigger the endpoint
   (RBAC + Ultra gate), not by scrambling the file.
9. **Rate-limited hard**: download ≤5/day, restore ≤3/day, per course — this
   is a break-glass tool, not a document-save action.
10. **Audit log = new, narrow table** (`CourseBackupAuditLog`), scoped only to
    backup/restore actions (not a generic course-action log — avoid designing
    for unknown future needs). Admin-only viewer page with a filter by action.

## Non-goals (v1) — TODO for later

- Import/restore into a different or brand-new course (clone/duplicate course
  from a backup file).
- Versioning (keep 5–10 recent snapshots + restore any of them). Industry
  precedent (Google Docs / Canvas / git-backed content pipelines) implements
  this as **automatic server-side snapshots on save**, orthogonal to this
  manual export/import feature — it is not built on top of this work.
- File encryption/obfuscation — revisit only if a compliance/IP-protection
  requirement appears later.
- Bundling actual media binaries (images/video) into the backup file.

---

## Architecture

Five units:

1. **Exporter** — walks the course tree, reads R2 bodies, assembles the JSON.
2. **Backup schema** (zod) — the single source of truth for the file shape,
   used by both export (implicitly) and import (strict validation).
3. **Diff engine** (pure, no I/O) — given `(currentTree, backupTree)`, returns
   `{ toInsert, toUpdate, toDelete }` per entity level. Used by both the
   preview endpoint and the commit endpoint so they can never disagree.
4. **Restorer** — executes the diff inside a Prisma transaction, then
   reconciles R2 lesson bodies.
5. **Audit + rate-limit wrapper** around both endpoints.

### File-level map

| Unit              | File                                                            | Purpose                                                                                          |
| ----------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Backup schema     | `src/lib/course-backup-schema.ts` (new)                         | Zod schema for the export/import JSON shape + `CourseBackup` type                                |
| Exporter          | `src/lib/course-backup-export.ts` (new)                         | `buildCourseBackup(courseId) → CourseBackup` (DB + R2 reads)                                     |
| Diff engine       | `src/lib/course-backup-diff.ts` (new)                           | Pure `diffCourseBackup(current, backup) → CourseBackupDiff`                                      |
| Restorer          | `src/lib/course-backup-restore.ts` (new)                        | `restoreCourseBackup(courseId, backup) → CourseBackupDiff` (writes)                              |
| Content I/O       | `src/utils/lesson-content.ts` (existing)                        | `readLessonContent`/`writeLessonContent`/`deleteLessonContent`                                   |
| API routes        | `src/app/api/courses/[id]/backup/**` (new, see below)           | download / restore/preview / restore                                                             |
| Admin viewer page | `src/app/admin/course-backup-logs/page.tsx` (new)               | Server-rendered table + action filter, admin-only (queries Prisma directly, like `/admin/users`) |
| Teacher UI        | Course Settings → new `CourseBackupSection.tsx` (new component) | Download button, upload + diff-preview dialog + confirm                                          |

---

## Backup file shape (v1)

```jsonc
{
  "version": 1,
  "courseId": "…", // hard-checked against the target course on restore
  "courseTitle": "…", // human sanity display only, not trusted for logic
  "exportedAt": "2026-07-06T…Z",
  "modules": [
    {
      "id": "…",
      "title": "…",
      "summary": "…",
      "sortOrder": 0,
      "passwordHash": null,
      "availableFrom": null,
      "availableUntil": null,
      "sections": [{ "id": "…", "title": "…", "sortOrder": 0 }],
      "lessons": [
        {
          "id": "…",
          "sectionId": null,
          "title": "…",
          "type": "READING",
          "sortOrder": 0,
          "optional": false,
          "estimatedMinutes": null,
          "videoUrl": null,
          "completionRule": "MANUAL",
          "completionThreshold": null,
          "completionEnforced": true,
          "content": {
            /* Tiptap JSON, READING/ASSIGNMENT only, else omitted */
          },
          "quiz": {
            /* see below, QUIZ lessons only */
          },
          "assignment": {
            /* see below, ASSIGNMENT lessons only */
          },
        },
      ],
    },
  ],
}
```

- `quiz`: `{ id, passingScore, required, timeLimitSeconds, shuffleQuestions, shuffleOptions, poolSize, questions: [{ id, prompt, type, explanation, points, sortOrder, atSeconds, data, mediaUrl, mediaKind, options: [{ id, text, isCorrect, sortOrder, mediaUrl, mediaKind }] }] }`
- `assignment`: `{ id, maxPoints, dueAt, allowLate, submissionTypes, maxFileSizeMB, maxFiles, rubric }`
- Every `id` is the **real production id** at export time — restore relies on
  these being stable, not regenerated.
- Zod schema rejects unknown keys (no `.passthrough()`), enforces `type` /
  `LessonType` / `QuestionType` enum membership against the current app
  enums (a backup made before a type existed just won't validate — acceptable,
  matches "same course, roughly same version" scope), and caps array sizes
  (e.g. max 200 lessons / max 500 questions total) as a sanity + DoS guard.

---

## Export flow

`GET /api/courses/[id]/backup`

1. `requireAuth` → fetch `course.ownerId` + `course.owner.{tier,tierExpiresAt}`.
2. Require `user.id === course.ownerId || user.role === "admin"` (403
   otherwise) — **stricter than `getCourseViewAccess.isOwnerOrAdmin`**, which
   also admits accepted co-teachers; this feature is owner-only by decision.
3. `requireFeatureForTier(effectiveTier(course.owner), FEATURES.COURSE_BACKUP_RESTORE)`.
4. `enforceRateLimit(courseId, { name: "course-backup-download", limit: 5, windowSec: 86400 })`.
5. `buildCourseBackup(courseId)`: one query for the module→section→lesson→
   quiz→question→option tree, then parallel `readLessonContent` for every
   READING/ASSIGNMENT lesson.
6. Write `CourseBackupAuditLog` (`action: "DOWNLOAD"`, best-effort, never
   fails the response).
7. Return as `Content-Disposition: attachment; filename="course-<id>-backup-<date>.json"`.

## Restore flow (draft-review, two calls)

**Preview** — `POST /api/courses/[id]/backup/restore/preview`

1. Same auth/ownership/tier gate as export (no rate limit needed here beyond
   a light generous one, e.g. 20/day, to stop it being used as a scraping
   oracle).
2. Parse `multipart/form-data` file, cap size (**30 MB**), `JSON.parse` inside
   try/catch (422 on failure), validate with the zod backup schema (400 with
   the first validation error).
3. **Hard check**: `backup.courseId === courseId` (400 `COURSE_ID_MISMATCH`
   otherwise) — the file's ids are only meaningful for the course they came
   from; this also blocks a crafted file trying to reattach ids under a
   different course.
4. Load the current tree (same shape as the exporter, ids only where full
   content isn't needed for diffing).
5. `diffCourseBackup(current, backup)` → counts + a short list of titles per
   bucket (added/updated/removed) at module and lesson granularity — this is
   what the confirm dialog renders. Returns the diff only; **writes nothing**.

**Commit** — `POST /api/courses/[id]/backup/restore`

Same request shape (the client resends the file — no server-side temp
storage of an uploaded file between preview and commit, so there's no extra
blob-lifecycle/cleanup surface to secure).

1. Steps 1–4 identical to preview (independent re-validation — never trust a
   client-held "I already validated this" claim).
2. `enforceRateLimit(courseId, { name: "course-backup-restore", limit: 3, windowSec: 86400 })`.
3. Recompute the diff (same pure function preview used).
4. **R2 writes first**: for every lesson in `toInsert ∪ toUpdate` whose type
   is READING/ASSIGNMENT, `writeLessonContent`. If any write throws, abort
   before touching Postgres (fail-fast; a partial R2 write is harmless/
   idempotent since it'll be rewritten on retry).
5. **DB transaction** (`prisma.$transaction`): for modules → sections →
   lessons → quiz/questions/options → assignment, in that nesting order:
   - `toDelete`: `deleteMany` by id (cascades handle children; this is the
     intended destructive part of "full-replace" for content that no longer
     exists in the backup).
   - `toUpdate`: `update` by id with the backup's fields.
   - `toInsert`: `create` with `id: backup.id` explicit (Prisma allows
     specifying an `@id` field on create) and the correct parent id **taken
     from the JSON nesting position being processed**, never from a flat
     field elsewhere in the file — this is what prevents a crafted file from
     reattaching a lesson under an arbitrary `moduleId`.
6. **R2 cleanup** (after commit, best-effort): `deleteLessonContent` for every
   lesson in `toDelete` that was READING/ASSIGNMENT. Failure here is logged,
   not surfaced — the DB is already the source of truth and is correct.
7. Write `CourseBackupAuditLog` (`action: "RESTORE"`, `detail`: the diff
   counts) — this one is not best-effort-swallowed the same way as download;
   log failure is still non-fatal to the response, but errors are logged
   loudly (restore is the destructive action worth being able to trace).
8. Return the diff summary (same shape as preview) as confirmation.

---

## Entitlements / gating

New feature key **`course_backup_restore`** in `FEATURE_REGISTRY`
(`src/configs/features.ts`): `type: "boolean"`, `default: false`,
`category: FeatureCategory.Authoring` (co-located with `quiz_import_docx`/
`autosave` — content-authoring tooling). Seed: enabled for `ultra` only.
Update `scripts/check-feature-sync.ts` fixtures/seed accordingly.

Enforced in:

1. **Client** — Course Settings "Backup & Restore" section wrapped in
   `ModernPremiumFeature` / `useFeature(FEATURES.COURSE_BACKUP_RESTORE)` for
   the upsell lock, resolved **against the owner's tier** (the viewing user
   IS the owner in this UI, so this reduces to the normal client hook, but
   note it is never shown to co-teachers per the RBAC decision — hide the
   whole section unless `isOwner`, independent of tier).
2. **Server** — both export and restore resolve `effectiveTier(course.owner)`
   and call `requireFeatureForTier`, exactly like `settings/route.ts`'s
   `customize_appearance` gate. Never read `user.tier` directly.
3. **Ownership** — explicit `user.id === course.ownerId || user.role === "admin"`
   check before the tier gate (owner-only, stricter than the general
   `isOwnerOrAdmin` co-teacher-inclusive helper).

---

## Data model (Prisma, `littlehouse` schema)

### `CourseBackupAuditLog` (new — narrow, backup/restore only)

Denormalized like `AdminAuditLog` (no FK relations, so the log survives
course/user deletion and stays a reliable trail):

```prisma
model CourseBackupAuditLog {
  id          String   @id @default(cuid())
  courseId    String
  courseTitle String
  actorId     String
  actorEmail  String
  action      String   // "DOWNLOAD" | "RESTORE"
  // RESTORE detail: { modulesAdded, modulesUpdated, modulesRemoved,
  //                    lessonsAdded, lessonsUpdated, lessonsRemoved, … }
  detail      Json?
  createdAt   DateTime @default(now())

  @@index([courseId])
  @@index([actorId])
  @@index([action])
  @@map("course_backup_audit_logs")
  @@schema("littlehouse")
}
```

Additive migration (no destructive changes) — regular `db:migrate:deploy`.

---

## API routes

| Route                                                                                                                                                                                                                           | Method | Purpose                                     | Auth/gate                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------- | ------------------------------------------------------- |
| `/api/courses/[id]/backup`                                                                                                                                                                                                      | `GET`  | Download the course backup JSON             | owner-only + `course_backup_restore` + rate-limit 5/day |
| `/api/courses/[id]/backup/restore/preview`                                                                                                                                                                                      | `POST` | Validate upload, return diff, write nothing | owner-only + gate                                       |
| `/api/courses/[id]/backup/restore`                                                                                                                                                                                              | `POST` | Re-validate, execute diff-sync, audit-log   | owner-only + gate + rate-limit 3/day                    |
| (No separate admin list API — `/admin/course-backup-logs` is a server-rendered page that queries `CourseBackupAuditLog` directly via Prisma with `action`/`page` search params, mirroring the existing `/admin/users` pattern.) |

All follow the existing contract: `jsonOk`/`jsonError`/`handleApiError`,
`runtime="nodejs"`, `dynamic="force-dynamic"`.

## UI

- **Teacher — Course Settings → "Backup & Restore" section** (visible only to
  the literal owner, gated on their tier): "Tải xuống backup" button
  (triggers the GET, browser downloads the JSON); "Khôi phục từ file" button
  → file picker → calls `preview` → dialog shows the diff (added/updated/
  removed counts + a short titled list, deletions visually emphasized) →
  "Xác nhận khôi phục" calls the commit route → success/error toast.
- **Admin — `/admin/course-backup-logs`**: table (course title, actor email,
  action, detail summary, timestamp) with an action-type filter dropdown,
  following the existing admin table pattern (e.g. `/admin/discounts`).
- i18n: every new string added to `src/i18n/messages/{vi,en}.ts`.

## Error handling

- 400 `COURSE_ID_MISMATCH` / zod validation error / malformed JSON.
- 413 file too large (>30 MB).
- 403 not owner, or owner lacks `course_backup_restore`.
- 429 rate-limited (download or restore).
- 500 via `handleApiError`; R2 pre-write failure aborts before any DB write.

## Testing / verification

No test runner in the repo. Manually verify: as an Ultra owner, download a
backup; edit/delete a lesson in the UI; restore the backup and confirm the
lesson is back with its original content. Separately, seed a `LessonProgress`
row for a lesson that is **unchanged** between backup and restore, run a
restore, and confirm that row survives (proves the diff-sync ID-preservation
actually works, not just that content reverts). Confirm a lesson removed from
the backup is deleted on restore and its `LessonProgress`/`QuizAttempt`
cascade-delete as an accepted, visible-in-the-diff consequence. Confirm a
non-owner co-teacher cannot see the section at all, and a non-Ultra owner sees
the upsell lock. Confirm the 5/day and 3/day limits actually 429 on the 6th/
4th call. Run `npm run test:features`, `npm run lint`, `npm run build` green.

## Implementation phasing

Single phase (small enough not to split):

- `CourseBackupAuditLog` model + migration.
- Feature key + seed (`ultra` only) + `check-feature-sync` fixtures.
- Backup schema (zod) + exporter + diff engine + restorer.
- Three API routes + admin log route.
- Course Settings UI section + admin viewer page.
- i18n strings.

TODO (explicitly deferred, not part of this implementation):

- Restore into a different/new course (clone).
- Versioning (auto-snapshot, N most recent, restore any of them).
- File encryption/obfuscation.
