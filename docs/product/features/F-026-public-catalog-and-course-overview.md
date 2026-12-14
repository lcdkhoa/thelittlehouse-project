# F-026 Public Catalog & Course Overview

Domain: Catalog & content
Status: as-is (verified 2026-12-14)

## Summary

The public catalog exposes `PUBLIC` courses to signed-out visitors (`anonymous`) while scoping signed-in listings via `courseListWhere` (`GET /api/courses`, `/courses`, `/courses/category/[slug]`, and `/courses/level/[level]`). `admin` sees all courses regardless of visibility (including private layout-test courses such as `qa-layout`), `teacher-owner` sees their own `PUBLIC`/`PRIVATE`/`DRAFT` courses, and enrolled or invited learners see their `PRIVATE` courses, whereas `ACCEPTED` `co-teacher`s are omitted from `courseListWhere` (`OQ-026-1`). Each course has a public overview landing page at `/courses/[slug]` (`getCourseOverviewData`) that renders metadata, syllabus titles/durations, outcomes, instructor card, and an enrollment/resume CTA (enrollment itself is covered in F-007) without leaking lesson bodies, media URLs, or `passwordHash`; `/instructor/[id]` renders a public teacher profile without `email`, and `/sitemap.xml` indexes `/courses`, `/teaching`, `/learning`, and all `PUBLIC` course overview URLs.

## Roles

| Role          | Access                                                                                                                                                  |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-026-2, S-026-3, S-026-4, S-026-6, S-026-7, S-026-8, S-026-9 (sees `PUBLIC`, enrolled non-`DRAFT`, and invited `PRIVATE` courses)                  |
| teacher-owner | see S-026-2, S-026-3, S-026-4, S-026-6, S-026-7, S-026-8, S-026-9 (sees own courses of any visibility + `PUBLIC` courses)                               |
| co-teacher    | see S-026-2, S-026-3, S-026-4, S-026-6, S-026-7, S-026-8, S-026-9 (`getCourseOverviewData` grants access; `courseListWhere` omits non-owner)            |
| admin         | see S-026-2, S-026-3, S-026-4, S-026-6, S-026-7, S-026-8, S-026-9 (sees all courses across all visibilities)                                            |
| teacher       | see S-026-2, S-026-3, S-026-4, S-026-6, S-026-7, S-026-8, S-026-9 (sees `PUBLIC`, own, and invited `PRIVATE` courses)                                   |
| anonymous     | see S-026-1, S-026-3, S-026-4, S-026-5, S-026-6, S-026-7, S-026-8, S-026-9 (sees `PUBLIC` only; non-viewable overview slugs redirect to `/login?next=`) |

## Rules

- **BR-026-1:** `courseListWhere` returns `{}` for `admin` (including private `qa-layout`), `{ visibility: "PUBLIC" }` for `anonymous`, and an `OR` filter for signed-in non-admin users covering `PUBLIC`, `ownerId === user.id`, non-`DRAFT` courses where the user is enrolled, and `PRIVATE` courses where `user.email` has a `CourseInvite` (`ACCEPTED` `co-teacher` membership is omitted — see `OQ-026-1`).
  Evidence:
  - decision: D-443
  - decision: D-465
  - code: src/utils/get-course.ts#courseListWhere
  - test: src/utils/get-course.test.ts › courseListWhere › returns {} for admin
  - test: src/utils/get-course.test.ts › courseListWhere › returns PUBLIC-only for anonymous
  - test: src/utils/get-course.test.ts › courseListWhere › returns OR clause for a regular user
- **BR-026-2:** `GET /api/courses` reads `getAuthContext(req)` (never throwing on `null` user) and returns `COURSE_CARD_SELECT` rows filtered by `courseListWhere(ctx.user)` and ordered by `sortOrder` asc, `createdAt` asc; `/courses` supports case-insensitive `?q=` search across `title`, `excerpt`, and `description` plus signed-in-only `?fav=1`, while `/courses/category/[slug]` and `/courses/level/[level]` enforce `AND: [courseListWhere(user), extraWhere]` via `getBrowseCollection`.
  Evidence:
  - code: src/app/api/courses/route.ts#GET
  - code: src/app/courses/page.tsx#CoursesIndexPage
  - code: src/lib/browse-collection.ts#getBrowseCollection
  - test: src/app/api/courses/route.test.ts › GET /api/courses › returns the visible course list for an anonymous viewer
  - test: src/lib/browse-collection.test.ts › getBrowseCollection — tầm nhìn theo vai › vị từ của trang nằm CẠNH vị từ tầm nhìn, không thay thế nó
