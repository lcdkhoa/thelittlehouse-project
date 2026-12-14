# F-062 Image & Audio Uploads

Domain: Media
Status: as-is (verified 2026-12-14)

## Summary

Teachers and admins upload images via `POST /api/media/upload-image` (server-side Cloudinary upload, `IMAGE_MAX_BYTES = 15 MB` after client-side `compressImageIfNeeded`, `D-369`), and upload audio via `POST /api/media/audio-upload-url` (10-minute presigned R2 `PUT` URL, `AUDIO_MIME_EXT` allowlist, `UPLOADING` row) followed by `POST /api/media/assets/{id}/complete` (idempotent `READY` transition). Storage quota (`assertStorageWithin` on `storage_max_mb` summing `MediaAsset` + `LessonAttachment` via `usedBytesForOwner`, including trashed bytes, `D-331`) and `audio_upload_max_mb` resolve on the course owner's `effectiveTier` for course-scoped uploads (`isCourseTeacher` required) and on the actor's `effectiveTier` for unattached/bank uploads, with `admin` bypassing both. `POST /api/media/assets/{id}/replace` swaps `VIDEO` or `AUDIO` bits from a newly uploaded asset `B` onto `A` in one transaction, re-pointing SQL references, moving `B`'s transcript fields onto `A` (`D-395`), and archiving `A`'s previous bits into a trashed `MediaAsset`.

## Roles

| Role          | Access                                                                                                                              |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-062-2 (`403` on all four upload/complete/replace routes; `/teach/multimedia` guarded by `notFound()`)                         |
| teacher-owner | see S-062-1, S-062-3, S-062-4, S-062-5, S-062-6, S-062-8, S-062-9, S-062-10, S-062-11, S-062-12, S-062-13, S-062-14                 |
| co-teacher    | see S-062-7, S-062-8, S-062-11 (`isCourseTeacher` allows course-scoped audio upload & `complete`; `replace` returns `404`)          |
| admin         | see S-062-1, S-062-3, S-062-5, S-062-8, S-062-10, S-062-12, S-062-13, S-062-14 (bypasses size, storage quota, and ownership checks) |
| teacher       | see S-062-1, S-062-5, S-062-7, S-062-9, S-062-11 (`403` on unowned course upload; `404` on unowned asset `complete` or `replace`)   |
| anonymous     | see S-062-2 (`401` pinned on `upload-image`; `401` unpinned on `audio-upload-url`, `complete`, and `replace`)                       |

## Rules

- **BR-062-1:** `POST /api/media/upload-image` runs `requireAuth(req)` (`401`) → `user.role === "student"` (`403`) → `req.formData()` file presence + `image/*` MIME (`400`) → `file.size > IMAGE_MAX_BYTES` (`15 MB`, `413` `"errors.field.imageTooLarge"`, `D-369`) → `assertStorageWithin` for non-admin on the actor's `effectiveTier` (`courseId = null` — "Known gap", charging co-teachers' uploads to themselves) → `cloudinary.uploader.upload` under the public `courses/` folder with a server-built `public_id` (`` `${Date.now()}-${randomUUID().slice(0, 8)}` ``, `file.name` unused; `D-498`, `#72`) → `createMediaAsset({ kind: "IMAGE", provider: "CLOUDINARY", status: "READY", courseId: null, name: file.name })`. If `createMediaAsset` throws, the Cloudinary object is not rolled back.
  Evidence:
  - decision: D-369
  - endpoint: POST /api/media/upload-image
  - code: src/app/api/media/upload-image/route.ts#POST
  - code: src/lib/image-compress.ts#IMAGE_MAX_BYTES
  - test: src/app/api/media/upload-image/route.test.ts › POST /api/media/upload-image › uploads and returns url + dimensions
  - test: src/app/api/media/upload-image/route.test.ts › POST /api/media/upload-image › returns 413 for an image over 15MB, with an i18n key not an English sentence
  - test: src/app/api/media/upload-image/route.test.ts › POST /api/media/upload-image › uses server-built public_id ignoring evil filename while keeping file.name in createMediaAsset
