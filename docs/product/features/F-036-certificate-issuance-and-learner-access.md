# F-036 Certificate Issuance & Learner Access

Domain: Certificates
Status: as-is (verified 2026-12-12)

## Summary

Certificates are issued automatically and idempotently by `checkAndIssueCert(userId, courseId)` (`src/lib/cert-service.ts`) after lesson completion writes in `POST /api/lessons/{id}/progress` (F-008), `POST /api/lessons/{id}/quiz/submit` (F-014), and `POST /api/lessons/{id}/submissions` (F-018). Issuance requires: no existing `Certificate` row for `(userId, courseId)` (so revoked certificates are never re-issued), an enabled `CourseCertConfig`, an Ultra-entitled course owner (`hasFeatureForTier(ownerTier, FEATURES.COURSE_CERTIFICATE)`), at least one `MANAGED` `ClassMembership` for the learner (`isEligibleForCertificate`, even if `leftAt` is set — `OPEN`-only self-study learners never receive a certificate), and 100% completion of required (`optional: false`) lessons (`isCourseComplete`, returning `false` when `requiredTotal === 0`). The issued `Certificate` freezes `studentName`, `courseTitle`, `issuerName`, `language`, and a unique `LH-XXXX-XXXX` Crockford base32 code (`generateCertCode`), persists the row before uploading the PDF to R2 (`certs/issued/{certId}.pdf`), and notifies the learner. Learners (`student` and `admin`) view earned certificates for currently enrolled non-`DRAFT` courses (or all enrolled courses, including `DRAFT`, for `admin`) on `/my-learning/certificates` (`CertificatesSection`, backed by `GET /api/account/courses` in F-007) and download them via `GET /api/account/certs/{courseId}` or from the course player (`LessonPane` completion banner and `PlayerProgressBar` popover), receiving a 1-hour presigned R2 URL (404 if not issued, 410 if revoked).

## Roles

| Role          | Access                                                                                                             |
| ------------- | ------------------------------------------------------------------------------------------------------------------ |
| student       | see S-036-1, S-036-2, S-036-3, S-036-4, S-036-5, S-036-6, S-036-7, S-036-8, S-036-10, S-036-11, S-036-12, S-036-13 |
| teacher-owner | see S-036-7, S-036-8 (cannot enroll/earn certificates; owns course tier & brand)                                   |
| co-teacher    | see S-036-7, S-036-8 (cannot enroll/earn certificates)                                                             |
| admin         | see S-036-1, S-036-7, S-036-8, S-036-10, S-036-11 (if enrolled in a `MANAGED` class, can earn/view/download)       |
| teacher       | see S-036-7, S-036-8 (cannot enroll/earn certificates)                                                             |
| anonymous     | see S-036-9 (401 on `GET /api/account/certs/{courseId}`)                                                           |

## Rules

- **BR-036-1:** `checkAndIssueCert(userId, courseId)` is invoked only after lesson-completion writes in `POST /api/lessons/{id}/progress` (when `status === "COMPLETED"`, see F-008), `POST /api/lessons/{id}/quiz/submit` (when `persistedStatus === "COMPLETED"`, see F-014), and `POST /api/lessons/{id}/submissions` (see F-018); enabling certificates, upgrading to Ultra, or admitting a learner to a `MANAGED` class _after_ 100% completion does not trigger issuance until another completion write occurs (see `OQ-036-2`), and `checkAndIssueCert` catches and logs all errors (`console.error`) without throwing into the caller's response.
  Evidence:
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
  - decision: D-289
  - code: src/lib/cert-service.ts#checkAndIssueCert
  - code: src/lib/cert-service.ts#isCourseComplete
  - code: src/lib/cert-service.ts#isEligibleForCertificate
  - test: src/lib/cert-service.test.ts › checkAndIssueCert — early-return gates › does nothing when a certificate already exists (idempotent)
  - test: src/lib/cert-service.test.ts › checkAndIssueCert — early-return gates › does nothing when the owner is no longer entitled (tier downgraded)
  - test: src/lib/cert-service.test.ts › checkAndIssueCert — early-return gates › HỌC VIÊN TỰ DO hoàn thành ⇒ KHÔNG cấp chứng chỉ (Đ9/§5.9)
  - test: src/lib/cert-service.test.ts › checkAndIssueCert — early-return gates › does nothing when the learner has not completed 100% of required lessons
  - test: src/lib/cert-service.test.ts › isCourseComplete › returns false when the course has no required lessons
