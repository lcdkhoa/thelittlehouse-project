# F-036 Certificate Issuance & Learner Access

Domain: Certificates
Status: as-is (verified 2026-12-12)

## Summary

Certificates are issued automatically and idempotently by `checkAndIssueCert(userId, courseId)` (`src/lib/cert-service.ts`) after lesson completion writes in `POST /api/lessons/{id}/progress` (F-008), `POST /api/lessons/{id}/quiz/submit` (F-014), and `POST /api/lessons/{id}/submissions` (F-018). Issuance requires: no existing `Certificate` row for `(userId, courseId)` (so revoked certificates are never re-issued), an enabled `CourseCertConfig`, an Ultra-entitled course owner (`hasFeatureForTier(ownerTier, FEATURES.COURSE_CERTIFICATE)`), at least one `MANAGED` `ClassMembership` for the learner (`isEligibleForCertificate`, even if `leftAt` is set — `OPEN`-only self-study learners never receive a certificate), and 100% completion of required (`optional: false`) lessons (`isCourseComplete`, returning `false` when `requiredTotal === 0`). The issued `Certificate` freezes `studentName`, `courseTitle`, `issuerName`, `language`, and a unique `LH-XXXX-XXXX` Crockford base32 code (`generateCertCode`), renders an immutable PDF to R2 (`certs/issued/{certId}.pdf`), and notifies the learner. Learners view earned certificates on `/my-learning/certificates` (`CertificatesSection`, backed by `GET /api/account/courses` in F-007) and download them via `GET /api/account/certs/{courseId}` (404 if not issued or missing in R2, 410 if revoked).

## Roles

| Role          | Access                                                                               |
| ------------- | ------------------------------------------------------------------------------------ |
| student       | see S-036-1, S-036-2, S-036-3, S-036-4, S-036-5, S-036-6, S-036-7, S-036-8, S-036-10 |
| teacher-owner | see S-036-7, S-036-8 (cannot enroll/earn certificates; owns course tier & brand)     |
| co-teacher    | see S-036-7, S-036-8 (cannot enroll/earn certificates)                               |
| admin         | see S-036-1, S-036-7, S-036-8 (if enrolled in a `MANAGED` class, can earn/download)  |
| teacher       | see S-036-7, S-036-8 (cannot enroll/earn certificates)                               |
| anonymous     | see S-036-9 (401 on `GET /api/account/certs/{courseId}`)                             |

## Rules

- **BR-036-1:** `checkAndIssueCert(userId, courseId)` is invoked after completion writes in `POST /api/lessons/{id}/progress` (when `status === "COMPLETED"`, see F-008), `POST /api/lessons/{id}/quiz/submit` (when `persistedStatus === "COMPLETED"`, see F-014), and `POST /api/lessons/{id}/submissions` (see F-018); it catches and logs all errors (`console.error`) without throwing into the caller's response.
  Evidence:
  - decision: D-71
  - decision: D-124
  - code: src/lib/cert-service.ts#checkAndIssueCert
  - code: src/app/api/lessons/[id]/progress/route.ts#POST
  - code: src/app/api/lessons/[id]/quiz/submit/route.ts#POST
  - code: src/app/api/lessons/[id]/submissions/route.ts#POST
  - test: src/lib/cert-service.test.ts › checkAndIssueCert — error swallow › never throws; logs and returns when a step fails
- **BR-036-2:** `checkAndIssueCert` exits early (no PDF rendered, no row created) unless all five gates pass: (1) no existing `Certificate` row for `(userId, courseId)` (idempotent, including when `revoked = true`), (2) `CourseCertConfig` exists with `enabled = true`, (3) the course owner's `effectiveTier(tier, tierExpiresAt)` has `FEATURES.COURSE_CERTIFICATE` via `hasFeatureForTier` (dropping below Ultra before completion blocks issuance; already-issued certs are unaffected), (4) `isEligibleForCertificate(userId, courseId)` (`hasManagedMembership`) is `true` (`OPEN`-only learners never qualify, while former `MANAGED` members with `leftAt` set remain eligible), and (5) `isCourseComplete(userId, courseId)` is `true` (`requiredTotal > 0` and `COMPLETED` `LessonProgress` count ≥ `requiredTotal` for `optional: false` lessons).
  Evidence:
  - decision: D-124
  - decision: D-203
  - decision: D-288
  - code: src/lib/cert-service.ts#checkAndIssueCert
  - code: src/lib/cert-service.ts#isCourseComplete
  - code: src/lib/cert-service.ts#isEligibleForCertificate
  - test: src/lib/cert-service.test.ts › checkAndIssueCert — early-return gates › does nothing when a certificate already exists (idempotent)
  - test: src/lib/cert-service.test.ts › checkAndIssueCert — early-return gates › does nothing when the owner is no longer entitled (tier downgraded)
  - test: src/lib/cert-service.test.ts › checkAndIssueCert — early-return gates › HỌC VIÊN TỰ DO hoàn thành ⇒ KHÔNG cấp chứng chỉ (Đ9/§5.9)
  - test: src/lib/cert-service.test.ts › checkAndIssueCert — early-return gates › does nothing when the learner has not completed 100% of required lessons
  - test: src/lib/cert-service.test.ts › isCourseComplete › returns false when the course has no required lessons
