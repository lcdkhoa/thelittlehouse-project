# F-055 Owner Usage & Limits

Domain: Commercial
Status: as-is (verified 2026-12-12)

## Summary

`GET /api/teach/usage` and `/teach/usage` (`TeachUsagePage` → `UsagePanel`) expose a teacher's self-scoped resource consumption against their plan allowances (`D-272`): active class seats (`max_active_students` + alive `bonusSeats` from `getSeatStatus`, F-001), per-class cap (`max_students_per_course`), display-only `periodLearners`, monthly video delivery bandwidth (`bandwidth_gb_per_month` from `OwnerUsage.bandwidthBytes`), and storage (`storage_max_mb` from `usedBytesForOwner`, `D-331`). Every limit is resolved on the owner's own `effectiveTier` via `getLimitForTier` (with `isAdmin: false`, so an admin visiting `/teach/usage` sees their own plan's limits). Video play starts increment `OwnerUsage.bandwidthBytes` via `recordVideoPlay` using duration-and-resolution bitrate estimates (`estimatePlayBytes`) and atomically claim `80%` / `100%` warning watermarks (`bandwidthNotifiedPct`) without blocking student playback.

## Roles

| Role          | Access                                                                                                        |
| ------------- | ------------------------------------------------------------------------------------------------------------- |
| student       | see S-055-2 (403 on `GET /api/teach/usage`; `notFound()` on `/teach/usage`)                                   |
| teacher-owner | see S-055-1, S-055-3, S-055-4, S-055-5, S-055-6, S-055-7, S-055-8 (views own usage; plays consume own quota)  |
| co-teacher    | see S-055-1, S-055-6 (views own usage as a teacher; actions on another owner's course bill the owner's quota) |
| admin         | see S-055-1, S-055-3 (allowed on `/api/teach/usage` and `/teach/usage`; limits resolve on own `User.tier`)    |
| teacher       | see S-055-1, S-055-3, S-055-4, S-055-5, S-055-6, S-055-7, S-055-8 (views own usage)                           |
| anonymous     | see S-055-2 (401 on `GET /api/teach/usage`; `notFound()` on `/teach/usage`)                                   |

## Rules

- **BR-055-1:** `GET /api/teach/usage` runs `requireAuth(req)` (`401` if unauthenticated) → `user.role === "student"` (`403` `"Teachers only"`) → `getUsageSummary(user.id)`. There is no `userId` query parameter; the endpoint is strictly self-scoped.
  Evidence:
  - decision: D-272
  - endpoint: GET /api/teach/usage
  - code: src/app/api/teach/usage/route.ts#GET
- **BR-055-2:** `getUsageSummary(ownerId, now)` (`src/lib/usage-metering.ts`) computes `tier = effectiveTier(owner?.tier, owner?.tierExpiresAt, now)` and resolves every limit on that owner tier via `getLimitForTier` (`isAdmin: false`): `seats` (`max_active_students` + alive `bonusSeats` via `getSeatStatus`), `perClassLimit` (`max_students_per_course`), `bandwidthGb` (`OwnerUsage.bandwidthBytes` for UTC `"YYYY-MM"` `periodKey(now)` converted by binary `1024^3` against `bandwidth_gb_per_month`), and `storageMb` (`usedBytesForOwner` including media assets and attachments against `storage_max_mb`, `D-331`). Both `bandwidthGb.used` and `storageMb.used` are rounded to 2 decimal places.
  Evidence:
  - decision: D-272
  - decision: D-331
  - code: src/lib/usage-metering.ts#getUsageSummary
  - code: src/lib/usage-metering-core.ts#periodKey
  - test: src/lib/usage-metering.test.ts › getUsageSummary › resolves every line on the owner's own tier
  - test: src/lib/usage-metering.test.ts › getUsageSummary › falls back to free limits once the owner's paid tier has expired
  - test: src/lib/usage-metering.test.ts › getUsageSummary › dung lượng hiển thị phải khớp cổng chặn upload — cộng cả tệp đính kèm
- **BR-055-3:** `recordVideoPlay` (`src/lib/usage-metering.ts`) estimates full-clip delivery bytes at play start via `estimatePlayBytes(durationSec, height)` (capping `durationSec` at `21_600` seconds / 6 hours, using `bitrateBpsForHeight`: `<=720` → 1.5 Mbps, `<=1080` or unknown → 2.5 Mbps, `<=1440` → 5 Mbps, `>1440` → 10 Mbps), skips unmeasurable clips (`bytes <= 0`), atomically increments `OwnerUsage.bandwidthBytes`, and never throws or blocks playback when `>= 100%`.
  Evidence:
  - code: src/lib/usage-metering.ts#recordVideoPlay
  - code: src/lib/usage-metering-core.ts#estimatePlayBytes
  - code: src/lib/usage-metering-core.ts#bitrateBpsForHeight
  - test: src/lib/usage-metering-core.test.ts › estimatePlayBytes › caps a corrupt duration at 6 hours so one play can't end the month
  - test: src/lib/usage-metering.test.ts › recordVideoPlay › returns a result past 100% instead of failing the play
- **BR-055-4:** Threshold warnings (`USAGE_WARN_LEVELS = [80, 100]`) are claimed at most once per `(ownerId, period, level)` using `nextWarnLevel` and an atomic `prisma.ownerUsage.updateMany({ where: { ownerId, period, bandwidthNotifiedPct: { lt: crossed } }, data: { bandwidthNotifiedPct: crossed } })` so concurrent plays do not duplicate alerts; `usagePct(used, limit)` treats `limit <= 0` as `100` when `used > 0` and `0` otherwise.
  Evidence:
  - code: src/lib/usage-metering.ts#recordVideoPlay
  - code: src/lib/usage-metering-core.ts#nextWarnLevel
  - code: src/lib/usage-metering-core.ts#usagePct
  - test: src/lib/usage-metering.test.ts › recordVideoPlay › claims the 80% level once and reports it
  - test: src/lib/usage-metering.test.ts › recordVideoPlay › reports no crossing when another play already claimed the level
- **BR-055-5:** `/teach/usage` (`TeachUsagePage`) calls `getCurrentUser()`, calls `notFound()` for unauthenticated visitors or `student` users, and renders `UsagePanel` with `seats`, `perClassLimit`, `periodLearners`, `bandwidthGb` (with inline `ModernHelpTooltip` estimate note), and `storageMb` (progress bar tones: `<80%` `success`, `>=80%` `warning`, `>=100%` `error`).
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
Then `requireAuth` passes and the route returns `200` with `getUsageSummary(user.id)` containing `seats`, `perClassLimit`, `periodLearners`, `bonusSeats`, `bonusExpiresAt`, `bandwidthGb`, `storageMb`, and UTC `period`
Evidence:

- code: src/app/api/teach/usage/route.ts#GET
- code: src/lib/usage-metering.ts#getUsageSummary
- test: src/lib/usage-metering.test.ts › getUsageSummary › resolves every line on the owner's own tier

### S-055-2 Student or unauthenticated caller rejected on GET /api/teach/usage and /teach/usage

Role: anonymous, student
Given an unauthenticated visitor or a `student`
When requesting `GET /api/teach/usage` or visiting `/teach/usage`
Then `GET /api/teach/usage` returns `401` (anonymous) or `403` (`student`), and `TeachUsagePage` invokes `notFound()`
Evidence:

- code: src/app/api/teach/usage/route.ts#GET
- code: src/app/teach/usage/page.tsx#TeachUsagePage

### S-055-3 Expired paid tier falls back to free limits in getUsageSummary

Role: teacher-owner, admin, teacher
Given a teacher whose paid `tierExpiresAt` is past the 7-day grace window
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

Role: teacher-owner, co-teacher, teacher
Given a student starting playback of an owner's video
When `recordVideoPlay` runs with a positive `durationSec` and `height` (capped at 6 hours), or with `durationSec <= 0` / `null`
Then measurable plays upsert `OwnerUsage` (`BigInt` increment for the UTC `"YYYY-MM"` period), while unmeasurable clips record nothing and return `null`
Evidence:

- code: src/lib/usage-metering.ts#recordVideoPlay
- code: src/lib/usage-metering-core.ts#estimatePlayBytes
- test: src/lib/usage-metering.test.ts › recordVideoPlay › increments the owner's month and stays quiet well under the limit
- test: src/lib/usage-metering.test.ts › recordVideoPlay › records nothing for an unmeasurable clip
- test: src/lib/usage-metering-core.test.ts › estimatePlayBytes › caps a corrupt duration at 6 hours so one play can't end the month

### S-055-7 Bandwidth threshold warnings (80% and 100%) are claimed once per month

Role: teacher-owner, teacher
Given an owner crossing `80%` or `100%` of `bandwidth_gb_per_month`
When concurrent or repeated `recordVideoPlay` calls run in the same UTC month
Then only the winning `updateMany` with `bandwidthNotifiedPct < crossed` returns `crossedPct` (`80` or `100`); subsequent plays in that threshold return `crossedPct: null`
Evidence:

- code: src/lib/usage-metering.ts#recordVideoPlay
- code: src/lib/usage-metering-core.ts#nextWarnLevel
- test: src/lib/usage-metering.test.ts › recordVideoPlay › claims the 80% level once and reports it
- test: src/lib/usage-metering.test.ts › recordVideoPlay › reports no crossing when another play already claimed the level

### S-055-8 Exceeding 100% bandwidth never blocks video playback

Role: teacher-owner, teacher
Given an owner whose monthly `bandwidthBytes` exceeds `100%` of `bandwidth_gb_per_month`
When a student starts a video play and `recordVideoPlay` runs
Then `recordVideoPlay` records the increment and returns `{ crossedPct, limitGb, usedGb }` without throwing
Evidence:

- code: src/lib/usage-metering.ts#recordVideoPlay
- test: src/lib/usage-metering.test.ts › recordVideoPlay › returns a result past 100% instead of failing the play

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

- `OwnerUsage`
- `User` (`tier`, `tierExpiresAt`, `bonusSeats`, `bonusExpiresAt` — owned by Identity & auth, F-047)

## Open questions

None.
