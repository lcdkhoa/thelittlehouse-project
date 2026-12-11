# F-025 Course Backup & Restore

Domain: Catalog & content
Status: as-is (verified 2026-12-11)

## Summary

Course owners on an entitled plan (`COURSE_BACKUP_RESTORE`, Ultra) and `admin`s can export a JSON snapshot of a course's module/section/lesson tree and content (the export includes no learner data, and omits `bunnyVideoId`, `audioTranscript`, and course-level metadata other than `id` and `title`) via `GET /api/courses/{id}/backup`, preview the diff of a backup file via `POST /api/courses/{id}/backup/restore/preview`, and execute an ID-preserving diff-sync restore (D-155) via `POST /api/courses/{id}/backup/restore` (preserving `Module`/`Section`/`Lesson` IDs, keeping `Assignment` IDs only for surviving lessons, deleting modules/lessons/assignments absent from the backup along with their cascaded learner rows, and deleting and recreating `Quiz` questions/options and `LessonAttachment` rows; D-155). All three routes share `requireCourseBackupAccess`, which strictly requires `user.role === "admin"` or `user.id === course.ownerId` (`ACCEPTED` co-teachers are denied with 403) and bypasses the `COURSE_BACKUP_RESTORE` tier gate for `admin` via `{ isAdmin: true }` (D-487). Each endpoint is rate-limited per course (`5/day` download, `20/day` preview, `3/day` restore), and downloads and restores write `AdminAuditLog` entries (plus `CourseEditLog` `RESTORE` on restore).

## Roles

| Role          | Access                                                                                       |
| ------------- | -------------------------------------------------------------------------------------------- |
| student       | see S-025-4 (denied all backup/restore routes with 403)                                      |
| teacher-owner | see S-025-1, S-025-2, S-025-3 (must hold `COURSE_BACKUP_RESTORE` on effective tier)          |
| co-teacher    | see S-025-4 (`ACCEPTED` co-teacher is denied with 403 by `requireCourseBackupAccess`)        |
| admin         | see S-025-1, S-025-2 (bypasses ownership check and `COURSE_BACKUP_RESTORE` tier gate, D-487) |
| teacher       | see S-025-4 (non-owner `teacher` denied with 403)                                            |
| anonymous     | see S-025-4 (401 via `requireAuth` inside `requireCourseBackupAccess`)                       |

## Rules

- **BR-025-1:** `requireCourseBackupAccess(req, courseId)` authenticates via `requireAuth(req)`, looks up the course (throwing `AuthError(403, "Course not found")` when missing), denies anyone who is neither `user.role === "admin"` nor `course.ownerId === user.id` (including `ACCEPTED` co-teachers) with 403, and enforces `requireFeatureForTier(ownerTier, FEATURES.COURSE_BACKUP_RESTORE, { isAdmin: user.role === "admin" })` (D-487).
  Evidence:
  - decision: D-487
  - code: src/lib/course-backup-access.ts#requireCourseBackupAccess
  - test: src/lib/course-backup-access.test.ts › requireCourseBackupAccess › allows an admin even when not the owner
  - test: src/lib/course-backup-access.test.ts › requireCourseBackupAccess › throws 403 when the requester is a non-owner, non-admin (a co-teacher is not enough)
  - test: src/lib/course-backup-access.test.ts › requireCourseBackupAccess › propagates a feature-gate rejection (e.g. non-Ultra owner)
- **BR-025-2:** `GET /api/courses/{id}/backup` enforces `enforceRateLimit(courseId, { name: "course-backup-download", limit: 5, windowSec: 86_400 })`, builds the snapshot via `buildCourseBackup(courseId)` (course `id` and `title`, modules, sections, lessons without `bunnyVideoId` or `audioTranscript`, R2 lesson bodies, quizzes/questions/options, assignments, and course/lesson attachment metadata — the export excludes all learner data and all other course-level metadata; D-155), records `AdminAuditLog` (`action: "DOWNLOAD"`, `resource: "course_backup"`), and returns a downloadable JSON attachment (`Content-Disposition: attachment`).
  Evidence:
  - decision: D-155
  - code: src/app/api/courses/[id]/backup/route.ts#GET
  - code: src/lib/course-backup-export.ts#buildCourseBackup
  - test: src/app/api/courses/[id]/backup/route.test.ts › GET /api/courses/[id]/backup › returns a JSON attachment
