# F-024 Course Edit Log & Purge

Domain: Catalog & content
Status: as-is (verified 2026-12-11)

## Summary

Course authoring mutations (courses, modules, sections, lessons, lesson bodies, quizzes, assignments, attachments, and backup restores) record best-effort audit rows in `CourseEditLog` via `recordCourseEdit`, while also updating `Course.contentUpdatedAt`/`contentUpdatedById` and optionally `Lesson.lastEditedAt`/`lastEditedById` (D-476). Consecutive edits by the same actor/impersonator on the same target and action within 10 minutes (`EDIT_LOG_COALESCE_MS`) coalesce into one row by incrementing `count`, updating `lastAt`, and merging `fields`. Only the `teacher-owner` and `admin` may read the paginated log via `GET /api/courses/{id}/edit-log` (`ACCEPTED` `co-teacher` gets 403; outsiders get 404; only `admin` sees `impersonator`). `GET /api/cron/course-edit-log-purge` runs `purgeCourseEditLog` under `CRON_SECRET` and `withCronRun` to delete rows older than 365 days in batches of 5000.

## Roles

| Role          | Access                                                                                            |
| ------------- | ------------------------------------------------------------------------------------------------- |
| student       | see S-024-3 (denied `GET /edit-log` with 404 to avoid leaking course existence)                   |
| teacher-owner | see S-024-1 (reads paginated edit log; `impersonator` identity hidden, only `impersonated: true`) |
| co-teacher    | see S-024-3 (denied `GET /edit-log` with 403)                                                     |
| admin         | see S-024-1 (reads paginated edit log with `impersonator` details; cron requires `CRON_SECRET`)   |
| teacher       | see S-024-3 (non-team `teacher` denied `GET /edit-log` with 404)                                  |
| anonymous     | see S-024-2, S-024-3, S-024-4 (401 on `GET /edit-log`; cron uses `CRON_SECRET` only, no session)  |

## Rules

- **BR-024-1:** `recordCourseEdit` (`src/lib/course-edit-log.ts`) is best-effort (catches and reports errors via `reportError` without failing the authoring write): inside a transaction it updates `Course.contentUpdatedAt`/`contentUpdatedById` (and `Lesson.lastEditedAt`/`lastEditedById` when `lessonId` is provided) and either coalesces into the latest matching `CourseEditLog` row (`courseId`, `actorId`, `impersonatorId`, `targetType`, `targetId`, `action`, `lastAt >= now - EDIT_LOG_COALESCE_MS` where `EDIT_LOG_COALESCE_MS = 10 min`) or creates a new row; `fields` are deduplicated and capped at `EDIT_LOG_MAX_FIELDS = 30` entries of `EDIT_LOG_FIELD_MAX_LEN = 64` chars, and `targetLabel` is resolved in `"vi"` and truncated to `EDIT_LOG_LABEL_MAX = 200`.
  Evidence:
  - decision: D-476
  - code: src/lib/course-edit-log.ts#recordCourseEdit
  - code: src/lib/course-edit-log.ts#EDIT_LOG_COALESCE_MS
  - test: src/lib/course-edit-log.test.ts › recordCourseEdit › creates a row and bumps course content timestamp
  - test: src/lib/course-edit-log.test.ts › recordCourseEdit › coalesces into a row whose lastAt is within 10 minutes
  - test: src/lib/course-edit-log.test.ts › recordCourseEdit › caps fields at 30 names of <=64 chars and label at 200
- **BR-024-2:** `GET /api/courses/{id}/edit-log` requires `requireAuth(req)`, returns 404 if the course is missing, allows `user.role === "admin"` or `course.ownerId === user.id`, returns 403 for an `ACCEPTED` `co-teacher` (`isCourseTeacher`), and returns 404 for all other authenticated callers (`student` or non-team `teacher`) so course existence is not leaked.
  Evidence:
  - decision: D-476
  - code: src/app/api/courses/[id]/edit-log/route.ts#GET
  - test: src/app/api/courses/[id]/edit-log/route.test.ts › GET /api/courses/[id]/edit-log › returns 404 for student and teacher outside the course
  - test: src/app/api/courses/[id]/edit-log/route.test.ts › GET /api/courses/[id]/edit-log › returns 403 for accepted co-teacher
- **BR-024-3:** `listCourseEditLog` returns 20 items per page (`EDIT_LOG_PAGE_SIZE = 20`, invalid/non-positive `page` clamped to `1`, using the last repeated `page` query parameter) ordered by `lastAt desc, id asc`, sets `impersonated: Boolean(impersonatorId)`, and includes `impersonator: { id, name }` only when `viewerIsAdmin` is true (`null` for the `teacher-owner`).
  Evidence:
  - decision: D-476
  - code: src/lib/course-edit-log.ts#listCourseEditLog
  - test: src/app/api/courses/[id]/edit-log/route.test.ts › GET /api/courses/[id]/edit-log › returns 200 with viewerIsAdmin=false for course owner
  - test: src/app/api/courses/[id]/edit-log/route.test.ts › GET /api/courses/[id]/edit-log › returns 200 with viewerIsAdmin=true for admin
  - test: src/app/api/courses/[id]/edit-log/route.test.ts › GET /api/courses/[id]/edit-log › clamps invalid page to 1 and uses last repeated page param