- **BR-026-3:** `/courses` redirects legacy `?category=` and `?level=` query parameters (excluding `"all"` and invalid levels) to `/courses/category/[slug]` and `/courses/level/[level]` via `resolveLegacyBrowseRedirect`; `/courses/level/[level]` accepts only lowercase hyphenated slugs via `slugToLevel` (404 otherwise), while `/courses/category/[slug]` renders an empty state for existing categories with zero visible courses and 404s only when the `Category` row does not exist.
  Evidence:
  - code: src/lib/browse-routes.ts#resolveLegacyBrowseRedirect
  - code: src/lib/browse-routes.ts#slugToLevel
  - code: src/app/courses/category/[slug]/page.tsx#CategoryBrowsePage
  - code: src/app/courses/level/[level]/page.tsx#LevelBrowsePage
  - test: src/lib/browse-routes.test.ts › chuyển hướng liên kết cũ › ?category= đi tới trang môn
  - test: src/lib/browse-routes.test.ts › slug cấp học › KHÔNG nhận dạng enum thô ở vị trí slug — URL chỉ có một hình dạng hợp lệ
  - test: src/lib/browse-collection.test.ts › getBrowseCollection — tầm nhìn theo vai › bộ sưu tập rỗng vẫn trả mảng rỗng, KHÔNG ném — môn rỗng phải dựng được trang
- **BR-026-4:** `getCourseOverviewData` returns metadata-only course data (no lesson bodies, `videoUrl`, or `passwordHash`, and omitting `owner.tier`/`owner.themePreset` from `instructor`) when `isOwnerOrAdmin` (owner, `ACCEPTED` `co-teacher`, or `admin`) or `canViewOverview` permits access; `generateMetadata` reuses `getCourseOverviewData` so hidden courses leak no title or `og:image`, and `CourseOverviewPage` forwards legacy `?lesson=`/`?view=`/`?preview=` parameters to `/courses/[slug]/learn`, redirects `anonymous` visitors (`!data && !user`) on **any** non-viewable slug — existing `PRIVATE`/`DRAFT` or nonexistent — to `/login?next=${encodeURIComponent(\`/courses/${slug}\`)}`without querying`prisma.course.findUnique` (`D-500`, `#67`, partly reversing `D-147`), and calls `notFound()` for unauthorized or nonexistent slugs when signed in.
  Evidence:
  - decision: D-147
  - decision: D-465
  - code: src/utils/get-course-overview.ts#getCourseOverviewData
  - code: src/lib/course-access.ts#canViewOverview
  - code: src/app/courses/[slug]/page.tsx#generateMetadata
  - code: src/app/courses/[slug]/page.tsx#CourseOverviewPage
  - test: src/utils/get-course-overview.test.ts › getCourseOverviewData › allows PUBLIC course for anonymous viewer and returns sanitized data
  - test: src/utils/get-course-overview.test.ts › getCourseOverviewData › grants access to an accepted co-teacher regardless of visibility
  - test: src/app/courses/[slug]/page.test.tsx › CourseOverviewPage › PRIVATE course with broken or missing share token › redirects to login without querying course when signed out and slug does not exist
  - test: src/app/courses/[slug]/page.test.tsx › CourseOverviewPage › PRIVATE course with broken or missing share token › redirects to login without querying course when signed out on PRIVATE/DRAFT course
  - test: src/app/courses/[slug]/page.test.tsx › CourseOverviewPage › PRIVATE course with broken or missing share token › triggers notFound when signed in and course does not exist