- **BR-036-3:** `isCourseComplete` (`optional: false` lessons only) is shared with `computeCourseProgress` (F-008), `backfillCourseCompletedAt` (`src/lib/class-backfill.ts`), and `DELETE /api/courses/{id}/enroll` (F-007, which blocks self-unenroll with 409 if `isCourseComplete` or a non-revoked `Certificate` exists); `getCoursePlayerData` (`src/utils/get-course-player.ts`, F-007) computes `hasCertificate` as `true` when the viewer holds a non-revoked `Certificate` or when `CourseCertConfig.enabled`, `hasFeatureForTier(ownerTier, COURSE_CERTIFICATE)`, and `isEligibleForCertificate` are all `true`.
  Evidence:
  - decision: D-203
  - code: src/lib/cert-service.ts#isCourseComplete
  - code: src/utils/course-progress.ts#computeCourseProgress
  - code: src/lib/class-backfill.ts#backfillCourseCompletedAt
  - code: src/app/api/courses/[id]/enroll/route.ts#DELETE
  - code: src/utils/get-course-player.ts#getCoursePlayerData
  - test: src/utils/get-course-player.test.ts › returns hasCertificate: false when CourseCertConfig is missing or disabled
- **BR-036-4:** Upon issuance, `checkAndIssueCert` snapshots `studentName` (falling back to `"Học sinh"` when blank), `courseTitle` (falling back to `"Khoá học"` when blank), `issuerName`, and `language`, generates a unique `LH-XXXX-XXXX` code from the 32-character Crockford-like `ALPHABET` (excluding `I`, `L`, `O`, `U`, retrying up to 5 times on `code` collision), falls back `accentColor` to the **course owner's** brand primary (`getBrand(course.owner?.brandId).ramps.primary[600]`), renders the PDF via `renderCertificate`, creates the `Certificate` row, uploads the PDF to `certs/issued/{cert.id}.pdf`, updates `fileKey`, and sends a transactional notification (`ctaUrl: "/my-learning/certificates"`). Subsequent course edits or config changes never alter the issued snapshot or PDF.
  Evidence:
  - decision: D-124
  - decision: D-154
  - code: src/lib/cert-service.ts#checkAndIssueCert
  - code: src/lib/cert-code.ts#generateCertCode
  - code: src/utils/cert-storage.ts#uploadCertPdf
  - test: src/lib/cert-service.test.ts › checkAndIssueCert — happy path › renders, creates, uploads, patches the fileKey, and notifies the learner
  - test: src/lib/cert-service.test.ts › checkAndIssueCert — happy path › retries code generation on collision until a free code is found
  - test: src/lib/cert-service.test.ts › checkAndIssueCert — happy path › falls back to the brand's primary color when no accentColor is configured
  - test: src/lib/cert-code.test.ts › generateCertCode › always matches the LH-XXXX-XXXX Crockford-base32 format
- **BR-036-5:** `GET /api/account/certs/{courseId}` calls `requireAuth(req)` (401; no rate limit), looks up `certificate.findUnique({ where: { userId_courseId: { userId: user.id, courseId } } })` (returning 404 `"Certificate not yet issued"` if absent — including when another student holds a cert for that course), returns 410 `"Certificate has been revoked"` when `revoked` is `true`, and otherwise returns 200 `{ url, issuedAt, code }` with a 1-hour presigned R2 URL (`ResponseContentDisposition: attachment; filename="certificate-${cert.code}.pdf"`) or 404 `"Certificate file not found"` when missing in R2.
  Evidence:
  - decision: D-71
  - decision: D-124
  - code: src/app/api/account/certs/[courseId]/route.ts#GET
  - code: src/utils/cert-storage.ts#getCertDownloadUrl
  - test: src/app/api/account/certs/[courseId]/route.test.ts › GET /api/account/certs/[courseId] › returns a presigned download URL for an issued certificate
  - test: src/app/api/account/certs/[courseId]/route.test.ts › GET /api/account/certs/[courseId] › returns 404 when no certificate is issued
  - test: src/app/api/account/certs/[courseId]/route.test.ts › GET /api/account/certs/[courseId] › returns 410 when the certificate is revoked
  - test: src/app/api/account/certs/[courseId]/route.test.ts › GET /api/account/certs/[courseId] › returns 404 when the file is missing in R2