- **BR-036-3:** `computeCourseProgress` (`src/utils/course-progress.ts`, F-008) and `backfillCourseCompletedAt` (`src/lib/class-backfill.ts`) re-implement the same `optional: false` required-only completion definition as `isCourseComplete` (without calling it), and `DELETE /api/courses/{id}/enroll` (F-007) calls `isCourseComplete` to block self-unenroll with 409 alongside non-revoked certificates; `getCoursePlayerData` (`src/utils/get-course-player.ts`, F-030) sets `hasCertificate` to `true` when the viewer holds a non-revoked `Certificate` or when `CourseCertConfig.enabled`, `hasFeatureForTier(ownerTier, COURSE_CERTIFICATE)`, and `isEligibleForCertificate` are all `true`.
  Evidence:
  - decision: D-203
  - code: src/lib/cert-service.ts#isCourseComplete
  - code: src/utils/course-progress.ts#computeCourseProgress
  - code: src/lib/class-backfill.ts#backfillCourseCompletedAt
  - code: src/app/api/courses/[id]/enroll/route.ts#DELETE
  - code: src/utils/get-course-player.ts#getCoursePlayerData
  - test: src/utils/get-course-player.test.ts › returns hasCertificate: false when CourseCertConfig is missing or disabled
- **BR-036-4:** Upon issuance, `checkAndIssueCert` snapshots `studentName` (falling back to `"Học sinh"` when blank), `courseTitle` (falling back to `"Khoá học"` when blank), `issuerName`, and `language`, generates a unique `LH-XXXX-XXXX` code from `ALPHABET` (retrying up to 5 times on `code` collision), embeds a QR pointing to `${NEXT_PUBLIC_APP_URL}/verify/${code}` (global app URL, not the owner's brand host), falls back `accentColor` to the course owner's brand primary (`getBrand(course.owner?.brandId).ramps.primary[600]` — mostly moot when configured via `CertificateSettings`, which persists the editor's brand hex), renders the PDF via `renderCertificate`, creates the `Certificate` row with `fileKey: ""`, uploads the PDF to `certs/issued/{cert.id}.pdf`, updates `fileKey` (see `OQ-036-3` on upload failure), and sends a transactional notification (`ctaUrl: "/my-learning/certificates"`). Subsequent course/config edits do not alter the snapshot, though deleting the `Course` or `User` cascades to delete `Certificate` (`onDelete: Cascade`) and orphans the R2 PDF.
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
- **BR-036-5:** `GET /api/account/certs/{courseId}` calls `requireAuth(req)` (401; no rate limit), looks up `certificate.findUnique({ where: { userId_courseId: { userId: user.id, courseId } } })` (returning 404 `"Certificate not yet issued"` if absent — including when another student holds a cert for that course), returns 410 `"Certificate has been revoked"` when `revoked` is `true`, and otherwise calls `getCertDownloadUrl(cert.fileKey, ...)` to return 200 `{ url, issuedAt, code }` (1-hour presigned R2 URL with `ResponseContentDisposition: attachment; filename="certificate-${cert.code}.pdf"`); because `getSignedUrl` signs locally with no network call, its `NoSuchKey` catch block never runs in production and a missing R2 object or `fileKey: ""` presigns `fileKey: ""` (unverified whether the SDK returns a URL to no object or throws ⇒ 500; either way the learner gets no PDF; `route.test.ts` mocks `getCertDownloadUrl` to return `null` — see `OQ-036-1`).
  Evidence:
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

### S-036-3 Issuance is idempotent, handles concurrent races, and never re-issues after revocation

Role: student
Given an existing `Certificate` row for `(userId, courseId)` (valid or `revoked: true`), or two concurrent completion requests passing gate 1 simultaneously
When `checkAndIssueCert` runs
Then sequential calls return immediately at gate 1 without rendering or creating another row, while concurrent calls render two PDFs before the losing `certificate.create` hits `P2002` on `@@unique([userId, courseId])` and is swallowed (no unit test pins concurrent `P2002`)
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

### S-036-6 Issuance database or render failure never breaks lesson completion

Role: student
Given a database lookup or PDF render error inside `checkAndIssueCert`
When a completion route calls `checkAndIssueCert`
Then the error is logged to `console.error` and swallowed before creating a row so the completion response still succeeds
Evidence:

- code: src/lib/cert-service.ts#checkAndIssueCert
- test: src/lib/cert-service.test.ts › checkAndIssueCert — error swallow › never throws; logs and returns when a step fails
- test: src/lib/cert-service.test.ts › checkAndIssueCert — error swallow › swallows a render failure without creating a certificate row

### S-036-7 Learner downloads own certificate or gets 404 for unissued / another user's cert

Role: student, teacher-owner, co-teacher, admin, teacher
Given a signed-in user calling `GET /api/account/certs/{courseId}`
When they hold a non-revoked `Certificate` for `courseId`
Then the server returns 200 `{ url, issuedAt, code }` with a 1-hour presigned download URL (and returns 404 when they have no certificate for `courseId`, including when another student does; 404 on missing R2 file occurs only if `getCertDownloadUrl` returns `null` as in unit tests — see `OQ-036-1`)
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

### S-036-10 Learner or admin views and downloads earned certificates on My Learning

Role: student, admin
Given `MyLearningCertificatesPage` (`/my-learning/certificates`, guarded by `MyLearningLayout` `AuthGuard roles={["student", "admin"]}`) mounting `<CertificatesSection earnedOnly />` (or legacy `/account/certificates` redirecting there)
When `CertificatesSection` fetches `/api/account/courses` (F-007, which joins certificates onto active `Enrollment` rows and intentionally hides `DRAFT` courses for non-admin non-owners so drafted courses stop surfacing here)
Then non-revoked certificates (`code !== null`) appear with a `/verify/{code}` link and a Download button that calls `GET /api/account/certs/{courseId}` and opens the presigned URL in a new tab (silently ignoring errors)
Evidence:

- code: src/app/my-learning/layout.tsx#MyLearningLayout
- code: src/app/my-learning/certificates/page.tsx#MyLearningCertificatesPage
- code: src/app/account/certificates/page.tsx#LegacyCertificatesRedirect
- code: src/components/Auth/CertificatesSection.tsx#CertificatesSection
- code: src/app/api/account/courses/route.ts#GET
- test: src/components/Auth/CertificatesSection.test.tsx › CertificatesSection — earned + in-progress sections › hides the in-progress section when earnedOnly is set
- test: src/components/Auth/CertificatesSection.test.tsx › CertificatesSection — download › fetches the presigned cert URL and opens it in a new tab

### S-036-11 Learner or admin downloads certificate from the course player

Role: student, admin
Given `CoursePlayerPage` (`/courses/[slug]/learn`) mounting `LessonPane` and `GuestAwareProgressBar` (`PlayerProgressBar`) with `hasCertificate = data.hasCertificate` and `!preview`
When 100% of required (`optional: false`) lessons are completed (`isCourseCompleted` in `LessonPane`), `LessonPane` renders the completion card Download button; when 100% of all lessons including optional are completed (`pct === 100` in `PlayerProgressBar`), `PlayerProgressBar` renders its Download button
Then clicking either button calls `GET /api/account/certs/{courseId}` and opens the returned presigned URL in a new tab, silently doing nothing if no `url` is returned or the request fails
Evidence:

- code: src/app/courses/[slug]/learn/page.tsx#CoursePlayerPage
- code: src/app/courses/components/LessonPane.tsx#LessonPane
- code: src/app/courses/components/PlayerProgressBar.tsx#PlayerProgressBar
- test: src/app/courses/components/PlayerProgressBar.test.tsx › PlayerProgressBar — certificate download › fetches the cert URL and opens it in a new tab on click when hasCertificate is true
- test: src/app/courses/components/PlayerProgressBar.test.tsx › PlayerProgressBar — certificate download › silently does nothing when the cert fetch fails
- test: src/app/courses/components/LessonPane.branches.test.tsx › LessonPane — download certificate without a url › does not open a window when the cert endpoint returns no url

### S-036-12 Late eligibility or config enablement after 100% completion leaves no certificate issued

Role: student
Given a learner who already completed 100% of required lessons before certificates were enabled, before the owner upgraded to Ultra, or before joining a `MANAGED` class
When they open the course player (`getCoursePlayerData`) without triggering another completion write
Then `hasCertificate` is `true` in `LessonPane` and `PlayerProgressBar`, but no `Certificate` row exists and clicking Download receives 404 and silently does nothing (no unit test pins this end-to-end mismatch)
Evidence:

- code: src/lib/cert-service.ts#checkAndIssueCert
- code: src/utils/get-course-player.ts#getCoursePlayerData
- code: src/app/courses/components/LessonPane.tsx#LessonPane

### S-036-13 R2 upload failure after row creation leaves an empty fileKey and blocks re-issuance

Role: student
Given `checkAndIssueCert` creating the `Certificate` row (`fileKey: ""`) before calling `uploadCertPdf`
When `uploadCertPdf` throws
Then the error is swallowed, the `Certificate` row remains persisted with `fileKey: ""`, gate 1 blocks future re-issuance, and `GET /api/account/certs/{courseId}` presigns `fileKey: ""` (unverified whether the SDK returns a URL to no object or throws ⇒ 500; either way the learner gets no PDF; no unit test pins `uploadCertPdf` failure)
Evidence:

- code: src/lib/cert-service.ts#checkAndIssueCert

## Endpoints

| Method & Path                     | Purpose                                            |
| --------------------------------- | -------------------------------------------------- |
| GET /api/account/certs/{courseId} | Presign a 1h R2 download URL for the caller's cert |

## UI surfaces

- **student, admin:** `/my-learning/certificates` (`MyLearningCertificatesPage` inside `MyLearningLayout` `AuthGuard roles={["student", "admin"]}`) mounts `<CertificatesSection earnedOnly />`; `/account/certificates` (`LegacyCertificatesRedirect`) redirects to `/my-learning/certificates`. In `/courses/[slug]/learn` (`CoursePlayerPage`), `LessonPane` renders a completion card with a Download button when `isCourseCompleted && hasCertificate` (`!preview`), and `GuestAwareProgressBar` → `PlayerProgressBar` renders a second Download button when `pct === 100 && courseId && !preview && hasCertificate`.
  Evidence:
  - code: src/app/my-learning/layout.tsx#MyLearningLayout
  - code: src/app/my-learning/certificates/page.tsx#MyLearningCertificatesPage
  - code: src/app/account/certificates/page.tsx#LegacyCertificatesRedirect
  - code: src/components/Auth/CertificatesSection.tsx#CertificatesSection
  - code: src/app/courses/[slug]/learn/page.tsx#CoursePlayerPage
  - code: src/app/courses/components/LessonPane.tsx#LessonPane
  - code: src/app/courses/components/PlayerProgressBar.tsx#PlayerProgressBar
- **teacher-owner, co-teacher, teacher, anonymous:** None — teacher roles see no player Download button because they have no `LessonProgress` and `hasCertificate` is `false` (no `MANAGED` `ClassMembership`), and `?preview=1` suppresses completion/progress download UI (`src/app/courses/[slug]/learn/page.tsx`).

## Data

- `Certificate`

## Open questions

- **OQ-036-1:** `getCertDownloadUrl` catches `NoSuchKey` from `getSignedUrl`, but `getSignedUrl` signs locally with no network call, so the 404 branch in `GET /api/account/certs/{courseId}` is unreachable in production and a missing R2 object (or `fileKey: ""`) presigns `fileKey: ""` (unverified whether the SDK returns a URL to no object or throws ⇒ 500; either way the learner gets no PDF). Tracked in #86.
  Evidence:
  - code: src/utils/cert-storage.ts#getCertDownloadUrl
  - code: src/app/api/account/certs/[courseId]/route.ts#GET
- **OQ-036-2:** While `D-124` accepts hook-only issuance ("Auto-issue stays on the lesson/quiz completion hook"), `getCoursePlayerData` sets `hasCertificate: true` whenever `CourseCertConfig.enabled`, `hasFeatureForTier(ownerTier, COURSE_CERTIFICATE)`, and `isEligibleForCertificate` are `true` — so enabling certificates, upgrading to Ultra, or admitting a learner to a `MANAGED` class after 100% completion causes the player to show a Download button for a certificate that was never issued (clicking Download receives 404 and silently does nothing). Tracked in #87.
  Evidence:
  - decision: D-124
  - code: src/lib/cert-service.ts#checkAndIssueCert
  - code: src/utils/get-course-player.ts#getCoursePlayerData
  - code: src/app/courses/components/LessonPane.tsx#LessonPane
- **OQ-036-3:** `.agents/skills/database/SKILL.md` write rule 1 requires `prisma.$transaction` for two or more writes that must agree and forbids network calls inside the transaction ("do it after commit"); `checkAndIssueCert` creates the `Certificate` row with `fileKey: ""` and updates `fileKey` after `uploadCertPdf` outside a transaction, so the `create` and `update` are not atomic and an R2 upload failure leaves a permanent broken row blocking gate 1 re-issuance (fix: upload first, then a single `create` with `fileKey`). Tracked in #88.
  Evidence:
  - code: src/lib/cert-service.ts#checkAndIssueCert
- **OQ-036-4:** `GET /api/account/courses` joins certificates only onto existing `Enrollment` rows (hiding `DRAFT` courses for non-admin non-owners is intended), and staff removal (`DELETE /api/courses/{id}/enroll` with `?userId=`, F-007) deliberately skips the completion guard; no decision (`D-150` guards only self-unenroll) covers how a valid, verifiable certificate is listed on `/my-learning/certificates` after staff removal. Tracked in #89.
  Evidence:
  - code: src/app/api/account/courses/route.ts#GET
  - code: src/app/api/courses/[id]/enroll/route.ts#DELETE
