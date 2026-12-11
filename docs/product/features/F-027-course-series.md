# F-027 Course Series

Domain: Catalog & content
Status: as-is (verified 2026-12-12)

## Summary

`CourseSeries` is a lightweight, teacher-owned ordered shelf of related courses (D-147). Any authenticated user can list their own series via `GET /api/series`, while `teacher` and `admin` accounts can create new series via `POST /api/series` with a server-generated Vietnamese-safe slug and `P2002` collision suffix retry. Attaching or reordering a course in a series is performed on `POST /api/courses` or `PATCH /api/courses/{id}` (owner-only or `admin`, covered in F-021), and the course overview page displays sibling courses in a series section when more than one course in the series is visible to the viewer.

## Roles

| Role          | Access                                                                                                             |
| ------------- | ------------------------------------------------------------------------------------------------------------------ |
| student       | see S-027-1, S-027-3, S-027-4 (reads own empty `GET /api/series`; 403 on `POST`; sees visible siblings)            |
| teacher-owner | see S-027-1, S-027-2, S-027-4 (lists and creates own series; assigns via `PATCH /api/courses/{id}` in F-021)       |
| co-teacher    | see S-027-1, S-027-2, S-027-4 (cannot assign series on course; sees current course injected in `SeriesCoursesTab`) |
| admin         | see S-027-1, S-027-2, S-027-4 (lists/creates own series; can assign any series in F-021)                           |
| teacher       | see S-027-1, S-027-2, S-027-4 (lists and creates own series; sees visible siblings on overview)                    |
| anonymous     | see S-027-3, S-027-4 (401 on `GET`/`POST /api/series`; sees `PUBLIC` siblings on overview)                         |

## Rules

- **BR-027-1:** `GET /api/series` requires `requireAuth(req)` and returns `CourseSeries` rows filtered strictly by `where: { ownerId: user.id }`, ordered by `createdAt` asc with course counts.
  Evidence:
  - decision: D-147
  - code: src/app/api/series/route.ts#GET
  - test: src/app/api/series/route.test.ts › GET /api/series › returns the caller's own series
  - test: src/app/api/series/route.test.ts › GET /api/series › maps a 401 from requireAuth
- **BR-027-2:** `POST /api/series` requires `requirePermission(req, "create", "series")` (`teacher` or `admin`), validates `seriesCreateSchema` (`title` 1–160 chars, optional `excerpt` 1–500 chars), derives a Vietnamese-safe slug (`slugify`, fallback `"series"`), stamps `ownerId: ctx.user.id`, retries `P2002` slug collisions up to 20 times with numeric suffixes (`-2`, `-3`, ...), and returns 200 (`jsonOk(created)`).
  Evidence:
  - decision: D-147
  - code: src/app/api/series/route.ts#POST
  - code: src/lib/validation.ts#seriesCreateSchema
  - test: src/app/api/series/route.test.ts › POST /api/series › creates a series owned by the caller
  - test: src/app/api/series/route.test.ts › POST /api/series › retries with a suffixed slug on a P2002 collision
- **BR-027-3:** On the course overview page (`getCourseOverviewData`), `series.courses` is filtered by `courseListWhere(user)` and ordered by `seriesOrder` asc, `createdAt` asc; if the current course is absent from `series.courses` (for example, an `ACCEPTED` `co-teacher` viewing a `PRIVATE` course), `getCourseOverviewData` injects the current course and re-sorts by `seriesOrder`, and `CourseOverview` renders `SeriesCoursesTab` only when `series.courses.length > 1`.
  Evidence:
  - decision: D-147
  - code: src/utils/get-course-overview.ts#getCourseOverviewData
  - code: src/app/courses/components/overview/CourseOverview.tsx#CourseOverview
  - test: src/utils/get-course-overview.test.ts › getCourseOverviewData › injects the current course into its series when missing (co-teacher on PRIVATE course)
  - test: src/app/courses/components/overview/CourseOverview.test.tsx › CourseOverview — single vertical page layout (no tabs, D-443) › renders series section when series carries >1 courses
  - test: src/app/courses/components/overview/CourseOverview.test.tsx › CourseOverview — single vertical page layout (no tabs, D-443) › does not render series section when series has only 1 course

