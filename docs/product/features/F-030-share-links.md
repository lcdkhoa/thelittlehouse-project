# F-030 Share Links

Domain: Catalog & content
Status: as-is (verified 2026-12-12)

## Summary

Course owners and admins can enable, rotate, or disable an opaque 18-character hex `Course.shareToken` via `POST` and `DELETE /api/courses/{id}/share` with no tier gate. Since guest mode was removed in D-465 (reversing D-398/D-399/D-443), share links require authentication: `/courses/[slug]?share=<token>` redirects valid tokens to `/courses/[slug]/learn?share=<token>`, where unauthenticated visitors are sent to `/login?next=...` and signed-in learners without existing access see `ShareClaimGate` to self-enroll into the course's `OPEN` class (L1, via `POST /api/courses/{id}/enroll` with `?share=`, see F-007), non-team `teacher`s get read-only access (L2), `DRAFT` courses show `ShareLinkNotice` (`kind="draft"`, L3), and broken or rotated tokens show `ShareLinkNotice` (`kind="invalid"`).

## Roles

| Role          | Access                                                                                                    |
| ------------- | --------------------------------------------------------------------------------------------------------- |
| student       | see S-030-2, S-030-3, S-030-4, S-030-5, S-030-6 (403 on share API; claims `?share=` via `ShareClaimGate`) |
| teacher-owner | see S-030-1, S-030-6 (enables, rotates, and disables `shareToken`; bypasses `?share=` on own course)      |
| co-teacher    | see S-030-2, S-030-6 (403 on share API — owner-only; bypasses `?share=` on co-taught course)              |
| admin         | see S-030-1, S-030-3, S-030-4, S-030-6 (enables, rotates, and disables `shareToken` on any course)        |
| teacher       | see S-030-2, S-030-4, S-030-5 (403 on share API; `?share=` grants read-only player access per rule L2)    |
| anonymous     | see S-030-2, S-030-3 (401 on share API; valid `?share=` redirects to `/learn?share=` then `/login?next=`) |

## Rules

- **BR-030-1:** `POST /api/courses/{id}/share` and `DELETE /api/courses/{id}/share` look up `getCourseOwner(id)` (404 if missing) and authorize via `requirePermission(req, "update", "course", { courseId: id, requireOwner: true })` (owner or `admin` only, never `co-teacher`, never tier-gated); `POST` generates an 18-hex-char token (`generateShareToken`) when none exists or `{ rotate: true }` is sent (idempotent otherwise), `DELETE` sets `shareToken: null`, and both call `logAdminAction` and `recordCourseEdit` (`fields: ["shareToken"]`) when the token changes.
  Evidence:
  - decision: D-233
  - decision: D-444
  - code: src/app/api/courses/[id]/share/route.ts#POST
  - code: src/app/api/courses/[id]/share/route.ts#DELETE
  - code: src/lib/auth.ts#requirePermission
  - test: src/app/api/courses/[id]/share/route.test.ts › POST /api/courses/[id]/share › enables the link, generating a token
  - test: src/app/api/courses/[id]/share/route.test.ts › POST /api/courses/[id]/share › keeps the existing token when already enabled and not rotating
  - test: src/app/api/courses/[id]/share/route.test.ts › POST /api/courses/[id]/share › rotates to a new token when { rotate: true }
  - test: src/app/api/courses/[id]/share/route.test.ts › DELETE /api/courses/[id]/share › disables the link (token → null)
- **BR-030-2:** `resolveSharedCourse(slug, token)` matches strictly by `{ slug, shareToken: token }` (never `id`) and `verifyShareToken(courseId, token)` (used by `POST /api/courses/{id}/enroll`) matches strictly by `{ id: courseId, shareToken: token }` (never `slug`); both return `null`/`false` when `token` is empty without querying Prisma.
  Evidence:
  - decision: D-465
  - code: src/lib/share-access.ts#resolveSharedCourse
  - code: src/lib/share-access.ts#verifyShareToken
  - test: src/lib/share-access.test.ts › resolveSharedCourse › resolveSharedCourse KHÔNG khớp theo id
  - test: src/lib/share-access.test.ts › verifyShareToken › verifyShareToken KHÔNG khớp theo slug
