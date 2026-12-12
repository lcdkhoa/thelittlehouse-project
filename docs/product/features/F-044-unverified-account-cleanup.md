# F-044 Unverified-Account Cleanup

Domain: Identity & auth
Status: as-is (verified 2026-12-12)

## Summary

A daily cron endpoint `GET /api/cron/unverified-accounts` purges stale, unverified, empty accounts to limit the window of email-squatting registrations and honour data minimisation. Protected by `isCronAuthorized(req)` (SHA-256 + `timingSafeEqual` against `Bearer ${CRON_SECRET}`, returning `401` when missing or when `CRON_SECRET` is unset) and wrapped in `withCronRun("unverified-accounts", ...)`, the handler deletes `User` rows where `emailVerified` is `false`, `createdAt` is older than `UNVERIFIED_TTL_HOURS` (72 hours), `role` is not `"admin"`, and all six activity relations (`courses`, `enrollments`, `orders`, `progress`, `submissions`, `quizAttempts`) are empty. Related rows (`Account`, `Session`, `LoginEvent`, notifications, notes, co-teacher invites) cascade-delete from `User`, while email-addressed `ClassInvite` rows remain. Demo accounts created by `POST /api/admin/demo-accounts` set `emailVerified: true` at creation, so they do not match the filter (though the `where` clause has no explicit `isDemo: false` predicate).

## Roles

| Role          | Access                                                                                                               |
| ------------- | -------------------------------------------------------------------------------------------------------------------- |
| student       | not applicable — cron endpoint; `isCronAuthorized` rejects user sessions with 401                                    |
| teacher-owner | not applicable — cron endpoint; `isCronAuthorized` rejects user sessions with 401                                    |
| co-teacher    | not applicable — cron endpoint; `isCronAuthorized` rejects user sessions with 401                                    |
| admin         | not applicable — cron endpoint requires `CRON_SECRET` bearer token; `role = "admin"` rows are excluded from deletion |
| anonymous     | see S-044-1, S-044-2 (`CRON_SECRET` bearer caller vs missing/invalid auth → 401)                                     |

## Rules

- **BR-044-1:** `GET /api/cron/unverified-accounts` requires `isCronAuthorized(req)` (`Authorization: Bearer <CRON_SECRET>` compared via SHA-256 + `timingSafeEqual`, denied when `CRON_SECRET` is unset), returning `401` without touching `User` or `CronRun` on failure.
  Evidence:
  - decision: D-464
  - endpoint: GET /api/cron/unverified-accounts
  - code: src/app/api/cron/unverified-accounts/route.ts#GET
  - code: src/lib/cron/cron-auth.ts#isCronAuthorized
  - test: src/app/api/cron/unverified-accounts/route.test.ts › GET /api/cron/unverified-accounts › 401 without cron authorization
- **BR-044-2:** Inside `withCronRun("unverified-accounts", ...)`, the handler calls `prisma.user.deleteMany` with `emailVerified: false`, `createdAt < now - UNVERIFIED_TTL_HOURS` (72 hours), `role: { not: "admin" }`, and `{ none: {} }` on `courses`, `enrollments`, `orders`, `progress`, `submissions`, and `quizAttempts`, returning `200 { deleted: count }`.
  Evidence:
  - decision: D-464
  - code: src/app/api/cron/unverified-accounts/route.ts#GET
  - code: src/configs/auth-ttl.ts#UNVERIFIED_TTL_HOURS
  - test: src/app/api/cron/unverified-accounts/route.test.ts › GET /api/cron/unverified-accounts › deletes only unverified non-admin users older than 72 hours
  - test: src/app/api/cron/unverified-accounts/route.test.ts › GET /api/cron/unverified-accounts › returns the deleted count

## Scenarios

### S-044-1 Unauthorized cron caller receives 401 without deleting users

Role: anonymous
Given a request to `GET /api/cron/unverified-accounts` with no `Authorization` header, an invalid bearer token, or an unset `CRON_SECRET`
When `isCronAuthorized(req)` runs
Then the handler returns `401` without calling `prisma.user.deleteMany` or recording a `CronRun`
Evidence:

- code: src/app/api/cron/unverified-accounts/route.ts#GET
- code: src/lib/cron/cron-auth.ts#isCronAuthorized
- test: src/app/api/cron/unverified-accounts/route.test.ts › GET /api/cron/unverified-accounts › 401 without cron authorization

### S-044-2 Authorized cron deletes unverified, empty, non-admin accounts older than 72 hours

Role: anonymous
Given a valid `Authorization: Bearer <CRON_SECRET>` request to `GET /api/cron/unverified-accounts`
When `withCronRun` executes the cleanup query
Then `prisma.user.deleteMany` deletes only `emailVerified: false`, `createdAt < now - 72h`, `role !== "admin"` users with no `courses`, `enrollments`, `orders`, `progress`, `submissions`, or `quizAttempts`, and returns `200 { deleted }` (demo accounts created with `emailVerified: true` in `POST /api/admin/demo-accounts` are unaffected; no explicit `isDemo: false` filter is present)
Evidence:

- decision: D-464
- code: src/app/api/cron/unverified-accounts/route.ts#GET
- code: src/app/api/admin/demo-accounts/route.ts#POST
- test: src/app/api/cron/unverified-accounts/route.test.ts › GET /api/cron/unverified-accounts › deletes only unverified non-admin users older than 72 hours
- test: src/app/api/cron/unverified-accounts/route.test.ts › GET /api/cron/unverified-accounts › returns the deleted count

## Endpoints

| Method & Path                     | Purpose                                                     |
| --------------------------------- | ----------------------------------------------------------- |
| GET /api/cron/unverified-accounts | Cron cleanup of stale (>72h), unverified, empty `User` rows |

## UI surfaces

None — API only.

## Data

- `User`

## Open questions

None.