- **BR-025-3:** `parseCourseBackupUpload(req, courseId)` (shared by preview and restore) requires a non-empty multipart `file` up to 30 MB (`413` above limit), valid JSON (`422` otherwise) matching `courseBackupSchema`, `backup.courseId === courseId` (`400` otherwise), and every attachment `r2Key` matching `isOwnAttachmentKey(courseId, key)` (`courses/${courseId}/attachments/`, no `..` or `\`, `400` otherwise).
  Evidence:
  - code: src/lib/course-backup-upload.ts#parseCourseBackupUpload
  - code: src/lib/course-backup-upload.ts#isOwnAttachmentKey
  - test: src/app/api/courses/[id]/backup/restore/route.test.ts › POST /api/courses/[id]/backup/restore › maps a parse failure (bad upload) through handleApiError
- **BR-025-4:** `POST /api/courses/{id}/backup/restore/preview` rate-limits at `20/day` per course and returns `{ diff, summary }` via `previewCourseBackupRestore` without mutating Postgres or R2; `POST /api/courses/{id}/backup/restore` spends its `3/day` per-course rate-limit slot before calling `parseCourseBackupUpload`, writes R2 lesson bodies before opening the DB transaction (so an R2 write error aborts before touching Postgres, whereas a later DB transaction failure leaves the written R2 bodies changed), and runs `restoreCourseBackup` in one DB transaction (D-155): `Module`, `Section`, and `Lesson` IDs are preserved (re-created lessons lack `bunnyVideoId`, so uploaded-video lessons do not come back), modules and lessons missing from the backup are deleted (`deleteMany`, cascading learner rows such as `LessonProgress`, `QuizAttempt`, and `Assignment` → `Submission`), `Assignment` is upserted by `lessonId` without the backup's assignment ID (so only surviving lessons keep their `Assignment` ID; re-created lessons get a new ID, and a surviving lesson whose assignment is absent from the backup runs `tx.assignment.deleteMany`, cascading its `Submission` rows), `Quiz` `Question` and `QuestionOption` rows are deleted and recreated (kept on purpose vs D-488), and `LessonAttachment` rows are deleted and recreated without deleting R2 attachment objects (using the R2 object's size if present, or falling back to the backup file's `sizeBytes` when R2 returns 404/error); finally it logs `AdminAuditLog` (`RESTORE`, `course_backup`) and `CourseEditLog` (`RESTORE`) best-effort.
  Evidence:
  - decision: D-155
  - code: src/app/api/courses/[id]/backup/restore/preview/route.ts#POST
  - code: src/app/api/courses/[id]/backup/restore/route.ts#POST
  - code: src/lib/course-backup-restore.ts#restoreCourseBackup
  - test: src/app/api/courses/[id]/backup/restore/preview/route.test.ts › POST /api/courses/[id]/backup/restore/preview › returns a diff + summary without mutating
  - test: src/app/api/courses/[id]/backup/restore/route.test.ts › POST /api/courses/[id]/backup/restore › restores and returns the diff + summary

## Scenarios

### S-025-1 Entitled owner or admin downloads a course backup

Role: teacher-owner, admin
Given a `teacher-owner` whose tier enables `COURSE_BACKUP_RESTORE` (or an `admin` on any course) within the `5/day` course rate limit
When they call `GET /api/courses/{id}/backup`
Then `buildCourseBackup` exports structure and content (no learner data), `logAdminAction` records `DOWNLOAD`, and the JSON attachment is returned with 200
Evidence:

- test: src/app/api/courses/[id]/backup/route.test.ts › GET /api/courses/[id]/backup › returns a JSON attachment
- test: src/lib/course-backup-access.test.ts › requireCourseBackupAccess › allows an admin even when not the owner

### S-025-2 Entitled owner or admin previews and executes a course restore

Role: teacher-owner, admin
Given a `teacher-owner` with `COURSE_BACKUP_RESTORE` (or an `admin`) uploading a valid backup file belonging to `courseId` within the `20/day` preview and `3/day` restore limits
When they call `POST /api/courses/{id}/backup/restore/preview` or `POST /api/courses/{id}/backup/restore`
Then preview returns `{ diff, summary }` without mutating state, and restore writes R2 bodies + executes the DB diff-sync (preserving `Module`/`Section`/`Lesson` IDs, keeping `Assignment` IDs only on surviving lessons, deleting absent modules/lessons/assignments and their cascaded learner rows, and deleting and recreating `Quiz` questions/options and `LessonAttachment` rows) + logs `AdminAuditLog` (`RESTORE`) and `CourseEditLog` (`RESTORE`), returning `{ diff, summary }` with 200
Evidence:

- test: src/app/api/courses/[id]/backup/restore/preview/route.test.ts › POST /api/courses/[id]/backup/restore/preview › returns a diff + summary without mutating
- test: src/app/api/courses/[id]/backup/restore/route.test.ts › POST /api/courses/[id]/backup/restore › restores and returns the diff + summary

### S-025-3 Non-entitled owner is blocked with 403 FEATURE_LOCKED

Role: teacher-owner
Given a `teacher-owner` whose effective tier lacks `COURSE_BACKUP_RESTORE`
When they call `GET /api/courses/{id}/backup`, `POST /api/courses/{id}/backup/restore/preview`, or `POST /api/courses/{id}/backup/restore`
Then `requireCourseBackupAccess` rejects with 403 `FEATURE_LOCKED`
Evidence:

- test: src/lib/course-backup-access.test.ts › requireCourseBackupAccess › propagates a feature-gate rejection (e.g. non-Ultra owner)
- test: src/app/api/courses/[id]/backup/route.test.ts › GET /api/courses/[id]/backup › maps a deny (403) from requireCourseBackupAccess

### S-025-4 Co-teachers, students, non-owner teachers, and anonymous callers are denied

Role: co-teacher, student, teacher, anonymous
Given an unauthenticated caller, a `student`, an `ACCEPTED` `co-teacher`, or a non-owner `teacher`
When they call `GET /api/courses/{id}/backup`, `POST /api/courses/{id}/backup/restore/preview`, or `POST /api/courses/{id}/backup/restore`
Then `requireCourseBackupAccess` rejects with 401 (unauthenticated) or 403 (forbidden)
Evidence:

- test: src/lib/course-backup-access.test.ts › requireCourseBackupAccess › throws 403 when the requester is a non-owner, non-admin (a co-teacher is not enough)
- test: src/app/api/courses/[id]/backup/restore/preview/route.test.ts › POST /api/courses/[id]/backup/restore/preview › maps a deny (403) from requireCourseBackupAccess
- test: src/app/api/courses/[id]/backup/restore/route.test.ts › POST /api/courses/[id]/backup/restore › maps a deny (403) from requireCourseBackupAccess

## Endpoints

| Method & Path                                 | Purpose                                                       |
| --------------------------------------------- | ------------------------------------------------------------- |
| GET /api/courses/{id}/backup                  | Download course backup JSON attachment (5/day rate limit)     |
| POST /api/courses/{id}/backup/restore/preview | Validate backup upload and return diff preview (20/day limit) |
| POST /api/courses/{id}/backup/restore         | Validate upload and execute course restore (3/day limit)      |

## UI surfaces

- **teacher-owner, admin:** Download backups and upload/preview/restore backup files in `CourseBackupSettings`, mounted in a `ModernFormDrawer` inside `CourseEditor` (`CourseEditorPage`, `/teach/courses/[id]`), with the menu entry shown in `CourseActionMenu` only when client `isOwner` is true (`admin`, `!course.ownerId`, or `course.ownerId === user.id`).
  Evidence:
  - code: src/app/teach/components/CourseBackupSettings.tsx#CourseBackupSettings
  - code: src/app/teach/components/CourseEditor.tsx#CourseEditor
  - code: src/app/teach/components/CourseActionMenu.tsx#CourseActionMenu

## Data

- `Course`
- `Module`
- `Section`
- `Lesson`
- `LessonAttachment`

## Open questions

None.
