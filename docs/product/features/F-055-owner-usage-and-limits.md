# F-055 Owner Usage & Limits

Domain: Commercial
Status: as-is (verified 2026-12-12)

## Summary

`GET /api/teach/usage` and `/teach/usage` (`TeachUsagePage` → `UsagePanel`) expose a teacher's self-scoped resource consumption against their plan allowances (`D-272`): active class seats (`max_active_students` + alive `bonusSeats` from `getSeatStatus`, F-001), per-class cap (`max_students_per_course`), display-only `periodLearners`, monthly video delivery bandwidth (`bandwidth_gb_per_month` from `OwnerUsage.bandwidthBytes`), and storage (`storage_max_mb` from `usedBytesForOwner`, `D-331`). Every limit is resolved on the owner's own `effectiveTier` via `getLimitForTier` (with `isAdmin: false`, so an admin visiting `/teach/usage` sees their own plan's limits). The sole `OwnerUsage` writer is `POST /api/lessons/{id}/video-play` (F-010 `BR-010-5`), which calls `recordVideoPlay` at play start using duration-and-resolution bitrate estimates (`estimatePlayBytes`), atomically claims `80%` / `100%` warning watermarks (`bandwidthNotifiedPct`) without blocking student playback, and sends the owner a hard-coded Vietnamese `TRANSACTIONAL` notification pointing to `/teach/usage`.

## Roles

| Role          | Access                                                                                                                                                     |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-055-2, S-055-6, S-055-19 (403 on `GET /api/teach/usage`; `notFound()` on `/teach/usage`; video plays meter the course owner's `OwnerUsage`)          |
| teacher-owner | see S-055-1, S-055-3, S-055-4, S-055-5, S-055-6, S-055-7, S-055-8, S-055-9, S-055-10, S-055-11, S-055-12, S-055-13, S-055-14, S-055-17, S-055-18, S-055-19 |
| co-teacher    | see S-055-1, S-055-6, S-055-16 (views own usage as a teacher; plays/uploads on another owner's course bill the owner's quota)                              |
| admin         | see S-055-1, S-055-3, S-055-6, S-055-15, S-055-19 (allowed on `/api/teach/usage` and `/teach/usage`; limits resolve on own `User.tier`; previews metered)  |
| teacher       | see S-055-1, S-055-3, S-055-4, S-055-5, S-055-6, S-055-7, S-055-8, S-055-9, S-055-10, S-055-11, S-055-12, S-055-13, S-055-14, S-055-17, S-055-18           |
| anonymous     | see S-055-2 (401 on `GET /api/teach/usage`, unpinned — no route test; `notFound()` on `/teach/usage`)                                                      |

## Rules

- **BR-055-1:** `GET /api/teach/usage` runs `requireAuth(req)` (`401` if unauthenticated) → `user.role === "student"` (`403` `"Teachers only"`) → `getUsageSummary(user.id)`. There is no `userId` query parameter (strictly self-scoped), and `/api/teach/usage` has no route test file or client consumer (`TeachUsagePage` calls `getUsageSummary` directly).
  Evidence:
  - decision: D-272
  - endpoint: GET /api/teach/usage
  - code: src/app/api/teach/usage/route.ts#GET
- **BR-055-2:** `getUsageSummary(ownerId, now)` (`src/lib/usage-metering.ts`) computes `tier = effectiveTier(owner?.tier, owner?.tierExpiresAt, now)` (missing/null `owner` falls back to `"free"`) and resolves every limit on that owner tier via `getLimitForTier` (`isAdmin: false`): `seats` (`max_active_students` + alive `bonusSeats` via `getSeatStatus`), `perClassLimit` (`max_students_per_course`), `bandwidthGb` (`OwnerUsage.bandwidthBytes` `BigInt` narrowed via `Number()`, exact up to `2^53`, for UTC `"YYYY-MM"` `periodKey(now)` converted by binary `1024^3` against `bandwidth_gb_per_month`), and `storageMb` (`usedBytesForOwner` including media assets and attachments against `storage_max_mb`, `D-331`). Both `bandwidthGb.used` and `storageMb.used` are rounded to 2 decimal places.
  Evidence:
  - decision: D-272
  - decision: D-331
  - code: src/lib/usage-metering.ts#getUsageSummary
  - code: src/lib/usage-metering-core.ts#periodKey
  - test: src/lib/usage-metering.test.ts › getUsageSummary › resolves every line on the owner's own tier
  - test: src/lib/usage-metering.test.ts › getUsageSummary › falls back to free limits once the owner's paid tier has expired
  - test: src/lib/usage-metering.test.ts › getUsageSummary › dung lượng hiển thị phải khớp cổng chặn upload — cộng cả tệp đính kèm
- **BR-055-3:** `POST /api/lessons/{id}/video-play` (`F-010 BR-010-5`, rate-limited to 60 req / 60s per `user.id`) is the sole `OwnerUsage` writer: it calls `recordVideoPlay` (`src/lib/usage-metering.ts`), which estimates full-clip delivery bytes at play start via `estimatePlayBytes(durationSec, height)` (capping `durationSec` at `21_600` seconds / 6 hours, using `bitrateBpsForHeight`: `<=720` → 1.5 Mbps, `<=1080` or unknown → 2.5 Mbps, `<=1440` → 5 Mbps, `>1440` → 10 Mbps), skips unmeasurable clips (`bytes <= 0`), atomically increments `OwnerUsage.bandwidthBytes`, and never throws or blocks playback when `>= 100%`. Owner and admin previews are metered too.
  Evidence:
  - endpoint: POST /api/lessons/{id}/video-play
  - code: src/app/api/lessons/[id]/video-play/route.ts#POST
  - code: src/lib/usage-metering.ts#recordVideoPlay
  - code: src/lib/usage-metering-core.ts#estimatePlayBytes
  - test: src/app/api/lessons/[id]/video-play/route.test.ts › POST /api/lessons/[id]/video-play › học viên đăng nhập: ghi nhận egress cho chủ khoá, rate limit theo userId
  - test: src/lib/usage-metering-core.test.ts › estimatePlayBytes › caps a corrupt duration at 6 hours so one play can't end the month
  - test: src/lib/usage-metering.test.ts › recordVideoPlay › returns a result past 100% instead of failing the play
- **BR-055-4:** Threshold warnings (`USAGE_WARN_LEVELS = [80, 100]`) are claimed at most once per `(ownerId, period, level)` using `nextWarnLevel` and an atomic `prisma.ownerUsage.updateMany({ where: { ownerId, period, bandwidthNotifiedPct: { lt: crossed } }, data: { bandwidthNotifiedPct: crossed } })` so concurrent plays do not duplicate alerts; `usagePct(used, limit)` treats `limit <= 0` as `100` when `used > 0` and `0` otherwise. When `crossedPct != null`, `POST /api/lessons/{id}/video-play` calls `createTransactionalNotification` with hard-coded Vietnamese strings (`"Bạn đã dùng 80% băng thông tháng này"` / `"Bạn đã dùng hết băng thông tháng này"`) and `ctaUrl: "/teach/usage"`.
  Evidence:
  - code: src/lib/usage-metering.ts#recordVideoPlay
  - code: src/lib/usage-metering-core.ts#nextWarnLevel
  - code: src/lib/usage-metering-core.ts#usagePct
  - code: src/app/api/lessons/[id]/video-play/route.ts#POST
  - test: src/lib/usage-metering.test.ts › recordVideoPlay › claims the 80% level once and reports it
  - test: src/lib/usage-metering.test.ts › recordVideoPlay › reports no crossing when another play already claimed the level
  - test: src/app/api/lessons/[id]/video-play/route.test.ts › POST /api/lessons/[id]/video-play › vượt ngưỡng 80% băng thông ⇒ gửi thông báo cho chủ khoá
- **BR-055-5:** `/teach/usage` (`TeachUsagePage`) calls `getCurrentUser()`, calls `notFound()` for unauthenticated visitors or `student` users, and renders `UsagePanel` with `seats`, `perClassLimit`, `periodLearners`, `bandwidthGb` (with inline `ModernHelpTooltip` estimate note), and `storageMb` (progress bar clamps to `100` with tones `<80%` `success`, `>=80%` `warning`, `>=100%` `error`).
  Evidence:
  - decision: D-272
  - code: src/app/teach/usage/page.tsx#TeachUsagePage
  - code: src/app/teach/usage/UsagePanel.tsx#UsagePanel
  - code: src/components/AppShell/teach-nav-items.ts#TEACH_NAV_GROUPS
  - test: src/app/teach/usage/UsagePanel.test.tsx › UsagePanel › shows seats / per-class / period learners — not the old 30-day hint

## Scenarios

### S-055-1 Teacher or admin reads own usage summary on GET /api/teach/usage

Role: teacher-owner, co-teacher, admin, teacher
Given an authenticated `teacher` or `admin`
When requesting `GET /api/teach/usage`
Then `requireAuth` passes and the route returns `200` with `getUsageSummary(user.id)` containing `seats`, `perClassLimit`, `periodLearners`, `bonusSeats`, `bonusExpiresAt`, `bandwidthGb`, `storageMb`, and UTC `period` (note: `/api/teach/usage` has no route test file; handler logic is verified via `getUsageSummary` tests)
Evidence:

- code: src/app/api/teach/usage/route.ts#GET
- code: src/lib/usage-metering.ts#getUsageSummary
- test: src/lib/usage-metering.test.ts › getUsageSummary › resolves every line on the owner's own tier

### S-055-2 Student or unauthenticated caller rejected on GET /api/teach/usage and /teach/usage (401/403 unpinned)

Role: anonymous, student
Given an unauthenticated visitor or a `student`
When requesting `GET /api/teach/usage` or visiting `/teach/usage`
Then `GET /api/teach/usage` returns `401` (anonymous) or `403` (`student`) (unpinned — no route test exists for `GET /api/teach/usage`), and `TeachUsagePage` invokes `notFound()`
Evidence:

- code: src/app/api/teach/usage/route.ts#GET
- code: src/app/teach/usage/page.tsx#TeachUsagePage

### S-055-3 Expired paid tier falls back to free limits in getUsageSummary

Role: teacher-owner, admin, teacher
Given a `teacher` or `admin` whose paid `tierExpiresAt` is past the 7-day grace window
When `getUsageSummary` resolves `effectiveTier`
Then `seats`, `perClassLimit`, `bandwidthGb.limit`, and `storageMb.limit` all resolve against `"free"`
Evidence:

- code: src/lib/usage-metering.ts#getUsageSummary
- test: src/lib/usage-metering.test.ts › getUsageSummary › falls back to free limits once the owner's paid tier has expired

### S-055-4 Alive bonus seats surface in getUsageSummary and UsagePanel

Role: teacher-owner, teacher
Given an owner with `bonusSeats > 0` and `bonusExpiresAt > now`
When `getUsageSummary` and `UsagePanel` render
Then `seats.limit` and `perClassLimit` include the bonus seats and `UsagePanel` displays the bonus-seats hint with expiry date (hiding it once expired)
Evidence:

- code: src/lib/usage-metering.ts#getUsageSummary
- code: src/app/teach/usage/UsagePanel.tsx#UsagePanel
- test: src/lib/usage-metering.test.ts › getUsageSummary › mang nguyên trạng thái ghế ra ngoài, kể cả ngoại lệ còn hạn
- test: src/app/teach/usage/UsagePanel.test.tsx › UsagePanel › shows bonus line when bonus is alive
- test: src/app/teach/usage/UsagePanel.test.tsx › UsagePanel › hides bonus line when bonus has expired (limit already excludes it)

### S-055-5 Storage usage includes both media assets and lesson attachments (D-331)

Role: teacher-owner, teacher
Given an owner with uploaded `MediaAsset`s and `LessonAttachment`s
When `getUsageSummary` computes `storageMb.used` via `usedBytesForOwner(ownerId)`
Then both media and attachment bytes are summed and rounded to 2 decimal places, matching the upload quota gate
Evidence:

- decision: D-331
- code: src/lib/usage-metering.ts#getUsageSummary
- test: src/lib/usage-metering.test.ts › getUsageSummary › dung lượng hiển thị phải khớp cổng chặn upload — cộng cả tệp đính kèm
- test: src/lib/usage-metering.test.ts › getUsageSummary › rounds the fractional lines to 2dp

### S-055-6 Video play increments OwnerUsage.bandwidthBytes and skips unmeasurable clips

Role: student, teacher-owner, co-teacher, admin, teacher
Given a `student`, `teacher-owner`, `co-teacher`, or `admin` starting playback of an uploaded video via `POST /api/lessons/{id}/video-play`
When `recordVideoPlay` runs with a positive `durationSec` and `height` (capped at 6 hours), or with `durationSec <= 0` / `null`
Then measurable plays upsert `OwnerUsage` (`BigInt` increment for the UTC `"YYYY-MM"` period), while unmeasurable clips record nothing and return `null`
Evidence:

- code: src/app/api/lessons/[id]/video-play/route.ts#POST
- code: src/lib/usage-metering.ts#recordVideoPlay
- code: src/lib/usage-metering-core.ts#estimatePlayBytes
- test: src/app/api/lessons/[id]/video-play/route.test.ts › POST /api/lessons/[id]/video-play › học viên đăng nhập: ghi nhận egress cho chủ khoá, rate limit theo userId
- test: src/lib/usage-metering.test.ts › recordVideoPlay › increments the owner's month and stays quiet well under the limit
- test: src/lib/usage-metering.test.ts › recordVideoPlay › records nothing for an unmeasurable clip
- test: src/lib/usage-metering-core.test.ts › estimatePlayBytes › caps a corrupt duration at 6 hours so one play can't end the month

### S-055-7 Bandwidth threshold warnings (80% and 100%) are claimed once per month and notify owner

Role: teacher-owner, teacher
Given an owner crossing `80%` or `100%` of `bandwidth_gb_per_month`
When concurrent or repeated `recordVideoPlay` calls run in the same UTC month
Then only the winning `updateMany` with `bandwidthNotifiedPct < crossed` returns `crossedPct` (`80` or `100`), triggering a Vietnamese `TRANSACTIONAL` notification to the owner (`ctaUrl: "/teach/usage"`); subsequent plays at that threshold return `crossedPct: null`
Evidence:

- code: src/lib/usage-metering.ts#recordVideoPlay
- code: src/lib/usage-metering-core.ts#nextWarnLevel
- code: src/app/api/lessons/[id]/video-play/route.ts#POST
- test: src/lib/usage-metering.test.ts › recordVideoPlay › claims the 80% level once and reports it
- test: src/lib/usage-metering.test.ts › recordVideoPlay › reports no crossing when another play already claimed the level
- test: src/app/api/lessons/[id]/video-play/route.test.ts › POST /api/lessons/[id]/video-play › vượt ngưỡng 80% băng thông ⇒ gửi thông báo cho chủ khoá

### S-055-8 Exceeding 100% bandwidth never blocks video playback

Role: teacher-owner, teacher
Given an owner whose monthly `bandwidthBytes` exceeds `100%` of `bandwidth_gb_per_month`
When a student starts a video play and `recordVideoPlay` runs
Then `recordVideoPlay` records the increment and returns `{ crossedPct, limitGb, usedGb }` without throwing
Evidence:

- code: src/lib/usage-metering.ts#recordVideoPlay
- test: src/lib/usage-metering.test.ts › recordVideoPlay › returns a result past 100% instead of failing the play

### S-055-9 Owner in grace keeps paid limits in getUsageSummary

Role: teacher-owner, teacher
Given an owner whose `tierExpiresAt` has passed but is within the 7-day Vietnam-time grace period
When `getUsageSummary` calls `effectiveTier`
Then `seats`, `perClassLimit`, `bandwidthGb.limit`, and `storageMb.limit` continue resolving against the paid tier
Evidence:

- decision: D-472
- code: src/lib/usage-metering.ts#getUsageSummary
- code: src/lib/subscription-core.ts#effectiveTier

### S-055-10 UTC month rollover vs Vietnam time in periodKey

Role: teacher-owner, teacher
Given a play or read occurring between `00:00` and `06:59` `Asia/Ho_Chi_Minh` on the 1st of a month (still the previous day in UTC)
When `periodKey(now)` computes `"YYYY-MM"` using `getUTCFullYear` / `getUTCMonth`
Then `OwnerUsage` buckets the event under the previous UTC calendar month (note: the Vietnam-time 1st-of-month boundary is not tested)
Evidence:

- code: src/lib/usage-metering-core.ts#periodKey
- test: src/lib/usage-metering-core.test.ts › periodKey › buckets by UTC calendar month, zero-padded

### S-055-11 Single play jumping from below 80% past 100% claims only 100

Role: teacher-owner, teacher
Given an owner with `bandwidthNotifiedPct = 0` whose single play pushes usage past `100%`
When `nextWarnLevel(pct, 0)` iterates `USAGE_WARN_LEVELS` (`[80, 100]`)
Then it returns only `100` (the highest crossed level), claiming `bandwidthNotifiedPct = 100` in one update
Evidence:

- code: src/lib/usage-metering-core.ts#nextWarnLevel
- test: src/lib/usage-metering-core.test.ts › nextWarnLevel › returns the highest level newly crossed

### S-055-12 Mid-month downgrade with already-claimed 80% watermark still notifies at 100%

Role: teacher-owner, teacher
Given an owner who already crossed `80%` (`bandwidthNotifiedPct = 80`) and is then downgraded mid-month
When subsequent plays exceed `100%` of the lower tier's limit
Then `nextWarnLevel(pct, 80)` stays silent for `80` and returns `100`
Evidence:

- code: src/lib/usage-metering-core.ts#nextWarnLevel
- test: src/lib/usage-metering-core.test.ts › nextWarnLevel › still announces 100 to someone already warned at 80

### S-055-13 Zero or negative limit yields 100% when used > 0 and 0% when used <= 0

Role: teacher-owner, teacher
Given a feature limit `<= 0`
When `usagePct(used, limit)` runs
Then it returns `100` when `used > 0` and `0` when `used <= 0` (never `Infinity` or `NaN`)
Evidence:

- code: src/lib/usage-metering-core.ts#usagePct
- test: src/lib/usage-metering-core.test.ts › usagePct › treats a non-positive limit as no allowance at all

### S-055-14 Over-seat usage (seats.used > seats.limit) renders error tone and clamped bar

Role: teacher-owner, teacher
Given an owner whose `seats.used` exceeds `seats.limit` (e.g., after tier downgrade)
When `UsagePanel` renders the seats row
Then it displays the real `used / limit` numbers, clamps the `LinearProgress` bar to `100`, and applies `"error"` tone
Evidence:

- code: src/app/teach/usage/UsagePanel.tsx#UsagePanel

### S-055-15 Admin visiting /teach/usage sees own User.tier limits (no admin bypass)

Role: admin
Given an `admin` whose `User.tier` is `"free"` visiting `/teach/usage`
When `getUsageSummary` resolves limits via `getLimitForTier(tier, ...)` (`isAdmin: false`)
Then `UsagePanel` displays `"free"` limits rather than `adminValue`
Evidence:

- code: src/lib/usage-metering.ts#getUsageSummary
- code: src/lib/entitlements.ts#getLimitForTier

### S-055-16 Co-teacher's /teach/usage shows own usage while course plays bill the owner

Role: co-teacher
Given an `ACCEPTED` `co-teacher` visiting `/teach/usage` vs triggering video plays/uploads on a course owned by another teacher
When `TeachUsagePage` calls `getUsageSummary(user.id)` vs `POST /api/lessons/{id}/video-play` resolves `course.ownerId`
Then `/teach/usage` shows the co-teacher's own account usage, whereas course consumption bills the `teacher-owner`'s `OwnerUsage`
Evidence:

- code: src/app/teach/usage/page.tsx#TeachUsagePage
- code: src/app/api/lessons/[id]/video-play/route.ts#POST

### S-055-17 Missing or deleted owner row in getUsageSummary falls back to free

Role: teacher-owner, teacher
Given `prisma.user.findUnique` returns `null` inside `getUsageSummary`
When `effectiveTier(owner?.tier, owner?.tierExpiresAt, now)` runs
Then it falls back to `"free"` limits without throwing
Evidence:

- code: src/lib/usage-metering.ts#getUsageSummary
- test: src/lib/usage-metering.test.ts › getUsageSummary › không nổ khi không đọc được hàng User của chủ khóa

### S-055-18 BigInt bandwidthBytes narrows safely to Number

Role: teacher-owner, teacher
Given an `OwnerUsage` row with `BigInt` `bandwidthBytes`
When `getMonthlyBandwidthBytes` converts `Number(row.bandwidthBytes)`
Then it returns the exact byte count for JSON serialization and GB division; `Number()` is exact up to `2^53`, while values above `2^31` are not tested (the test uses `BigInt(1234)`)
Evidence:

- code: src/lib/usage-metering.ts#getMonthlyBandwidthBytes
- test: src/lib/usage-metering.test.ts › getMonthlyBandwidthBytes › reads the current period's row and narrows the BigInt

### S-055-19 Rate limit 429 on POST /api/lessons/{id}/video-play (cross-ref F-010)

Role: student, teacher-owner, admin
Given a caller exceeding 60 requests in 60 seconds to `POST /api/lessons/{id}/video-play`
When `enforceRateLimit(user.id, { name: "video-play", limit: 60, windowSec: 60 })` triggers
Then `handleApiError` returns `429` without incrementing `OwnerUsage.bandwidthBytes` (see F-010)
Evidence:

- code: src/app/api/lessons/[id]/video-play/route.ts#POST
- code: src/lib/api-helpers.ts#handleApiError

## Endpoints

| Method & Path        | Purpose                                                      |
| -------------------- | ------------------------------------------------------------ |
| GET /api/teach/usage | Return the signed-in teacher's `UsageSummary` for this month |

## UI surfaces

- **teacher / admin:** Usage dashboard at `/teach/usage` (`TeachUsagePage` → `UsagePanel`), linked from `TeachShell` (`TEACH_NAV_GROUPS`), rendering `seats`, `perClassLimit`, `periodLearners`, `bandwidthGb` (with inline `ModernHelpTooltip`), and `storageMb`.
  Evidence:
  - code: src/app/teach/usage/page.tsx#TeachUsagePage
  - code: src/app/teach/usage/UsagePanel.tsx#UsagePanel
  - code: src/components/AppShell/teach-nav-items.ts#TEACH_NAV_GROUPS

## Data

- `OwnerUsage` (`activeNotifiedPct` is unused (legacy))
- `User` (`tier`, `tierExpiresAt`, `bonusSeats`, `bonusExpiresAt` — owned by Identity & auth, F-047)

## Open questions

None.