- **BR-062-2:** `POST /api/media/audio-upload-url` runs `requireAuth(req)` (`401`) → `user.role === "student"` (`403`) → `audioUploadUrlBodySchema.parse(await req.json())` (`400` on invalid schema; `500` on malformed JSON) → `AUDIO_MIME_EXT` check (`mp3`, `m4a`, `wav`, `ogg`; `400` otherwise) → `courseId` check (`404` missing course, `403` if `!isCourseTeacher`, `audio_upload_max_mb` on course owner's `effectiveTier`; else actor's `effectiveTier`; `admin` uncapped) → `size > capMb * 1024 * 1024` (`413`) → `assertStorageWithin` for non-admin → `presignAudioPut` (600s TTL) + `createMediaAsset({ kind: "AUDIO", provider: "R2", status: "UPLOADING" })`, registering `url = publicUrl` **before** any bytes are PUT. Audio is served from the public R2 domain behind an unguessable random key with no signed GET (`D-192`), so locked learners can replay a known URL.
  Evidence:
  - decision: D-192
  - decision: D-219
  - endpoint: POST /api/media/audio-upload-url
  - code: src/app/api/media/audio-upload-url/route.ts#POST
  - code: src/lib/auth.ts#isCourseTeacher
  - code: src/utils/cloudflare-bucket.ts#presignAudioPut
  - test: src/app/api/media/audio-upload-url/route.test.ts › POST /api/media/audio-upload-url › resolves the cap on the course owner's tier for a course-scoped upload
  - test: src/app/api/media/audio-upload-url/route.test.ts › POST /api/media/audio-upload-url › resolves the cap on the owner's EFFECTIVE tier — an expired paid tier reads as free
- **BR-062-3:** `assertStorageWithin` (`src/lib/media-storage.ts`, see `F-055`) checks `usedBytesForOwner(ownerId) + addBytes <= capMb * 1024 * 1024` (`storage_max_mb` via `getLimitForTier`), summing `MediaAsset` (`status != "FAILED"`, including trashed rows) and `LessonAttachment` (`D-331`). Exceeding the cap throws `FeatureError("storage_max_mb", null, { limit, current, trashedMb })` → `403` `FEATURE_LOCKED` with `trashedMb` so the UI suggests emptying trash instead of upgrading.
  Evidence:
  - decision: D-331
  - code: src/lib/media-storage.ts#assertStorageWithin
  - code: src/lib/media-storage.ts#usedBytesForOwner
  - code: src/lib/api-helpers.ts#handleApiError
  - test: src/app/api/media/upload-image/route.test.ts › POST /api/media/upload-image › enforces storage quota on effective free tier when actor session is ultra past grace (8d expired)
- **BR-062-4:** `POST /api/media/assets/{id}/complete` runs `requireAuth(req)` (`401`) → `user.role === "student"` (`403`) → `canManageAsset` (`404`) → `asset.kind !== "AUDIO"` (`400` `"errors.media.completeAudioOnly"`) → `!asset.url` (`409` `"errors.media.completeNoBits"`, reachable only for legacy/backfilled rows because `audio-upload-url` sets `url = publicUrl` at creation). It idempotently transitions `UPLOADING` or `FAILED` to `READY` with no proof the object exists in R2, skipping the DB write when already `READY` (`D-395`).
  Evidence:
  - decision: D-395
  - endpoint: POST /api/media/assets/{id}/complete
  - code: src/app/api/media/assets/[id]/complete/route.ts#POST
  - code: src/lib/auth.ts#isCourseTeacher
  - test: src/app/api/media/assets/[id]/complete/route.test.ts › POST /api/media/assets/[id]/complete › gọi lại trên row ĐÃ READY vẫn 200 và không ghi DB thêm lần nữa
