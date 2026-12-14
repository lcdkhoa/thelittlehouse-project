# F-028 Favorites

Domain: Catalog & content
Status: as-is (verified 2026-12-12)

## Summary

Signed-in users bookmark courses via `POST` and `DELETE /api/courses/{id}/favorite` (`CourseFavorite`), with `POST` enforcing `getCourseViewAccess` so private or draft courses cannot be probed (returning 404). On the client, `ModernFavoriteButton` performs an optimistic toggle and reverts with an error snackbar on failure; the legacy `localStorage` hook `src/hooks/useFavorites.ts` is unmounted across `src/` (only its unit test imports it).

## Roles

| Role          | Access                                                                                          |
| ------------- | ----------------------------------------------------------------------------------------------- |
| student       | see S-028-1, S-028-2, S-028-3 (bookmarks viewable courses; 404 on hidden courses)               |
| teacher-owner | see S-028-1, S-028-2, S-028-3 (bookmarks viewable courses, including own `DRAFT`/`PRIVATE`)     |
| co-teacher    | see S-028-1, S-028-2, S-028-3 (bookmarks viewable courses, including co-taught courses)         |
| admin         | see S-028-1, S-028-2, S-028-3 (bookmarks any existing course)                                   |
| teacher       | see S-028-1, S-028-2, S-028-3 (bookmarks viewable courses; 404 on hidden courses)               |
| anonymous     | see S-028-4 (401 on API; `ModernFavoriteButton` redirects to sign-in; hidden on overview/cards) |

## Rules

- **BR-028-1:** `POST /api/courses/{id}/favorite` requires `requireAuth(req)`, checks `getCourseViewAccess(id, user)` (returning 404 when `!access?.canView`), idempotently upserts `CourseFavorite` keyed by `(userId, courseId)`, and returns `{ favorited: true }` with 200.
  Evidence:
  - decision: D-133
  - code: src/app/api/courses/[id]/favorite/route.ts#POST
  - code: src/lib/course-access.ts#getCourseViewAccess
  - test: src/app/api/courses/[id]/favorite/route.test.ts › POST /api/courses/[id]/favorite › favorites a viewable course and returns 200
  - test: src/app/api/courses/[id]/favorite/route.test.ts › POST /api/courses/[id]/favorite › returns 404 when the course is not viewable
- **BR-028-2:** `DELETE /api/courses/{id}/favorite` requires `requireAuth(req)`, deletes only the caller's own `CourseFavorite` row (`where: { userId: user.id, courseId: id }`) without checking course view access (so un-favoriting a course that later became private/draft always succeeds), and returns `{ favorited: false }` with 200.
  Evidence:
  - decision: D-133
  - code: src/app/api/courses/[id]/favorite/route.ts#DELETE
  - test: src/app/api/courses/[id]/favorite/route.test.ts › DELETE /api/courses/[id]/favorite › removes the caller's bookmark and returns 200
- **BR-028-3:** `ModernFavoriteButton` redirects unauthenticated clicks to `AUTH.routes.signIn` without calling the API, guards against concurrent clicks while `busy`, stops event propagation so card links do not navigate, and reverts its optimistic state with an error snackbar if the request fails; `src/hooks/useFavorites.ts` is legacy and not mounted in any component or page.
  Evidence:
  - decision: D-133
  - code: src/components/ModernFavoriteButton/index.tsx#ModernFavoriteButton
  - test: src/components/ModernFavoriteButton/index.test.tsx › ModernFavoriteButton › redirects anonymous users to sign-in without fetching
  - test: src/components/ModernFavoriteButton/index.test.tsx › ModernFavoriteButton › reverts and shows an error snackbar on failure

## Scenarios

### S-028-1 Signed-in user bookmarks a viewable course

Role: student, teacher-owner, co-teacher, admin, teacher
Given an authenticated user and a course where `getCourseViewAccess(id, user)?.canView` is `true`
When they call `POST /api/courses/{id}/favorite`
Then `CourseFavorite` is upserted for `(user.id, id)` and the server returns 200 `{ favorited: true }`
Evidence:

- code: src/app/api/courses/[id]/favorite/route.ts#POST
- test: src/app/api/courses/[id]/favorite/route.test.ts › POST /api/courses/[id]/favorite › favorites a viewable course and returns 200

### S-028-2 Signed-in user cannot bookmark or probe a non-viewable course

Role: student, teacher
Given an authenticated `student` or non-team `teacher` and a `PRIVATE` (uninvited/unenrolled) or `DRAFT` course
When they call `POST /api/courses/{id}/favorite`
Then `getCourseViewAccess` returns `canView: false` and the handler returns 404 without creating a `CourseFavorite` row
Evidence:

- code: src/app/api/courses/[id]/favorite/route.ts#POST
- test: src/app/api/courses/[id]/favorite/route.test.ts › POST /api/courses/[id]/favorite › returns 404 when the course is not viewable

### S-028-3 Signed-in user removes their own bookmark

Role: student, teacher-owner, co-teacher, admin, teacher
Given an authenticated user
When they call `DELETE /api/courses/{id}/favorite`
Then their `CourseFavorite` row for `(user.id, id)` is deleted (even if the course is no longer viewable or does not exist) and the server returns 200 `{ favorited: false }`
Evidence:

- code: src/app/api/courses/[id]/favorite/route.ts#DELETE
- test: src/app/api/courses/[id]/favorite/route.test.ts › DELETE /api/courses/[id]/favorite › removes the caller's bookmark and returns 200

### S-028-4 Anonymous caller is rejected by API and redirected by UI

Role: anonymous
Given an unauthenticated caller
When they call `POST` or `DELETE /api/courses/{id}/favorite`, or click `ModernFavoriteButton`
Then the API returns 401 (`requireAuth`) and `ModernFavoriteButton` navigates to `AUTH.routes.signIn` without fetching
Evidence:

- code: src/components/ModernFavoriteButton/index.tsx#ModernFavoriteButton
- test: src/app/api/courses/[id]/favorite/route.test.ts › POST /api/courses/[id]/favorite › maps an AuthError (401) from requireAuth
- test: src/app/api/courses/[id]/favorite/route.test.ts › DELETE /api/courses/[id]/favorite › maps an AuthError (401) from requireAuth
- test: src/components/ModernFavoriteButton/index.test.tsx › ModernFavoriteButton › redirects anonymous users to sign-in without fetching

## Endpoints

| Method & Path                     | Purpose                             |
| --------------------------------- | ----------------------------------- |
| POST /api/courses/{id}/favorite   | Bookmark a viewable course          |
| DELETE /api/courses/{id}/favorite | Remove the caller's course bookmark |

## UI surfaces

- **student, teacher-owner, co-teacher, admin, teacher:** Toggle course favorite via `ModernFavoriteButton`, mounted on `CourseCard` (`canFavorite` when `isSignedIn` from `CoursesIndexClient` at `/courses` and `BrowseCollectionClient` at `/courses/category/[slug]` and `/courses/level/[level]`) and on `CourseOverview` (when `isAuthenticated` at `/courses/[slug]`). Filter favorited courses via `?fav=1` on `/courses`.
  Evidence:
  - code: src/components/ModernFavoriteButton/index.tsx#ModernFavoriteButton
  - code: src/app/courses/components/CourseCard.tsx#CourseCard
  - code: src/app/courses/components/overview/CourseOverview.tsx#CourseOverview
  - code: src/app/courses/page.tsx#CoursesIndexPage

## Data

- `CourseFavorite`

## Open questions

None.
