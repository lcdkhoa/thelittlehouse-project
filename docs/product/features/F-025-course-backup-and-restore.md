# F-025 Course Backup & Restore

Domain: Catalog & content
Status: as-is (verified 2026-12-11)

## Summary

Course owners on an entitled plan (`COURSE_BACKUP_RESTORE`, Ultra) and `admin`s can export a full JSON snapshot of a course's authored structure and content (excluding all learner data) via `GET /api/courses/{id}/backup`, preview the diff of a backup file via `POST /api/courses/{id}/backup/restore/preview`, and execute an ID-preserving diff-sync restore via `POST /api/courses/{id}/backup/restore`. All three routes share `requireCourseBackupAccess`, which strictly requires `user.role === "admin"` or `user.id === course.ownerId` (`ACCEPTED` co-teachers are denied with 403) and bypasses the `COURSE_BACKUP_RESTORE` tier gate for `admin` via `{ isAdmin: true }` (D-487). Each endpoint is rate-limited per course (`5/day` download, `20/day` preview, `3/day` restore), and downloads and restores write `AdminAuditLog` entries (plus `CourseEditLog` `RESTORE` on restore).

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
- **BR-025-2:** `GET /api/courses/{id}/backup` enforces `enforceRateLimit(courseId, { name: "course-backup-download", limit: 5, windowSec: 86_400 })`, builds the snapshot via `buildCourseBackup(courseId)` (modules, sections, lessons, R2 lesson bodies, quizzes/questions/options, assignments, and course/lesson attachments — no learner data), records `AdminAuditLog` (`action: "DOWNLOAD"`, `resource: "course_backup"`), and returns a downloadable JSON attachment (`Content-Disposition: attachment`).
  Evidence:
  - code: src/app/api/courses/[id]/backup/route.ts#GET
  - code: src/lib/course-backup-export.ts#buildCourseBackup
  - test: src/app/api/courses/[id]/backup/route.test.ts › GET /api/courses/[id]/backup › returns a JSON attachment
- **BR-025-3:** `parseCourseBackupUpload(req, courseId)` (shared by preview and restore) requires a non-empty multipart `file` up to 30 MB (`413` above limit), valid JSON (`422` otherwise) matching `courseBackupSchema`, `backup.courseId === courseId` (`400` otherwise), and every attachment `r2Key` matching `isOwnAttachmentKey(courseId, key)` (`courses/${courseId}/attachments/`, no `..` or `\`, `400` otherwise).
  Evidence:
  - code: src/lib/course-backup-upload.ts#parseCourseBackupUpload
  - code: src/lib/course-backup-upload.ts#isOwnAttachmentKey
  - test: src/app/api/courses/[id]/backup/restore/route.test.ts › POST /api/courses/[id]/backup/restore › maps a parse failure (bad upload) through handleApiError
- **BR-025-4:** `POST /api/courses/{id}/backup/restore/preview` rate-limits at `20/day` per course and returns `{ diff, summary }` via `previewCourseBackupRestore` without mutating Postgres or R2; `POST /api/courses/{id}/backup/restore` rate-limits at `3/day` per course, re-validates the upload via `parseCourseBackupUpload`, writes R2 lesson bodies first (fail-fast), then runs `restoreCourseBackup` in one DB transaction (ID-preserving diff-sync of modules, sections, lessons, quizzes, assignments, and attachment rows without deleting R2 attachment objects), logs `AdminAuditLog` (`RESTORE`, `course_backup`), and records `CourseEditLog` (`RESTORE`) best-effort.
  Evidence:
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
Then preview returns `{ diff, summary }` without mutating state, and restore writes R2 bodies + executes ID-preserving DB diff-sync + logs `AdminAuditLog` (`RESTORE`) and `CourseEditLog` (`RESTORE`), returning `{ diff, summary }` with 200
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
| POST /api/courses/{id}/backup/restore         | Validate upload and execute ID-preserving restore (3/day)     |

## UI surfaces

- **teacher-owner, admin:** Download backups and upload/preview/restore backup files in `CourseBackupSettings`, mounted in a `ModernFormDrawer` inside `CourseEditor` (`CourseEditorPage`, `/teach/courses/[id]`), with the menu entry shown in `CourseActionMenu` only when `isOwner` is true.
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