- **BR-062-5:** `POST /api/media/assets/{id}/replace` runs `requireAuth(req)` (`401`) → `user.role === "student"` (`403`) → `replaceAssetBodySchema.parse` (`newAssetId`) → checks `user.role === "admin" || asset.ownerId === user.id` on **both** `A` and `B` (`404` otherwise; co-teachers are rejected) → rejects `A.kind === "IMAGE"` (`400`), kind mismatch (`400`), unready `B` (`400`, using `Boolean(B.url)` for `AUDIO` — always true for current rows — and `B.status === "READY"` for `VIDEO`), or trashed `A`/`B` (`409` `"ASSET_TRASHED"`). Inside one `$transaction`, it re-points SQL references (`Lesson.bunnyVideoId`/`videoUrl` or `Lesson.audioUrl`, `Question`/`QuestionOption`/`BankQuestion`/`BankQuestionOption.mediaUrl`), deletes `B`, updates `A` with `B`'s bits and transcript fields (`D-395`), and if any handle (`bunnyVideoId`, `url`, `providerKey`) changed, inserts a trashed archive row `"${A.name} (bản trước)"` holding `A`'s previous bits and transcript (`deletedAt = now`, `deletedById = user.id`). Because `bunnyVideoId` and `url` are `@unique`, two distinct rows can never share them (only `providerKey` can collide); passing `newAssetId === id` deletes `B` (`= A`), then `update(A)` throws `P2025` → `404` `"Resource not found"` and rolls back (`D-395`). `replace` does not update `A.usageKey` or `MediaBodyRef`.
  Evidence:
  - decision: D-395
  - endpoint: POST /api/media/assets/{id}/replace
  - code: src/app/api/media/assets/[id]/replace/route.ts#POST
  - test: src/app/api/media/assets/[id]/replace/route.test.ts › POST /api/media/assets/[id]/replace › re-points references, deletes B, then copies B's bits onto A
  - test: src/app/api/media/assets/[id]/replace/route.test.ts › transcript đi theo bits khi thay tệp › row lưu trữ giữ transcript CŨ của A, vì nó đang giữ bits cũ của A

## Scenarios

### S-062-1 Teacher or admin uploads an image within 15 MB and storage quota

Role: teacher-owner, admin, teacher
Given an authenticated `teacher` (with available `storage_max_mb`) or `admin`
When posting a valid `image/*` file `<= 15 MB` (`IMAGE_MAX_BYTES`) to `POST /api/media/upload-image`
Then Cloudinary stores the image under `courses/` with a server-built `public_id` (`D-498`, `#72`), `createMediaAsset` creates a `READY` `IMAGE` row with `courseId = null` and `name: file.name`, and `200` returns `{ url, publicId, width, height }`
Evidence:

- decision: D-369
- code: src/app/api/media/upload-image/route.ts#POST
- test: src/app/api/media/upload-image/route.test.ts › POST /api/media/upload-image › uploads and returns url + dimensions
- test: src/app/api/media/upload-image/route.test.ts › POST /api/media/upload-image › vẫn nhận ảnh đúng 15 MB (biên là <=, không phải <)
- test: src/app/api/media/upload-image/route.test.ts › POST /api/media/upload-image › uses server-built public_id ignoring evil filename while keeping file.name in createMediaAsset

### S-062-2 Student or anonymous caller rejected on image/audio upload, complete, and replace

Role: anonymous, student
Given an unauthenticated visitor or an authenticated `student`
When calling `POST /api/media/upload-image`, `POST /api/media/audio-upload-url`, `POST /api/media/assets/{id}/complete`, or `POST /api/media/assets/{id}/replace`
Then `student` receives `403`, and `anonymous` receives `401` (pinned on `upload-image`, unpinned on the other three routes)
Evidence:

- code: src/app/api/media/upload-image/route.ts#POST
- code: src/app/api/media/audio-upload-url/route.ts#POST
- code: src/app/api/media/assets/[id]/complete/route.ts#POST
- code: src/app/api/media/assets/[id]/replace/route.ts#POST
- test: src/app/api/media/upload-image/route.test.ts › POST /api/media/upload-image › forbids a student (403)
- test: src/app/api/media/upload-image/route.test.ts › POST /api/media/upload-image › maps a 401 from requireAuth
- test: src/app/api/media/audio-upload-url/route.test.ts › POST /api/media/audio-upload-url › rejects students
- test: src/app/api/media/assets/[id]/complete/route.test.ts › POST /api/media/assets/[id]/complete › học sinh bị 403
- test: src/app/api/media/assets/[id]/replace/route.test.ts › POST /api/media/assets/[id]/replace › refuses a student

### S-062-3 Image upload validation rejects missing file, non-image, and >15 MB

Role: teacher-owner, admin
Given an authenticated `teacher` or `admin` calling `POST /api/media/upload-image`
When omitting `file`, sending a non-`image/*` MIME type, or sending a file `> 15 MB`
Then the route returns `400` `"No file provided"`, `400` `"Only image files are allowed"`, or `413` `"errors.field.imageTooLarge"`
Evidence:

- code: src/app/api/media/upload-image/route.ts#POST
- test: src/app/api/media/upload-image/route.test.ts › POST /api/media/upload-image › returns 400 when no file is provided
- test: src/app/api/media/upload-image/route.test.ts › POST /api/media/upload-image › rejects a non-image (400)
- test: src/app/api/media/upload-image/route.test.ts › POST /api/media/upload-image › returns 413 for an image over 15MB, with an i18n key not an English sentence

### S-062-4 Storage quota and grace period enforced via effectiveTier

Role: teacher-owner
Given a `teacher` whose paid tier is within the 7-day grace window vs past grace (8d expired)
When calling `POST /api/media/upload-image` or `POST /api/media/audio-upload-url`
Then within grace the paid `storage_max_mb` cap applies, whereas past grace `effectiveTier` falls back to `"free"` and exceeding the cap throws `FeatureError` → `403` `FEATURE_LOCKED` with `trashedMb`
Evidence:

- code: src/app/api/media/upload-image/route.ts#POST
- code: src/app/api/media/audio-upload-url/route.ts#POST
- code: src/lib/media-storage.ts#assertStorageWithin
- test: src/app/api/media/upload-image/route.test.ts › POST /api/media/upload-image › enforces storage quota on effective free tier when actor session is ultra past grace (8d expired)
- test: src/app/api/media/upload-image/route.test.ts › POST /api/media/upload-image › keeps ultra storage tier when actor session is within the 7-day grace period (3d expired)

### S-062-5 Audio upload URL validates MIME type and tier size cap

Role: teacher-owner, admin, teacher
Given an authenticated `teacher` or `admin` calling `POST /api/media/audio-upload-url`
When sending an unsupported `contentType`, a `size` above `audio_upload_max_mb`, or a valid audio request (`mp3`/`m4a`/`wav`/`ogg`)
Then unsupported types return `400`, oversized files return `413` (bypassed for `admin`), and valid requests create an `UPLOADING` `R2` `AUDIO` row and return `{ uploadUrl, publicUrl, key, assetId }` with a 600s presigned PUT URL
Evidence:

- code: src/app/api/media/audio-upload-url/route.ts#POST
- test: src/app/api/media/audio-upload-url/route.test.ts › POST /api/media/audio-upload-url › rejects a non-audio content type
- test: src/app/api/media/audio-upload-url/route.test.ts › POST /api/media/audio-upload-url › rejects a file over the tier cap
- test: src/app/api/media/audio-upload-url/route.test.ts › POST /api/media/audio-upload-url › returns a presigned url for a valid request

### S-062-6 Course-scoped audio upload resolves cap on course owner's effectiveTier

Role: teacher-owner
Given a course-scoped `POST /api/media/audio-upload-url` (`courseId` set)
When the course owner's tier is active vs expired past grace
Then `audio_upload_max_mb` and `storage_max_mb` resolve against the course owner's `effectiveTier` (assigning `MediaAsset.ownerId = course.ownerId`)
Evidence:

- decision: D-219
- code: src/app/api/media/audio-upload-url/route.ts#POST
- test: src/app/api/media/audio-upload-url/route.test.ts › POST /api/media/audio-upload-url › resolves the cap on the course owner's tier for a course-scoped upload
- test: src/app/api/media/audio-upload-url/route.test.ts › POST /api/media/audio-upload-url › resolves the cap on the owner's EFFECTIVE tier — an expired paid tier reads as free

### S-062-7 Missing course returns 404 and non-team teacher returns 403 on audio-upload-url

Role: co-teacher, teacher
Given a `teacher` requesting `POST /api/media/audio-upload-url` with a `courseId`
When the course does not exist vs the caller is not `isCourseTeacher` (whereas an `ACCEPTED` co-teacher passes)
Then missing course returns `404` `"Course not found"` and non-team teacher returns `403` `"You do not have permission for this course"`
Evidence:

- code: src/app/api/media/audio-upload-url/route.ts#POST
- code: src/lib/auth.ts#isCourseTeacher
- test: src/app/api/media/audio-upload-url/route.test.ts › POST /api/media/audio-upload-url › 404s when the course is not found
- test: src/app/api/media/audio-upload-url/route.test.ts › POST /api/media/audio-upload-url › rejects a teacher who is not owner or co-teacher of the course (403)

### S-062-8 Completing an audio upload transitions UPLOADING/FAILED to READY idempotently

Role: teacher-owner, co-teacher, admin
Given an `AUDIO` asset with `url` set and `canManageAsset` satisfied (owner, `ACCEPTED` co-teacher, or `admin`)
When calling `POST /api/media/assets/{id}/complete`
Then `UPLOADING` or `FAILED` updates to `READY`, and calling it again when already `READY` returns `200` `{ status: "READY" }` without an extra DB write
Evidence:

- decision: D-395
- code: src/app/api/media/assets/[id]/complete/route.ts#POST
- code: src/lib/auth.ts#isCourseTeacher
- test: src/app/api/media/assets/[id]/complete/route.test.ts › POST /api/media/assets/[id]/complete › chủ khoá đóng dấu READY được
- test: src/app/api/media/assets/[id]/complete/route.test.ts › POST /api/media/assets/[id]/complete › trợ giảng ACCEPTED cũng đóng dấu được
- test: src/app/api/media/assets/[id]/complete/route.test.ts › POST /api/media/assets/[id]/complete › gọi lại trên row ĐÃ READY vẫn 200 và không ghi DB thêm lần nữa
- test: src/app/api/media/assets/[id]/complete/route.test.ts › POST /api/media/assets/[id]/complete › row đang FAILED cũng được kéo về READY khi bits đã có thật

### S-062-9 Complete rejects non-AUDIO (400), missing url (409), and unauthorized/missing asset (404)

Role: teacher-owner, teacher
Given a call to `POST /api/media/assets/{id}/complete`
When the asset is missing or unowned (`404`), `kind !== "AUDIO"` (`400`), or `url` is null (`409`; reachable only for legacy/backfilled rows — the cited `409` test is hollow for current rows because `audio-upload-url` sets `url` at creation)
Then the route returns the corresponding error status without mutating the row
Evidence:

- code: src/app/api/media/assets/[id]/complete/route.ts#POST
- test: src/app/api/media/assets/[id]/complete/route.test.ts › POST /api/media/assets/[id]/complete › giáo viên không thuộc đội nào bị 404
- test: src/app/api/media/assets/[id]/complete/route.test.ts › POST /api/media/assets/[id]/complete › VIDEO bị 400 — vòng đời đó thuộc về Bunny
- test: src/app/api/media/assets/[id]/complete/route.test.ts › POST /api/media/assets/[id]/complete › chưa có url ⇒ 409, vì chưa có bits nào để mà sẵn sàng

### S-062-10 Replacing VIDEO or AUDIO re-points SQL refs and archives old bits to trash