- **BR-030-3:** On `/courses/[slug]`, a valid `shareToken` redirects immediately to `/courses/${slug}/learn?share=${shareToken}` regardless of session; `/courses/[slug]/learn` requires a signed-in user (D-465: `!user` redirects to `/login?next=<encodedUrl>`), so share links never grant anonymous access to lesson content.
  Evidence:
  - decision: D-465
  - code: src/app/courses/[slug]/page.tsx#CourseOverviewPage
  - code: src/app/courses/[slug]/learn/page.tsx#CoursePlayerPage
  - test: src/app/courses/[slug]/page.test.tsx › CourseOverviewPage › Share token redirects to player (spec §5.2.7) › không phiên, khoá PRIVATE, ?share= HỢP LỆ ⇒ redirect /courses/<slug>/learn?share=<token>
  - test: src/app/courses/[slug]/learn/page.test.tsx › learn page — link chia sẻ khi đã đăng nhập (bug 2026-08-16) › không phiên + share hợp lệ ⇒ redirect /login?next=<x-pathname>
- **BR-030-4:** Inside `CoursePlayerPage`, when a signed-in viewer holds a valid `shareToken` and is not already staff (`isOwnerOrAdmin`) or able to view content (`canViewContent`), `shared.visibility === "DRAFT"` for enrollable roles renders `<ShareLinkNotice kind="draft" />` (L3), `canEnrollByRole(user)` on non-`DRAFT` renders `<ShareClaimGate />` requiring enrollment into the `OPEN` class via `POST /api/courses/{id}/enroll` with `?share=` (L1, see F-007), and `!canEnrollByRole(user)` (non-team `teacher`) sets `shareGranted = true` cross-checked against `shared.courseId === data.course.id` for read-only player view (L2).
  Evidence:
  - decision: D-391
  - decision: D-465
  - code: src/app/courses/[slug]/learn/page.tsx#CoursePlayerPage
  - code: src/app/courses/components/ShareClaimGate.tsx#ShareClaimGate
  - test: src/app/courses/[slug]/learn/page.test.tsx › learn page — link chia sẻ khi đã đăng nhập (bug 2026-08-16) › học sinh chưa ghi danh, khoá PRIVATE ⇒ cổng ghi danh, KHÔNG 404
  - test: src/app/courses/[slug]/learn/page.test.tsx › learn page — link chia sẻ khi đã đăng nhập (bug 2026-08-16) › khoá DRAFT ⇒ trang giải thích 'chưa xuất bản'
  - test: src/app/courses/[slug]/learn/page.test.tsx › learn page — link chia sẻ khi đã đăng nhập (bug 2026-08-16) › giáo viên KHÔNG phải nhân sự ⇒ xem được, loader nhận shareGranted
- **BR-030-5:** If `getCoursePlayerData` returns `null` when a `shareToken` was supplied, `CoursePlayerPage` renders `<ShareLinkNotice kind="invalid" />` (without distinguishing wrong token, rotated/disabled token, or nonexistent slug); viewers who already have access (`isOwnerOrAdmin` or enrolled) bypass the token check and enter the player even if the token in their URL was rotated or disabled.
  Evidence:
  - decision: D-391
  - code: src/app/courses/[slug]/learn/page.tsx#CoursePlayerPage
  - code: src/app/courses/components/ShareLinkNotice.tsx#ShareLinkNotice
  - test: src/app/courses/[slug]/learn/page.test.tsx › learn page — link chia sẻ khi đã đăng nhập (bug 2026-08-16) › token đã xoay vòng + không còn quyền nào ⇒ trang giải thích, KHÔNG 404
  - test: src/app/courses/[slug]/learn/page.test.tsx › learn page — link chia sẻ khi đã đăng nhập (bug 2026-08-16) › học sinh ĐÃ ghi danh + token đã xoay vòng ⇒ vào bài, KHÔNG hiện trang giải thích

