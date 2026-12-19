# F-045 Profile, Avatar & Theme

Domain: Identity & auth
Status: as-is (verified 2026-12-14)

## Summary

Signed-in users manage their personal profile (`name`, `phone`, `dateOfBirth`, `gender`, `image`) on `/account` (`AccountProfilePage` inside `AccountLayout` + `AuthGuard`, mounting `AccountNav`, `ProfileTicket`, and `ProfileDetails`) and their personal app-wide visual skin and background pattern intensity (`themePreset`, `patternIntensity`) on `/account/theme` (`AccountThemePage`, mounting `ThemeGallery`). Both `PATCH /api/account/profile` and `PATCH /api/account/theme` delegate to `auth.api.updateUser` so Better Auth refreshes the Redis session snapshot; `POST /api/account/avatar` uploads `image/*` files (up to 1 MB) to Cloudinary (`avatars/`) and writes the `secure_url` back via `auth.api.updateUser`. To prevent `javascript:` URL injection, `updateProfileSchema` validates `image` via `httpUrl` and `databaseHooks.user.create.before` / `update.before` call `assertHttpImage` (`D-460`). Theme skin and pattern selection are free for every role and tier (`D-356`, `D-360`, `D-364`), while course pages override the personal skin with the course owner's skin via `SkinThemeProvider` (`D-181`). Self-service account deletion and personal-data export do not exist (`OQ-045-2`).

## Roles

| Role          | Access                                                                                                                                                                                                   |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-045-1, S-045-2, S-045-3, S-045-4, S-045-5, S-045-7, S-045-8, S-045-9, S-045-10, S-045-11, S-045-12, S-045-13, S-045-14, S-045-15, S-045-16, S-045-17, S-045-18, S-045-19, S-045-20, S-045-21, S-045-22 |
| teacher-owner | not applicable — course ownership does not alter personal profile, avatar, or theme endpoints; see teacher (course-owner skin override on course pages uses `SkinThemeProvider`)                         |
| co-teacher    | not applicable — co-teacher status does not alter personal profile, avatar, or theme endpoints; see teacher                                                                                              |
| admin         | see S-045-1, S-045-2, S-045-3, S-045-4, S-045-5, S-045-7, S-045-8, S-045-9, S-045-10, S-045-11, S-045-12, S-045-13, S-045-14, S-045-15, S-045-16, S-045-17, S-045-20, S-045-22                           |
| teacher       | see S-045-1, S-045-2, S-045-3, S-045-4, S-045-5, S-045-7, S-045-8, S-045-9, S-045-10, S-045-11, S-045-12, S-045-13, S-045-14, S-045-15, S-045-16, S-045-17, S-045-18, S-045-19, S-045-20, S-045-21, S-045-22 |
| anonymous     | see S-045-6 (401 on `/api/account/profile`, `/api/account/avatar`, `/api/account/theme`; `src/proxy.ts` redirects `/account*` to `/login`)                                       |

## Rules

- **BR-045-1:** `PATCH /api/account/profile` calls `requireAuth(req)` (`401`), parses `updateProfileSchema` (`name` trimmed 1..120, `phone` trimmed ≤ 20 nullable, `dateOfBirth` coerced `Date` nullable, `gender` `"male" | "female" | "other"` nullable, `image` `httpUrl` nullable; `.partial()`, unknown keys such as `username`, `role`, or `tier` stripped), returns `400` if no keys remain (`Object.keys(data).length === 0`), updates via `auth.api.updateUser` (which refreshes the Redis session cache), and returns `{ id, name, email, image, phone, dateOfBirth, gender, role }`.
  Evidence:
  - decision: D-313
  - decision: D-460
  - endpoint: PATCH /api/account/profile
  - code: src/app/api/account/profile/route.ts#PATCH
  - code: src/lib/validation.ts#updateProfileSchema
  - test: src/app/api/account/profile/route.test.ts › PATCH /api/account/profile › updates the profile through Better Auth and returns the fresh row
  - test: src/app/api/account/profile/route.test.ts › PATCH /api/account/profile › strips a username key instead of writing it
- **BR-045-2:** `databaseHooks.user.create.before` and `databaseHooks.user.update.before` in `src/lib/auth-server.ts` call `assertHttpImage`, throwing `BAD_REQUEST` (`"errors.field.profileImageInvalid"`) if a non-empty `image` is not an `http:` or `https:` URL, blocking `javascript:` / `data:` URLs even when calling Better Auth's `/api/auth/update-user` directly.
  Evidence:
  - decision: D-460
  - code: src/lib/auth-server.ts#assertHttpImage
  - code: src/lib/auth-server.ts#auth
  - test: src/lib/auth-server.test.ts › databaseHooks.user image guard (D-460 H3) › rejects a javascript: image with the profile-image error
  - test: src/lib/auth-server.test.ts › databaseHooks.user image guard (D-460 H3) › guards databaseHooks.user.update.before without changing non-image data
