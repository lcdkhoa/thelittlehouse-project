# F-046 Role Choice & Role Switch

Domain: Identity & auth
Status: as-is (verified 2026-12-12)

## Summary

New OAuth accounts are created with `role = "student"` and `roleChosenAt = null`, so `AuthGuard` (`needsRoleChoice`) intercepts them (after `needsPasswordChange` and before `roles`, with `admin` exempt to avoid lock-out) and redirects to `/onboarding/role` (`OnboardingLayout` + `OnboardingRolePage`, `D-326`). Because `OnboardingLayout` does not use `AuthGuard`, it checks `getCurrentUser()` directly, mounts `SessionSentinel`, and passes `needsConsent = (termsAcceptedAt == null && roleChosenAt === null)` via `OnboardingConsentProvider` (`D-464`, `R-04`). Signed-in `student` and `teacher` users can also switch roles self-service via `RoleSwitchModal` (mounted in `HeaderAuth` and `ProfileDetails`, hidden for `admin`, `D-374`). Switching preserves all enrollments, owned courses, classes, co-teacher rows, and subscription tier, while changing role-gated access (`BR-046-5`) and hiding pricing/tier badges when the active role is `student` (`D-375`). Switching calls `POST /api/account/role`, which writes `role` + `roleChosenAt` directly via Prisma (never `auth.api.updateUser`, because Better Auth's admin plugin marks `role` `input: false`) and calls `refreshUserSessionCache(user.id)` (`D-122`); switching preserves all enrollments, owned courses, classes, co-teacher rows, and subscription tier, while `D-375` hides pricing/tier badges when the active role is `student`.

## Roles

| Role          | Access                                                                                                                                                           |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-046-1, S-046-2, S-046-3, S-046-5, S-046-6, S-046-7, S-046-8, S-046-10, S-046-11, S-046-12, S-046-13, S-046-17, S-046-18, S-046-19                          |
| teacher-owner | see S-046-15 (switching `teacher → student` keeps owned courses and classes, but loses course-tree writes and live-session join URLs until switching back)       |
| co-teacher    | see S-046-16 (switching `teacher → student` keeps `ACCEPTED` `CourseTeacher` rows, but loses course-tree writes and live-session join URLs until switching back) |
| admin         | see S-046-4, S-046-11 (onboarding gate stamps `roleChosenAt` without demoting `admin`; `RoleSwitchModal` is hidden)                                              |
| teacher       | see S-046-1, S-046-2, S-046-3, S-046-5, S-046-6, S-046-7, S-046-8, S-046-9, S-046-10, S-046-11, S-046-12, S-046-13, S-046-18, S-046-19                           |
| anonymous     | see S-046-14 (401 on `POST /api/account/role` and `GET /api/account/role-stats`; `/onboarding/*` redirects to `/login`)                                          |

## Rules

- **BR-046-1:** `AuthGuard` evaluates `needsRoleChoice(user)` (`!user.roleChosenAt && user.role !== "admin"`) after session presence and `needsPasswordChange` (F-041 BR-041-5) and **before** `roles` checks, redirecting to `/onboarding/role?next=<x-pathname>` so OAuth sign-ups (`role = "student"`, `roleChosenAt = null`) are not bounced to `/courses` before choosing `teacher`; `admin` is exempt to prevent lock-out.
  Evidence:
  - decision: D-326
  - code: src/components/AuthGuard/index.tsx#AuthGuard
  - code: src/components/AuthGuard/needsRoleChoice.ts#needsRoleChoice
  - test: src/components/AuthGuard/index.test.tsx › AuthGuard › ưu tiên /onboarding/password TRƯỚC /onboarding/role khi vừa forcePasswordChange vừa roleChosenAt=null
- **BR-046-2:** `OnboardingLayout` (`/onboarding/*`) does not wrap `AuthGuard` (to avoid a redirect loop); it calls `getCurrentUser()` (redirecting to `/login` when null), computes `needsConsent = row?.termsAcceptedAt == null && user.roleChosenAt === null` from Postgres, mounts `SessionSentinel` (F-042 BR-042-5), and wraps children in `OnboardingConsentProvider`.
  Evidence:
  - decision: D-326
  - decision: D-464
  - code: src/app/onboarding/layout.tsx#OnboardingLayout
  - code: src/app/onboarding/OnboardingConsentContext.tsx#OnboardingConsentProvider
  - test: src/app/onboarding/layout.test.tsx › OnboardingLayout › roleChosenAt null + termsAcceptedAt null ⇒ needsConsent true
  - test: src/app/onboarding/layout.test.tsx › OnboardingLayout › roleChosenAt set + termsAcceptedAt null (legacy) ⇒ false
- **BR-046-3:** `POST /api/account/role` calls `requireAuth(req)` (`401`), parses `selfRoleSchema` (`"student" | "teacher"` and optional `acceptTerms`), checks `needsConsent = row?.termsAcceptedAt == null && user.roleChosenAt === null` (throwing `400 DomainError("TERMS_NOT_ACCEPTED", 400, "acceptTerms")` if `acceptTerms !== true`), writes `roleChosenAt = new Date()` (plus `role` only when `user.role !== "admin"`, and `termsAcceptedAt`/`termsVersion = LEGAL_EFFECTIVE_DATE` only when `needsConsent` is true) via `prisma.user.update`, and calls `await refreshUserSessionCache(user.id)` (`D-122`). It deliberately avoids `auth.api.updateUser` because Better Auth's admin plugin marks `role` `input: false` (`node_modules/better-auth/dist/plugins/admin/schema.mjs`).
  Evidence:
  - decision: D-07
  - decision: D-122
  - decision: D-326
  - decision: D-464
  - endpoint: POST /api/account/role
  - code: src/app/api/account/role/route.ts#POST
  - code: src/lib/validation.ts#selfRoleSchema
  - test: src/app/api/account/role/route.test.ts › POST /api/account/role › làm mới snapshot session trong Redis SAU khi ghi — thiếu bước này là vòng lặp ở cổng
  - test: src/app/api/account/role/route.test.ts › POST /api/account/role › consent tại cổng (R-04 / D-464) › gate user without consent: 400 TERMS_NOT_ACCEPTED field acceptTerms, nothing written
- **BR-046-4:** `GET /api/account/role-stats` calls `requireAuth(req)` (`401`) and returns `{ createdCoursesCount, classesCount }` counting all `Course` rows where `ownerId === user.id` or `teachers.some({ userId: user.id, status: "ACCEPTED" })` (all courses if `user.role === "admin"`) and all `Class` rows under those courses.
  Evidence:
  - decision: D-374
  - endpoint: GET /api/account/role-stats
  - code: src/app/api/account/role-stats/route.ts#GET
  - test: src/app/api/account/role-stats/route.test.ts › GET /api/account/role-stats › returns course and class counts for authenticated user
- **BR-046-5:** Switching between `student` and `teacher` is non-destructive to rows (`Enrollment`, owned `Course`, `Class`, `CourseTeacher`, and `User.tier` / `tierExpiresAt` are never deleted), while `homeFor(role)` updates the landing redirect (`D-437`: `/my-learning` for `student`, `/teach` for `teacher`, `/admin` for `admin`) and role-gated access changes immediately: `student → teacher` causes `assertLearner` (`src/lib/auth.ts`) to reject progress/attempts/submissions with `403`, and `teacher → student` causes `can("student", "update")` to return `false` (blocking course-tree writes for `teacher-owner` and `co-teacher`) and hides join URLs outside the join window (`isPrivilegedTeacher` in `src/app/api/courses/[id]/sessions/route.ts`, `D-376`).
  Evidence:
  - decision: D-374
  - decision: D-376
  - decision: D-437
  - code: src/app/api/account/role/route.ts#POST
  - code: src/lib/home-for.ts#homeFor
  - code: src/lib/auth.ts#assertLearner
  - code: src/lib/auth.ts#can
  - code: src/app/api/courses/[id]/sessions/route.ts#GET
- **BR-046-6:** `RoleSwitchModal` (mounted in `HeaderAuth` and `ProfileDetails`, both hidden when `role === "admin"`) uses a 1-step confirmation for `student → teacher` and for `teacher → student` with `{ createdCoursesCount: 0, classesCount: 0 }`; when `teacher → student` has teaching data or `/api/account/role-stats` fails/returns `success: false` (fail-closed, `D-376`), it enforces a 2-step confirmation with a 10-second countdown re-armed every time step 2 is entered. Friction is client-side only (`D-374`).
  Evidence:
  - decision: D-374
  - decision: D-376
  - code: src/components/Auth/RoleSwitchModal.tsx#RoleSwitchModal
  - test: src/components/Auth/RoleSwitchModal.test.tsx › RoleSwitchModal › requires the 2-step path when role-stats cannot be read (fetch rejects)
  - test: src/components/Auth/RoleSwitchModal.test.tsx › RoleSwitchModal › re-arms the 10s countdown every time step 2 is entered
- **BR-046-7:** When the active role is `student`, pricing links (`HeaderPricingLink`, `HeaderMobileNav`), tier badge/avatar ring (`HeaderAuth`), and the billing row in `ProfileDetails` are hidden, while `AccountNav` keeps `/account/subscription` accessible whenever `brand.flags.billing` is `true` (`D-375`).
  Evidence:
  - decision: D-375
  - code: src/app/account/components/ProfileDetails.tsx#ProfileDetails
  - code: src/components/Header/components/HeaderAuth.tsx#HeaderAuth
  - test: src/app/account/components/ProfileDetails.test.tsx › ProfileDetails › billing row hidden for student, admin and billing off

## Scenarios

### S-046-1 OAuth user at /onboarding/role accepts terms and chooses student or teacher

Role: student, teacher
Given a newly registered OAuth user (`roleChosenAt: null`, `termsAcceptedAt: null`) on `/onboarding/role` (`OnboardingLayout` setting `needsConsent: true`)
When the user checks `TermsConsent` and clicks `student` or `teacher`
Then `OnboardingRolePage` posts `{ role, acceptTerms: true }` to `POST /api/account/role`, the server writes `role`, `roleChosenAt`, `termsAcceptedAt`, and `termsVersion` in one `prisma.user.update` and calls `refreshUserSessionCache`, and the page navigates to `/teach` for `teacher` or `safeNextPath(next) ?? "/my-learning"` for `student`
Evidence:

- decision: D-326
- decision: D-464
- code: src/app/onboarding/layout.tsx#OnboardingLayout
- code: src/app/onboarding/role/page.tsx#OnboardingRolePage
- code: src/app/api/account/role/route.ts#POST
- test: src/app/api/account/role/route.test.ts › POST /api/account/role › consent tại cổng (R-04 / D-464) › gate user with acceptTerms true: one update writes role, roleChosenAt, termsAcceptedAt and termsVersion
- test: src/app/onboarding/role/page.test.tsx › OnboardingRolePage › giữ ?next= sau khi chọn vai trò › học sinh đi tới next

### S-046-2 Teacher choice on /onboarding/role ignores ?next= and routes to /teach

Role: student, teacher
Given a user on `/onboarding/role?next=/courses/abc/learn`
When the user selects `teacher`
Then `OnboardingRolePage` navigates to `/teach` rather than `next`, while an unsafe external `?next=` for `student` is rejected by `safeNextPath`
Evidence:

- code: src/app/onboarding/role/page.tsx#OnboardingRolePage
- test: src/app/onboarding/role/page.test.tsx › OnboardingRolePage › giữ ?next= sau khi chọn vai trò › giáo viên vẫn về /teach dù có next
- test: src/app/onboarding/role/page.test.tsx › OnboardingRolePage › giữ ?next= sau khi chọn vai trò › từ chối next trỏ ra ngoài (open redirect)

### S-046-3 Missing terms consent at the onboarding gate blocks POST /api/account/role with 400 TERMS_NOT_ACCEPTED

Role: student, teacher
Given a user with `roleChosenAt: null` and `termsAcceptedAt: null`
When `OnboardingRolePage` is submitted without ticking `TermsConsent`, or `POST /api/account/role` is called without `acceptTerms: true`
Then `OnboardingRolePage` highlights and focuses `TermsConsent` without calling the API, and direct API calls return `400` (`TERMS_NOT_ACCEPTED`, `field: "acceptTerms"`) without writing to Postgres
Evidence:

- decision: D-464
- code: src/app/onboarding/role/page.tsx#OnboardingRolePage
- code: src/app/api/account/role/route.ts#POST
- test: src/app/api/account/role/route.test.ts › POST /api/account/role › consent tại cổng (R-04 / D-464) › gate user without consent: 400 TERMS_NOT_ACCEPTED field acceptTerms, nothing written
- test: src/app/onboarding/role/page.test.tsx › OnboardingRolePage › consent tại cổng (R-04 / D-464) › needsConsent: bấm vai trò khi chưa tick KHÔNG gọi fetch và tô đỏ ô tick

### S-046-4 Admin at the onboarding gate or calling POST /api/account/role is never demoted

Role: admin
Given an `admin` user calling `POST /api/account/role` with `{ role: "student" }` (or `{ role: "student", acceptTerms: true }` when `roleChosenAt: null`)
When `POST /api/account/role` executes
Then Postgres updates `roleChosenAt` (and consent fields if `needsConsent`) **without** changing `role` from `"admin"`, and calls `refreshUserSessionCache`
Evidence:

- code: src/app/api/account/role/route.ts#POST
- test: src/app/api/account/role/route.test.ts › POST /api/account/role › never demotes an admin (no-op, keeps admin) nhưng vẫn đóng dấu để không kẹt ở cổng
- test: src/app/api/account/role/route.test.ts › POST /api/account/role › admin cũng được làm mới cache — không có nhánh nào bỏ qua bước này

### S-046-5 Self-assigning "admin" via POST /api/account/role is rejected with 400

Role: student, teacher
Given a signed-in user sending `{ role: "admin" }` to `POST /api/account/role`
When `selfRoleSchema.parse` validates the body
Then the route returns `400` without updating Postgres or refreshing the session cache
Evidence:

- code: src/lib/validation.ts#selfRoleSchema
- code: src/app/api/account/role/route.ts#POST
- test: src/app/api/account/role/route.test.ts › POST /api/account/role › returns 400 on an invalid role like 'admin' (zod) và KHÔNG ghi gì

### S-046-6 Idempotent role selection still stamps roleChosenAt and refreshes cache

Role: student, teacher
Given a `student` selecting `"student"` or a `teacher` selecting `"teacher"` via `POST /api/account/role`
When the route runs
Then it still writes `roleChosenAt = new Date()`, calls `refreshUserSessionCache`, and returns `200` (with no early no-op branch)
Evidence:

- code: src/app/api/account/role/route.ts#POST
- test: src/app/api/account/role/route.test.ts › POST /api/account/role › teacher chọn lại 'teacher' vẫn ghi mốc (không có nhánh sớm theo vai)
- test: src/app/api/account/role/route.test.ts › POST /api/account/role › student chọn 'student' — đường phổ biến nhất của cổng — vẫn trả 200 và đóng dấu

### S-046-7 OnboardingRolePage guards against double-click, recovers from errors, and provides Sign Out

Role: student, teacher
Given `OnboardingRolePage`
When the user double-clicks a role card, encounters a network error, or clicks Sign Out
Then double-click sends only one `POST /api/account/role`, a failed request shows `auth.onboarding.failed` and re-enables cards without navigating, and Sign Out awaits `useAuth().signOut()` before navigating to `/` and refreshing
Evidence:

- decision: D-327
- code: src/app/onboarding/role/page.tsx#OnboardingRolePage
- test: src/app/onboarding/role/page.test.tsx › OnboardingRolePage › double-click chỉ gửi một lần — hai lần đóng dấu là hai lần ghi thừa
- test: src/app/onboarding/role/page.test.tsx › OnboardingRolePage › sau lỗi vẫn bấm lại được — không được kẹt ở trạng thái đang lưu
- test: src/app/onboarding/role/page.test.tsx › OnboardingRolePage › đăng xuất rồi ĐIỀU HƯỚNG về trang chủ — chỉ xoá session mà đứng lại là bug đã gặp

### S-046-8 Legacy user switching role via RoleSwitchModal is not blocked by missing termsAcceptedAt

Role: student, teacher
Given an older account with `roleChosenAt` already set and `termsAcceptedAt: null`
When `OnboardingLayout` checks `needsConsent` or the user switches role via `POST /api/account/role`
Then `needsConsent` is `false` and `POST /api/account/role` succeeds without `acceptTerms`, preserving `termsAcceptedAt: null` (and users who already accepted never have `termsAcceptedAt` overwritten)
Evidence:

- decision: D-464
- code: src/app/onboarding/layout.tsx#OnboardingLayout
- code: src/app/api/account/role/route.ts#POST
- test: src/app/api/account/role/route.test.ts › POST /api/account/role › consent tại cổng (R-04 / D-464) › legacy user (roleChosenAt set, termsAcceptedAt null) switches role without acceptTerms
- test: src/app/api/account/role/route.test.ts › POST /api/account/role › consent tại cổng (R-04 / D-464) › user who already accepted is not asked again and the old stamp is not overwritten

### S-046-9 Teacher with courses/classes (or failed role-stats) switches to student via 2-step 10s countdown

Role: teacher
Given a `teacher` opening `RoleSwitchModal` (`targetRole="student"`) from `HeaderAuth` or `ProfileDetails`
When `GET /api/account/role-stats` returns `createdCoursesCount > 0` or `classesCount > 0`, or fails/returns `success: false`
Then `RoleSwitchModal` requires step 1 → step 2 with a 10-second countdown (re-armed on every entry to step 2) before enabling confirmation, then posts `POST /api/account/role`, refreshes session, and redirects to `/my-learning` (preserving all courses, classes, co-teacher rows, and tier)
Evidence:

- decision: D-374
- decision: D-376
- code: src/components/Auth/RoleSwitchModal.tsx#RoleSwitchModal
- code: src/app/api/account/role-stats/route.ts#GET
- test: src/components/Auth/RoleSwitchModal.test.tsx › RoleSwitchModal › fetches role-stats and handles 2-step countdown when teacher -> student has data
- test: src/components/Auth/RoleSwitchModal.test.tsx › RoleSwitchModal › requires the 2-step path when role-stats cannot be read (fetch rejects)
- test: src/components/Auth/RoleSwitchModal.test.tsx › RoleSwitchModal › re-arms the 10s countdown every time step 2 is entered

### S-046-10 Student (or teacher with zero courses/classes) switches role in 1 step

Role: student, teacher
Given a `student` switching to `teacher`, or a `teacher` whose `GET /api/account/role-stats` returns `{ createdCoursesCount: 0, classesCount: 0 }`
When the user opens `RoleSwitchModal` and confirms
Then a single confirmation step posts `{ role: targetRole }` to `POST /api/account/role`, refreshes the session, shows a success toast, and navigates to `homeFor(targetRole)` (`/teach` or `/my-learning`)
Evidence:

- decision: D-374
- code: src/components/Auth/RoleSwitchModal.tsx#RoleSwitchModal
- test: src/components/Auth/RoleSwitchModal.test.tsx › RoleSwitchModal › renders 1-step confirm when switching student -> teacher
- test: src/components/Auth/RoleSwitchModal.test.tsx › RoleSwitchModal › shows no-data path (1-step) when teacher has no courses

### S-046-11 Role switch UI is hidden for admin on both HeaderAuth and ProfileDetails

Role: student, teacher, admin
Given `ProfileDetails` on `/account` and `HeaderAuth` in the header
When rendered for `admin` vs `student`/`teacher`
Then the role-switch button and `RoleSwitchModal` are hidden for `admin` and rendered for `student` and `teacher`
Evidence:

- decision: D-374
- decision: D-376
- code: src/app/account/components/ProfileDetails.tsx#ProfileDetails
- code: src/components/Header/components/HeaderAuth.tsx#HeaderAuth
- test: src/app/account/components/ProfileDetails.test.tsx › ProfileDetails › hides the role switch from an admin
- test: src/app/account/components/ProfileDetails.test.tsx › ProfileDetails › offers a student or teacher the role switch and opens the modal

### S-046-12 Switching to student hides billing/pricing surfaces while preserving subscription data

Role: student, teacher
Given a `teacher` with a paid or free tier who switches to `student`
When `HeaderAuth`, `HeaderPricingLink`, `HeaderMobileNav`, `ProfileDetails`, and `AccountNav` render
Then `HeaderAuth` hides the tier badge/ring, `HeaderPricingLink` / `HeaderMobileNav` hide pricing links, and `ProfileDetails` hides the billing row, while `AccountNav` keeps `/account/subscription` visible when `brand.flags.billing` is `true`
Evidence:

- decision: D-375
- code: src/app/account/components/ProfileDetails.tsx#ProfileDetails
- code: src/components/Header/components/HeaderAuth.tsx#HeaderAuth
- code: src/app/account/components/AccountNav.tsx#AccountNav
- test: src/app/account/components/ProfileDetails.test.tsx › ProfileDetails › billing row hidden for student, admin and billing off

### S-046-13 AuthGuard redirects roleChosenAt=null users to /onboarding/role after needsPasswordChange

Role: student, teacher
Given a signed-in non-admin user with `roleChosenAt: null`
When `AuthGuard` evaluates access to any protected page
Then it checks `needsPasswordChange` first (F-041 BR-041-5) and `needsRoleChoice` second (before `roles`), redirecting to `/onboarding/role`
Evidence:

- decision: D-326
- decision: D-474
- code: src/components/AuthGuard/index.tsx#AuthGuard
- code: src/components/AuthGuard/needsRoleChoice.ts#needsRoleChoice
- test: src/components/AuthGuard/index.test.tsx › AuthGuard › ưu tiên /onboarding/password TRƯỚC /onboarding/role khi vừa forcePasswordChange vừa roleChosenAt=null

### S-046-14 Anonymous requests to role endpoints return 401 and /onboarding redirects to /login

Role: anonymous
Given an unauthenticated caller
When requesting `POST /api/account/role`, `GET /api/account/role-stats`, or `/onboarding/role`
Then both API routes return `401` and `OnboardingLayout` redirects to `/login`
Evidence:

- code: src/app/api/account/role/route.ts#POST
- code: src/app/api/account/role-stats/route.ts#GET
- code: src/app/onboarding/layout.tsx#OnboardingLayout
- test: src/app/api/account/role/route.test.ts › POST /api/account/role › maps a 401 from requireAuth
- test: src/app/api/account/role-stats/route.test.ts › GET /api/account/role-stats › returns 401 when not authenticated
- test: src/app/onboarding/layout.test.tsx › OnboardingLayout › no user ⇒ redirect /login

### S-046-15 Teacher-owner switching to student loses course-tree writes and live-session join URLs until switching back

Role: teacher-owner
Given a `teacher-owner` who switches to `student` via `POST /api/account/role`
When attempting a course-tree write or fetching `GET /api/courses/{id}/sessions`
Then `Course.ownerId` and `Class` rows remain intact, `can("student", "update")` returns `false` (blocking all course-tree writes), and `isPrivilegedTeacher` is `false` (`D-376`, hiding live-session join URLs outside the window) until switching back to `teacher`
Evidence:

- decision: D-374
- decision: D-376
- code: src/lib/auth.ts#can
- code: src/app/api/courses/[id]/sessions/route.ts#GET

### S-046-16 Co-teacher switching to student loses course-tree writes and live-session join URLs until switching back

Role: co-teacher
Given an `ACCEPTED` `co-teacher` who switches to `student` via `POST /api/account/role`
When attempting a course-tree write or fetching `GET /api/courses/{id}/sessions`
Then the `CourseTeacher` row remains `ACCEPTED`, `can("student", "update")` returns `false` (blocking course-tree writes), and `isPrivilegedTeacher` is `false` until switching back to `teacher`
Evidence:

- decision: D-374
- decision: D-376
- code: src/lib/auth.ts#can
- code: src/app/api/courses/[id]/sessions/route.ts#GET

### S-046-17 Enrolled student switching to teacher is blocked by assertLearner until switching back

Role: student
Given an enrolled `student` who switches to `teacher` via `POST /api/account/role`
When submitting progress, quiz attempts, or assignment submissions on existing enrollments
Then `Enrollment` rows survive, while `assertLearner` (`src/lib/auth.ts`) returns `403` until switching back to `student`
Evidence:

- decision: D-374
- code: src/lib/auth.ts#assertLearner

### S-046-18 Role switch during impersonation carries no impersonatorId or AdminAuditLog

Role: student, teacher
Given an admin impersonating a `student` or `teacher`
When `RoleSwitchModal` or `POST /api/account/role` runs
Then the impersonated user's `role` is changed with no `impersonatorId` and no `AdminAuditLog` row; only the access-log `impBy` field (`D-462`) shows it
Evidence:

- decision: D-462
- code: src/lib/auth.ts#getAuthContext
- code: src/app/api/account/role/route.ts#POST

### S-046-19 Admin setRole does not stamp roleChosenAt, so OAuth users still hit /onboarding/role

Role: student, teacher
Given an OAuth user with `roleChosenAt: null` whose role is changed by an admin via `PATCH /api/admin/users/{id}/role` (`auth.api.setRole`)
When the user next visits a guarded page
Then `AuthGuard` still sees `roleChosenAt: null`, redirects to `/onboarding/role`, and allows the user to overwrite the admin's role choice
Evidence:

- decision: D-326
- code: src/app/api/admin/users/[id]/role/route.ts#PATCH
- code: src/components/AuthGuard/needsRoleChoice.ts#needsRoleChoice

## Endpoints

| Method & Path               | Purpose                                                                          |
| --------------------------- | -------------------------------------------------------------------------------- |
| POST /api/account/role      | Set `role` (`student` \| `teacher`), `roleChosenAt`, and initial terms consent   |
| GET /api/account/role-stats | Count owned and `ACCEPTED` co-teacher courses and their classes before switching |

## UI surfaces

- **student, teacher:** `/onboarding/role` (`OnboardingLayout` + `OnboardingConsentProvider` + `OnboardingRolePage` with `TermsConsent`, `RoleChoiceCard`, and Sign Out) for initial OAuth role choice; `RoleSwitchModal` mounted in `HeaderAuth` and `ProfileDetails` on `/account` (both hidden for `admin`).
  Evidence:
  - code: src/app/onboarding/layout.tsx#OnboardingLayout
  - code: src/app/onboarding/OnboardingConsentContext.tsx#OnboardingConsentProvider
  - code: src/app/onboarding/role/page.tsx#OnboardingRolePage
  - code: src/components/Auth/RoleSwitchModal.tsx#RoleSwitchModal
  - code: src/components/Header/components/HeaderAuth.tsx#HeaderAuth
  - code: src/app/account/components/ProfileDetails.tsx#ProfileDetails

## Data

- `User` (`role`, `roleChosenAt`, `termsAcceptedAt`, `termsVersion`)

## Open questions

None.