## Scenarios

### S-030-1 Course owner or admin enables, rotates, or disables a share link

Role: teacher-owner, admin
Given a `teacher-owner` or `admin` for an existing course
When they call `POST /api/courses/{id}/share` (optionally `{ rotate: true }`) or `DELETE /api/courses/{id}/share`
Then `POST` generates or preserves `Course.shareToken` and returns `{ token, url }`, `DELETE` sets `shareToken: null` and returns `{ disabled: true }`, and mutations record `AdminAuditLog` and `CourseEditLog`
Evidence:

- code: src/app/api/courses/[id]/share/route.ts#POST
- code: src/app/api/courses/[id]/share/route.ts#DELETE
- test: src/app/api/courses/[id]/share/route.test.ts › POST /api/courses/[id]/share › enables the link, generating a token
- test: src/app/api/courses/[id]/share/route.test.ts › POST /api/courses/[id]/share › rotates to a new token when { rotate: true }
- test: src/app/api/courses/[id]/share/route.test.ts › DELETE /api/courses/[id]/share › disables the link (token → null)

### S-030-2 Non-owners and unauthenticated callers are denied share link management

Role: student, co-teacher, teacher, anonymous
Given a `student`, `ACCEPTED` `co-teacher`, non-team `teacher`, or `anonymous` caller
When they call `POST` or `DELETE /api/courses/{id}/share`
Then `requirePermission` rejects with 401 (`anonymous`) or 403 (`student`, `co-teacher`, `teacher`)
Evidence:

- code: src/lib/auth.ts#requirePermission
- test: src/app/api/courses/[id]/share/route.test.ts › POST /api/courses/[id]/share › propagates 403 from requirePermission (non-owner)
- test: src/app/api/courses/[id]/share/route.test.ts › DELETE /api/courses/[id]/share › propagates 403 from requirePermission (non-owner)

### S-030-3 Anonymous visitor with a share link is redirected to sign in

Role: anonymous
Given an unauthenticated visitor opening `/courses/[slug]?share=<token>` or `/courses/[slug]/learn?share=<token>`
When the token is valid (on overview) or on `/learn`
Then `/courses/[slug]` redirects to `/courses/${slug}/learn?share=${token}`, and `/courses/[slug]/learn` redirects to `/login?next=<encodedUrl>` without revealing course content
Evidence:

- code: src/app/courses/[slug]/page.tsx#CourseOverviewPage
- code: src/app/courses/[slug]/learn/page.tsx#CoursePlayerPage
- test: src/app/courses/[slug]/page.test.tsx › CourseOverviewPage › Share token redirects to player (spec §5.2.7) › không phiên, khoá PRIVATE, ?share= HỢP LỆ ⇒ redirect /courses/<slug>/learn?share=<token>
- test: src/app/courses/[slug]/learn/page.test.tsx › learn page — link chia sẻ khi đã đăng nhập (bug 2026-08-16) › không phiên + share hợp lệ ⇒ redirect /login?next=<x-pathname>

### S-030-4 Signed-in learner claims a non-DRAFT share link via ShareClaimGate

Role: student, admin
Given a signed-in `student` (or `admin`) without existing content access opening `/courses/[slug]/learn?share=<token>` on a non-`DRAFT` course
When `ShareClaimGate` renders and the user clicks Enroll
Then `ShareClaimGate` calls `POST /api/courses/{id}/enroll` with `?share=` (`verifyShareToken` admits them into the `OPEN` class; see F-007) and refreshes into the player
Evidence:

- code: src/app/courses/components/ShareClaimGate.tsx#ShareClaimGate
- code: src/app/api/courses/[id]/enroll/route.ts#POST
- test: src/app/courses/[slug]/learn/page.test.tsx › learn page — link chia sẻ khi đã đăng nhập (bug 2026-08-16) › học sinh chưa ghi danh, khoá PRIVATE ⇒ cổng ghi danh, KHÔNG 404
- test: src/app/courses/components/ShareClaimGate.test.tsx › ShareClaimGate › gọi route ghi danh KÈM token khi bấm