- **BR-045-3:** `POST /api/account/avatar` calls `requireAuth(req)` (`401` before rate-limiting), enforces `enforceRateLimit(authUser.id, { name: "account-avatar", limit: 10, windowSec: 3600 })` before `req.formData()` (`D-497`, #108), reads `formData.get("file")`, rejects missing file (`400`), non-`image/*` MIME (`400`, matching `src/app/api/media/upload-image/route.ts`), or `file.size > 1 MB` (`1 * 1024 * 1024` bytes, `400`, whereas the route comment states 5 MB `OQ-045-1` and `src/app/api/media/upload-image/route.ts` returns `413`), uploads to Cloudinary `avatars/${authUser.id}-${Date.now()}` (`400x400`, `crop: "fill"`, `gravity: "face"`), updates `user.image` via `auth.api.updateUser`, and returns `{ url }` without deleting the previous Cloudinary asset or rolling back on `updateUser` failure (`OQ-045-4`).
  Evidence:
  - endpoint: POST /api/account/avatar
  - code: src/app/api/account/avatar/route.ts#POST
  - code: src/app/api/media/upload-image/route.ts#POST
  - test: src/app/api/account/avatar/route.test.ts › POST /api/account/avatar › uploads the avatar and writes the URL back
  - test: src/app/api/account/avatar/route.test.ts › POST /api/account/avatar › rejects a file over 1MB (400)
  - test: src/app/api/account/avatar/route.test.ts › POST /api/account/avatar › returns 429 when rate-limited and skips Cloudinary upload and updateUser
- **BR-045-4:** `PATCH /api/account/theme` calls `requireAuth(req)` (`401`), validates `updateThemeSchema` (`themePreset` — `THEME_IDS | null`, `patternIntensity` — `"flat" | "soft" | "bold"`, and `themeOverrides` — `themeOverridesSchema | null`, all optional with no `.default()`, `.refine` rejecting empty bodies with `400`). `themePreset` and `patternIntensity` remain free across all roles and tiers (`D-356`, `D-360`) and write via `auth.api.updateUser`. Non-null `themeOverrides` requires `requireFeature(req, FEATURES.CUSTOMIZE_APPEARANCE)` (`403 FEATURE_LOCKED` on free) and writes via `prisma.user.update` + `refreshUserSessionCache`; `themeOverrides: null` (Restore defaults) writes `Prisma.DbNull` ungated (`D-505`).
  Evidence:
  - decision: D-356
  - decision: D-360
  - decision: D-505
  - endpoint: PATCH /api/account/theme
  - code: src/app/api/account/theme/route.ts#PATCH
  - code: src/lib/validation.ts#updateThemeSchema
  - test: src/app/api/account/theme/route.test.ts › PATCH /api/account/theme — pattern intensity (D-354 pha 4) › changing only the theme must NOT touch the pattern intensity
  - test: src/app/api/account/theme/route.test.ts › PATCH /api/account/theme — pattern intensity (D-354 pha 4) › changing only the intensity must NOT touch the theme preset
  - test: src/app/api/account/theme/route.test.ts › PATCH /api/account/theme — themeOverrides (Theme 2.0 step 5) › free + non-null themeOverrides → 403 FEATURE_LOCKED, nothing written
  - test: src/app/api/account/theme/route.test.ts › PATCH /api/account/theme — themeOverrides (Theme 2.0 step 5) › free + null themeOverrides (Restore defaults) → 200 and writes Prisma.DbNull without gating
- **BR-045-5:** Root `ThemeRegistry` resolves the user's personal `themePreset` (falling back to the host brand's skin when `null`), while course pages wrap in `SkinThemeProvider` to display the course owner's skin (`D-181`).
  Evidence:
  - decision: D-181
  - decision: D-356
  - code: src/components/ThemeRegistry/index.tsx#ThemeRegistry
  - code: src/themes/SkinThemeProvider.tsx#SkinThemeProvider