- **BR-026-5:** `getInstructorProfile` looks up `User` by `id` only (no username fallback), selects only `id`, `name`, `image`, `bio`, and `role` (never `email`), filters courses by `AND: [courseListWhere(viewer), { ownerId: profile.id }]`, and returns `null` (404) when the user does not exist or has role `"student"` with zero visible courses; `sitemap()` emits `/courses`, `/teaching`, `/learning`, and `${baseUrl}/courses/${slug}` for `visibility: "PUBLIC"` courses only.
  Evidence:
  - decision: D-147
  - decision: D-313
  - decision: D-444
  - code: src/utils/get-instructor.ts#getInstructorProfile
  - code: src/app/sitemap.ts#sitemap
  - test: src/utils/get-instructor.test.ts › getInstructorProfile › looks up by id only, with no username fallback query
  - test: src/utils/get-instructor.test.ts › getInstructorProfile › returns null for a student account with no visible courses

## Scenarios

### S-026-1 Anonymous visitor browses public catalog, category, and level pages

Role: anonymous
Given an unauthenticated visitor (`src/proxy.ts` allowlists `/courses`, `/courses/category/[slug]`, and `/courses/level/[level]`)
When they call `GET /api/courses` or open `/courses`, `/courses/category/[slug]`, or `/courses/level/[level]`
Then only `PUBLIC` courses are returned, no enrollments/progress/favorites are queried, and legacy `?category=`/`?level=` queries redirect to the canonical browse route
Evidence:

- code: src/proxy.ts#isPublicPath
- code: src/app/courses/page.tsx#CoursesIndexPage
- test: src/app/api/courses/route.test.ts › GET /api/courses › returns the visible course list for an anonymous viewer
- test: src/lib/browse-collection.test.ts › getBrowseCollection — dữ liệu kèm theo › khách chưa đăng nhập: không hỏi tiến độ và không hỏi yêu thích

### S-026-2 Signed-in viewer sees role-scoped catalog and admin sees all visibilities

Role: student, teacher-owner, co-teacher, admin, teacher
Given an authenticated user querying `GET /api/courses` or `/courses`
When `courseListWhere(user)` evaluates visibility
Then `admin` receives all courses (`{}`), `teacher-owner` receives `PUBLIC` plus their own `PRIVATE`/`DRAFT` courses, `student` and `teacher` receive `PUBLIC` plus enrolled non-`DRAFT` and invited `PRIVATE` courses, while an `ACCEPTED` `co-teacher` does not see non-owned `PRIVATE`/`DRAFT` courses in catalog listings (`OQ-026-1`)
Evidence:

- code: src/utils/get-course.ts#courseListWhere
- code: src/app/courses/page.tsx#CoursesIndexPage
- test: src/utils/get-course.test.ts › courseListWhere › returns {} for admin
- test: src/utils/get-course.test.ts › courseListWhere › returns OR clause for a regular user

### S-026-3 Viewer opens course overview landing page

Role: student, teacher-owner, co-teacher, admin, teacher, anonymous
Given a request to `/courses/[slug]` without `?share=` or player query parameters
When `CourseOverviewPage` calls `getCourseOverviewData(slug, user)`
Then authorized viewers see the overview landing (hero, curriculum ledger, outcomes, instructor card, and `EnrollCta` — see F-007 for enrollment); `anonymous` visitors hitting **any** non-viewable slug (existing `PRIVATE`/`DRAFT` or nonexistent) are redirected to `/login?next=/courses/<slug>` without querying `prisma.course.findUnique` (`D-500`, `#67`), while unauthorized or nonexistent slugs for signed-in users receive 404
Evidence:

- code: src/app/courses/[slug]/page.tsx#CourseOverviewPage
- code: src/utils/get-course-overview.ts#getCourseOverviewData
- test: src/app/courses/[slug]/page.test.tsx › CourseOverviewPage › PRIVATE course with broken or missing share token › ?share= HỎNG không phiên ⇒ như không token (redirect login bất kể khoá tồn tại hay không)
- test: src/app/courses/[slug]/page.test.tsx › CourseOverviewPage › PRIVATE course with broken or missing share token › ?share= HỎNG có phiên ⇒ như không token (notFound)
- test: src/app/courses/[slug]/page.test.tsx › CourseOverviewPage › PRIVATE course with broken or missing share token › redirects to login without querying course when signed out and slug does not exist
- test: src/app/courses/[slug]/page.test.tsx › CourseOverviewPage › PRIVATE course with broken or missing share token › triggers notFound when signed in and course is forbidden (PRIVATE/DRAFT)
- test: src/utils/get-course-overview.test.ts › getCourseOverviewData › grants access via admin role even for DRAFT course