## Scenarios

### S-027-1 Signed-in user lists their own series

Role: student, teacher-owner, co-teacher, admin, teacher
Given an authenticated user
When they call `GET /api/series`
Then the server returns 200 with `CourseSeries` rows where `ownerId === user.id` ordered by `createdAt` asc
Evidence:

- code: src/app/api/series/route.ts#GET
- test: src/app/api/series/route.test.ts › GET /api/series › returns the caller's own series

### S-027-2 Teacher or admin creates a series with collision-safe slug

Role: teacher-owner, co-teacher, admin, teacher
Given an authenticated `teacher` or `admin`
When they call `POST /api/series` with a valid `seriesCreateSchema` payload
Then a new `CourseSeries` owned by the caller is created with a Vietnamese-safe slug (retrying `P2002` up to 20 times) and returned with 200; invalid payloads return 400
Evidence:

- code: src/app/api/series/route.ts#POST
- test: src/app/api/series/route.test.ts › POST /api/series › creates a series owned by the caller
- test: src/app/api/series/route.test.ts › POST /api/series › retries with a suffixed slug on a P2002 collision
- test: src/app/api/series/route.test.ts › POST /api/series › returns 400 on an empty title (zod)

### S-027-3 Anonymous or student callers are denied series creation

Role: student, anonymous
Given an unauthenticated caller or an authenticated `student`
When they call `POST /api/series` (or `anonymous` calls `GET /api/series`)
Then `requirePermission` / `requireAuth` rejects with 401 (unauthenticated) or 403 (`student`)
Evidence:

- code: src/lib/auth.ts#requirePermission
- test: src/app/api/series/route.test.ts › GET /api/series › maps a 401 from requireAuth
- test: src/app/api/series/route.test.ts › POST /api/series › maps an AuthError from requirePermission to 403

### S-027-4 Viewer sees visible sibling courses on course overview

Role: student, teacher-owner, co-teacher, admin, teacher, anonymous
Given a course belonging to a `CourseSeries`
When a viewer opens `/courses/[slug]`
Then `getCourseOverviewData` loads sibling courses matching `courseListWhere(user)` (guaranteeing the current course is included for co-teachers on `PRIVATE` courses), and `CourseOverview` renders `SeriesCoursesTab` only if more than one course is present
Evidence:

- code: src/utils/get-course-overview.ts#getCourseOverviewData
- code: src/app/courses/components/overview/SeriesCoursesTab.tsx#SeriesCoursesTab
- test: src/utils/get-course-overview.test.ts › getCourseOverviewData › injects the current course into its series when missing (co-teacher on PRIVATE course)
- test: src/app/courses/components/overview/CourseOverview.test.tsx › CourseOverview — single vertical page layout (no tabs, D-443) › renders series section when series carries >1 courses

## Endpoints

| Method & Path    | Purpose                                 |
| ---------------- | --------------------------------------- |
| GET /api/series  | List `CourseSeries` owned by the caller |
| POST /api/series | Create a new `CourseSeries`             |

## UI surfaces

- **teacher-owner, admin:** Select an existing series, set `seriesOrder`, or create a new series inline via `CourseEditor` (Settings drawer, gated on `isOwner`, mounted by `CourseEditorPage` at `/teach/courses/[id]`); `co-teacher` does not see the series controls and omits `seriesId`/`seriesOrder` on save.
  Evidence:
  - code: src/app/teach/components/CourseEditor.tsx#CourseEditor
  - code: src/app/teach/courses/[id]/page.tsx#CourseEditorPage
- **student, teacher-owner, co-teacher, admin, teacher, anonymous:** View ordered sibling courses in `SeriesCoursesTab` (mounted by `CourseOverview` at `/courses/[slug]` when `series.courses.length > 1`).
  Evidence:
  - code: src/app/courses/components/overview/SeriesCoursesTab.tsx#SeriesCoursesTab
  - code: src/app/courses/components/overview/CourseOverview.tsx#CourseOverview

## Data

- `CourseSeries`
- `Course`

## Open questions

None.