- **BR-024-4:** `GET /api/cron/course-edit-log-purge` checks `isCronAuthorized(req)` (401 when `CRON_SECRET` is unset or mismatched), runs inside `withCronRun("course-edit-log-purge", ...)`, and deletes `CourseEditLog` rows with `lastAt < now - 365 days` (`EDIT_LOG_RETENTION_DAYS = 365`) in batches of `EDIT_LOG_PURGE_BATCH = 5000`, returning `{ deleted }`.
  Evidence:
  - decision: D-476
  - code: src/app/api/cron/course-edit-log-purge/route.ts#GET
  - code: src/lib/course-edit-log.ts#purgeCourseEditLog
  - test: src/app/api/cron/course-edit-log-purge/route.test.ts › GET /api/cron/course-edit-log-purge › purges old course edit logs when authorized
  - test: src/app/api/cron/course-edit-log-purge/route.test.ts › GET /api/cron/course-edit-log-purge › rejects a wrong secret (401)

## Scenarios

### S-024-1 Owner or admin reads paginated course edit log

Role: teacher-owner, admin
Given a `teacher-owner` or `admin` for an existing course
When they call `GET /api/courses/{id}/edit-log` (optionally with `page=N`)
Then `listCourseEditLog` returns `{ items, total, page, pageSize: 20 }` with 200, clamping invalid `page` to `1` and exposing `impersonator` details only when `viewerIsAdmin` is true
Evidence:

- test: src/app/api/courses/[id]/edit-log/route.test.ts › GET /api/courses/[id]/edit-log › returns 200 with viewerIsAdmin=false for course owner
- test: src/app/api/courses/[id]/edit-log/route.test.ts › GET /api/courses/[id]/edit-log › returns 200 with viewerIsAdmin=true for admin
- test: src/app/api/courses/[id]/edit-log/route.test.ts › GET /api/courses/[id]/edit-log › clamps invalid page to 1 and uses last repeated page param

### S-024-2 Cron job purges edit logs older than 365 days

Role: anonymous
Given a system cron caller (no user session; an admin session without `CRON_SECRET` gets 401) bearing a valid `CRON_SECRET`
When `GET /api/cron/course-edit-log-purge` runs
Then `withCronRun` executes `purgeCourseEditLog(new Date())` in 5000-row batches and returns `{ deleted }` with 200
Evidence:

- test: src/app/api/cron/course-edit-log-purge/route.test.ts › GET /api/cron/course-edit-log-purge › purges old course edit logs when authorized

### S-024-3 Co-teacher, student, non-team teacher, and anonymous callers are denied edit-log reads

Role: co-teacher, student, teacher, anonymous
Given an unauthenticated caller, an `ACCEPTED` `co-teacher`, a `student`, or a non-team `teacher`
When they call `GET /api/courses/{id}/edit-log`
Then the server responds with 401 (unauthenticated), 403 (`co-teacher`), or 404 (`student` / non-team `teacher`)
Evidence:

- test: src/app/api/courses/[id]/edit-log/route.test.ts › GET /api/courses/[id]/edit-log › returns 401 when unauthenticated
- test: src/app/api/courses/[id]/edit-log/route.test.ts › GET /api/courses/[id]/edit-log › returns 403 for accepted co-teacher
- test: src/app/api/courses/[id]/edit-log/route.test.ts › GET /api/courses/[id]/edit-log › returns 404 for student and teacher outside the course

### S-024-4 Unauthenticated cron requests are rejected with 401

Role: anonymous
Given a missing or incorrect `CRON_SECRET`
When `GET /api/cron/course-edit-log-purge` is called
Then the route returns 401 without running `purgeCourseEditLog`
Evidence:

- test: src/app/api/cron/course-edit-log-purge/route.test.ts › GET /api/cron/course-edit-log-purge › rejects a wrong secret (401)
- test: src/app/api/cron/course-edit-log-purge/route.test.ts › GET /api/cron/course-edit-log-purge › rejects when CRON_SECRET is unset (401)

## Endpoints

| Method & Path                       | Purpose                                                      |
| ----------------------------------- | ------------------------------------------------------------ |
| GET /api/courses/{id}/edit-log      | Read paginated `CourseEditLog` entries (owner & admin only)  |
| GET /api/cron/course-edit-log-purge | Purge `CourseEditLog` entries older than 365 days (cron job) |

## UI surfaces

- **teacher-owner, admin:** View paginated course edit history in `CourseEditLogDrawer`, mounted in `CourseEditor` (`CourseEditorPage`, `/teach/courses/[id]`) only when client `isOwner` is true (`admin`, `!course.ownerId`, or `course.ownerId === user.id`; `CourseActionMenu` also hides the Edit Log tile for co-teachers).
  Evidence:
  - code: src/app/teach/components/CourseEditLogDrawer.tsx#CourseEditLogDrawer
  - code: src/app/teach/components/CourseEditor.tsx#CourseEditor
  - code: src/app/teach/components/CourseActionMenu.tsx#CourseActionMenu

## Data

- `CourseEditLog`
- `Course`
- `Lesson`

## Open questions

None.
