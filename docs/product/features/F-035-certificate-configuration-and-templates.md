# F-035 Certificate Configuration & Templates

Domain: Certificates
Status: as-is (verified 2026-12-12)

## Summary

Course owners (`Course.ownerId`) and `admin`s on an entitled plan (`FEATURES.COURSE_CERTIFICATE`, Ultra tier) configure per-course completion certificates (`CourseCertConfig`) via `GET` and `PUT /api/courses/{id}/certificate`, upload branding assets (`logo`/`signature`, PNG ≤ 2 MB) or custom templates (`PNG`/`JPG`/`PDF`, ≤ 10 MB) to R2 via `POST /api/courses/{id}/certificate/upload`, presign custom template URLs via `GET /api/courses/{id}/certificate/template-url`, and render unsaved sample PDFs via `POST /api/courses/{id}/certificate/preview`. Accepted `co-teacher`s, non-team `teacher`s, `student`s, and `anonymous` callers are rejected; all five endpoints delegate to `requireCertOwner`, which returns 401 when unauthenticated, 403 `"Course not found"` when the course is missing (see `OQ-035-1`), 403 for non-owner/non-admin callers, and 403 `FEATURE_LOCKED` when the actor's tier lacks `COURSE_CERTIFICATE` (locking even the disable path for downgraded owners — see `OQ-035-2`). Built-in mode renders three code-drawn templates (`classic`, `modern`, `elegant`) with `pdf-lib` and `Be Vietnam Pro` / `Dancing Script` fonts; custom mode overlays normalized `0..1` field anchors (`studentName`, `completionDate`, `courseTitle`, `credentialId`, `qr`) onto the uploaded image or PDF page 1.

## Roles

| Role          | Access                                                                                        |
| ------------- | --------------------------------------------------------------------------------------------- |
| student       | see S-035-8 (403 on all certificate config endpoints; no UI mount)                            |
| teacher-owner | see S-035-1, S-035-2, S-035-3, S-035-4, S-035-5, S-035-6, S-035-7, S-035-8, S-035-9, S-035-10 |
| co-teacher    | see S-035-8 (403 from `requireCertOwner`; menu tile hidden when `!isOwner`)                   |
| admin         | see S-035-1, S-035-2, S-035-3, S-035-4, S-035-5, S-035-6, S-035-7, S-035-8, S-035-9           |
| teacher       | see S-035-8 (403 on all certificate config endpoints)                                         |
| anonymous     | see S-035-11 (401 from `requireAuth` inside `requireCertOwner`)                               |

## Rules