Role: teacher-owner, admin
Given active `VIDEO` or `AUDIO` asset `A` and ready replacement `B` of the same kind (both owned by caller or caller is `admin`)
When calling `POST /api/media/assets/{id}/replace` with `{ newAssetId: B.id }`
Then inside one transaction SQL refs (`Lesson`, `Question`, `QuestionOption`, `BankQuestion`, `BankQuestionOption`) move from `A` to `B`'s handles, `B` is deleted, `A` receives `B`'s bits and transcript fields, and `A`'s previous bits + transcript are archived as a trashed `MediaAsset` (`deletedAt` set)
Evidence:

- decision: D-395
- code: src/app/api/media/assets/[id]/replace/route.ts#POST
- test: src/app/api/media/assets/[id]/replace/route.test.ts › POST /api/media/assets/[id]/replace › re-points references, deletes B, then copies B's bits onto A
- test: src/app/api/media/assets/[id]/replace/route.test.ts › POST /api/media/assets/[id]/replace › re-points AUDIO references and cleans up the old provider object
- test: src/app/api/media/assets/[id]/replace/route.test.ts › transcript đi theo bits khi thay tệp › row lưu trữ giữ transcript CŨ của A, vì nó đang giữ bits cũ của A

### S-062-11 Replace ownership check rejects non-owners (including co-teachers) with 404

Role: teacher-owner, co-teacher, teacher
Given an asset `A` or `B` whose `ownerId !== user.id` and `user.role !== "admin"` (including a course `ACCEPTED` co-teacher)
When calling `POST /api/media/assets/{id}/replace`
Then the route returns `404` `"Asset not found"` because `replace` checks `asset.ownerId === user.id` rather than `canManageAsset`
Evidence:

- code: src/app/api/media/assets/[id]/replace/route.ts#POST
- test: src/app/api/media/assets/[id]/replace/route.test.ts › POST /api/media/assets/[id]/replace › refuses when the requester does not own A
- test: src/app/api/media/assets/[id]/replace/route.test.ts › POST /api/media/assets/[id]/replace › 404s when asset A does not exist

### S-062-12 Replace rejects IMAGE, kind mismatch, unready B, and trashed A or B

Role: teacher-owner, admin
Given a call to `POST /api/media/assets/{id}/replace`
When `A` is `IMAGE` (`400`), `A.kind !== B.kind` (`400`), `B` is not ready (`400`; for `AUDIO`, `Boolean(B.url)` is always true on current rows), or either `A` or `B` has `deletedAt != null` (`409` `"ASSET_TRASHED"`)
Then the transaction never runs and the error status is returned
Evidence:

- code: src/app/api/media/assets/[id]/replace/route.ts#POST
- test: src/app/api/media/assets/[id]/replace/route.test.ts › POST /api/media/assets/[id]/replace › rejects an IMAGE replace (Phase 2)
- test: src/app/api/media/assets/[id]/replace/route.test.ts › POST /api/media/assets/[id]/replace › rejects a kind mismatch
- test: src/app/api/media/assets/[id]/replace/route.test.ts › POST /api/media/assets/[id]/replace › rejects when a VIDEO replacement is not READY
- test: src/app/api/media/assets/[id]/replace/route.test.ts › POST /api/media/assets/[id]/replace › từ chối khi A hoặc B đang ở thùng rác

### S-062-13 Replacing an asset with itself returns 404 and rolls back; nothing archived

Role: teacher-owner, admin
Given an active `VIDEO` or `AUDIO` asset `A`
When calling `POST /api/media/assets/{id}/replace` with `{ newAssetId: A.id }`
Then inside the transaction `delete(B)` deletes `A`, `update(A)` throws `P2025`, `handleApiError` returns `404` `"Resource not found"`, and the transaction rolls back (`D-395`: `"Thay tệp bằng CHÍNH NÓ ném P2025 và transaction cuộn ngược"` — no test pins self-replace); the mock dedupe tests (`A và B trùng bunnyVideoId…`, `bits không đổi gì…`) are hollow because `@unique` prevents two distinct rows from sharing `bunnyVideoId` or `url`
Evidence:

- decision: D-395
- code: src/app/api/media/assets/[id]/replace/route.ts#POST
- code: src/lib/api-helpers.ts#handleApiError

### S-062-14 MediaUploadDialog supports single and bulk uploads with pre-compression and quota check

Role: teacher-owner, admin
Given `MediaUploadDialog` opened from `MediaManager` on `/teach/multimedia`
When the user selects single or bulk (`AUDIO`/`IMAGE`, rejecting bulk `VIDEO`) files
Then `pickFiles` pre-compresses images via `compressImageIfNeeded` before displaying sizes, checks `totalBytes <= remainingBytes` for non-admins, and uploads each file sequentially via `uploadImageFile` / `uploadAudioFile` / `uploadVideoFile`
Evidence:

- decision: D-246
- code: src/components/Media/MediaUploadDialog.tsx#MediaUploadDialog
- code: src/components/Media/upload-helpers.ts#uploadAudioFile
- code: src/components/Media/upload-helpers.ts#uploadImageFile

## Endpoints

| Method & Path                        | Purpose                                                          |
| ------------------------------------ | ---------------------------------------------------------------- |
| POST /api/media/upload-image         | Upload image to Cloudinary and register READY MediaAsset         |
| POST /api/media/audio-upload-url     | Issue presigned R2 PUT URL for audio and register UPLOADING row  |
| POST /api/media/assets/{id}/complete | Idempotently mark an uploaded AUDIO MediaAsset as READY          |
| POST /api/media/assets/{id}/replace  | Swap VIDEO/AUDIO bits from replacement asset and archive old one |

## UI surfaces

- **teacher-owner / teacher / admin:** `MediaUploadDialog` mounted in `/teach/multimedia` (`MediaManager`) for single and bulk uploads; `ImagePickerDialog` and `MediaSourceDialog` (`upload-helpers.ts`) for single image/audio uploads in `LessonEditor`, `QuizEditor`, `BlockEditor`, `CourseEditor`, `CourseBackgroundPicker`, and `MediaManager` replace flow.
  Evidence:
  - code: src/components/Media/MediaUploadDialog.tsx#MediaUploadDialog
  - code: src/components/Media/upload-helpers.ts#uploadAudioFile
  - code: src/app/teach/multimedia/MediaManager.tsx#MediaManager
- **student / anonymous:** None — `POST /api/media/upload-image` returns `403`/`401` (student avatars use `/api/account/avatar` in `ProfileTicket`).
  Evidence:
  - code: src/app/account/components/ProfileTicket.tsx#ProfileTicket

## Data

- `MediaAsset`
- `MediaKind`
- `MediaProvider`
- `MediaStatus`

## Open questions

- **OQ-062-1:** `POST /api/media/assets/{id}/replace` restricts ownership to `asset.ownerId === user.id || user.role === "admin"`, rejecting `ACCEPTED` co-teachers with `404` — contradicting `D-395` (`"(2) trợ giảng bị 404 với tệp của chủ khoá vì cả ba handler so asset.ownerId !== user.id trong khi createMediaAsset gán ownerId = chủ khoá — nay đi qua canManageAsset"`). Tracked in #131.
  Evidence:
  - decision: D-395
  - code: src/app/api/media/assets/[id]/replace/route.ts#POST
- **OQ-062-2:** Swapping `A.url` → `B.url` in `POST /api/media/assets/{id}/replace` leaves `MediaAsset.usageKey` and `MediaBodyRef` on the old URL — contradicting the `usageKey = mediaUsageKey(url)` invariant in `prisma/schema.prisma` (`"Khoá chuẩn hoá (mediaUsageKey) để join với MediaBodyRef"`) and `createMediaAsset`, while `syncBodyMediaRefs` binds by stored `usageKey` and R2 body embeds are never re-pointed and break when the archive row is purged. Tracked in #132.
  Evidence:
  - code: src/app/api/media/assets/[id]/replace/route.ts#POST
  - code: src/lib/media-assets.ts#createMediaAsset
  - code: src/lib/media-body-refs.ts#syncBodyMediaRefs
