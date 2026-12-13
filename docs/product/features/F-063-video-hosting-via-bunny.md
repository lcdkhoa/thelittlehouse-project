# F-063 Video Hosting via Bunny

Domain: Media
Status: as-is (verified 2026-12-12)

## Summary

Teachers and admins upload video directly to Bunny Stream via `POST /api/media/video/create`, which checks `video_upload_max_mb` (`0` = blocked on free), `video_upload_max_resolution` (`1080p` / `1440p` / `4k` vs client-probed `sourceHeight`), and `storage_max_mb` (`assertStorageWithin`) on the course owner's `effectiveTier` (or the actor's `effectiveTier` when `courseId` is omitted, `D-246`; `admin` bypasses all caps), creates an `UPLOADING` `BUNNY` `MediaAsset` with `url = null`, and returns a `3600s` TUS `AuthorizationSignature` (`D-193`). Clients upload via `tus-js-client` and poll `GET /api/media/video/{id}/status` until Bunny reports `status === 4` (`READY` + `durationSec`) or `5` (`FAILED`); playback mints a 12-hour directory-scoped HLS token per request (`bunnySignedHlsUrl`, `D-194`) rather than storing signed URLs. `GET /api/media/video-duration` (rate-limited `30 / 60s` per `user.id`) resolves YouTube (`YTB_API_KEY`) and Vimeo (oEmbed) durations for the editor.

## Roles

| Role          | Access                                                                                                                                                   |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-063-2, S-063-14 (`403` on `/api/media/video/create`, `/api/media/video/{id}/status`, `/api/media/video-duration`; playback via `F-010` / `F-023`)  |
| teacher-owner | see S-063-1, S-063-3, S-063-4, S-063-5, S-063-8, S-063-9, S-063-10, S-063-11, S-063-12, S-063-13, S-063-14, S-063-15                                     |
| co-teacher    | see S-063-7, S-063-8, S-063-9, S-063-10, S-063-14, S-063-15 (`isCourseTeacher` allows course-scoped `video/create` and `status` polling)                 |
| admin         | see S-063-1, S-063-6, S-063-8, S-063-9, S-063-10, S-063-11, S-063-12, S-063-13, S-063-14, S-063-15 (bypasses size, resolution, storage, and team checks) |
| teacher       | see S-063-1, S-063-6, S-063-7, S-063-9 (`403` on unowned course `video/create` or attached `status`; allowed on unattached `status`)                     |
| anonymous     | see S-063-2, S-063-13 (`401` pinned on `video-duration`; `401` unpinned on `video/create` and `video/{id}/status`; cron caller in purge)                 |

## Rules

- **BR-063-1:** `POST /api/media/video/create` runs `requireAuth(req)` (`401`) → `user.role === "student"` (`403`) → `createVideoBodySchema.parse(await req.json())` (`title`, `size`, `sourceHeight` default `0`, `courseId`; `400` on invalid schema, `500` on malformed JSON) → tier resolution (`admin` uncapped; `courseId` set ⇒ `404` missing course, `403` `!isCourseTeacher`, course owner's `effectiveTier`; else actor's `effectiveTier`) → `capMb <= 0` (`403`) → `size > capMb * 1024 * 1024` (`413`) → `sourceHeight > maxHeight` (`403`; `0` = unknown, allowed) → `assertStorageWithin` for non-admin (see `F-055`) → `createBunnyVideo(title)` (sending the file name as the Bunny video title) + `signTusUpload(videoId)` (`3600s` expiry) + `createMediaAsset({ kind: "VIDEO", provider: "BUNNY", status: "UPLOADING" })`. If `createMediaAsset` fails, the Bunny video is not rolled back.
  Evidence:
  - decision: D-193
  - decision: D-246
  - endpoint: POST /api/media/video/create
  - code: src/app/api/media/video/create/route.ts#POST
  - code: src/lib/auth.ts#isCourseTeacher
  - code: src/utils/bunny-stream.ts#createBunnyVideo
  - code: src/utils/bunny-stream.ts#signTusUpload
  - test: src/app/api/media/video/create/route.test.ts › POST /api/media/video/create › creates a video and returns signed TUS credentials within the size cap
  - test: src/app/api/media/video/create/route.test.ts › POST /api/media/video/create › bypasses the courseId/owner-tier lookup entirely for an admin (uncapped, 4k allowed)