### S-026-4 Visitor views public instructor profile

Role: student, teacher-owner, co-teacher, admin, teacher, anonymous
Given a request to `/instructor/[id]` (allowlisted in `src/proxy.ts`)
When `InstructorPage` calls `getInstructorProfile(id, viewer)`
Then the page displays `name`, `avatar`, `bio`, and the instructor's courses filtered by `courseListWhere(viewer)` without selecting `email`
Evidence:

- code: src/app/instructor/[id]/page.tsx#InstructorPage
- code: src/utils/get-instructor.ts#getInstructorProfile
- test: src/utils/get-instructor.test.ts › getInstructorProfile › filters courses using courseListWhere AND ownerId
- test: src/app/instructor/components/InstructorProfileClient.test.tsx › InstructorProfileClient › renders the instructor header and bio

### S-026-5 Search engine or crawler fetches sitemap

Role: anonymous
Given `/sitemap.xml` is allowlisted in `src/proxy.ts`
When `sitemap()` executes
Then it returns `/courses`, `/teaching`, `/learning`, and `${baseUrl}/courses/${slug}` for `visibility: "PUBLIC"` courses only, excluding `PRIVATE` and `DRAFT` courses
Evidence:

- code: src/app/sitemap.ts#sitemap
- code: src/proxy.ts#PUBLIC_PATHS
- test: src/app/sitemap.test.tsx › sitemap › appends one weekly entry per PUBLIC course, filtered at the query level

### S-026-6 Catalog search (`?q=`) and favorites filter (`?fav=1`)

Role: student, teacher-owner, co-teacher, admin, teacher, anonymous
Given a visitor opening `/courses` with `?q=<term>` or `?fav=1`
When `CoursesIndexPage` builds `whereClause`
Then `?q=` matches case-insensitively across `title`, `excerpt`, and `description` (`AND` with `courseListWhere(user)`), while `?fav=1` filters to `favorites: { some: { userId: user.id } }` for signed-in users only and is ignored for `anonymous`
Evidence:

- code: src/app/courses/page.tsx#CoursesIndexPage
- test: src/app/courses/page.test.tsx › CoursesIndexPage — Khách và tầm nhìn (D-443) › khách tìm kiếm: điều kiện tìm kiếm nằm cạnh visibility: PUBLIC trong AND

### S-026-7 Category and level browse routes handle empty collections and unknown slugs

Role: student, teacher-owner, co-teacher, admin, teacher, anonymous
Given a request to `/courses/category/[slug]` or `/courses/level/[level]`
When `CategoryBrowsePage` or `LevelBrowsePage` resolves the target facet
Then a missing `Category` row, an unknown level slug, or a raw enum string (`THPT`) triggers `notFound()`, whereas an existing `Category` or valid level slug with zero visible courses renders the page with an empty state
Evidence:

- code: src/app/courses/category/[slug]/page.tsx#CategoryBrowsePage
- code: src/app/courses/level/[level]/page.tsx#LevelBrowsePage
- test: src/lib/browse-routes.test.ts › slug cấp học › slug lạ ⇒ null, KHÔNG ném và KHÔNG đoán bừa
- test: src/lib/browse-routes.test.ts › slug cấp học › KHÔNG nhận dạng enum thô ở vị trí slug — URL chỉ có một hình dạng hợp lệ
- test: src/lib/browse-collection.test.ts › getBrowseCollection — tầm nhìn theo vai › bộ sưu tập rỗng vẫn trả mảng rỗng, KHÔNG ném — môn rỗng phải dựng được trang

### S-026-8 Overview metadata leaks nothing for hidden courses

Role: student, teacher-owner, co-teacher, admin, teacher, anonymous
Given a request for metadata on `/courses/[slug]`
When `generateMetadata` calls `getCourseOverviewData(slug, user)`
Then it returns `{}` (no title, description, or `og:image`) whenever `getCourseOverviewData` returns `null` for an unauthorized or nonexistent course (the `{}` path for hidden/nonexistent courses has no test)
Evidence:

- decision: D-147
- code: src/app/courses/[slug]/page.tsx#generateMetadata

### S-026-9 Instructor profile returns 404 for unknown id or non-teacher student account

Role: student, teacher-owner, co-teacher, admin, teacher, anonymous
Given a request to `/instructor/[id]`
When `id` does not match any `User`, or matches a `student`-role account with zero visible courses
Then `getInstructorProfile` returns `null` and `InstructorPage` calls `notFound()`
Evidence:

- code: src/utils/get-instructor.ts#getInstructorProfile
- code: src/app/instructor/[id]/page.tsx#InstructorPage
- test: src/utils/get-instructor.test.ts › getInstructorProfile › returns null when no user matches the id
- test: src/utils/get-instructor.test.ts › getInstructorProfile › returns null for a student account with no visible courses

## Endpoints

| Method & Path    | Purpose                                                |
| ---------------- | ------------------------------------------------------ |
| GET /api/courses | List courses visible to the caller (`courseListWhere`) |

## UI surfaces

- **student, teacher-owner, co-teacher, admin, teacher, anonymous:** Browse catalog, search (`?q=`), resume active enrollment (when signed in), and navigate category/level links via `CoursesIndexClient` (mounted by `CoursesIndexPage` at `/courses`); browse a single category or level via `BrowseCollectionClient` (mounted by `CategoryBrowsePage` at `/courses/category/[slug]` and `LevelBrowsePage` at `/courses/level/[level]`). `BrowseCollectionClient` gates subject icons on `FEATURES.SUBJECT_ICON_PACK` via `useFeature` (actor-scoped).
  Evidence:
  - code: src/app/courses/page.tsx#CoursesIndexPage
  - code: src/app/courses/components/CoursesIndexClient.tsx#CoursesIndexClient
  - code: src/app/courses/category/[slug]/page.tsx#CategoryBrowsePage
  - code: src/app/courses/level/[level]/page.tsx#LevelBrowsePage
  - code: src/app/courses/components/BrowseCollectionClient.tsx#BrowseCollectionClient
- **student, teacher-owner, co-teacher, admin, teacher, anonymous:** View course landing, curriculum ledger, instructor card, and enrollment/resume CTA (`EnrollCta`, mounted by `CourseOverview`) via `CourseOverview` (mounted by `CourseOverviewPage` at `/courses/[slug]`, wrapped in `SkinThemeProvider` using the owner's `themePreset`).
  Evidence:
  - code: src/app/courses/[slug]/page.tsx#CourseOverviewPage
  - code: src/app/courses/components/overview/CourseOverview.tsx#CourseOverview
  - code: src/app/courses/components/overview/EnrollCta.tsx#EnrollCta
- **student, teacher-owner, co-teacher, admin, teacher, anonymous:** View instructor bio and visible courses via `InstructorProfileClient` (mounted by `InstructorPage` at `/instructor/[id]`).
  Evidence:
  - code: src/app/instructor/[id]/page.tsx#InstructorPage
  - code: src/app/instructor/components/InstructorProfileClient.tsx#InstructorProfileClient

## Data

- `Course`
- `Category`

## Open questions

- **OQ-026-1:** `courseListWhere` mirrors `canViewOverview` (no co-teacher clause) rather than the `D-139` co-teacher-as-staff rule in `getCourseViewAccess`, whereas its doc comment (`src/utils/get-course.ts`) claims it mirrors the view-access rule. As acknowledged in `src/utils/get-course-overview.ts` (D-147 review D5, which works around it only for the series tab), an `ACCEPTED` `co-teacher` does not see co-taught `PRIVATE` or `DRAFT` courses in `GET /api/courses`, `/courses`, `?fav=1`, or `/instructor/[id]`. Tracked in #66.
  Evidence:
  - decision: D-139
  - decision: D-147
  - code: src/utils/get-course.ts#courseListWhere
  - code: src/lib/course-access.ts#canViewOverview
  - code: src/lib/course-access.ts#getCourseViewAccess
  - code: src/utils/get-course-overview.ts#getCourseOverviewData