- **BR-035-1:** All five configuration endpoints call `requireCertOwner(req, courseId)`, which runs `requireAuth(req)` (401), looks up `course.ownerId` (throwing `AuthError(403, "Course not found")` if missing — see `OQ-035-1`), checks `course.ownerId === user.id || user.role === "admin"` (403 for `student`, `co-teacher`, and non-team `teacher`), and then calls `requireFeature(req, FEATURES.COURSE_CERTIFICATE)` (gating on the actor's tier as intended per `D-124` since co-teachers are excluded and `admin` bypasses inside `requireFeature`, though `.agents/skills/entitlements/SKILL.md` drifts by listing `course_certificate` under `requireFeatureForTier` and `OQ-035-2` notes the lock on downgraded owners).
  Evidence:
  - decision: D-124
  - code: src/lib/cert-config.ts#requireCertOwner
  - test: src/lib/cert-config.test.ts › requireCertOwner › returns the owner context when the caller owns the course and is entitled
  - test: src/lib/cert-config.test.ts › requireCertOwner › allows an admin who is not the owner (ownership bypass)
  - test: src/lib/cert-config.test.ts › requireCertOwner › throws 403 when the course does not exist
  - test: src/lib/cert-config.test.ts › requireCertOwner › throws 403 when a non-owner, non-admin caller attempts access
  - test: src/lib/cert-config.test.ts › requireCertOwner › propagates the feature gate rejection
- **BR-035-2:** `GET /api/courses/{id}/certificate` returns the `CourseCertConfig` row for `courseId` (or `null` when never configured); `PUT /api/courses/{id}/certificate` validates the body against `certConfigSchema` (`.partial()`, so `PUT {}` is valid and upserts a default row; 400 on invalid `language`, `mode`, `accentColor`, `issuerName`/`issuerTitle` > 120 chars, out-of-range `anchors` `0..1`, `templateId` > 64 chars, or `logoKey`/`signatureKey`/`uploadKey` > 300 chars), then calls `assertCertKeysForCourse(courseId, cfg)` before any DB write: `logoKey`/`signatureKey` must start with `certs/branding/{courseId}/` and `uploadKey` with `certs/templates/{courseId}/`, with a single non-empty remainder segment containing no `/` or `..` (`null`/`undefined` pass; otherwise 400 `CERT_ASSET_KEY_INVALID` with the offending field — `D-496`, #84), maps `anchors: null` to `Prisma.JsonNull`, upserts `CourseCertConfig`, and records an `UPDATE` `CourseEditLog` entry (`fields: ["certificate"]`). Fetch-time defence for stored keys is in BR-035-5.
  Evidence:
  - decision: D-124
  - decision: D-496
  - code: src/app/api/courses/[id]/certificate/route.ts#GET
  - code: src/app/api/courses/[id]/certificate/route.ts#PUT
  - code: src/lib/validation.ts#certConfigSchema
  - code: src/lib/cert-config.ts#assertCertKeysForCourse
  - code: src/utils/cert-storage.ts#isCourseCertAssetKey
  - code: src/utils/cert-storage.ts#certAssetPrefix
  - test: src/app/api/courses/[id]/certificate/route.test.ts › GET /api/courses/[id]/certificate › returns the stored config
  - test: src/app/api/courses/[id]/certificate/route.test.ts › PUT /api/courses/[id]/certificate › upserts the config
  - test: src/app/api/courses/[id]/certificate/route.test.ts › PUT /api/courses/[id]/certificate › returns 400 on an invalid config (zod)
  - test: src/app/api/courses/[id]/certificate/route.test.ts › PUT /api/courses/[id]/certificate › records UPDATE certificate edit log
  - test: src/utils/cert-storage.test.ts › certAssetPrefix › builds the branding prefix
  - test: src/utils/cert-storage.test.ts › certAssetPrefix › builds the template prefix
  - test: src/utils/cert-storage.test.ts › isCourseCertAssetKey › accepts an own-course branding key
  - test: src/utils/cert-storage.test.ts › isCourseCertAssetKey › rejects the same key for another course
  - test: src/utils/cert-storage.test.ts › isCourseCertAssetKey › rejects an issued certificate key
  - test: src/utils/cert-storage.test.ts › isCourseCertAssetKey › rejects a template key checked as branding
  - test: src/utils/cert-storage.test.ts › isCourseCertAssetKey › rejects traversal segments
  - test: src/utils/cert-storage.test.ts › isCourseCertAssetKey › rejects a remainder containing .. without a slash
  - test: src/utils/cert-storage.test.ts › isCourseCertAssetKey › rejects nested paths
  - test: src/utils/cert-storage.test.ts › isCourseCertAssetKey › rejects the bare prefix
  - test: src/utils/cert-storage.test.ts › isCourseCertAssetKey › rejects a prefix that only shares a string prefix with the course id
  - test: src/lib/cert-config.test.ts › assertCertKeysForCourse › accepts own-course keys
  - test: src/lib/cert-config.test.ts › assertCertKeysForCourse › accepts null and undefined keys
  - test: src/lib/cert-config.test.ts › assertCertKeysForCourse › rejects a foreign logoKey
  - test: src/lib/cert-config.test.ts › assertCertKeysForCourse › rejects a foreign signatureKey
  - test: src/lib/cert-config.test.ts › assertCertKeysForCourse › rejects a foreign uploadKey
  - test: src/lib/cert-config.test.ts › assertCertKeysForCourse › rejects a branding key in uploadKey
  - test: src/app/api/courses/[id]/certificate/route.test.ts › PUT /api/courses/[id]/certificate › rejects a logoKey that belongs to another course
  - test: src/app/api/courses/[id]/certificate/route.test.ts › PUT /api/courses/[id]/certificate › rejects an uploadKey outside the course's template prefix
  - test: src/app/api/courses/[id]/certificate/route.test.ts › PUT /api/courses/[id]/certificate › accepts own-course asset keys
  - test: src/app/api/courses/[id]/certificate/route.test.ts › PUT /api/courses/[id]/certificate › accepts all-null asset keys
  - test: src/app/api/courses/[id]/certificate/route.test.ts › PUT /api/courses/[id]/certificate › rejects a key longer than 300 characters
  - test: src/app/api/courses/[id]/certificate/route.test.ts › PUT /api/courses/[id]/certificate › enforces the templateId length limit
- **BR-035-3:** `POST /api/courses/{id}/certificate/upload` requires a `multipart/form-data` `file` (400 if missing) and `kind` (400 if not `"logo"`, `"signature"`, or `"template"`): `"logo"` and `"signature"` accept `image/png` up to 2 MB (`2 * 1024 * 1024` bytes, 400 otherwise) stored at `certs/branding/{courseId}/{kind}-{uuid}.png`; `"template"` accepts `image/png`, `image/jpeg`, or `application/pdf` up to 10 MB (`10 * 1024 * 1024` bytes, 400 otherwise) stored at `certs/templates/{courseId}/template-{uuid}.{ext}` (MIME checked from `file.type`, returning 400 rather than 413 on oversize).
  Evidence:
  - decision: D-124
  - code: src/app/api/courses/[id]/certificate/upload/route.ts#POST
  - code: src/utils/cert-storage.ts#brandingKey
  - code: src/utils/cert-storage.ts#templateKey
  - test: src/app/api/courses/[id]/certificate/upload/route.test.ts › POST /api/courses/[id]/certificate/upload › uploads a PNG logo (branding)
  - test: src/app/api/courses/[id]/certificate/upload/route.test.ts › POST /api/courses/[id]/certificate/upload › uploads a PDF template with its type
  - test: src/app/api/courses/[id]/certificate/upload/route.test.ts › POST /api/courses/[id]/certificate/upload › rejects a non-PNG branding upload (400)
  - test: src/app/api/courses/[id]/certificate/upload/route.test.ts › POST /api/courses/[id]/certificate/upload › rejects an oversized template (400)
  - test: src/app/api/courses/[id]/certificate/upload/route.test.ts › POST /api/courses/[id]/certificate/upload › returns 400 on an invalid kind
  - test: src/app/api/courses/[id]/certificate/upload/route.test.ts › POST /api/courses/[id]/certificate/upload › returns 400 when the file is missing
- **BR-035-4:** `GET /api/courses/{id}/certificate/template-url` requires a `key` query parameter starting with `certs/templates/{courseId}/` (400 otherwise) and calls `getCertAssetUrl(key)` to return a 1-hour presigned R2 URL (`{ url }`); although the handler checks `if (!url)` for 404, `getSignedUrl` signs locally with no network call so `NoSuchKey` never fires in production and a missing R2 object returns 200 with a broken URL (`template-url/route.test.ts` mocks `getCertAssetUrl` to return `null` — see `OQ-035-4`).
  Evidence:
  - decision: D-124
  - code: src/app/api/courses/[id]/certificate/template-url/route.ts#GET
  - code: src/utils/cert-storage.ts#getCertAssetUrl
  - test: src/app/api/courses/[id]/certificate/template-url/route.test.ts › GET /api/courses/[id]/certificate/template-url › presigns a key inside the course's templates path
  - test: src/app/api/courses/[id]/certificate/template-url/route.test.ts › GET /api/courses/[id]/certificate/template-url › rejects a key outside the course path (400)
  - test: src/app/api/courses/[id]/certificate/template-url/route.test.ts › GET /api/courses/[id]/certificate/template-url › returns 404 when the asset is absent
- **BR-035-5:** `POST /api/courses/{id}/certificate/preview` validates the submitted (possibly unsaved) body with `certConfigSchema` (400; `templateId` ≤ 64, asset keys ≤ 300), calls `assertCertKeysForCourse(courseId, cfg)` right after parse and before any R2 fetch (400 `CERT_ASSET_KEY_INVALID` on a foreign or malformed key — `D-496`, #84), fetches referenced R2 keys (`logoKey`, `signatureKey`, and `uploadKey` when `mode === "custom"`) with `fetchAsset`, which returns `null` for a key outside the course prefix (asset omitted from the PDF, no presigned URL requested), treats missing/failed fetches as `null`, falls back `accentColor` to `(await getRequestBrand()).ramps.primary[600]`, and returns an inline `application/pdf` buffer with sample data (`LH-XXXX-XXXX`).
  Evidence:
  - decision: D-124
  - decision: D-496
  - code: src/app/api/courses/[id]/certificate/preview/route.ts#POST
  - code: src/lib/cert-generator.ts#renderCertificate
  - code: src/lib/cert-config.ts#assertCertKeysForCourse
  - code: src/lib/cert-service.ts#fetchAsset
  - test: src/app/api/courses/[id]/certificate/preview/route.test.ts › POST /api/courses/[id]/certificate/preview › returns rendered PDF bytes inline
  - test: src/app/api/courses/[id]/certificate/preview/route.test.ts › POST /api/courses/[id]/certificate/preview › returns 400 on an invalid config (zod)
  - test: src/app/api/courses/[id]/certificate/preview/route.test.ts › POST /api/courses/[id]/certificate/preview › treats an asset as absent when the presigner returns no URL, or the fetch fails
  - test: src/app/api/courses/[id]/certificate/preview/route.test.ts › POST /api/courses/[id]/certificate/preview › rejects a logoKey that belongs to another course
  - test: src/app/api/courses/[id]/certificate/preview/route.test.ts › POST /api/courses/[id]/certificate/preview › rejects an uploadKey outside the course's template prefix
  - test: src/app/api/courses/[id]/certificate/preview/route.test.ts › POST /api/courses/[id]/certificate/preview › accepts own-course asset keys
  - test: src/app/api/courses/[id]/certificate/preview/route.test.ts › POST /api/courses/[id]/certificate/preview › accepts all-null asset keys
  - test: src/app/api/courses/[id]/certificate/preview/route.test.ts › POST /api/courses/[id]/certificate/preview › rejects a key longer than 300 characters
  - test: src/lib/cert-service.test.ts › checkAndIssueCert — happy path › does not fetch a logo key that belongs to another course
- **BR-035-6:** `renderCertificate` embeds local TTF fonts (`DancingScript-Bold`, `BeVietnamPro-Regular`, `BeVietnamPro-Bold`) and draws all text via `pdf-lib` (`page.drawText` — no HTML/SVG string interpolation of user-typed text); built-in mode selects `classic` (default/unknown fallback), `modern`, or `elegant`, while `pickNameFont` selects `DancingScript-Bold` when `language === "en"` and `BeVietnamPro-Bold` when `language === "vi"` (based on config `language`, not the recipient's name, so a Vietnamese name on an `"en"` certificate renders in `DancingScript-Bold` without full diacritics), and custom mode embeds page 1 of an uploaded PDF or PNG/JPG image and overlays anchors using `drawCustom`.
  Evidence:
  - decision: D-124
  - code: src/lib/cert-generator.ts#renderCertificate
  - code: src/lib/cert-generator.ts#pickNameFont
  - code: src/lib/cert-custom.ts#drawCustom
  - test: src/lib/cert-generator.test.ts › pickNameFont › uses Be Vietnam Pro Bold for Vietnamese (diacritics-safe)
  - test: src/lib/cert-generator.test.ts › pickNameFont › uses the script font for English
  - test: src/lib/cert-generator.test.ts › renderCertificate — built-in templates › falls back to classic for an unknown template id
  - test: src/lib/cert-custom.test.ts › drawCustom › overlays anchors onto an uploaded PNG image and returns PDF bytes
  - test: src/lib/cert-custom.test.ts › drawCustom › embeds an uploaded PDF template (uploadType: pdf) as the background page
- **BR-035-7:** Accepting a course owner transfer (F-005) clears `CourseCertConfig.issuerName`, `issuerTitle`, `signatureKey`, and `logoKey`, and sets `enabled: false` if the recipient lacks `COURSE_CERTIFICATE` (`src/lib/owner-transfer.ts`); transfer preflight blocks with `CERT_ENABLED_WITH_STUDENTS` (`src/lib/owner-transfer-core.ts`) when `certEnabled && !recipient.flags.courseCertificate && enrollmentCount > 0`.
  Evidence:
  - decision: D-263
  - code: src/lib/owner-transfer.ts#acceptOwnerTransfer
  - code: src/lib/owner-transfer-core.ts#evaluateTransfer

## Scenarios

### S-035-1 Entitled owner or admin reads certificate configuration

Role: teacher-owner, admin
Given an entitled `teacher-owner` (Ultra) or `admin` for an existing course
When they call `GET /api/courses/{id}/certificate`
Then the server returns 200 with the stored `CourseCertConfig` or `null` if not yet configured
Evidence:

- code: src/app/api/courses/[id]/certificate/route.ts#GET
- code: src/lib/cert-config.ts#requireCertOwner
- test: src/app/api/courses/[id]/certificate/route.test.ts › GET /api/courses/[id]/certificate › returns the stored config

### S-035-2 Entitled owner or admin saves certificate configuration and records edit log

Role: teacher-owner, admin
Given an entitled `teacher-owner` or `admin` submitting a valid `certConfigSchema` payload (including `{}` via `.partial()`)
When they call `PUT /api/courses/{id}/certificate`
Then the server first runs `certConfigSchema.parse` and `assertCertKeysForCourse` (keys under the course prefixes, `templateId` ≤ 64, asset keys ≤ 300; otherwise 400 `CERT_ASSET_KEY_INVALID`), then upserts `CourseCertConfig` (converting `anchors: null` to `Prisma.JsonNull`), records an `UPDATE` `CourseEditLog` with `fields: ["certificate"]`, and returns 200 with the saved row (`D-496`, #84)
Evidence:

- code: src/app/api/courses/[id]/certificate/route.ts#PUT
- code: src/lib/validation.ts#certConfigSchema
- code: src/lib/cert-config.ts#assertCertKeysForCourse
- test: src/app/api/courses/[id]/certificate/route.test.ts › PUT /api/courses/[id]/certificate › upserts the config
- test: src/app/api/courses/[id]/certificate/route.test.ts › PUT /api/courses/[id]/certificate › records UPDATE certificate edit log
- test: src/app/api/courses/[id]/certificate/route.test.ts › PUT /api/courses/[id]/certificate › accepts own-course asset keys
- test: src/app/api/courses/[id]/certificate/route.test.ts › PUT /api/courses/[id]/certificate › accepts all-null asset keys
- test: src/app/api/courses/[id]/certificate/route.test.ts › PUT /api/courses/[id]/certificate › rejects a logoKey that belongs to another course
- test: src/app/api/courses/[id]/certificate/route.test.ts › PUT /api/courses/[id]/certificate › rejects an uploadKey outside the course's template prefix
- test: src/app/api/courses/[id]/certificate/route.test.ts › PUT /api/courses/[id]/certificate › rejects a key longer than 300 characters
- test: src/app/api/courses/[id]/certificate/route.test.ts › PUT /api/courses/[id]/certificate › enforces the templateId length limit

### S-035-3 Invalid certificate configuration or preview payload is rejected with 400

Role: teacher-owner, admin
Given an entitled `teacher-owner` or `admin`
When they send an invalid `language`, `mode`, `accentColor`, `issuerName`/`issuerTitle` (> 120 chars), `anchors`, `templateId` (> 64 chars), or `logoKey`/`signatureKey`/`uploadKey` (> 300 chars or outside the course prefix) payload to `PUT /api/courses/{id}/certificate` or `POST /api/courses/{id}/certificate/preview`
Then `certConfigSchema.parse` or `assertCertKeysForCourse` rejects the request with 400 without writing to the database, fetching R2 assets, or rendering a PDF (`D-496`, #84)
Evidence:

- code: src/app/api/courses/[id]/certificate/route.ts#PUT
- code: src/app/api/courses/[id]/certificate/preview/route.ts#POST
- code: src/lib/validation.ts#certConfigSchema
- code: src/lib/cert-config.ts#assertCertKeysForCourse
- test: src/app/api/courses/[id]/certificate/route.test.ts › PUT /api/courses/[id]/certificate › returns 400 on an invalid config (zod)
- test: src/app/api/courses/[id]/certificate/preview/route.test.ts › POST /api/courses/[id]/certificate/preview › returns 400 on an invalid config (zod)
- test: src/app/api/courses/[id]/certificate/route.test.ts › PUT /api/courses/[id]/certificate › rejects a logoKey that belongs to another course
- test: src/app/api/courses/[id]/certificate/route.test.ts › PUT /api/courses/[id]/certificate › rejects an uploadKey outside the course's template prefix
- test: src/app/api/courses/[id]/certificate/route.test.ts › PUT /api/courses/[id]/certificate › rejects a key longer than 300 characters
- test: src/app/api/courses/[id]/certificate/route.test.ts › PUT /api/courses/[id]/certificate › enforces the templateId length limit
- test: src/app/api/courses/[id]/certificate/preview/route.test.ts › POST /api/courses/[id]/certificate/preview › rejects a logoKey that belongs to another course
- test: src/app/api/courses/[id]/certificate/preview/route.test.ts › POST /api/courses/[id]/certificate/preview › rejects an uploadKey outside the course's template prefix
- test: src/app/api/courses/[id]/certificate/preview/route.test.ts › POST /api/courses/[id]/certificate/preview › rejects a key longer than 300 characters

### S-035-4 Entitled owner or admin uploads branding PNG or custom template

Role: teacher-owner, admin
Given an entitled `teacher-owner` or `admin`
When they call `POST /api/courses/{id}/certificate/upload` with `kind = "logo" | "signature"` (PNG ≤ 2 MB) or `kind = "template"` (PNG/JPG/PDF ≤ 10 MB)
Then the file is uploaded to R2 under `certs/branding/{courseId}/...` or `certs/templates/{courseId}/...` and the server returns 200 `{ key }` (or `{ key, type }` for templates)
Evidence:

- code: src/app/api/courses/[id]/certificate/upload/route.ts#POST
- code: src/utils/cert-storage.ts#brandingKey
- code: src/utils/cert-storage.ts#templateKey
- test: src/app/api/courses/[id]/certificate/upload/route.test.ts › POST /api/courses/[id]/certificate/upload › uploads a PNG logo (branding)
- test: src/app/api/courses/[id]/certificate/upload/route.test.ts › POST /api/courses/[id]/certificate/upload › uploads a PDF template with its type

### S-035-5 Invalid upload file, MIME type, kind, or size is rejected with 400

Role: teacher-owner, admin
Given an entitled `teacher-owner` or `admin`
When they call `POST /api/courses/{id}/certificate/upload` without a `file`, with an invalid `kind`, with a disallowed MIME type, or with a file exceeding 2 MB (`logo`/`signature`) or 10 MB (`template`)
Then the server returns 400 without uploading to R2
Evidence:

- code: src/app/api/courses/[id]/certificate/upload/route.ts#POST
- test: src/app/api/courses/[id]/certificate/upload/route.test.ts › POST /api/courses/[id]/certificate/upload › rejects a non-PNG branding upload (400)
- test: src/app/api/courses/[id]/certificate/upload/route.test.ts › POST /api/courses/[id]/certificate/upload › rejects an oversized template (400)
- test: src/app/api/courses/[id]/certificate/upload/route.test.ts › POST /api/courses/[id]/certificate/upload › returns 400 on an invalid kind
- test: src/app/api/courses/[id]/certificate/upload/route.test.ts › POST /api/courses/[id]/certificate/upload › returns 400 when the file is missing

### S-035-6 Entitled owner or admin presigns a custom template URL

Role: teacher-owner, admin
Given an entitled `teacher-owner` or `admin`
When they call `GET /api/courses/{id}/certificate/template-url` with query `?key=...`
Then a key starting with `certs/templates/{courseId}/` returns 200 `{ url }` (a locally signed URL even if the R2 object is missing; 404 only if `getCertAssetUrl` returns `null` as in unit-test mocks), while a missing key or a key outside `certs/templates/{courseId}/` returns 400
Evidence:

- code: src/app/api/courses/[id]/certificate/template-url/route.ts#GET
- test: src/app/api/courses/[id]/certificate/template-url/route.test.ts › GET /api/courses/[id]/certificate/template-url › presigns a key inside the course's templates path
- test: src/app/api/courses/[id]/certificate/template-url/route.test.ts › GET /api/courses/[id]/certificate/template-url › rejects a key outside the course path (400)
- test: src/app/api/courses/[id]/certificate/template-url/route.test.ts › GET /api/courses/[id]/certificate/template-url › returns 400 when the key is missing
- test: src/app/api/courses/[id]/certificate/template-url/route.test.ts › GET /api/courses/[id]/certificate/template-url › returns 404 when the asset is absent

### S-035-7 Entitled owner or admin previews an unsaved certificate PDF

Role: teacher-owner, admin
Given an entitled `teacher-owner` or `admin` submitting a valid `certConfigSchema` body
When they call `POST /api/courses/{id}/certificate/preview`
Then the server runs `assertCertKeysForCourse` after `certConfigSchema.parse` (400 `CERT_ASSET_KEY_INVALID` on foreign/oversized keys), renders a sample PDF (`LH-XXXX-XXXX`) using the submitted config (built-in or custom), omits any fetched asset whose key is outside the course prefix (no presigned URL requested), and returns 200 `application/pdf` inline (`D-496`, #84)
Evidence:

- code: src/app/api/courses/[id]/certificate/preview/route.ts#POST
- code: src/lib/cert-generator.ts#renderCertificate
- code: src/lib/cert-config.ts#assertCertKeysForCourse
- code: src/lib/cert-service.ts#fetchAsset
- test: src/app/api/courses/[id]/certificate/preview/route.test.ts › POST /api/courses/[id]/certificate/preview › returns rendered PDF bytes inline
- test: src/app/api/courses/[id]/certificate/preview/route.test.ts › POST /api/courses/[id]/certificate/preview › fetches logo/signature/upload assets for an English custom-mode preview
- test: src/app/api/courses/[id]/certificate/preview/route.test.ts › POST /api/courses/[id]/certificate/preview › accepts own-course asset keys
- test: src/app/api/courses/[id]/certificate/preview/route.test.ts › POST /api/courses/[id]/certificate/preview › accepts all-null asset keys
- test: src/app/api/courses/[id]/certificate/preview/route.test.ts › POST /api/courses/[id]/certificate/preview › rejects a logoKey that belongs to another course
- test: src/app/api/courses/[id]/certificate/preview/route.test.ts › POST /api/courses/[id]/certificate/preview › rejects an uploadKey outside the course's template prefix
- test: src/app/api/courses/[id]/certificate/preview/route.test.ts › POST /api/courses/[id]/certificate/preview › rejects a key longer than 300 characters
- test: src/lib/cert-service.test.ts › checkAndIssueCert — happy path › does not fetch a logo key that belongs to another course

### S-035-8 Non-owner, non-entitled owner, or missing course is rejected with 403

Role: student, co-teacher, teacher, teacher-owner, admin
Given a `student`, `ACCEPTED` `co-teacher`, non-team `teacher`, a non-Ultra `teacher-owner` (including when trying to disable certificates), or any signed-in caller (including `admin`) targeting a missing `courseId`
When they call any of the five `/api/courses/{id}/certificate*` config endpoints
Then `requireCertOwner` rejects the request with 403 (ownership, missing course, or `FEATURE_LOCKED`)
Evidence:

- code: src/lib/cert-config.ts#requireCertOwner
- test: src/lib/cert-config.test.ts › requireCertOwner › throws 403 when the course does not exist
- test: src/lib/cert-config.test.ts › requireCertOwner › throws 403 when a non-owner, non-admin caller attempts access
- test: src/lib/cert-config.test.ts › requireCertOwner › propagates the feature gate rejection
- test: src/app/api/courses/[id]/certificate/route.test.ts › GET /api/courses/[id]/certificate › maps a deny (403) from requireCertOwner

### S-035-9 CertificateSettings UI configures built-in and custom templates

Role: teacher-owner, admin
Given `CertificateSettings` mounted inside `CourseEditor`'s certificate drawer (opened from `CourseActionMenu` when `isOwner` is true, where `isOwner` is `user?.role === "admin" || !course.ownerId || course.ownerId === user?.id`) and `useFeature(FEATURES.COURSE_CERTIFICATE).allowed` is `true`
When the user toggles `enabled`, picks a built-in template or switches to `custom` mode to upload a template and position anchors in `CertAnchorEditor`, previews, and clicks save
Then `CertificateSettings` uploads assets to `/upload`, renders the preview PDF in an `iframe` (revoking prior object URLs), and saves via `PUT /api/courses/{id}/certificate` with field-level `issuerName`/`issuerTitle` errors and form/toast error routing; the server enforces the key-ownership and length checks from BR-035-2/BR-035-5 (`D-496`, #84)
Evidence:

- code: src/app/teach/components/CertificateSettings.tsx#CertificateSettings
- code: src/app/teach/components/CertAnchorEditor.tsx#CertAnchorEditor
- code: src/app/teach/components/CourseEditor.tsx#CourseEditor
- code: src/app/teach/components/CourseActionMenu.tsx#CourseActionMenu
- decision: D-496
- test: src/app/teach/components/CertificateSettings.test.tsx › CertificateSettings loaded state › switches to custom mode and shows the anchor editor once an upload exists
- test: src/app/teach/components/CertificateSettings.test.tsx › CertificateSettings loaded state › saves configuration via PUT
- test: src/app/teach/components/CertificateSettings.branches.test.tsx › CertificateSettings — preview › POSTs the config to the preview endpoint and renders the result
- test: src/app/teach/components/CertAnchorEditor.test.tsx › CertAnchorEditor › adds a default anchor when a field checkbox is toggled on

### S-035-10 Non-entitled owner sees upgrade prompt in CertificateSettings

Role: teacher-owner
Given `CertificateSettings` mounted in `CourseEditor` when `useFeature(FEATURES.COURSE_CERTIFICATE).allowed` is `false` (never `admin`, because `resolveValue` returns `adminValue = true` for `admin`)
When the drawer opens
Then `CertificateSettings` renders the locked upgrade card linking to `/pricing` without fetching config or issued certificates
Evidence:

- code: src/app/teach/components/CertificateSettings.tsx#CertificateSettings
- code: src/lib/entitlements-core.ts#resolveValue
- test: src/app/teach/components/CertificateSettings.test.tsx › CertificateSettings locked state › shows an upgrade prompt when course_certificate is not entitled

### S-035-11 Unauthenticated caller is rejected with 401

Role: anonymous
Given an unauthenticated caller
When they call any of the five `/api/courses/{id}/certificate*` config endpoints
Then `requireAuth` inside `requireCertOwner` rejects the request with 401
Evidence:

- code: src/lib/cert-config.ts#requireCertOwner

## Endpoints

| Method & Path                                  | Purpose                                              |
| ---------------------------------------------- | ---------------------------------------------------- |
| GET /api/courses/{id}/certificate              | Read course certificate configuration                |
| PUT /api/courses/{id}/certificate              | Upsert course certificate configuration and log edit |
| POST /api/courses/{id}/certificate/upload      | Upload PNG logo/signature (≤2MB) or template (≤10MB) |
| GET /api/courses/{id}/certificate/template-url | Presign 1h R2 URL for an uploaded custom template    |
| POST /api/courses/{id}/certificate/preview     | Render an inline sample PDF from submitted config    |

## UI surfaces

- **teacher-owner, admin:** In `CourseEditor` (`src/app/teach/courses/[id]`), `CourseActionMenu` renders the certificate tile when `isOwner` (`user?.role === "admin" || !course.ownerId || course.ownerId === user?.id`), opening a `ModernFormDrawer` with `CertificateSettings` (`src/app/teach/components/CertificateSettings.tsx`); when `useFeature(FEATURES.COURSE_CERTIFICATE).allowed` is true, custom mode dynamically loads `CertAnchorEditor` (`src/app/teach/components/CertAnchorEditor.tsx`).
  Evidence:
  - code: src/app/teach/components/CourseEditor.tsx#CourseEditor
  - code: src/app/teach/components/CourseActionMenu.tsx#CourseActionMenu
  - code: src/app/teach/components/CertificateSettings.tsx#CertificateSettings
  - code: src/app/teach/components/CertAnchorEditor.tsx#CertAnchorEditor
- **student, co-teacher, teacher, anonymous:** None — `CourseActionMenu` hides the tile when `!isOwner` (and `student`/`teacher`/`anonymous` cannot access `/teach/courses/[id]`).

## Data

- `CourseCertConfig`

## Open questions

- **OQ-035-1:** `requireCertOwner` throws `AuthError(403, "Course not found")` when `course` does not exist instead of 404, contradicting `.agents/skills/rbac/SKILL.md` rule 6 ("A row the viewer may not know about returns 404, not 403"). (Separately, `.agents/skills/entitlements/SKILL.md` drifts by listing `course_certificate` under `requireFeatureForTier`, whereas `requireCertOwner` intentionally uses `requireFeature` per `D-124`.) Tracked in #82.
  Evidence:
  - code: src/lib/cert-config.ts#requireCertOwner
- **OQ-035-2:** A course owner whose plan drops below Ultra gets 403 `FEATURE_LOCKED` on every certificate route — including `PUT` to disable certificates, `GET /issued`, and `POST /revoke-request` — and `CertificateSettings` shows only the locked upgrade card, contradicting the `CLAUDE.md` invariant ("the disable/clear path is always open") and blocking `D-263` owner transfer to a non-Ultra recipient (`CERT_ENABLED_WITH_STUDENTS`) unless an `admin` (who bypasses `requireCertOwner` and `requireFeature`) disables certificates first. Tracked in #83.
  Evidence:
  - code: src/lib/cert-config.ts#requireCertOwner
  - code: src/app/teach/components/CertificateSettings.tsx#CertificateSettings
  - code: src/lib/owner-transfer-core.ts#evaluateTransfer
  - decision: D-263
- **OQ-035-4:** `getCertAssetUrl` catches `NoSuchKey` from `getSignedUrl`, but `getSignedUrl` signs locally with no network call, so the 404 branch in `GET /api/courses/{id}/certificate/template-url` is unreachable in production and a missing R2 object returns 200 with a broken presigned URL. Tracked in #85.
  Evidence:
  - code: src/utils/cert-storage.ts#getCertAssetUrl
  - code: src/app/api/courses/[id]/certificate/template-url/route.ts#GET