- **BR-063-2:** `GET /api/media/video/{id}/status` runs `requireAuth(req)` (`401`) → `user.role === "student"` (`403`) → for non-admin, queries `Lesson.findMany({ where: { bunnyVideoId: id } })` and if any lesson references `id`, requires `isCourseTeacher(user.id, cid)` for at least one course (`403` otherwise); unreferenced in-flight uploads are readable by any teacher (`D-199`). It calls `getBunnyVideoStatus(id)` and updates matching `MediaAsset` rows via `completeMediaAsset`: `status === 4` sets `READY` and `durationSec` (when `> 0`), and `status === 5` sets `FAILED`.
  Evidence:
  - decision: D-199
  - endpoint: GET /api/media/video/{id}/status
  - code: src/app/api/media/video/[id]/status/route.ts#GET
  - code: src/lib/auth.ts#isCourseTeacher
  - code: src/lib/media-assets.ts#completeMediaAsset
  - test: src/app/api/media/video/[id]/status/route.test.ts › GET /api/media/video/[id]/status › returns finished + durationSec from Bunny length for the course's teacher
  - test: src/app/api/media/video/[id]/status/route.test.ts › GET /api/media/video/[id]/status › allows an upload in flight, which no lesson references yet
- **BR-063-3:** Bunny playback and thumbnails use directory-scoped SHA-256 tokens (`token = base64url(sha256(key + dir + expires + "token_path=" + dir))`, `12h` TTL) minted per request by `bunnySignedHlsUrl` and `bunnySignedThumbUrl` when `BUNNY_STREAM_TOKEN_AUTH_KEY` is configured (`D-194`). Signed URLs are never persisted; `Lesson.bunnyVideoId` and `MediaAsset.bunnyVideoId` are the durable identifiers (`bunnySignedHlsUrl` is called only in `getCoursePlayerData` and `LessonEditorPage`, see `F-010`, `F-023`, `F-025` where backup omits `bunnyVideoId`).
  Evidence:
  - decision: D-194
  - code: src/utils/bunny-stream.ts#bunnySignedHlsUrl
  - code: src/utils/bunny-stream.ts#bunnySignedThumbUrl
  - test: src/utils/bunny-stream.test.ts › bunnySignedHlsUrl › signs a DIRECTORY-scoped token: base64url(sha256(key + dir + expires + token_path=dir))
  - test: src/utils/bunny-stream.test.ts › bunnySignedThumbUrl › appends the same directory token when token auth is on
- **BR-063-4:** `GET /api/media/video-duration` runs `requireAuth(req)` (`401`) → `user.role === "student"` (`403`) → `enforceRateLimit(user.id, { name: "video-duration", limit: 30, windowSec: 60 })` (`429`) → `url` query check (`400` `"Missing url"`). It sends the extracted YouTube video id (with `YTB_API_KEY`) to Google Data API v3 (`ISO-8601` duration) and the full Vimeo URL to keyless oEmbed, returning `{ seconds: null }` when keys are absent, upstream fails, or the URL is another provider.
  Evidence:
  - endpoint: GET /api/media/video-duration
  - code: src/app/api/media/video-duration/route.ts#GET
  - test: src/app/api/media/video-duration/route.test.ts › GET /api/media/video-duration › returns null seconds for a non-YouTube/Vimeo URL (no network)
  - test: src/app/api/media/video-duration/route.test.ts › GET /api/media/video-duration — resolving lengths (mocked fetch) › reads a YouTube length via the Data API and parses the ISO-8601 duration

## Scenarios