### S-030-5 Non-team teacher gets read-only access; DRAFT or invalid tokens show ShareLinkNotice

Role: student, teacher
Given a signed-in user opening `/courses/[slug]/learn?share=<token>` without existing course access
When the caller is a non-team `teacher` with a valid token (L2), or an enrollable user hitting a `DRAFT` course (L3), or anyone with a broken/rotated token
Then a non-team `teacher` enters the player with `shareGranted = true`, `DRAFT` renders `ShareLinkNotice` (`kind="draft"`), and an invalid/rotated token renders `ShareLinkNotice` (`kind="invalid"`)
Evidence:

- code: src/app/courses/[slug]/learn/page.tsx#CoursePlayerPage
- code: src/app/courses/components/ShareLinkNotice.tsx#ShareLinkNotice
- test: src/app/courses/[slug]/learn/page.test.tsx › learn page — link chia sẻ khi đã đăng nhập (bug 2026-08-16) › giáo viên KHÔNG phải nhân sự ⇒ xem được, loader nhận shareGranted
- test: src/app/courses/[slug]/learn/page.test.tsx › learn page — link chia sẻ khi đã đăng nhập (bug 2026-08-16) › khoá DRAFT ⇒ trang giải thích 'chưa xuất bản'
- test: src/app/courses/[slug]/learn/page.test.tsx › learn page — link chia sẻ khi đã đăng nhập (bug 2026-08-16) › token đã xoay vòng + không còn quyền nào ⇒ trang giải thích, KHÔNG 404

### S-030-6 Existing staff and enrolled learners bypass share token validation

Role: student, teacher-owner, co-teacher, admin
Given a `teacher-owner`, `ACCEPTED` `co-teacher`, `admin`, or already-enrolled `student` opening `/courses/[slug]/learn?share=<oldToken>`
When `CoursePlayerPage` evaluates access
Then `alreadyIn` is true, the token is ignored (even if rotated or disabled), and the player loads normally
Evidence:

- code: src/app/courses/[slug]/learn/page.tsx#CoursePlayerPage
- test: src/app/courses/[slug]/learn/page.test.tsx › learn page — link chia sẻ khi đã đăng nhập (bug 2026-08-16) › chủ khoá bỏ qua token hoàn toàn — không có shareGranted
- test: src/app/courses/[slug]/learn/page.test.tsx › learn page — link chia sẻ khi đã đăng nhập (bug 2026-08-16) › học sinh ĐÃ ghi danh + token đã xoay vòng ⇒ vào bài, KHÔNG hiện trang giải thích

## Endpoints

| Method & Path                  | Purpose                              |
| ------------------------------ | ------------------------------------ |
| POST /api/courses/{id}/share   | Enable or rotate `Course.shareToken` |
| DELETE /api/courses/{id}/share | Disable `Course.shareToken` (`null`) |

## UI surfaces

- **teacher-owner, admin:** Toggle Restricted vs Anyone-with-link, copy URL, and rotate token in `ShareCourseDialog` (mounted in `CourseEditor` when `isOwner`, mounted by `CourseEditorPage` at `/teach/courses/[id]`).
  Evidence:
  - code: src/app/teach/components/ShareCourseDialog.tsx#ShareCourseDialog
  - code: src/app/teach/components/CourseEditor.tsx#CourseEditor
  - code: src/app/teach/courses/[id]/page.tsx#CourseEditorPage
- **student, teacher, admin:** Claim a share link via `ShareClaimGate` or view error/draft state via `ShareLinkNotice` (both mounted by `CoursePlayerPage` at `/courses/[slug]/learn`).
  Evidence:
  - code: src/app/courses/[slug]/learn/page.tsx#CoursePlayerPage
  - code: src/app/courses/components/ShareClaimGate.tsx#ShareClaimGate
  - code: src/app/courses/components/ShareLinkNotice.tsx#ShareLinkNotice

## Data

- `Course`

## Open questions

None.