- **BR-045-6:** `AccountNav` renders tabs for Profile (`/account`), Subscription (`/account/subscription`, hidden when `brand.flags.billing` is `false`), Theme (`/account/theme`, always shown regardless of `flags.billing`), Communications (`/account/communications`), and Security (`/account/security`).
  Evidence:
  - decision: D-154
  - decision: D-364
  - code: src/app/account/components/AccountNav.tsx#AccountNav
  - test: src/app/account/components/AccountNav.test.tsx › AccountNav › hides the billing tab for a white-label brand
  - test: src/app/account/components/AccountNav.test.tsx › AccountNav › lists the tabs in order
- **BR-045-7:** `AccountProfilePage` (`/account`) redirects legacy `?tab=` query values (`payment`, `subscription`, `communication`, `communications`, `notes`, `security`, `certificates`, `notifications`) to their dedicated routes and renders `ProfileTicket` and `ProfileDetails` with `AccountTicketData` (`getAccountTicketData`).
  Evidence:
  - code: src/app/account/page.tsx#AccountProfilePage
  - test: src/app/account/page.test.tsx › AccountProfilePage — legacy ?tab= redirects › still redirects ?tab=payment to /account/subscription
- **BR-045-8:** Personal data (`name`, `phone`, `dateOfBirth`, `gender`, `image`, `email`) is collected on `/account`; `ProfileDetails` leaves `email` uneditable and omits `bio` (editing UI for `bio` is deferred per `prisma/schema.prisma`), and no self-service account deletion or data-export endpoint exists (`OQ-045-2`, `docs/legal-compliance.md` R-07).
  Evidence:
  - code: src/app/account/components/ProfileDetails.tsx#ProfileDetails
  - code: src/app/api/account/profile/route.ts#PATCH