### S-063-1 Teacher creates a Bunny video upload within plan size and resolution caps

Role: teacher-owner, admin, teacher
Given an authenticated `teacher` (with `video_upload_max_mb > 0` and available `storage_max_mb`) or `admin`
When calling `POST /api/media/video/create` with `{ title, size, sourceHeight, courseId }`
Then Bunny provisions a video object, `createMediaAsset` inserts an `UPLOADING` `BUNNY` `VIDEO` row (`url: null`), and `200` returns `{ videoId, libraryId, signature, expiration, hlsUrl, assetId }`
Evidence:

- decision: D-193
- code: src/app/api/media/video/create/route.ts#POST
- test: src/app/api/media/video/create/route.test.ts › POST /api/media/video/create › creates a video and returns signed TUS credentials within the size cap

### S-063-2 Student or anonymous caller rejected on video endpoints

Role: anonymous, student
Given an unauthenticated visitor or an authenticated `student`
When calling `POST /api/media/video/create`, `GET /api/media/video/{id}/status`, or `GET /api/media/video-duration`
Then `student` receives `403`, and `anonymous` receives `401` (pinned on `video-duration`, unpinned on `video/create` and `video/{id}/status`)
Evidence:

- code: src/app/api/media/video/create/route.ts#POST
- code: src/app/api/media/video/[id]/status/route.ts#GET
- code: src/app/api/media/video-duration/route.ts#GET
- test: src/app/api/media/video/create/route.test.ts › POST /api/media/video/create › refuses a student
- test: src/app/api/media/video/[id]/status/route.test.ts › GET /api/media/video/[id]/status › refuses a student
- test: src/app/api/media/video-duration/route.test.ts › GET /api/media/video-duration › forbids a student (403)
- test: src/app/api/media/video-duration/route.test.ts › GET /api/media/video-duration › maps a 401 from requireAuth

### S-063-3 Free plan (cap 0) and oversized uploads rejected on video/create

Role: teacher-owner
Given a non-admin caller whose resolved `effectiveTier` has `video_upload_max_mb = 0` or `size > capMb * 1024 * 1024`
When calling `POST /api/media/video/create`
Then `capMb <= 0` returns `403` `"Video upload is not available on your plan"` and exceeding `capMb` returns `413`
Evidence:

- code: src/app/api/media/video/create/route.ts#POST
- test: src/app/api/media/video/create/route.test.ts › POST /api/media/video/create › refuses when the owner tier has no video-upload allowance (cap 0)
- test: src/app/api/media/video/create/route.test.ts › POST /api/media/video/create › rejects a file above the owner-tier MB cap (413)

### S-063-4 Source resolution exceeding plan allowance rejected (403)

Role: teacher-owner
Given a non-admin caller whose resolved `video_upload_max_resolution` is `1080p` vs `4k`
When calling `POST /api/media/video/create` with `sourceHeight = 2160` (`4K`)
Then `1080p` returns `403`, `4k` succeeds (`200`), and `sourceHeight = 0` (unprobed) is not blocked
Evidence:

- decision: D-193
- code: src/app/api/media/video/create/route.ts#POST
- test: src/app/api/media/video/create/route.test.ts › POST /api/media/video/create › rejects a >1080p source when the owner tier lacks 4k (403)
- test: src/app/api/media/video/create/route.test.ts › POST /api/media/video/create › allows a >1080p source when the owner tier's resolution feature is 4k

### S-063-5 Expired paid tier and storage quota enforced on video/create

Role: teacher-owner
Given a course owner or library uploader whose paid tier is expired past the 7-day grace window (or within grace) or whose storage is full
When calling `POST /api/media/video/create`
Then expired-past-grace falls back to `"free"` (blocking library uploads at `capMb = 0`), within-grace keeps the paid cap, and exceeding `storage_max_mb` throws `FeatureError` → `403` `FEATURE_LOCKED`
Evidence:

- code: src/app/api/media/video/create/route.ts#POST
- test: src/app/api/media/video/create/route.test.ts › POST /api/media/video/create › resolves the cap on the owner's EFFECTIVE tier — an expired paid tier reads as free
- test: src/app/api/media/video/create/route.test.ts › POST /api/media/video/create › enforces the total-storage quota for a non-admin, on the owner tier
- test: src/app/api/media/video/create/route.test.ts › POST /api/media/video/create › blocks library upload when actor session is ultra past grace (8d expired -> free cap 0)
- test: src/app/api/media/video/create/route.test.ts › POST /api/media/video/create › allows library upload when actor session is within the 7-day grace period (3d expired -> ultra cap)

### S-063-6 Admin bypasses course lookup, size, resolution, and storage caps

Role: admin, teacher
Given an `admin` calling `POST /api/media/video/create` (versus an unowned `courseId` or missing title for any teacher)
When submitting a request
Then `admin` bypasses `courseId` ownership lookup, size/resolution caps, and `assertStorageWithin`; missing `title` returns `400`
Evidence:

- code: src/app/api/media/video/create/route.ts#POST
- test: src/app/api/media/video/create/route.test.ts › POST /api/media/video/create › bypasses the courseId/owner-tier lookup entirely for an admin (uncapped, 4k allowed)
- test: src/app/api/media/video/create/route.test.ts › POST /api/media/video/create › maps a validation failure (missing title) to 400 via handleApiError

### S-063-7 Missing course returns 404 and non-team teacher returns 403 on video/create

Role: co-teacher, teacher
Given a non-admin `teacher` calling `POST /api/media/video/create` with `courseId`
When the course does not exist vs the caller is not `isCourseTeacher` (whereas an `ACCEPTED` co-teacher passes)
Then missing course returns `404` `"Course not found"` and non-team teacher returns `403`
Evidence:

- code: src/app/api/media/video/create/route.ts#POST
- code: src/lib/auth.ts#isCourseTeacher
- test: src/app/api/media/video/create/route.test.ts › POST /api/media/video/create › 404s when the course doesn't exist
- test: src/app/api/media/video/create/route.test.ts › POST /api/media/video/create › rejects a teacher who is not owner or co-teacher of the course (403)

### S-063-8 Polling video status updates MediaAsset to READY or FAILED

Role: teacher-owner, co-teacher, admin
Given a Bunny video ID referenced by a course lesson (accessible to course owner, `ACCEPTED` co-teacher, or `admin`)
When `GET /api/media/video/{id}/status` receives `status === 4` (`finished`) or `status === 5` (`failed`) from Bunny
Then `completeMediaAsset` updates the `MediaAsset` row to `READY` (persisting `durationSec` when `> 0`) or `FAILED` and returns `{ status, finished, failed, durationSec }`
Evidence:

- code: src/app/api/media/video/[id]/status/route.ts#GET
- code: src/lib/auth.ts#isCourseTeacher
- code: src/lib/media-assets.ts#completeMediaAsset
- test: src/app/api/media/video/[id]/status/route.test.ts › GET /api/media/video/[id]/status › returns finished + durationSec from Bunny length for the course's teacher

### S-063-9 In-flight video status is readable by any teacher; attached video blocks outsiders

Role: teacher-owner, co-teacher, admin, teacher
Given a Bunny video ID with no referencing `Lesson` vs one referenced by a course's `Lesson`
When a `teacher` not on that course calls `GET /api/media/video/{id}/status`
Then in-flight unreferenced videos return `200`, whereas attached videos return `403` for non-team teachers and `200` for `admin` (`D-196`, `D-199`)
Evidence:

- decision: D-196
- decision: D-199
- code: src/app/api/media/video/[id]/status/route.ts#GET
- code: src/lib/auth.ts#isCourseTeacher
- test: src/app/api/media/video/[id]/status/route.test.ts › GET /api/media/video/[id]/status › allows an upload in flight, which no lesson references yet
- test: src/app/api/media/video/[id]/status/route.test.ts › GET /api/media/video/[id]/status › refuses a teacher who is not on the video's course team
- test: src/app/api/media/video/[id]/status/route.test.ts › GET /api/media/video/[id]/status › lets an admin bypass the ownership scope

