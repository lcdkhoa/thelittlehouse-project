# F-061 Media Library & Asset Metadata

Domain: Media
Status: as-is (verified 2026-12-12)

## Summary

`MediaAsset` rows track uploaded `VIDEO` (`BUNNY`), `AUDIO` (`R2`), and `IMAGE` (`CLOUDINARY`) files with live usage counting (`countUsage`, `findUsage`, `usedMediaKeys`) across SQL reference columns and `MediaBodyRef` (`mediaUsageKey` normalization + `bodyIndexComplete` safety fuse). `GET /api/media/assets` lists paginated (`PAGE_SIZE = 24`) non-trashed (or `?trashed=1`) assets scoped to `ownerId = user.id` for teachers and unscoped for admins (`D-196`), returning `usedBytes`, `trashedBytes`, `trashedCount`, and scope-only `facets.courses`. `GET` and `PATCH /api/media/assets/{id}` authorize via `canManageAsset` (owner, `ACCEPTED` co-teacher when `courseId != null`, or admin), returning `404` for missing or unauthorized assets (`D-196`, `D-395`) and viewer-gated usage refs (`refs` + `hiddenCount`). Teachers manage the library at `/teach/multimedia` (`MediaManager`) and reuse assets via `MediaLibraryPicker` inside `MediaSourceDialog` and `ImagePickerDialog`.

## Roles