- **BR-045-9:** Better Auth's direct `/api/auth/update-user` HTTP endpoint is disabled (`404` via `DISABLED_AUTH_PATHS` in `src/lib/auth-server.ts`, `D-495`, `#109`); all profile and theme writes go through `PATCH /api/account/profile` and `PATCH /api/account/theme` (which validate via `updateProfileSchema` / `updateThemeSchema` before calling `auth.api.updateUser` in process), and `resolveSkinId` (`src/themes/registry.ts`) resolves any unknown `themePreset` fail-closed to the host brand skin.
  Evidence:
  - code: src/lib/auth-server.ts#DISABLED_AUTH_PATHS
  - code: src/lib/auth-server.ts#auth
  - code: src/themes/registry.ts#resolveSkinId
  - test: src/lib/auth-server.test.ts › DISABLED_AUTH_PATHS (#114, #100, #109) › pins DISABLED_AUTH_PATHS to 15 unique paths

## Scenarios

### S-045-1 User updates profile fields (name, phone, dateOfBirth, gender) on /account

Role: student, teacher, admin
Given a signed-in user on `/account` (`AccountProfilePage` rendering `ProfileDetails`)
When the user edits one row (`name`, `phone`, `dateOfBirth`, or `gender`) and saves
Then `ProfileDetails` sends `PATCH /api/account/profile`, `auth.api.updateUser` updates the row and refreshes the Redis session snapshot, the route returns `200` with `{ id, name, email, image, phone, dateOfBirth, gender, role }`, and `ProfileDetails` refreshes the session and shows a success toast
Evidence:

- code: src/app/account/page.tsx#AccountProfilePage
- code: src/app/account/components/ProfileDetails.tsx#ProfileDetails
- code: src/app/api/account/profile/route.ts#PATCH
- test: src/app/api/account/profile/route.test.ts › PATCH /api/account/profile › updates the profile through Better Auth and returns the fresh row
- test: src/app/account/components/ProfileDetails.test.tsx › ProfileDetails › PATCH includes only the edited field for name

### S-045-2 Unknown keys (e.g. username, tier, role) are stripped and an empty PATCH returns 400

Role: student, teacher, admin
Given a signed-in user calling `PATCH /api/account/profile` with `{}` or only unknown keys such as `{ username: "jo_99" }`
When `updateProfileSchema.parse` strips unknown keys
Then `PATCH /api/account/profile` sees `Object.keys(data).length === 0` and returns `400` without calling `auth.api.updateUser`
Evidence:

- code: src/app/api/account/profile/route.ts#PATCH
- code: src/lib/validation.ts#updateProfileSchema
- test: src/app/api/account/profile/route.test.ts › PATCH /api/account/profile › returns 400 when no fields are provided
- test: src/app/api/account/profile/route.test.ts › PATCH /api/account/profile › strips a username key instead of writing it
- test: src/app/api/account/profile/route.test.ts › PATCH /api/account/profile › returns 400 when username is the only field sent (nothing left to update)

### S-045-3 Profile validation errors (empty/long name, over-long phone, invalid date/gender) return 400

Role: student, teacher, admin
Given a signed-in user submitting an empty `name`, `name` > 120 chars, `phone` > 20 chars, invalid `dateOfBirth`, or invalid `gender`
When `updateProfileSchema.parse` validates the body
Then `PATCH /api/account/profile` returns `400` with i18n field keys (`errors.field.required`, `errors.field.nameTooLong`, `errors.field.profilePhoneTooLong`, `errors.field.profileDateInvalid`, `errors.field.profileGenderInvalid`), and `ProfileDetails` highlights the offending field inline
Evidence:

- code: src/lib/validation.ts#updateProfileSchema
- code: src/app/account/components/ProfileDetails.tsx#ProfileDetails
- test: src/app/api/account/profile/route.test.ts › PATCH /api/account/profile › returns 400 on an over-long phone (zod)
- test: src/lib/validation.test.ts › updateProfileSchema › rejects an over-long phone or a bad image url

### S-045-4 Unsafe image URLs (javascript:, data:) are rejected in profile PATCH and Better Auth hooks

Role: student, teacher, admin
Given a signed-in user submitting `image: "javascript:alert(1)"` to `PATCH /api/account/profile` or directly to `/api/auth/update-user`
When `updateProfileSchema` or `databaseHooks.user.create.before` / `update.before` (`assertHttpImage`) runs
Then the request is rejected with `400` (`errors.field.profileImageInvalid`), while `http:` / `https:` URLs and `null` are accepted
Evidence:

- decision: D-460
- code: src/lib/validation.ts#updateProfileSchema
- code: src/lib/auth-server.ts#assertHttpImage
- test: src/lib/validation.http-url.test.ts › profile image (updateProfileSchema.image)
- test: src/lib/auth-server.test.ts › databaseHooks.user image guard (D-460 H3) › rejects a javascript: image with the profile-image error

### S-045-5 Editing another profile row with unsaved changes or double-clicking Save is guarded in ProfileDetails

Role: student, teacher, admin
Given `ProfileDetails` with an open dirty edit row
When the user clicks Edit on a different row, presses `Escape`, or double-clicks Save
Then switching rows with unsaved edits blocks and shows a form banner (`account.profile.finishOtherRow`), `Escape` cancels the active row, and double-clicking Save sends only one `PATCH`
Evidence:

- code: src/app/account/components/ProfileDetails.tsx#ProfileDetails
- test: src/app/account/components/ProfileDetails.test.tsx › ProfileDetails › editing another row with unsaved changes keeps the first row and banners
- test: src/app/account/components/ProfileDetails.test.tsx › ProfileDetails › double click on save sends one PATCH
- test: src/app/account/components/ProfileDetails.test.tsx › ProfileDetails › Escape cancels the row

### S-045-6 Unauthenticated requests to profile, avatar, and theme endpoints return 401

Role: anonymous
Given an unauthenticated request to `PATCH /api/account/profile`, `POST /api/account/avatar`, or `PATCH /api/account/theme`
When `requireAuth` runs
Then each route returns `401` without touching Cloudinary or `auth.api.updateUser`
Evidence:

- code: src/app/api/account/profile/route.ts#PATCH
- code: src/app/api/account/avatar/route.ts#POST
- code: src/app/api/account/theme/route.ts#PATCH
- test: src/app/api/account/profile/route.test.ts › PATCH /api/account/profile › maps a 401 from requireAuth
- test: src/app/api/account/avatar/route.test.ts › POST /api/account/avatar › maps a 401 from requireAuth without calling the rate limiter
- test: src/app/api/account/theme/route.test.ts › PATCH /api/account/theme (Pha 3 - D-356) › returns 401 when requireAuth throws AuthError

### S-045-7 User uploads an avatar image via ImagePickerDialog and POST /api/account/avatar

Role: student, teacher, admin
Given a signed-in user on `/account` (`ProfileTicket` mounting `ImagePickerDialog` with `uploadEndpoint="/api/account/avatar"`)
When the user uploads a valid `image/*` file ≤ 1 MB and confirms the picked image
Then `POST /api/account/avatar` uploads it to Cloudinary (`avatars/${userId}-${timestamp}`, `400x400`), calls `auth.api.updateUser({ body: { image: secure_url } })`, returns `{ url }`, and `ProfileTicket` then persists `{ image }` via `PATCH /api/account/profile`, updates the avatar, and refreshes the session (leaving any previous Cloudinary avatar file unremoved)
Evidence:

- code: src/app/account/components/ProfileTicket.tsx#ProfileTicket
- code: src/app/api/account/avatar/route.ts#POST
- test: src/app/api/account/avatar/route.test.ts › POST /api/account/avatar › uploads the avatar and writes the URL back
- test: src/app/account/components/ProfileTicket.test.tsx › ProfileTicket — avatar & meta behavior › persists a picked avatar URL via PATCH /api/account/profile

### S-045-8 Avatar upload rejects missing file, non-image MIME, or file over 1 MB with 400

Role: student, teacher, admin
Given a signed-in user calling `POST /api/account/avatar`
When `file` is missing, `file.type` does not start with `"image/"`, or `file.size > 1 * 1024 * 1024`
Then the route returns `400` (`"No file provided"`, `"Only image files are allowed"`, or `"File size must be 1 MB or less"`) without calling Cloudinary (`OQ-045-1`)
Evidence:

- code: src/app/api/account/avatar/route.ts#POST
- test: src/app/api/account/avatar/route.test.ts › POST /api/account/avatar › returns 400 when no file is provided
- test: src/app/api/account/avatar/route.test.ts › POST /api/account/avatar › rejects a non-image file (400)
- test: src/app/api/account/avatar/route.test.ts › POST /api/account/avatar › rejects a file over 1MB (400)

### S-045-9 ProfileTicket displays role/tier-aware stub card and Google sign-in indicator

Role: student, teacher, admin
Given `ProfileTicket` on `/account`
When rendered for a `paid`, `free`, `student`, `admin`, or `billing: false` account
Then it renders the corresponding stub variant (`ticketVariant`), omits the pricing link for `student` and `admin`, shows `account.ticket.google` when `hasPassword` is `false`, and disables re-opening the picker while an avatar save is in flight
Evidence:

- code: src/app/account/components/ProfileTicket.tsx#ProfileTicket
- test: src/app/account/components/ProfileTicket.test.tsx › ProfileTicket — five visual variants › renders student variant with student never pay line, no plan name, and no pricing link
- test: src/app/account/components/ProfileTicket.test.tsx › ProfileTicket — five visual variants › renders admin variant with admin no plan line, no plan name, and no pricing link
- test: src/app/account/components/ProfileTicket.test.tsx › ProfileTicket — avatar & meta behavior › does not open the picker while an avatar persist is already in flight

### S-045-10 User selects or clears a theme skin on /account/theme (no tier gate)

Role: student, teacher, admin
Given any signed-in user (including `free` tier) on `/account/theme` (`AccountThemePage` + `ThemeGallery`)
When the user clicks a skin card or the default platform card
Then `ThemeGallery` optimistically updates `ThemePreferenceContext` and sends `PATCH /api/account/theme` with `{ themePreset: id }` (or `{ themePreset: null }` for default), without sending `patternIntensity`
Evidence:

- decision: D-356
- decision: D-364
- code: src/app/account/theme/page.tsx#AccountThemePage
- code: src/app/account/theme/ThemeGallery.tsx#ThemeGallery
- code: src/app/api/account/theme/route.ts#PATCH
- test: src/app/api/account/theme/route.test.ts › PATCH /api/account/theme (Pha 3 - D-356) › allows free student to set theme skin without entitlement gate
- test: src/app/account/theme/ThemeGallery.test.tsx › ThemeGallery — lưu bộ giao diện › bấm thẻ mặc định gửi themePreset: null chứ không phải id của host

### S-045-11 User changes background pattern intensity independently of theme skin

Role: student, teacher, admin
Given any signed-in user on `/account/theme` (`ThemeGallery` + `ThemePatternPicker`)
When the user selects `"flat"`, `"soft"`, or `"bold"`
Then `ThemeGallery` sends `PATCH /api/account/theme` with `{ patternIntensity }` only, preserving the existing `themePreset`
Evidence:

- decision: D-360
- code: src/app/account/theme/ThemeGallery.tsx#ThemeGallery
- code: src/app/api/account/theme/route.ts#PATCH
- test: src/app/api/account/theme/route.test.ts › PATCH /api/account/theme — pattern intensity (D-354 pha 4) › accepts a pattern-only PATCH from a free student — no tier gate
- test: src/app/account/theme/ThemeGallery.test.tsx › ThemeGallery — hoa văn nền › PATCH CHỈ patternIntensity — không đụng tới bộ đang chọn

### S-045-12 Failed theme or pattern save rolls back to last server-confirmed choice (stale failure ignored)

Role: student, teacher, admin
Given `ThemeGallery` where a user clicks theme A (fails) after clicking theme B (succeeds), or a single save fails
When the older request rejects after the newer request has already settled
Then `ThemeGallery` tracks sequence numbers (`themeSeq` / `patternSeq`) and only rolls back to `confirmedTheme` / `confirmedPattern` when the failing request is the latest, showing `errors.generic` in a snackbar
Evidence:

- code: src/app/account/theme/ThemeGallery.tsx#ThemeGallery
- test: src/app/account/theme/ThemeGallery.test.tsx › ThemeGallery — lưu bộ giao diện › lần bấm cũ hỏng KHÔNG lăn ngược đè lên lựa chọn mới đã lưu
- test: src/app/account/theme/ThemeGallery.test.tsx › ThemeGallery — lưu bộ giao diện › lăn ngược khi mất mạng (fetch ném)

### S-045-13 Invalid theme preset, invalid pattern intensity, or empty body returns 400

Role: student, teacher, admin
Given a signed-in user calling `PATCH /api/account/theme`
When `themePreset` is not in `THEME_IDS`/`null`, `patternIntensity` is not `"flat" | "soft" | "bold"`, or `{}` is sent
Then `updateThemeSchema.parse` fails and the route returns `400` without calling `auth.api.updateUser`
Evidence:

- code: src/lib/validation.ts#updateThemeSchema
- code: src/app/api/account/theme/route.ts#PATCH
- test: src/app/api/account/theme/route.test.ts › PATCH /api/account/theme (Pha 3 - D-356) › returns 400 for invalid theme preset
- test: src/app/api/account/theme/route.test.ts › PATCH /api/account/theme — pattern intensity (D-354 pha 4) › returns 400 for an empty body rather than writing nothing and reporting success

### S-045-14 Legacy /account?tab= URLs redirect to dedicated sub-routes

Role: student, teacher, admin
Given a signed-in user requesting `/account?tab=payment` (or `subscription`, `communication`, `notes`, `security`, `certificates`, `notifications`)
When `AccountProfilePage` resolves `searchParams`
Then it redirects to the corresponding route (`/account/subscription`, `/account/communications`, `/account/notes`, `/account/security`, `/my-learning/certificates`, `/notification`)
Evidence:

- code: src/app/account/page.tsx#AccountProfilePage
- test: src/app/account/page.test.tsx › AccountProfilePage — legacy ?tab= redirects › still redirects ?tab=payment to /account/subscription

### S-045-15 AccountNav hides the subscription tab when brand.flags.billing is false

Role: student, teacher, admin
Given a white-label brand with `flags.billing: false`
When `AccountNav` renders inside `AccountLayout`
Then the Subscription tab is omitted while Profile, Theme, Communications, and Security tabs remain visible
Evidence:

- decision: D-154
- decision: D-364
- code: src/app/account/layout.tsx#AccountLayout
- code: src/app/account/components/AccountNav.tsx#AccountNav
- test: src/app/account/components/AccountNav.test.tsx › AccountNav › hides the billing tab for a white-label brand

### S-045-16 Direct /api/auth/update-user is disabled over HTTP (404); unknown themePreset resolves fail-closed

Role: student, teacher, admin
Given `/update-user` is included in `DISABLED_AUTH_PATHS` (`src/lib/auth-server.ts`, `D-495`, `#109`)
When a signed-in user sends an HTTP request to `/api/auth/update-user` directly
Then Better Auth's router `onRequest` returns `404` before reaching `updateUser`, while `resolveSkinId` (`src/themes/registry.ts`) still falls back fail-closed to the host brand skin for any unknown `themePreset`
Evidence:

- code: src/lib/auth-server.ts#DISABLED_AUTH_PATHS
- code: src/lib/auth-server.ts#auth
- code: src/themes/registry.ts#resolveSkinId
- test: src/lib/auth-server.test.ts › DISABLED_AUTH_PATHS (#114, #100, #109) › pins DISABLED_AUTH_PATHS to 15 unique paths

### S-045-17 Avatar picker compresses uploads client-side and keeps the URL tab when showLibrary=false

Role: student, teacher, admin
Given `ProfileTicket` opening `ImagePickerDialog` with `showLibrary={false}` and `uploadEndpoint="/api/account/avatar"`
When the user uploads a file or switches to the URL tab
Then Upload compresses the file client-side via `compressImageIfNeeded` before posting to `/api/account/avatar`, and the URL tab remains available (`showLibrary={false}` hides only the Library tab) to submit any external `http(s)` URL via `PATCH /api/account/profile`
Evidence:

- code: src/app/account/components/ProfileTicket.tsx#ProfileTicket
- code: src/components/Media/ImagePickerDialog.tsx#ImagePickerDialog

### S-045-18 Profile or avatar edits during impersonation carry no impersonatorId or AdminAuditLog

Role: student, teacher
Given an admin impersonating a `student` or `teacher`
When calling `PATCH /api/account/profile` or `POST /api/account/avatar`
Then the route mutates the impersonated user's profile or avatar with no `impersonatorId` and no `AdminAuditLog` row; only the access-log `impBy` field (`D-462`) shows it
Evidence:

- decision: D-462
- code: src/lib/auth.ts#getAuthContext
- code: src/app/api/account/profile/route.ts#PATCH
- code: src/app/api/account/avatar/route.ts#POST

### S-045-19 Free user sees locked shape customization and cannot write non-null themeOverrides

Role: student, teacher
Given a `free`-tier user on `/account/theme` (`ThemeCustomizePanel` with `customize_appearance` disallowed)
When the user views the customization panel or sends a non-null `themeOverrides` patch to `PATCH /api/account/theme`
Then the panel shows the padlock (`ModernPremiumFeature`), displays `themes.customize.lockedHint`, disables `ShapeControls` and the layout radiogroup, and the API returns `403` `FEATURE_LOCKED` without writing to `User.themeOverrides`
Evidence:

- decision: D-505
- endpoint: PATCH /api/account/theme
- code: src/app/account/theme/ThemeCustomizePanel.tsx#ThemeCustomizePanel
- code: src/app/api/account/theme/route.ts#PATCH
- test: src/app/account/theme/ThemeCustomizePanel.test.tsx › ThemeCustomizePanel › free user: controls disabled, padlock + hint shown, Restore disabled when nothing stored
- test: src/app/api/account/theme/route.test.ts › PATCH /api/account/theme — themeOverrides (Theme 2.0 step 5) › free + non-null themeOverrides → 403 FEATURE_LOCKED, nothing written

### S-045-20 Premium+ (or admin) user customizes shape tokens optimistically with live CSS vars

Role: student, teacher, admin
Given a `premium`/`ultra` user (or `admin` on any tier) on `/account/theme`
When the user changes a shape token (e.g. `buttonShape: "pill"`) in `ThemeCustomizePanel`
Then `ThemePreferenceContext.setThemeOverrides` updates optimistically, `ShapeOverrideVars` recomputes `SHAPE_VAR_NAMES` on `<html>` (and `RootLayout` inlines them on SSR), and `PATCH /api/account/theme` persists the validated patch via `prisma.user.update`
Evidence:

- decision: D-505
- endpoint: PATCH /api/account/theme
- code: src/themes/ShapeOverrideVars.tsx#ShapeOverrideVars
- code: src/app/layout.tsx#RootLayout
- code: src/app/account/theme/ThemeCustomizePanel.tsx#ThemeCustomizePanel
- test: src/app/account/theme/ThemeCustomizePanel.test.tsx › ThemeCustomizePanel › premium user: choosing Pill merges with stored patch, updates optimistically, and PATCHes
- test: src/themes/ShapeOverrideVars.test.tsx › ShapeOverrideVars (Theme 2.0 step 5) › sets every SHAPE_VAR_NAMES key on documentElement when allowed and patch exists
- test: src/app/api/account/theme/route.test.ts › PATCH /api/account/theme — themeOverrides (Theme 2.0 step 5) › premium + valid themeOverrides → 200 with stripped patch

### S-045-21 Downgraded user keeps stored themeOverrides unapplied while Restore remains enabled

Role: student, teacher
Given a `free`-tier user who previously stored a `themeOverrides` patch while on `premium`
When the app renders (`RootLayout` + `ShapeOverrideVars`) or the user visits `/account/theme`
Then `personalShapeStyle` returns `{}` (no shape overrides applied), `ShapeOverrideVars` sets no inline shape variables, `ThemeCustomizePanel` shows the skin defaults checked in the disabled shape controls and `"desk"` in the layout radiogroup, and the Restore defaults button remains enabled
Evidence:

- decision: D-505
- code: src/themes/overrides.ts#personalShapeStyle
- code: src/themes/ShapeOverrideVars.tsx#ShapeOverrideVars
- code: src/app/account/theme/ThemeCustomizePanel.tsx#ThemeCustomizePanel
- test: src/themes/overrides.test.ts › personalShapeStyle › returns {} when canCustomize is false
- test: src/themes/ShapeOverrideVars.test.tsx › ShapeOverrideVars (Theme 2.0 step 5) › sets no shape variables when not allowed (downgraded user)
- test: src/app/account/theme/ThemeCustomizePanel.test.tsx › ThemeCustomizePanel › free user with stored patch: controls show skin defaults, Restore enabled and sends { themeOverrides: null }

### S-045-22 Any user restores defaults (themeOverrides: null) ungated

Role: student, teacher, admin
Given any signed-in user (including `free`-tier) with a stored `themeOverrides` patch
When clicking Restore defaults in `ThemeCustomizePanel` or sending `{ themeOverrides: null }` to `PATCH /api/account/theme`
Then `ShapeOverrideVars` removes every `SHAPE_VAR_NAMES` key from `<html>`, and `PATCH /api/account/theme` writes `Prisma.DbNull` without calling `requireFeature`
Evidence:

- decision: D-505
- endpoint: PATCH /api/account/theme
- code: src/app/api/account/theme/route.ts#PATCH
- code: src/themes/ShapeOverrideVars.tsx#ShapeOverrideVars
- test: src/app/api/account/theme/route.test.ts › PATCH /api/account/theme — themeOverrides (Theme 2.0 step 5) › free + null themeOverrides (Restore defaults) → 200 and writes Prisma.DbNull without gating
- test: src/themes/ShapeOverrideVars.test.tsx › ShapeOverrideVars (Theme 2.0 step 5) › removes every SHAPE_VAR_NAMES key on setThemeOverrides(null)

## Endpoints

| Method & Path              | Purpose                                                                           |
| -------------------------- | --------------------------------------------------------------------------------- |
| POST /api/account/avatar   | Upload avatar image (`<= 1 MB`) to Cloudinary and update `user.image`             |
| PATCH /api/account/profile | Update personal profile (`name`, `phone`, `dateOfBirth`, `gender`, `image`)       |
| PATCH /api/account/theme   | Update personal `themePreset`, `patternIntensity`, and/or `themeOverrides`        |

## UI surfaces

- **student, teacher, admin:** `/account` (`AccountProfilePage` inside `AccountLayout` with `AuthGuard` + `AccountNav`) mounts `ProfileTicket` (with `ImagePickerDialog` wired to `uploadEndpoint="/api/account/avatar"` and `PATCH /api/account/profile`) and `ProfileDetails` (inline-editable `name`, `dateOfBirth`, `phone`, `gender`, read-only `email`, language toggle, role switch chip when `role !== "admin"`, and billing row when `flags.billing && role === "teacher"`). `/account/theme` (`AccountThemePage`) mounts `ThemeGallery` (`ThemeSkinCard`, `ThemePatternPicker`, `ThemePreviewPanel`) and `ThemeCustomizePanel` (`ShapeControls`).
  Evidence:
  - code: src/app/account/layout.tsx#AccountLayout
  - code: src/app/account/page.tsx#AccountProfilePage
  - code: src/app/account/components/AccountNav.tsx#AccountNav
  - code: src/app/account/components/ProfileTicket.tsx#ProfileTicket
  - code: src/app/account/components/ProfileDetails.tsx#ProfileDetails
  - code: src/app/account/theme/page.tsx#AccountThemePage
  - code: src/app/account/theme/ThemeGallery.tsx#ThemeGallery
  - code: src/app/account/theme/ThemeCustomizePanel.tsx#ThemeCustomizePanel

## Data

- `User` (non-auth profile and theme fields: `name`, `image`, `phone`, `dateOfBirth`, `gender`, `bio`, `themePreset`, `patternIntensity`, `themeOverrides`, `termsAcceptedAt`, `termsVersion`, `brandId`)

## Open questions

- **OQ-045-1:** `POST /api/account/avatar` (`src/app/api/account/avatar/route.ts`) header comment states a 5 MB limit while `MAX_SIZE_BYTES` enforces 1 MB (`1 * 1024 * 1024`), contradicting itself. Tracked in #106.
- **OQ-045-2:** No self-service account deletion or personal-data export exists on `/account` or in `/api/account/*`, leaving `docs/legal-compliance.md` R-07 open as an already-tracked risk (Luật 91/2025 Đ.13–15; `terms` §14). Tracked in #107.
- **OQ-045-4:** `POST /api/account/avatar` does not delete the uploaded Cloudinary object if `auth.api.updateUser` fails (leaving an orphaned Cloudinary asset; previous avatar assets are also left unremoved). (The rate-limit half was closed in `D-497`, #108.) Tracked in #108.