### S-063-10 Client uploadVideoFile bounds status polling to 10 minutes or 3 consecutive errors

Role: teacher-owner, co-teacher, admin
Given `uploadVideoFile` (`upload-helpers.ts`) invoked by `MediaSourceDialog` or `MediaUploadDialog`
When TUS upload completes and `pollUntilEncoded` polls `GET /api/media/video/{id}/status` every `3000ms`
Then encoding stops immediately on `failed: true`, aborts after `3` consecutive status errors or a `10`-minute deadline, and returns `{ url, bunnyVideoId, durationSec, assetId }` on `finished: true`
Evidence:

- decision: D-199
- code: src/components/Media/upload-helpers.ts#uploadVideoFile
- test: src/components/Media/MediaSourceDialog.test.tsx › MediaSourceDialog encoding poll (D-199) › resolves the encoded duration once Bunny finishes

### S-063-11 Directory-scoped Bunny tokens sign HLS playlists and thumbnails per request

Role: teacher-owner, admin
Given `BUNNY_STREAM_TOKEN_AUTH_KEY` configured vs unset
When `bunnySignedHlsUrl` or `bunnySignedThumbUrl` is called
Then it mints a `12h` URL-safe `base64url` SHA-256 token scoped to `/{videoId}/` (`token_path`), or returns the plain unsigned URL when the key is unset (`D-194`)
Evidence:

- decision: D-194
- code: src/utils/bunny-stream.ts#bunnySignedHlsUrl
- code: src/utils/bunny-stream.ts#bunnySignedThumbUrl
- test: src/utils/bunny-stream.test.ts › bunnySignedHlsUrl › returns a plain URL when the pull zone has no token auth key
- test: src/utils/bunny-stream.test.ts › bunnySignedHlsUrl › signs a DIRECTORY-scoped token: base64url(sha256(key + dir + expires + token_path=dir))

### S-063-12 Video duration resolves YouTube and Vimeo lengths and ignores other URLs

Role: teacher-owner, admin
Given an authenticated `teacher` or `admin` calling `GET /api/media/video-duration` with `url` within the `30 / 60s` rate limit
When `url` is a YouTube link (with `YTB_API_KEY`), a Vimeo link, or any other URL
Then YouTube returns ISO-8601 parsed `seconds`, Vimeo returns oEmbed `duration`, and other URLs or upstream/missing-key failures return `{ seconds: null }` (`400` if `url` is missing)
Evidence:

- code: src/app/api/media/video-duration/route.ts#GET
- test: src/app/api/media/video-duration/route.test.ts › GET /api/media/video-duration › returns null seconds for a non-YouTube/Vimeo URL (no network)
- test: src/app/api/media/video-duration/route.test.ts › GET /api/media/video-duration › returns 400 when the url is missing
- test: src/app/api/media/video-duration/route.test.ts › GET /api/media/video-duration — resolving lengths (mocked fetch) › reads a YouTube length via the Data API and parses the ISO-8601 duration
- test: src/app/api/media/video-duration/route.test.ts › GET /api/media/video-duration — resolving lengths (mocked fetch) › reads a Vimeo length via keyless oEmbed

### S-063-13 deleteBunnyVideo treats 404 as idempotent success

Role: teacher-owner, admin, anonymous
Given `deleteBunnyVideo(videoId)` called during purge (`anonymous` cron caller) or cleanup
When Bunny returns HTTP `404` vs another non-OK status
Then `404` resolves without throwing (idempotent), whereas other HTTP errors throw
Evidence:

- code: src/utils/bunny-stream.ts#deleteBunnyVideo
- test: src/utils/bunny-stream.test.ts › bunny-stream API calls (mocked fetch) › deleteBunnyVideo is idempotent: a 404 is not an error, other failures throw