| Role          | Access                                                                                                                                                               |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-061-2, S-061-14 (403 on `/api/media/assets*`; `notFound()` on `/teach/multimedia`; may only open `ImagePickerDialog` for avatar with `showLibrary={false}`)    |
| teacher-owner | see S-061-1, S-061-3, S-061-4, S-061-5, S-061-6, S-061-7, S-061-8, S-061-9, S-061-11, S-061-12, S-061-13, S-061-15                                                   |
| co-teacher    | see S-061-1, S-061-10, S-061-15 (list API scopes by `ownerId`, so co-teachers do not see owner assets in `/teach/multimedia`, but `canManageAsset` allows ID access) |
| admin         | see S-061-1, S-061-3, S-061-4, S-061-5, S-061-6, S-061-7, S-061-8, S-061-9, S-061-11, S-061-12, S-061-13, S-061-15 (unscoped list & full usage visibility, `D-196`)  |
| teacher       | see S-061-1, S-061-7, S-061-10 (own assets only; `404` on another teacher's asset outside their teaching team)                                                       |
| anonymous     | see S-061-2 (`401` unpinned on `/api/media/assets*`; `notFound()` on `/teach/multimedia`)                                                                            |

## Rules

- **BR-061-1:** `GET /api/media/assets` runs `requireAuth(req)` (`401`) → `user.role === "student"` (`403`), scopes `where` and `facets.courses` by `ownerId = user.id` unless `user.role === "admin"` (`D-196`), filters `deletedAt` (`null` by default, `{ not: null }` when `trashed=1`), parses `kind`/`courseId` CSV, `status`, `q`, `from`/`to` (invalid dates ignored rather than `400`/`500`), and `page` (clamped `>= 1`, `PAGE_SIZE = 24`), and returns the **unsigned** `bunnyHlsUrl` ("canonical, storable form") for `url` and a signed `bunnySignedThumbUrl` (`D-194`) for `thumbnailUrl` on `VIDEO` assets.
  Evidence:
  - decision: D-194
  - decision: D-196
  - endpoint: GET /api/media/assets
  - code: src/app/api/media/assets/route.ts#GET
  - code: src/utils/bunny-stream.ts#bunnyHlsUrl
  - code: src/utils/bunny-stream.ts#bunnySignedThumbUrl
  - test: src/app/api/media/assets/route.test.ts › GET /api/media/assets › scopes a teacher to their own assets and attaches usage counts
  - test: src/app/api/media/assets/route.test.ts › GET /api/media/assets › lets an admin see every asset (no owner filter)
  - test: src/app/api/media/assets/route.test.ts › GET /api/media/assets › derives url/thumbnail/usedCount per asset kind and bunny linkage
- **BR-061-2:** `countUsage` and `usedMediaKeys` evaluate live usage per kind: `VIDEO` counts **only** `Lesson.bunnyVideoId` (never `Question.mediaUrl` or `MediaBodyRef`, see `F-013` / `F-015`); `AUDIO` counts `Lesson.audioUrl`, `Question.mediaUrl`, `QuestionOption.mediaUrl`, `BankQuestion.mediaUrl`, `BankQuestionOption.mediaUrl`, and `MediaBodyRef`; `IMAGE` counts `Question.mediaUrl`, `QuestionOption.mediaUrl`, `BankQuestion.mediaUrl`, `BankQuestionOption.mediaUrl`, `Course.coverImage`, `Course.bgImage`, `User.image`, `DiscussionMessage.imageUrl`, and `MediaBodyRef` (`mediaUsageKey` normalization). Storage quota (`usedBytesForOwner`, see `F-055`) shares the same `media_assets` + `lesson_attachments` truth. When `unusedOnly=1`, `GET /api/media/assets` checks `bodyIndexComplete` (`Lesson.bodyIndexedAt` and `BankQuestion.indexedAt` non-null in scope); if incomplete, it returns `0` rows with `indexIncomplete: true` rather than falsely marking unindexed assets as unused.
  Evidence:
  - endpoint: GET /api/media/assets
  - code: src/lib/media-usage.ts#countUsage
  - code: src/lib/media-usage.ts#usedMediaKeys
  - code: src/lib/media-usage.ts#bodyIndexComplete
  - code: src/lib/media-usage-key.ts#mediaUsageKey
  - test: src/app/api/media/assets/route.test.ts › GET /api/media/assets › unusedOnly › ảnh: cầu chì ĐÃ ĐÓNG ⇒ lọc bằng index + 8 cột SQL (pha C mở khoá bộ lọc này)
  - test: src/app/api/media/assets/route.test.ts › GET /api/media/assets › unusedOnly › ảnh: cầu chì CÒN MỞ ⇒ 0 dòng KÈM ghi chú, KHÔNG phải một danh sách sai
- **BR-061-3:** `GET /api/media/assets/{id}` and `PATCH /api/media/assets/{id}` run `requireAuth(req)` (`401`) → `user.role === "student"` (`403`) → `findUnique` + `canManageAsset(user, asset)` (`404` when missing or unauthorized; allows `admin`, `asset.ownerId === user.id`, or `ACCEPTED` co-teacher via `isCourseTeacher` when `asset.courseId != null`). `GET` omits `transcriptVtt` and filters `findUsage` refs through `gateCandidates` (returning `usage` + `usageHidden`, where `DiscussionMessage.imageUrl` is always counted only in `usageHidden`).
  Evidence:
  - decision: D-196
  - decision: D-395
  - endpoint: GET /api/media/assets/{id}
  - endpoint: PATCH /api/media/assets/{id}
  - code: src/app/api/media/assets/[id]/route.ts#GET
  - code: src/app/api/media/assets/[id]/route.ts#PATCH
  - code: src/lib/media-assets.ts#canManageAsset
  - code: src/lib/auth.ts#isCourseTeacher
  - code: src/lib/media-usage.ts#findUsage
  - test: src/app/api/media/assets/[id]/route.test.ts › quyền theo ĐỘI dạy (co-teacher) › GET: trợ giảng ACCEPTED đọc được tệp của chủ khoá
  - test: src/app/api/media/assets/[id]/route.test.ts › DELETE — chặn ảnh đang dùng (pha B) › GET truyền viewer của chính người gọi, không phải viewer hệ thống
- **BR-061-4:** `PATCH /api/media/assets/{id}` parses `req.json()` (malformed JSON returns `500` via `handleApiError`) against `mediaAssetPatchSchema` (`name` `1..300`, `description` `<= 2000 | null`, `transcript` `<= 20000 | null`). Omitting `transcript` leaves `transcript` and `transcriptSource` untouched; sending non-blank `transcript` stamps `transcriptSource = "manual"`, while `null` or whitespace-only clears both `transcript` and `transcriptSource` (`D-251`, `D-403`).
  Evidence:
  - decision: D-251
  - decision: D-403
  - endpoint: PATCH /api/media/assets/{id}
  - code: src/app/api/media/assets/[id]/route.ts#PATCH
  - test: src/app/api/media/assets/[id]/route.test.ts › PATCH /api/media/assets/[id] — transcript (D-251) › saves a transcript and stamps the source as manual
  - test: src/app/api/media/assets/[id]/route.test.ts › PATCH /api/media/assets/[id] — transcript (D-251) › leaves the transcript untouched by a name-only patch
- **BR-061-5:** `syncBodyMediaRefs` (`src/lib/media-body-refs.ts`) is the single writer for `MediaBodyRef` (`BODY`, `QUIZ`, `BANK` anchors) and performs late binding (`assetId = null` when no `MediaAsset` matches `usageKey` yet, linked later by `createMediaAsset`). `MediaBodyRef.lesson` and `MediaBodyRef.bankQuestion` use `onDelete: Cascade`, while `MediaBodyRef.asset` and `MediaAsset.course` / `owner` / `uploadedBy` use `onDelete: SetNull` (so deleting a `Course`, see `F-021`, clears `MediaAsset.courseId` and revokes co-teacher `canManageAsset` access).
  Evidence:
  - code: src/lib/media-body-refs.ts#syncBodyMediaRefs
  - code: src/lib/media-assets.ts#createMediaAsset
  - test: src/lib/media-body-refs.test.ts › syncBodyMediaRefs › ghi lại bằng deleteMany + createMany TRONG MỘT transaction, neo theo source
  - test: src/lib/media-assets.test.ts › createMediaAsset — late binding (spec §7) › nối assetId cho ref đã ghi TRƯỚC khi có asset — thiếu bước này là bẫy 'index rỗng ⇒ Chưa dùng'

## Scenarios

### S-061-1 Teacher lists own active assets; admin lists all assets

Role: teacher-owner, co-teacher, admin, teacher
Given an authenticated `teacher` or `admin`
When calling `GET /api/media/assets`
Then `teacher` receives `200` with only `ownerId = user.id` active (`deletedAt = null`) assets (excluding co-taught course assets owned by another teacher), `admin` receives all active assets with `usedBytes: 0` and `trashedBytes: 0`, and `usedBytes` for teachers comes from `usedBytesForOwner(user.id)`
Evidence:

- decision: D-196
- code: src/app/api/media/assets/route.ts#GET
- test: src/app/api/media/assets/route.test.ts › GET /api/media/assets › scopes a teacher to their own assets and attaches usage counts
- test: src/app/api/media/assets/route.test.ts › GET /api/media/assets › lets an admin see every asset (no owner filter)

### S-061-2 Student or anonymous caller rejected on media library routes

Role: anonymous, student
Given an unauthenticated visitor or an authenticated `student`
When calling `GET /api/media/assets`, `GET /api/media/assets/{id}`, or `PATCH /api/media/assets/{id}` (or visiting `/teach/multimedia`)
Then `student` receives `403`, `anonymous` receives `401` (unpinned by route tests; enforced by `requireAuth`), and `TeachMultimediaPage` invokes `notFound()`
Evidence:

- code: src/app/api/media/assets/route.ts#GET
- code: src/app/api/media/assets/[id]/route.ts#GET
- code: src/app/teach/multimedia/page.tsx#TeachMultimediaPage
- test: src/app/api/media/assets/route.test.ts › GET /api/media/assets › refuses a student
- test: src/app/api/media/assets/[id]/route.test.ts › role gate on GET/PATCH › GET returns 403 for a student
- test: src/app/api/media/assets/[id]/route.test.ts › role gate on GET/PATCH › PATCH returns 403 for a student

### S-061-3 Query filters, invalid dates, pagination clamping, and scope-only course facets

Role: teacher-owner, admin
Given an authenticated `teacher` or `admin` calling `GET /api/media/assets`
When passing CSV `kind`/`courseId`, `status`, `q`, valid or invalid `from`/`to` dates, and `page`
Then invalid `from`/`to` params are silently ignored, `page` clamps to `>= 1` (`PAGE_SIZE = 24`), `trashed=1` switches `deletedAt` to `{ not: null }`, and `facets.courses` is queried on `scope` alone so filters and trash state do not shrink course options
Evidence:

- code: src/app/api/media/assets/route.ts#GET
- test: src/app/api/media/assets/route.test.ts › GET /api/media/assets › accepts kind and courseId as CSV (and repeated keys)
- test: src/app/api/media/assets/route.test.ts › GET /api/media/assets › from không hợp lệ bị bỏ qua, không thành 500
- test: src/app/api/media/assets/route.test.ts › GET /api/media/assets › facet khoá học KHÔNG bị bó theo trục thùng rác, để danh sách lọc không co lại

### S-061-4 unusedOnly filter respects bodyIndexComplete safety fuse

Role: teacher-owner, admin
Given an authenticated `teacher` or `admin` calling `GET /api/media/assets` with `unusedOnly=1`
When `bodyIndexComplete` is `true` vs `false`
Then when `true` the query excludes assets referenced by SQL columns or `MediaBodyRef` while keeping null-keyed assets; when `false` it returns `0` rows with `indexIncomplete: true` so `MediaManager` warns instead of misreporting used assets as unused
Evidence:

- code: src/app/api/media/assets/route.ts#GET
- code: src/lib/media-usage.ts#bodyIndexComplete
- test: src/app/api/media/assets/route.test.ts › GET /api/media/assets › unusedOnly › ảnh: cầu chì ĐÃ ĐÓNG ⇒ lọc bằng index + 8 cột SQL (pha C mở khoá bộ lọc này)
- test: src/app/api/media/assets/route.test.ts › GET /api/media/assets › unusedOnly › ảnh: cầu chì CÒN MỞ ⇒ 0 dòng KÈM ghi chú, KHÔNG phải một danh sách sai

### S-061-5 Video assets derive unsigned HLS URL and signed thumbnail URL on list

Role: teacher-owner, admin
Given `VIDEO` assets in `GET /api/media/assets` with `bunnyVideoId` set
When the route serializes the response
Then `url` is derived via the unsigned `bunnyHlsUrl` and `thumbnailUrl` via `bunnySignedThumbUrl` (`D-194`) at request time without storing either URL in the database
Evidence:

- decision: D-194
- code: src/app/api/media/assets/route.ts#GET
- code: src/utils/bunny-stream.ts#bunnyHlsUrl
- test: src/app/api/media/assets/route.test.ts › GET /api/media/assets › derives url/thumbnail/usedCount per asset kind and bunny linkage

### S-061-6 Asset detail returns metadata and viewer-gated usage refs

Role: teacher-owner, admin
Given an asset owned by the caller (or any asset for `admin`)
When calling `GET /api/media/assets/{id}`
Then `200` returns `{ asset, usage, usageHidden }` omitting `transcriptVtt`, where `teacher-owner` sees only refs in courses they own/co-teach (or their own bank/avatar) plus `usageHidden` for inaccessible or discussion refs, and `admin` sees all non-discussion refs (`usageHidden` counts only `DiscussionMessage.imageUrl`)
Evidence:

- code: src/app/api/media/assets/[id]/route.ts#GET
- code: src/lib/media-usage.ts#findUsage
- test: src/app/api/media/assets/[id]/route.test.ts › GET /api/media/assets/[id] › returns the asset detail + usage for the owner
- test: src/app/api/media/assets/[id]/route.test.ts › DELETE — chặn ảnh đang dùng (pha B) › admin gọi GET ⇒ viewer isAdmin=true (thấy hết)

### S-061-7 Missing or unauthorized asset returns 404 on GET and PATCH

Role: teacher-owner, teacher, admin
Given a non-existent asset ID or an asset the caller cannot manage via `canManageAsset`
When calling `GET /api/media/assets/{id}` or `PATCH /api/media/assets/{id}`
Then the route returns `404` `"Asset not found"` without leaking existence
Evidence:

- code: src/app/api/media/assets/[id]/route.ts#GET
- code: src/app/api/media/assets/[id]/route.ts#PATCH
- test: src/app/api/media/assets/[id]/route.test.ts › role gate on GET/PATCH › GET returns 404 when the asset does not exist at all
- test: src/app/api/media/assets/[id]/route.test.ts › GET /api/media/assets/[id] › refuses another teacher's asset with 404
- test: src/app/api/media/assets/[id]/route.test.ts › PATCH /api/media/assets/[id] › refuses another teacher's asset

### S-061-8 Owner or admin edits asset name and description

Role: teacher-owner, admin
Given an asset managed by the caller
When calling `PATCH /api/media/assets/{id}` with valid `name` (`1..300`) and `description` (`<= 2000 | null`)
Then the row is updated and `200` returns `{ asset }` without altering `transcript` or `transcriptSource`
Evidence:

- code: src/app/api/media/assets/[id]/route.ts#PATCH
- test: src/app/api/media/assets/[id]/route.test.ts › PATCH /api/media/assets/[id] › edits name/description on the teacher's own asset
- test: src/app/api/media/assets/[id]/route.test.ts › PATCH /api/media/assets/[id] — transcript (D-251) › leaves the transcript untouched by a name-only patch

### S-061-9 PATCH validation errors return 400 with field keys (malformed JSON returns 500)

Role: teacher-owner, admin
Given an asset managed by the caller
When calling `PATCH /api/media/assets/{id}` with blank `name`, `name > 300`, `description > 2000`, or `transcript > 20000`
Then `mediaAssetPatchSchema.parse` throws `ZodError` and `handleApiError` returns `400` with `fields` i18n keys (`errors.field.mediaNameRequired`, `errors.field.transcriptTooLong`; the cited test asserts only status `400`, leaving key content unpinned), whitespace-only `name` passes (`min(1)` without `.trim()`), and malformed JSON from `req.json()` returns `500` (unpinned by test)
Evidence:

- code: src/app/api/media/assets/[id]/route.ts#PATCH
- code: src/lib/api-helpers.ts#handleApiError
- test: src/app/api/media/assets/[id]/route.test.ts › PATCH /api/media/assets/[id] — transcript (D-251) › rejects a transcript past the ceiling

### S-061-10 Accepted co-teacher reads and edits course-scoped asset by ID

Role: co-teacher, teacher
Given an asset with `courseId` set where the caller is an `ACCEPTED` co-teacher (versus a non-team `teacher` or a personal asset with `courseId = null`)
When calling `GET /api/media/assets/{id}` or `PATCH /api/media/assets/{id}`
Then `canManageAsset` grants `200` to the `ACCEPTED` co-teacher and returns `404` to a non-team `teacher` or for a personal asset (`courseId = null`)
Evidence:

- decision: D-395
- code: src/lib/media-assets.ts#canManageAsset
- code: src/lib/auth.ts#isCourseTeacher
- test: src/app/api/media/assets/[id]/route.test.ts › quyền theo ĐỘI dạy (co-teacher) › GET: trợ giảng ACCEPTED đọc được tệp của chủ khoá
- test: src/app/api/media/assets/[id]/route.test.ts › quyền theo ĐỘI dạy (co-teacher) › GET: tệp không thuộc khoá nào thì không có đội để hỏi ⇒ 404, và không hỏi
- test: src/app/api/media/assets/[id]/route.test.ts › quyền theo ĐỘI dạy (co-teacher) › PATCH: trợ giảng sửa được transcript

### S-061-11 MediaManager preserves transcriptSource when saving unedited metadata (D-403)

Role: teacher-owner, admin
Given an `AUDIO` asset with an existing `asr` transcript opened in `MediaManager`'s detail drawer
When the user edits only `name` or `description` and clicks Save
Then `MediaManager.saveMeta` compares `editTranscript.trim() || null` against `savedTranscript.trim() || null`, omits `transcript` from the `PATCH` body, and preserves `transcriptSource = "asr"`
Evidence:

- decision: D-403
- code: src/app/teach/multimedia/MediaManager.tsx#MediaManager
- test: src/app/teach/multimedia/MediaManager.asr.test.tsx › MediaManager — Lưu không làm mất dấu nguồn transcript (D-397) › chỉ đổi tên ⇒ PATCH KHÔNG mang trường transcript

### S-061-12 Late binding links MediaBodyRef to MediaAsset in either order

Role: teacher-owner, admin
Given a lesson body or quiz JSONB containing an image or `videoEmbed` URL
When `syncBodyMediaRefs` runs before or after `createMediaAsset`
Then both directions link `MediaBodyRef.assetId` via `mediaUsageKey` (including Cloudinary transformation normalization) so used images are never reported as unused
Evidence:

- code: src/lib/media-body-refs.ts#syncBodyMediaRefs
- code: src/lib/media-assets.ts#createMediaAsset
- code: src/lib/media-usage-key.ts#mediaUsageKey
- test: src/lib/media-body-refs.test.ts › syncBodyMediaRefs › ghi lại bằng deleteMany + createMany TRONG MỘT transaction, neo theo source
- test: src/lib/media-assets.test.ts › createMediaAsset — late binding (spec §7) › nối assetId cho ref đã ghi TRƯỚC khi có asset — thiếu bước này là bẫy 'index rỗng ⇒ Chưa dùng'

### S-061-13 MediaLibraryPicker fetches READY assets for VIDEO/IMAGE and all statuses for AUDIO

Role: teacher-owner, admin
Given `MediaLibraryPicker` mounted inside `MediaSourceDialog` (`video`/`audio`) or `ImagePickerDialog` (`image`)
When the user opens the library tab or types a debounced (`300ms`) search query or filter
Then `MediaLibraryPicker` queries `GET /api/media/assets` with `status=READY` for `VIDEO`/`IMAGE` and omits `status` for `AUDIO` (`D-247`), and returns `{ url, bunnyVideoId, durationSec, name }` on click
Evidence:

- decision: D-247
- code: src/components/Media/MediaLibraryPicker.tsx#MediaLibraryPicker
- test: src/components/Media/MediaLibraryPicker.test.tsx › MediaLibraryPicker — video still requires READY › requests status=READY for video
- test: src/components/Media/MediaLibraryPicker.test.tsx › MediaLibraryPicker — audio never gates on READY (bug: library import showed nothing) › lists audio assets and does NOT request status=READY

### S-061-14 Student uses ImagePickerDialog only on profile avatar with library hidden

Role: student
Given an authenticated `student` on `/account` (`ProfileTicket`)
When opening `ImagePickerDialog`
Then `ProfileTicket` passes `uploadEndpoint="/api/account/avatar"` and `showLibrary={false}`, hiding the media library tab and routing uploads away from `/api/media/upload-image` (`403` for students)
Evidence:

- code: src/app/account/components/ProfileTicket.tsx#ProfileTicket
- code: src/components/Media/ImagePickerDialog.tsx#ImagePickerDialog
- test: src/components/Media/ImagePickerDialog.test.tsx › ImagePickerDialog — layout › hides the Library tab when showLibrary is false
- test: src/components/Media/ImagePickerDialog.test.tsx › ImagePickerDialog — uploading › POSTs to a custom uploadEndpoint when provided (e.g. account avatar)

### S-061-15 QuizEditor mounts MediaSourceDialog without courseId

Role: teacher-owner, co-teacher, admin
Given a teacher or co-teacher editing a course quiz in `QuizEditor`
When opening `MediaSourceDialog` for a question or option `VIDEO`/`AUDIO` slot
Then `QuizEditor` mounts `<MediaSourceDialog>` without a `courseId` prop (`MediaSourceDialog` sends `courseId: null`), so any upload initiated there resolves size/resolution/storage caps on the actor's tier and `ownerId = actor.id` instead of the course owner
Evidence:

- code: src/app/teach/components/QuizEditor.tsx#QuizEditor
- code: src/components/Media/MediaSourceDialog.tsx#MediaSourceDialog
- test: src/components/Media/MediaSourceDialog.test.tsx › MediaSourceDialog — default courseId › sends courseId: null for a video upload when no courseId prop is given
- test: src/components/Media/MediaSourceDialog.test.tsx › MediaSourceDialog — default courseId › sends courseId: null for an audio upload when no courseId prop is given

## Endpoints

| Method & Path                | Purpose                                                      |
| ---------------------------- | ------------------------------------------------------------ |
| GET /api/media/assets        | List paginated active/trashed assets, usage counts, & facets |
| GET /api/media/assets/{id}   | Fetch asset detail and viewer-gated usage references         |
| PATCH /api/media/assets/{id} | Update asset name, description, and manual transcript        |

## UI surfaces

- **teacher-owner / teacher / admin:** `/teach/multimedia` (`TeachMultimediaPage` → `MediaManager`) — full library table, active/trash tabs, search & filters, storage bar (`useLimit(FEATURES.STORAGE_MAX_MB)`), upload button (`MediaUploadDialog`), detail drawer (`ModernFormDrawer`) with usage links and metadata/transcript editing.
  Evidence:
  - code: src/app/teach/multimedia/page.tsx#TeachMultimediaPage
  - code: src/app/teach/multimedia/MediaManager.tsx#MediaManager
- **teacher-owner / co-teacher / admin:** `MediaSourceDialog` (`video`/`audio` upload, URL, and `MediaLibraryPicker` tabs) mounted in `LessonEditor` (with `courseId={lesson.courseId}`), `QuizEditor` (without `courseId`), and `MediaManager` (replace flow, with `courseId={selected.courseId ?? undefined}`). (`src/components/Media/AudioSourceDialog.tsx` has no non-test mount site.)
  Evidence:
  - code: src/components/Media/MediaSourceDialog.tsx#MediaSourceDialog
  - code: src/app/teach/components/LessonEditor.tsx#LessonEditor
  - code: src/app/teach/components/QuizEditor.tsx#QuizEditor
- **teacher-owner / co-teacher / admin:** `ImagePickerDialog` (upload, URL, and `MediaLibraryPicker` tabs, `showLibrary={true}` default) mounted in `BlockEditor/Toolbar`, `BlockEditor/extensions/ImageNode`, `QuizEditor`, `CourseEditor` (cover image), and `CourseBackgroundPicker`.
  Evidence:
  - code: src/components/Media/ImagePickerDialog.tsx#ImagePickerDialog
  - code: src/components/BlockEditor/Toolbar.tsx#Toolbar
  - code: src/components/BlockEditor/extensions/ImageNode.tsx#ImageNode
  - code: src/app/teach/components/CourseEditor.tsx#CourseEditor
  - code: src/app/teach/components/CourseBackgroundPicker.tsx#CourseBackgroundPicker
- **student / teacher / admin:** `ImagePickerDialog` mounted in `ProfileTicket` (`/account`) with `uploadEndpoint="/api/account/avatar"` and `showLibrary={false}`.
  Evidence:
  - code: src/app/account/components/ProfileTicket.tsx#ProfileTicket

## Data

- `MediaAsset`
- `MediaBodyRef`
- `MediaKind`
- `MediaProvider`
- `MediaStatus`

## Open questions

- **OQ-061-1:** `QuizEditor` deliberately mounts `MediaSourceDialog` without `courseId` (`QuizEditor.tsx` comment notes it resolves on the actor's tier), and `POST /api/media/upload-image` always passes `courseId: null` (`"Known gap"`), so co-teachers' quiz audio/video and lesson/cover images are owned by and charged to the co-teacher rather than the course owner — contradicting `D-203` ("course-owner tier for authoring capabilities (a course's plan decides what it may contain)"). Tracked in #129.
  Evidence:
  - decision: D-203
  - code: src/app/teach/components/QuizEditor.tsx#QuizEditor
  - code: src/app/api/media/upload-image/route.ts#POST
- **OQ-061-2:** `GET /api/media/assets` scopes non-admin callers to `ownerId = user.id`, so a co-teacher's own course uploads (which `resolveOwnerId` assigns to `course.ownerId`) vanish from their `/teach/multimedia` library and `MediaLibraryPicker` even though `canManageAsset` grants ID access. Open product decision per `D-395` open risk (iv): `"nới phạm vi danh sách là quyết định sản phẩm riêng, KHÔNG tự làm"`. Tracked in #130.
  Evidence:
  - decision: D-395
  - code: src/app/api/media/assets/route.ts#GET
  - code: src/lib/media-assets.ts#canManageAsset
