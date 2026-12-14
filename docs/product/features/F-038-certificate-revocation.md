# F-038 Certificate Revocation

Domain: Certificates
Status: as-is (verified 2026-12-12)

## Summary

Certificate revocation is a two-step, admin-decided workflow. Entitled course owners (`Course.ownerId`) and `admin`s list issued certificates for a course via `GET /api/courses/{id}/certificate/issued` (`requestPending` reflects any `"pending"` `CertRevocationRequest`) and submit revocation requests via `POST /api/courses/{id}/certificate/revoke-request` (rate-limited per signed-in user to 10/hour, creating a `"pending"` `CertRevocationRequest` and notifying all `admin` users in-app and via `certRevokeRequestEmail`, which HTML-escapes `code`, `studentName`, and `reason` in the HTML body while the plain-text part stays raw; no duplicate-pending check and post-insert email failure causing retry duplicates remain — see `OQ-038-2`; `D-496`, #93, #95). `admin`s resolve revocations via `PATCH /api/admin/certificates/{code}/revoke` (`action: "approve" | "reject"`), which does not require a prior `CertRevocationRequest`: `"approve"` marks `Certificate.revoked = true` (`revokedAt`, `revokedById`, even if already revoked), closes all `"pending"` requests for that certificate as `"approved"`, writes an `AdminAuditLog` (`cert.revoke`), and notifies the certificate holder; `"reject"` closes pending requests as `"rejected"` and writes `AdminAuditLog` (`cert.revoke.reject`) without touching the certificate. No un-revoke path exists. Revoking a certificate blocks learner downloads (`410` on `GET /api/account/certs/{courseId}`, `code: null` in `GET /api/account/courses`) and marks `/verify/{code}` as revoked, while `checkAndIssueCert` remains idempotent and never re-issues a revoked certificate.

## Roles

| Role          | Access                                                                                                   |
| ------------- | -------------------------------------------------------------------------------------------------------- |
| student       | see S-038-7 (403 on `/issued` and `/revoke-request`, 403 on admin `/revoke`)                             |
| teacher-owner | see S-038-1, S-038-2, S-038-3, S-038-7, S-038-8, S-038-9, S-038-12 (403 on admin `/revoke`)              |
| co-teacher    | see S-038-7 (403 from `requireCertOwner` and `requireAdmin`; UI hidden)                                  |
| admin         | see S-038-1, S-038-2, S-038-3, S-038-4, S-038-5, S-038-6, S-038-8, S-038-9, S-038-10, S-038-12, S-038-13 |
| teacher       | see S-038-7 (403 on `/issued`, `/revoke-request`, and admin `/revoke`)                                   |
| anonymous     | see S-038-11 (401 on APIs; `src/proxy.ts` redirects `/admin/certificates` to `/login`)                   |

## Rules

- **BR-038-1:** `GET /api/courses/{id}/certificate/issued` calls `requireCertOwner(req, courseId)` (401/403; owner or admin + actor `COURSE_CERTIFICATE`) and returns all `Certificate` rows for `courseId` ordered by `issuedAt` descending, setting `requestPending: true` when at least one `"pending"` `CertRevocationRequest` exists.
  Evidence:
  - decision: D-124
  - code: src/app/api/courses/[id]/certificate/issued/route.ts#GET
  - test: src/app/api/courses/[id]/certificate/issued/route.test.ts › GET /api/courses/[id]/certificate/issued › maps each cert with a requestPending flag
  - test: src/app/api/courses/[id]/certificate/issued/route.test.ts › GET /api/courses/[id]/certificate/issued › maps a deny (403) from requireCertOwner
- **BR-038-2:** `POST /api/courses/{id}/certificate/revoke-request` calls `requireCertOwner(req, courseId)` (401/403), then `enforceRateLimit(user.id, { name: "cert-revoke-request", limit: 10, windowSec: 3600 })` before the zod parse (429 when exceeded — `D-496`, #95), validates `certRevokeRequestSchema` (`certificateId` non-empty, `reason` trimmed 3..1000 chars → 400), verifies the certificate exists and belongs to `courseId` (404 `"Certificate not found"` otherwise), rejects already-revoked certificates with 409 `"Certificate already revoked"`, creates a `"pending"` `CertRevocationRequest` (without checking for an existing pending request — see `OQ-038-2`), and notifies all `role = "admin"` users via `createTransactionalNotification` (`ctaUrl: "/admin/certificates"`) and `sendEmail` (using default `getBrand().email.name` in the subject; the admin email is built by `certRevokeRequestEmail`, which HTML-escapes `cert.code`, `cert.studentName`, and `reason` in the HTML body while the plain-text part stays raw — `D-496`, #93; `sendEmail` rethrows on failure after the row is committed — see `OQ-038-2`).
  Evidence:
  - decision: D-124
  - decision: D-496
  - code: src/app/api/courses/[id]/certificate/revoke-request/route.ts#POST
  - code: src/lib/validation.ts#certRevokeRequestSchema
  - code: src/lib/email/index.ts#sendEmail
  - code: src/lib/email/templates.ts#certRevokeRequestEmail
  - test: src/app/api/courses/[id]/certificate/revoke-request/route.test.ts › POST /api/courses/[id]/certificate/revoke-request › records a request and notifies admins
  - test: src/app/api/courses/[id]/certificate/revoke-request/route.test.ts › POST /api/courses/[id]/certificate/revoke-request › returns 404 when the cert is not in this course
  - test: src/app/api/courses/[id]/certificate/revoke-request/route.test.ts › POST /api/courses/[id]/certificate/revoke-request › returns 409 when the cert is already revoked
  - test: src/app/api/courses/[id]/certificate/revoke-request/route.test.ts › POST /api/courses/[id]/certificate/revoke-request › returns 400 on a too-short reason (zod)
  - test: src/app/api/courses/[id]/certificate/revoke-request/route.test.ts › POST /api/courses/[id]/certificate/revoke-request › returns 429 and does nothing when the rate limiter rejects
  - test: src/app/api/courses/[id]/certificate/revoke-request/route.test.ts › POST /api/courses/[id]/certificate/revoke-request › rate limits per signed-in user before touching the database
  - test: src/app/api/courses/[id]/certificate/revoke-request/route.test.ts › POST /api/courses/[id]/certificate/revoke-request › escapes user-controlled values in the admin email
  - test: src/lib/email/templates.test.ts › certRevokeRequestEmail › escapes user-controlled values in the HTML body
- **BR-038-3:** `PATCH /api/admin/certificates/{code}/revoke` calls `requireAdmin(req)` (401/403), validates `certRevokeResolveSchema` (`action: "approve" | "reject"` → 400), looks up `Certificate` by `code` (404 `"Certificate not found"` if missing), and does not require an existing `CertRevocationRequest`. When `action === "approve"` (without checking `cert.revoked`, so approving an already-revoked certificate overwrites `revokedAt`/`revokedById`, writes another audit row, and re-notifies the holder), a `$transaction` sets `Certificate.revoked = true`, `revokedAt`, and `revokedById = admin.id`, updates all `"pending"` `CertRevocationRequest` rows for that certificate to `"approved"`, and creates an `AdminAuditLog` (`resource: "certificate"`, `action: "cert.revoke"`), then sends a transactional notification to `cert.userId`. When `action === "reject"`, a `$transaction` updates `"pending"` requests to `"rejected"` and creates an `AdminAuditLog` (`action: "cert.revoke.reject"`) without modifying `Certificate` or notifying the student. No un-revoke path exists.
  Evidence:
  - decision: D-124
  - code: src/app/api/admin/certificates/[code]/revoke/route.ts#PATCH
  - code: src/lib/validation.ts#certRevokeResolveSchema
  - test: src/app/api/admin/certificates/[code]/revoke/route.test.ts › PATCH /api/admin/certificates/[code]/revoke › approves a revocation and notifies the holder
  - test: src/app/api/admin/certificates/[code]/revoke/route.test.ts › PATCH /api/admin/certificates/[code]/revoke › rejects a revocation without touching the certificate
  - test: src/app/api/admin/certificates/[code]/revoke/route.test.ts › PATCH /api/admin/certificates/[code]/revoke › returns 404 when the certificate is missing
  - test: src/app/api/admin/certificates/[code]/revoke/route.test.ts › PATCH /api/admin/certificates/[code]/revoke › returns 400 on an invalid action (zod)
- **BR-038-4:** After revocation, `GET /api/account/certs/{courseId}` returns 410 (F-036), `GET /api/account/courses` reports `code: null` and `revoked: true` (F-007), `/verify/{code}` displays the `revoked` badge (F-037), `DELETE /api/courses/{id}/enroll` no longer blocks self-unenroll via the certificate check (F-007, though `isCourseComplete` may still return 409), and `checkAndIssueCert` does not re-issue because the `(userId, courseId)` `Certificate` row still exists (F-036).
  Evidence:
  - code: src/app/api/account/certs/[courseId]/route.ts#GET
  - code: src/app/api/account/courses/route.ts#GET
  - code: src/app/verify/[code]/page.tsx#VerifyPage
  - code: src/lib/cert-service.ts#checkAndIssueCert
  - test: src/app/api/account/courses/route.test.ts › GET /api/account/courses › reports a revoked certificate as not-earned (no code)

## Scenarios

### S-038-1 Owner or admin lists issued certificates for a course

Role: teacher-owner, admin
Given an entitled `teacher-owner` or `admin` for a course
When they call `GET /api/courses/{id}/certificate/issued`
Then the server returns 200 with issued certificates ordered by `issuedAt` descending, each carrying `requestPending`
Evidence:

- code: src/app/api/courses/[id]/certificate/issued/route.ts#GET
- test: src/app/api/courses/[id]/certificate/issued/route.test.ts › GET /api/courses/[id]/certificate/issued › maps each cert with a requestPending flag

### S-038-2 Owner or admin submits a revocation request for a valid certificate

Role: teacher-owner, admin
Given an entitled `teacher-owner` or `admin`, a non-revoked `Certificate` belonging to `courseId`, and a caller under the `cert-revoke-request` rate limit (10/hour)
When they call `POST /api/courses/{id}/certificate/revoke-request` with a 3..1000 char `reason`
Then a `"pending"` `CertRevocationRequest` is created, all `admin` users receive an in-app notification and an email built by `certRevokeRequestEmail` with HTML-escaped `code`/`studentName`/`reason` (plain-text part raw), and the server returns 200 `{ id }`; exceeding the rate limit returns 429 before validation or DB access (`D-496`, #93, #95)
Evidence:

- code: src/app/api/courses/[id]/certificate/revoke-request/route.ts#POST
- code: src/lib/email/templates.ts#certRevokeRequestEmail
- test: src/app/api/courses/[id]/certificate/revoke-request/route.test.ts › POST /api/courses/[id]/certificate/revoke-request › records a request and notifies admins
- test: src/app/api/courses/[id]/certificate/revoke-request/route.test.ts › POST /api/courses/[id]/certificate/revoke-request › returns 429 and does nothing when the rate limiter rejects
- test: src/app/api/courses/[id]/certificate/revoke-request/route.test.ts › POST /api/courses/[id]/certificate/revoke-request › rate limits per signed-in user before touching the database
- test: src/app/api/courses/[id]/certificate/revoke-request/route.test.ts › POST /api/courses/[id]/certificate/revoke-request › escapes user-controlled values in the admin email
- test: src/lib/email/templates.test.ts › certRevokeRequestEmail › escapes user-controlled values in the HTML body

### S-038-3 Invalid revoke-request reason, foreign cert, or already-revoked cert is rejected

Role: teacher-owner, admin
Given an entitled `teacher-owner` or `admin` calling `POST /api/courses/{id}/certificate/revoke-request`
When `reason` is shorter than 3 or longer than 1000 chars, the `certificateId` is missing or belongs to another course, or `cert.revoked` is already `true`
Then the server returns 400 (validation), 404 (not found / wrong course), or 409 (already revoked) without creating a request; a caller over the `cert-revoke-request` rate limit gets 429 before validation or DB access (`D-496`, #95)
Evidence:

- code: src/app/api/courses/[id]/certificate/revoke-request/route.ts#POST
- test: src/app/api/courses/[id]/certificate/revoke-request/route.test.ts › POST /api/courses/[id]/certificate/revoke-request › returns 400 on a too-short reason (zod)
- test: src/app/api/courses/[id]/certificate/revoke-request/route.test.ts › POST /api/courses/[id]/certificate/revoke-request › returns 404 when the cert is not in this course
- test: src/app/api/courses/[id]/certificate/revoke-request/route.test.ts › POST /api/courses/[id]/certificate/revoke-request › returns 409 when the cert is already revoked
- test: src/app/api/courses/[id]/certificate/revoke-request/route.test.ts › POST /api/courses/[id]/certificate/revoke-request › returns 429 and does nothing when the rate limiter rejects
- test: src/app/api/courses/[id]/certificate/revoke-request/route.test.ts › POST /api/courses/[id]/certificate/revoke-request › rate limits per signed-in user before touching the database

### S-038-4 Admin approves revocation of a certificate

Role: admin
Given an `admin` and an existing `Certificate` matching `code` (with or without a pending `CertRevocationRequest`)
When they call `PATCH /api/admin/certificates/{code}/revoke` with `{ action: "approve" }`
Then `Certificate` is marked `revoked = true` with `revokedAt`/`revokedById`, any `"pending"` requests are marked `"approved"`, `AdminAuditLog` (`cert.revoke`) is created, the holder is notified, and 200 `{ code, action: "approve" }` is returned
Evidence:

- code: src/app/api/admin/certificates/[code]/revoke/route.ts#PATCH
- test: src/app/api/admin/certificates/[code]/revoke/route.test.ts › PATCH /api/admin/certificates/[code]/revoke › approves a revocation and notifies the holder

### S-038-5 Admin rejects revocation requests without revoking the certificate

Role: admin
Given an `admin` and an existing `Certificate` matching `code`
When they call `PATCH /api/admin/certificates/{code}/revoke` with `{ action: "reject" }`
Then any `"pending"` `CertRevocationRequest` rows are marked `"rejected"`, `AdminAuditLog` (`cert.revoke.reject`) is created, `Certificate` is untouched, no student notification is sent, and 200 `{ code, action: "reject" }` is returned
Evidence:

- code: src/app/api/admin/certificates/[code]/revoke/route.ts#PATCH
- test: src/app/api/admin/certificates/[code]/revoke/route.test.ts › PATCH /api/admin/certificates/[code]/revoke › rejects a revocation without touching the certificate

### S-038-6 Admin revoke returns 400 on invalid action and 404 on unknown code

Role: admin
Given an `admin` calling `PATCH /api/admin/certificates/{code}/revoke`
When `action` is not `"approve"`/`"reject"` or `code` does not match any `Certificate`
Then the server returns 400 (zod) or 404 `"Certificate not found"`
Evidence:

- code: src/app/api/admin/certificates/[code]/revoke/route.ts#PATCH
- test: src/app/api/admin/certificates/[code]/revoke/route.test.ts › PATCH /api/admin/certificates/[code]/revoke › returns 400 on an invalid action (zod)
- test: src/app/api/admin/certificates/[code]/revoke/route.test.ts › PATCH /api/admin/certificates/[code]/revoke › returns 404 when the certificate is missing

### S-038-7 Non-authorized roles are rejected with 403

Role: student, co-teacher, teacher, teacher-owner
Given a `student`, `ACCEPTED` `co-teacher`, or non-team `teacher` calling `/issued` or `/revoke-request`, or any non-admin (including `teacher-owner`) calling `PATCH /api/admin/certificates/{code}/revoke`
When the request is processed
Then `requireCertOwner` or `requireAdmin` rejects it with 403
Evidence:

- code: src/lib/cert-config.ts#requireCertOwner
- code: src/lib/auth.ts#requireAdmin
- test: src/app/api/courses/[id]/certificate/issued/route.test.ts › GET /api/courses/[id]/certificate/issued › maps a deny (403) from requireCertOwner
- test: src/app/api/courses/[id]/certificate/revoke-request/route.test.ts › POST /api/courses/[id]/certificate/revoke-request › maps a deny (403) from requireCertOwner
- test: src/app/api/admin/certificates/[code]/revoke/route.test.ts › PATCH /api/admin/certificates/[code]/revoke › maps a 403 from requireAdmin

### S-038-8 Teacher views issued list and status chips in CertificateSettings

Role: teacher-owner, admin
Given `CertificateSettings` mounted in `CourseEditor` when `allowed` is `true`
When `GET /api/courses/{id}/certificate/issued` resolves
Then each issued certificate renders with a `/verify/{code}` link, locale-formatted `issuedAt`, and either a `Revoked` chip, a `Pending review` chip, or a `Request revocation` button
Evidence:

- code: src/app/teach/components/CertificateSettings.tsx#CertificateSettings
- test: src/app/teach/components/CertificateSettings.test.tsx › CertificateSettings loaded state › renders the issued certificates list
- test: src/app/teach/components/CertificateSettings.branches2.test.tsx › CertificateSettings — issued list status chips › shows a Revoked chip and no revoke button for a revoked certificate
- test: src/app/teach/components/CertificateSettings.branches2.test.tsx › CertificateSettings — issued list status chips › shows a Pending review chip for a certificate with a pending revoke request

### S-038-9 Teacher submits a revocation request from the CertificateSettings dialog

Role: teacher-owner, admin
Given `CertificateSettings` with an active, non-pending issued certificate
When the user clicks `Request revocation` and submits a reason
Then a reason shorter than 3 or longer than 1000 chars paints the `reason` field inline without disabling submit, while a valid reason posts to `/revoke-request`, shows a success toast, closes the dialog, and reloads the issued list
Evidence:

- code: src/app/teach/components/CertificateSettings.tsx#CertificateSettings
- test: src/app/teach/components/CertificateSettings.test.tsx › CertificateSettings loaded state › opens the revoke-request dialog and submits a reason
- test: src/app/teach/components/CertificateSettings.test.tsx › CertificateSettings loaded state › keeps the revoke submit pressable and explains a too-short reason

### S-038-10 Admin resolves pending revocation requests on /admin/certificates

Role: admin
Given `AdminCertificatesPage` (`/admin/certificates`, guarded by `requireAdminPage`) loading `"pending"` `CertRevocationRequest` rows ordered by `createdAt` ascending into `RevocationQueue`
When the admin clicks Approve or Reject on a row
Then only the clicked button shows a spinner while both row buttons disable, `PATCH /api/admin/certificates/{code}/revoke` is called, and success shows a toast and refreshes the page (while 4xx errors show a form banner and 500 shows a snackbar)
Evidence:

- code: src/app/admin/certificates/page.tsx#AdminCertificatesPage
- code: src/app/admin/certificates/RevocationQueue.tsx#RevocationQueue
- test: src/app/admin/certificates/page.test.tsx › AdminCertificatesPage › renders inside ModernAppPage (single main[data-app-page=list], h1)
- test: src/app/admin/certificates/RevocationQueue.test.tsx › RevocationQueue › approves a request via PATCH and refreshes
- test: src/app/admin/certificates/RevocationQueue.test.tsx › RevocationQueue › disables and shows a spinner on the clicked row's button while approving
- test: src/app/admin/certificates/RevocationQueue.test.tsx › RevocationQueue › shows a form banner when the API rejects the action

### S-038-11 Unauthenticated caller is rejected or redirected

Role: anonymous
Given an unauthenticated caller
When they call `/issued`, `/revoke-request`, `PATCH /api/admin/certificates/{code}/revoke`, or navigate to `/admin/certificates`
Then the API routes return 401 and `src/proxy.ts` redirects `/admin/certificates` to `/login?next=/admin/certificates` before `requireAdminPage` runs (`NEXT_NOT_FOUND` is for signed-in non-admins)
Evidence:

- code: src/lib/cert-config.ts#requireCertOwner
- code: src/lib/auth.ts#requireAdmin
- code: src/proxy.ts#proxy
- test: src/app/admin/certificates/page.test.tsx › AdminCertificatesPage › rejects with NEXT_NOT_FOUND and skips prisma when requireAdminPage rejects

### S-038-12 Email failure on revoke-request returns 500 after persisting the request

Role: teacher-owner, admin
Given `POST /api/courses/{id}/certificate/revoke-request` persisting `CertRevocationRequest` before calling `sendEmail`
When `sendEmail` throws (`src/lib/email/index.ts` rethrows)
Then the handler returns 500 with the `"pending"` request already saved, the `CertificateSettings` dialog stays open, and retrying creates a duplicate `"pending"` request (no unit test pins `sendEmail` failure on this route)
Evidence:

- code: src/app/api/courses/[id]/certificate/revoke-request/route.ts#POST
- code: src/lib/email/index.ts#sendEmail

### S-038-13 Admin approving an already-revoked certificate overwrites metadata and re-notifies

Role: admin
Given an `admin` calling `PATCH /api/admin/certificates/{code}/revoke` with `{ action: "approve" }` on a certificate where `revoked` is already `true`
When the handler runs without checking `cert.revoked`
Then it updates `revokedAt`/`revokedById`, writes a second `cert.revoke` `AdminAuditLog` row, and sends another revocation notification to the holder (no unit test pins re-approving a revoked certificate)
Evidence:

- code: src/app/api/admin/certificates/[code]/revoke/route.ts#PATCH

## Endpoints

| Method & Path                                     | Purpose                                               |
| ------------------------------------------------- | ----------------------------------------------------- |
| GET /api/courses/{id}/certificate/issued          | List issued certificates and pending revoke flags     |
| POST /api/courses/{id}/certificate/revoke-request | Submit a teacher revocation request and notify admins |
| PATCH /api/admin/certificates/{code}/revoke       | Admin approves (revokes) or rejects a revocation      |

## UI surfaces

- **teacher-owner, admin:** `CertificateSettings` (`src/app/teach/components/CertificateSettings.tsx`, mounted in `CourseEditor` when `isOwner` and `allowed`) displays the issued certificates table and revocation-request dialog; `admin` also views `/admin/certificates` (`AdminCertificatesPage` + `RevocationQueue`).
  Evidence:
  - code: src/app/teach/components/CertificateSettings.tsx#CertificateSettings
  - code: src/app/admin/certificates/page.tsx#AdminCertificatesPage
  - code: src/app/admin/certificates/RevocationQueue.tsx#RevocationQueue
- **student, co-teacher, teacher, anonymous:** None (`CourseActionMenu` hides the certificate tile when `!isOwner`, `src/proxy.ts` redirects signed-out visitors on `/admin/certificates` to `/login`, and `AdminCertificatesPage` rejects signed-in non-admins via `requireAdminPage`).

## Data

- `Certificate`
- `CertRevocationRequest`
- `AdminAuditLog`

## Open questions

- **OQ-038-2:** `POST /api/courses/{id}/certificate/revoke-request` has no check for an existing `"pending"` `CertRevocationRequest` (no `withAdvisoryLock` or DB `@@unique` + `P2002` per `.agents/skills/database/SKILL.md` write rule 2), and `sendEmail` runs after `certRevocationRequest.create` and rethrows on failure — so parallel calls or retries after a 500 email failure create duplicate `"pending"` requests in `AdminCertificatesPage`. Tracked in #94.
  Evidence:
  - code: src/app/api/courses/[id]/certificate/revoke-request/route.ts#POST
  - code: src/lib/email/index.ts#sendEmail