### S-063-14 Quiz Bunny videos store unsigned hlsUrl and are uncounted by usage/cleanup

Role: teacher-owner, co-teacher, admin, student
Given a Bunny video uploaded or picked in `QuizEditor` (see `F-013`, `F-015`)
When `QuizEditor` stores `MediaSourceDialog`'s `url` (the unsigned `hlsUrl`) in `Question.mediaUrl`
Then `bunnySignedHlsUrl` is never called for quiz playback (only `getCoursePlayerData` and `LessonEditorPage` mint signed URLs), so quiz videos fail when Bunny token auth is enabled, and `countUsage`/`findUsage` (which count `VIDEO` only via `Lesson.bunnyVideoId`) allow the asset to be trashed without `409`, purged without loss notification, skipped by `replace`, and lesson cleanup deletes it even while a quiz still uses it
Evidence:

- decision: D-194
- code: src/app/teach/components/QuizEditor.tsx#QuizEditor
- code: src/utils/get-course-player.ts#getCoursePlayerData
- code: src/app/teach/lessons/[id]/page.tsx#LessonEditorPage
- code: src/lib/media-usage.ts#countUsage

### S-063-15 Failed DB registration orphans Bunny video; abandoned UPLOADING rows consume quota

Role: teacher-owner, co-teacher, admin
Given `POST /api/media/video/create` provisioning a video on Bunny before `createMediaAsset`, or a client abandoning a TUS upload mid-flight
When `createMediaAsset` throws or the client never finishes uploading
Then Bunny retains the provisioned video with no DB rollback, and any created `UPLOADING` `MediaAsset` row continues counting toward `usedBytesForOwner` (`status != "FAILED"`)
Evidence:

- code: src/app/api/media/video/create/route.ts#POST
- code: src/lib/media-storage.ts#usedBytesForOwner

## Endpoints

| Method & Path                    | Purpose                                                               |
| -------------------------------- | --------------------------------------------------------------------- |
| POST /api/media/video/create     | Provision Bunny video, enforce caps/quota, and sign TUS upload        |
| GET /api/media/video/{id}/status | Poll Bunny encoding status and sync MediaAsset READY/FAILED state     |
| GET /api/media/video-duration    | Resolve YouTube/Vimeo video duration in seconds for the lesson editor |

## UI surfaces

- **teacher-owner / co-teacher / admin:** `MediaSourceDialog` (`mediaType="video"`) in `LessonEditor`, `QuizEditor`, and `MediaManager` (replace flow), plus `MediaUploadDialog` (`single` tab only for video) in `/teach/multimedia`.
  Evidence:
  - code: src/components/Media/MediaSourceDialog.tsx#MediaSourceDialog
  - code: src/components/Media/MediaUploadDialog.tsx#MediaUploadDialog
  - code: src/components/Media/upload-helpers.ts#uploadVideoFile
- **student / anonymous:** None on `/api/media/video*`; learner HLS playback is covered in `F-010` / `F-023`.

## Data

- `MediaAsset`
- `MediaKind`
- `MediaProvider`
- `MediaStatus`

## Open questions

- **OQ-063-1:** `QuizEditor` stores `MediaSourceDialog`'s unsigned `hlsUrl` in `Question.mediaUrl`, and `bunnySignedHlsUrl` is called only in `getCoursePlayerData` and `LessonEditorPage` (`Lesson.bunnyVideoId`), so quiz Bunny videos play unsigned (failing whenever Bunny token auth is on) and are uncounted by `countUsage`/`findUsage` (`Lesson.bunnyVideoId` only) — contradicting `D-194` (`"the HLS URL is minted — never stored"`). Tracked in #133.
  Evidence:
  - decision: D-194
  - code: src/app/teach/components/QuizEditor.tsx#QuizEditor
  - code: src/utils/get-course-player.ts#getCoursePlayerData
  - code: src/app/teach/lessons/[id]/page.tsx#LessonEditorPage
  - code: src/lib/media-usage.ts#countUsage
