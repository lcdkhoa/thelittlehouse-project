# F-034 Notification Preferences

Domain: Communication
Status: as-is (verified 2026-12-12)

## Summary

Signed-in users manage their marketing broadcast consent (`NotificationPreference.marketingOptIn`, boolean, defaulting to `false` when no row exists) via `GET` and `PATCH /api/notifications/preferences` and `NotificationPreferencesSection` on `/account/communications`. Opting in or out is enforced at read time inside `getInbox` / `visibilityWhere` (`src/lib/notifications.ts`): `ALL`-audience `MARKETING` broadcasts are hidden unless `marketingOptIn` is `true`, whereas `SYSTEM` broadcasts and `TRANSACTIONAL` (`USER` and `COURSE`) notifications are never suppressed by this preference (a legal control under `docs/legal-compliance.md` Luật 91 Đ.28, though no unit test currently pins this broadcast-type filter). No other notification or email sender reads `NotificationPreference`.

## Roles

| Role          | Access                                                                                  |
| ------------- | --------------------------------------------------------------------------------------- |
| student       | see S-034-1, S-034-2, S-034-3, S-034-5, S-034-6, S-034-7 (manages own `marketingOptIn`) |
| teacher-owner | see S-034-1, S-034-2, S-034-3, S-034-5, S-034-6, S-034-7 (manages own `marketingOptIn`) |
| co-teacher    | see S-034-1, S-034-2, S-034-3, S-034-5, S-034-6, S-034-7 (manages own `marketingOptIn`) |
| admin         | see S-034-1, S-034-2, S-034-3, S-034-5, S-034-6, S-034-7 (manages own `marketingOptIn`) |
| teacher       | see S-034-1, S-034-2, S-034-3, S-034-5, S-034-6, S-034-7 (manages own `marketingOptIn`) |
| anonymous     | see S-034-4 (401 on `GET` and `PATCH /api/notifications/preferences`)                   |

## Rules

- **BR-034-1:** `GET /api/notifications/preferences` requires `requireAuth(req)` (401; no rate limit) and calls `getPreference(user.id)`, returning `{ marketingOptIn }` defaulting to `false` when no `NotificationPreference` row exists.
  Evidence:
  - decision: D-43
  - code: src/app/api/notifications/preferences/route.ts#GET
  - code: src/lib/notifications.ts#getPreference
  - test: src/app/api/notifications/preferences/route.test.ts › GET /api/notifications/preferences › returns the caller's preference
  - test: src/lib/notifications.test.ts › getPreference / setPreference › getPreference defaults to opt-out when no row exists
- **BR-034-2:** `PATCH /api/notifications/preferences` requires `requireAuth(req)` (401), enforces `enforceRateLimit(user.id, { name: "notif-write", limit: 120, windowSec: 60 })`, validates `notificationPreferenceSchema` (`{ marketingOptIn: z.boolean() }`, 400 on non-boolean), and upserts `NotificationPreference` for `user.id` via `setPreference`.
  Evidence:
  - decision: D-43
  - code: src/app/api/notifications/preferences/route.ts#PATCH
  - code: src/lib/notifications.ts#setPreference
  - code: src/lib/validation.ts#notificationPreferenceSchema
  - test: src/app/api/notifications/preferences/route.test.ts › PATCH /api/notifications/preferences › toggles marketing opt-in
  - test: src/app/api/notifications/preferences/route.test.ts › PATCH /api/notifications/preferences › returns 400 on a non-boolean value (zod)
  - test: src/lib/notifications.test.ts › getPreference / setPreference › setPreference upserts marketingOptIn
- **BR-034-3:** `marketingOptIn` suppresses only `audience = "ALL"` `MARKETING` broadcasts during `getInbox` / `markAllRead` (`visibilityWhere` includes `["MARKETING", "SYSTEM"]` when `true`, `["SYSTEM"]` when `false` — a legal control under `docs/legal-compliance.md` Luật 91 Đ.28, though no unit test currently pins this broadcast-type filter); `TRANSACTIONAL` (`USER` and `COURSE`) notifications and `SYSTEM` broadcasts are always visible regardless of `marketingOptIn`, and `POST /api/courses/{id}/announcements` email delivery does not consult `NotificationPreference`.
  Evidence:
  - decision: D-43
  - code: src/lib/notifications.ts#getInbox
- **BR-034-4:** `NotificationPreferencesSection` toggles `marketingOptIn` optimistically, reverts the switch on a non-OK response or network error, and surfaces the server reason in a `ModernAlert` banner (4xx) or `ModernSnackbar` toast (5xx/network).
  Evidence:
  - decision: D-323
  - code: src/components/Auth/NotificationPreferencesSection.tsx#NotificationPreferencesSection
  - test: src/components/Auth/NotificationPreferencesSection.test.tsx › NotificationPreferencesSection › reverts the toggle when the PATCH response is not ok
  - test: src/components/Auth/NotificationPreferencesSection.test.tsx › NotificationPreferencesSection › states WHY the toggle failed, not just revert it
  - test: src/components/Auth/NotificationPreferencesSection.test.tsx › NotificationPreferencesSection › sends a 500 to the system toast, not the panel banner

## Scenarios

### S-034-1 Signed-in user reads preference (defaulting to false)

Role: student, teacher-owner, co-teacher, admin, teacher
Given an authenticated user (with or without an existing `NotificationPreference` row)
When they call `GET /api/notifications/preferences`
Then the server returns 200 `{ marketingOptIn: false }` when no row exists, or the stored `marketingOptIn` boolean when present
Evidence:

- code: src/app/api/notifications/preferences/route.ts#GET
- code: src/lib/notifications.ts#getPreference
- test: src/app/api/notifications/preferences/route.test.ts › GET /api/notifications/preferences › returns the caller's preference
- test: src/lib/notifications.test.ts › getPreference / setPreference › getPreference defaults to opt-out when no row exists
- test: src/lib/notifications.test.ts › getPreference / setPreference › getPreference reflects the stored opt-in

### S-034-2 Signed-in user opts in or out of marketing notifications

Role: student, teacher-owner, co-teacher, admin, teacher
Given an authenticated user within the 120/60s `notif-write` rate limit
When they call `PATCH /api/notifications/preferences` with `{ marketingOptIn: true }` or `{ marketingOptIn: false }`
Then `setPreference` upserts `NotificationPreference` for `user.id` and returns 200 `{ marketingOptIn }`
Evidence:

- code: src/app/api/notifications/preferences/route.ts#PATCH
- code: src/lib/notifications.ts#setPreference
- test: src/app/api/notifications/preferences/route.test.ts › PATCH /api/notifications/preferences › toggles marketing opt-in
- test: src/lib/notifications.test.ts › getPreference / setPreference › setPreference upserts marketingOptIn

### S-034-3 Non-boolean marketingOptIn payload is rejected with 400

Role: student, teacher-owner, co-teacher, admin, teacher
Given an authenticated user
When they call `PATCH /api/notifications/preferences` with a non-boolean `marketingOptIn` (e.g. `"yes"`) or missing key
Then `notificationPreferenceSchema` rejects the request with 400
Evidence:

- code: src/app/api/notifications/preferences/route.ts#PATCH
- code: src/lib/validation.ts#notificationPreferenceSchema
- test: src/app/api/notifications/preferences/route.test.ts › PATCH /api/notifications/preferences › returns 400 on a non-boolean value (zod)

### S-034-4 Unauthenticated callers are rejected with 401

Role: anonymous
Given an unauthenticated caller
When they call `GET` or `PATCH /api/notifications/preferences`
Then `requireAuth` rejects the request with 401
Evidence:

- code: src/app/api/notifications/preferences/route.ts#GET
- code: src/app/api/notifications/preferences/route.ts#PATCH
- test: src/app/api/notifications/preferences/route.test.ts › GET /api/notifications/preferences › maps a 401 from requireAuth

### S-034-5 marketingOptIn controls MARKETING broadcast visibility in getInbox

Role: student, teacher-owner, co-teacher, admin, teacher
Given `ALL`-audience `MARKETING` and `SYSTEM` broadcasts
When `getInbox` runs for a user with `marketingOptIn: false` vs `marketingOptIn: true`
Then `MARKETING` broadcasts are filtered out when `false` and included when `true`, while `SYSTEM` and `TRANSACTIONAL` rows are always included (no unit test currently pins this broadcast-type filter)
Evidence:

- code: src/lib/notifications.ts#getInbox

### S-034-6 NotificationPreferencesSection UI toggles marketing consent with optimistic revert

Role: student, teacher-owner, co-teacher, admin, teacher
Given `NotificationPreferencesSection` mounted on `/account/communications` (`AccountCommunicationsPage`)
When the user toggles the marketing switch
Then it updates optimistically and sends `PATCH /api/notifications/preferences`, reverting and displaying a form banner (4xx) or snackbar toast (5xx/network) on failure
Evidence:

- code: src/app/account/communications/page.tsx#AccountCommunicationsPage
- code: src/components/Auth/NotificationPreferencesSection.tsx#NotificationPreferencesSection
- test: src/components/Auth/NotificationPreferencesSection.test.tsx › NotificationPreferencesSection › PATCHes the new value optimistically on toggle
- test: src/components/Auth/NotificationPreferencesSection.test.tsx › NotificationPreferencesSection › reverts the toggle when the PATCH response is not ok
- test: src/components/Auth/NotificationPreferencesSection.test.tsx › NotificationPreferencesSection › states WHY the toggle failed, not just revert it
- test: src/components/Auth/NotificationPreferencesSection.test.tsx › NotificationPreferencesSection › sends a 500 to the system toast, not the panel banner

### S-034-7 Exceeding the shared notif-write limit returns 429

Role: student, teacher-owner, co-teacher, admin, teacher
Given an authenticated caller exceeding the shared per-user `notif-write` bucket (`rl:notif-write`, 120/60s shared across `PATCH /api/notifications/preferences`, `PATCH /api/notifications/{id}`, and `POST /api/notifications/read-all`)
When they call `PATCH /api/notifications/preferences`
Then `enforceRateLimit` throws `RateLimitError` and `handleApiError` returns 429
Evidence:

- code: src/app/api/notifications/preferences/route.ts#PATCH
- code: src/lib/rate-limit.ts#enforceRateLimit
- code: src/lib/api-helpers.ts#handleApiError

## Endpoints

| Method & Path                        | Purpose                                         |
| ------------------------------------ | ----------------------------------------------- |
| GET /api/notifications/preferences   | Read the signed-in user's `marketingOptIn` flag |
| PATCH /api/notifications/preferences | Update the signed-in user's `marketingOptIn`    |

## UI surfaces

- **student, teacher-owner, co-teacher, admin, teacher:** `NotificationPreferencesSection` mounted on `/account/communications` (`AccountCommunicationsPage`). Renders a `ModernToggle` for `marketingOptIn` inside a `ModernMarginRow` with a hint and `ModernAlert` error banner.
  Evidence:
  - code: src/components/Auth/NotificationPreferencesSection.tsx#NotificationPreferencesSection
  - code: src/app/account/communications/page.tsx#AccountCommunicationsPage

## Data

- `NotificationPreference`

## Open questions

None.