## Scenarios

### S-036-1 Managed-class learner earns a certificate on 100% required completion

Role: student, admin
Given a course with `CourseCertConfig.enabled = true`, an Ultra-entitled owner, and a learner with at least one `MANAGED` `ClassMembership` (active or ended)
When the learner completes the final required (`optional: false`) lesson via progress, quiz submit, or assignment submission
Then `checkAndIssueCert` snapshots `studentName`/`courseTitle`/`issuerName`, generates a unique `LH-XXXX-XXXX` code, uploads the PDF to R2 `certs/issued/{id}.pdf`, persists `Certificate`, and sends a transactional notification pointing to `/my-learning/certificates`
Evidence:

- code: src/lib/cert-service.ts#checkAndIssueCert
- test: src/lib/cert-service.test.ts › checkAndIssueCert — happy path › renders, creates, uploads, patches the fileKey, and notifies the learner

### S-036-2 OPEN-class self-study learner does not receive a certificate

Role: student
Given a learner enrolled only in the course's `OPEN` class (no `MANAGED` `ClassMembership`)
When `checkAndIssueCert` runs after 100% completion
Then `isEligibleForCertificate` returns `false` and no certificate is rendered or created
Evidence:

- code: src/lib/cert-service.ts#isEligibleForCertificate
- test: src/lib/cert-service.test.ts › checkAndIssueCert — early-return gates › HỌC VIÊN TỰ DO hoàn thành ⇒ KHÔNG cấp chứng chỉ (Đ9/§5.9)

### S-036-3 Issuance is idempotent and does not re-issue after revocation

Role: student
Given an existing `Certificate` row for `(userId, courseId)` (valid or `revoked: true`)
When `checkAndIssueCert` runs again
Then it returns immediately without rendering a new PDF or creating another row
Evidence:

- code: src/lib/cert-service.ts#checkAndIssueCert
- test: src/lib/cert-service.test.ts › checkAndIssueCert — early-return gates › does nothing when a certificate already exists (idempotent)

### S-036-4 Owner tier downgrade or disabled config blocks new issuance

Role: student
Given a course whose owner's `effectiveTier` no longer has `COURSE_CERTIFICATE`, or whose `CourseCertConfig` is missing/disabled, or which has 0 required lessons
When a learner completes all lessons and `checkAndIssueCert` runs
Then no certificate is issued (already-issued certificates remain downloadable and verifiable)
Evidence:

- code: src/lib/cert-service.ts#checkAndIssueCert
- code: src/lib/cert-service.ts#isCourseComplete
- test: src/lib/cert-service.test.ts › checkAndIssueCert — early-return gates › does nothing when the owner is no longer entitled (tier downgraded)
- test: src/lib/cert-service.test.ts › checkAndIssueCert — early-return gates › does nothing when the config exists but is disabled
- test: src/lib/cert-service.test.ts › isCourseComplete › returns false when the course has no required lessons

### S-036-5 Blank student or course names fall back and code collisions retry

Role: student
Given a learner whose `User.name` is blank or course title is blank, or a generated `LH-XXXX-XXXX` code that collides with an existing row
When `checkAndIssueCert` issues the certificate
Then it falls back to `"Học sinh"` / `"Khoá học"` and retries `generateCertCode()` up to 5 times until a free code is found
Evidence:

- code: src/lib/cert-service.ts#checkAndIssueCert
- test: src/lib/cert-service.test.ts › checkAndIssueCert — happy path › falls back to default studentName/courseTitle when blank
- test: src/lib/cert-service.test.ts › checkAndIssueCert — happy path › retries code generation on collision until a free code is found

### S-036-6 Issuance failure never breaks lesson completion

Role: student
Given an R2 upload, PDF render, or database error inside `checkAndIssueCert`
When a completion route calls `checkAndIssueCert`
Then the error is logged to `console.error` and swallowed so the completion response still succeeds
Evidence:

- code: src/lib/cert-service.ts#checkAndIssueCert
- test: src/lib/cert-service.test.ts › checkAndIssueCert — error swallow › never throws; logs and returns when a step fails
- test: src/lib/cert-service.test.ts › checkAndIssueCert — error swallow › swallows a render failure without creating a certificate row

### S-036-7 Learner downloads own certificate or gets 404 for unissued / another user's cert

Role: student, teacher-owner, co-teacher, admin, teacher
Given a signed-in user calling `GET /api/account/certs/{courseId}`
When they hold a non-revoked `Certificate` for `courseId` (and the R2 object exists)
Then the server returns 200 `{ url, issuedAt, code }` with a 1-hour presigned download URL; if they have no certificate for `courseId` (including when another student does) or the R2 file is missing, it returns 404
Evidence:

- code: src/app/api/account/certs/[courseId]/route.ts#GET
- test: src/app/api/account/certs/[courseId]/route.test.ts › GET /api/account/certs/[courseId] › returns a presigned download URL for an issued certificate
- test: src/app/api/account/certs/[courseId]/route.test.ts › GET /api/account/certs/[courseId] › returns 404 when no certificate is issued
- test: src/app/api/account/certs/[courseId]/route.test.ts › GET /api/account/certs/[courseId] › returns 404 when the file is missing in R2

### S-036-8 Downloading a revoked certificate returns 410 Gone

Role: student, teacher-owner, co-teacher, admin, teacher
Given a signed-in user whose `Certificate` for `courseId` has `revoked = true`
When they call `GET /api/account/certs/{courseId}`
Then the server returns 410 `"Certificate has been revoked"` without presigning an R2 URL
Evidence:

- code: src/app/api/account/certs/[courseId]/route.ts#GET
- test: src/app/api/account/certs/[courseId]/route.test.ts › GET /api/account/certs/[courseId] › returns 410 when the certificate is revoked

### S-036-9 Unauthenticated download request is rejected with 401

Role: anonymous
Given an unauthenticated caller
When they call `GET /api/account/certs/{courseId}`
Then `requireAuth` rejects the request with 401
Evidence:

- code: src/app/api/account/certs/[courseId]/route.ts#GET
- test: src/app/api/account/certs/[courseId]/route.test.ts › GET /api/account/certs/[courseId] › maps a 401 from requireAuth

### S-036-10 Learner views and downloads earned certificates on My Learning

Role: student
Given `MyLearningCertificatesPage` (`/my-learning/certificates`) mounting `<CertificatesSection earnedOnly />` (or legacy `/account/certificates` redirecting there)
When `CertificatesSection` fetches `/api/account/courses` (F-007)
Then non-revoked certificates (`code !== null`) appear with a `/verify/{code}` link and a Download button that calls `GET /api/account/certs/{courseId}` and opens the presigned URL in a new tab (silently ignoring errors)
Evidence:

- code: src/app/my-learning/certificates/page.tsx#MyLearningCertificatesPage
- code: src/app/account/certificates/page.tsx#LegacyCertificatesRedirect
- code: src/components/Auth/CertificatesSection.tsx#CertificatesSection
- test: src/components/Auth/CertificatesSection.test.tsx › CertificatesSection — earned + in-progress sections › hides the in-progress section when earnedOnly is set
- test: src/components/Auth/CertificatesSection.test.tsx › CertificatesSection — download › fetches the presigned cert URL and opens it in a new tab

## Endpoints

| Method & Path                     | Purpose                                            |
| --------------------------------- | -------------------------------------------------- |
| GET /api/account/certs/{courseId} | Presign a 1h R2 download URL for the caller's cert |

## UI surfaces

- **student:** `/my-learning/certificates` (`MyLearningCertificatesPage`) mounts `<CertificatesSection earnedOnly />` inside `ModernAppPage`; `/account/certificates` (`LegacyCertificatesRedirect`) redirects to `/my-learning/certificates`.
  Evidence:
  - code: src/app/my-learning/certificates/page.tsx#MyLearningCertificatesPage
  - code: src/app/account/certificates/page.tsx#LegacyCertificatesRedirect
  - code: src/components/Auth/CertificatesSection.tsx#CertificatesSection
- **teacher-owner, co-teacher, admin, teacher, anonymous:** None specific to learner cert download (`teacher` roles cannot enroll per `assertLearner`; `/my-learning` is student-gated in `AppShell`).

## Data

- `Certificate`

## Open questions

None.
