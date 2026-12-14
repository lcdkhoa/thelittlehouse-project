# F-064 Trash, Restore & Purge

Domain: Media
Status: as-is (verified 2026-12-12)

## Summary

`DELETE /api/media/assets/{id}` soft-deletes an asset into a 7-day trash (`deletedAt`, `deletedById`, `D-351`) without touching provider bits, blocking with `409 IN_USE` when `countUsage` finds references unless an `admin` passes `?force=1` (audited as `media_asset.trash`, leaving references intact). Trashed assets keep counting toward the owner's `storage_max_mb` quota (`trashedBytesForOwner`), and `findTrashedImageUrls` surfaces trashed image URLs as a read-side sidecar without mutating lesson docs. `POST /api/media/assets/{id}/restore` (owner or `admin` only — co-teachers get `404`) clears `deletedAt`, `deletedById`, and `purgeWarnedAt`. Permanent deletion (`purgeAsset`) runs only via `DELETE ?permanent=1` on an already-trashed row or the daily `GET /api/cron/media-purge` cron (`withCronRun`, batch `50`), which warns owners at day `5` (`TRASH_WARN_DAYS`), purges DB + Bunny/R2/Cloudinary bits after day `7` (`TRASH_RETENTION_DAYS`) once `purgeWarnedAt` is `>= 24h` old, skips orphan (`ownerId = null`) rows, and notifies owners of any remaining references.

## Roles

| Role          | Access                                                                                                                                                                    |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-064-2, S-064-9 (`403` on `DELETE`/`restore`; `401` on `/api/cron/media-purge` without bearer; `/teach/multimedia` guarded by `notFound()`)                          |
| teacher-owner | see S-064-1, S-064-3, S-064-4, S-064-7, S-064-8, S-064-13, S-064-14, S-064-15 (trash unused, permanent-delete trashed, restore own assets; `409` on in-use)               |
| co-teacher    | see S-064-6, S-064-8, S-064-14, S-064-15 (`canManageAsset` allows trashing and `?permanent=1` deleting unused/trashed course assets; `restore` returns `404`)             |
| admin         | see S-064-1, S-064-3, S-064-4, S-064-5, S-064-7, S-064-8, S-064-13, S-064-14, S-064-15 (`?force=1` bypasses `IN_USE`, audited; can restore/purge any asset)               |
| teacher       | see S-064-6, S-064-8, S-064-9 (`404` on unowned assets; `401` on cron without bearer)                                                                                     |
| anonymous     | see S-064-2, S-064-9, S-064-10, S-064-11, S-064-12, S-064-15 (`401` on `GET /api/cron/media-purge` when bearer missing/invalid; `401` unpinned on `DELETE` and `restore`) |

## Rules

- **BR-064-1:** `DELETE /api/media/assets/{id}` runs `requireAuth(req)` (`401`) → `user.role === "student"` (`403`) → `findUnique` + `canManageAsset` (`404` if missing or unauthorized) → state locks (`?permanent=1` when `!asset.deletedAt` ⇒ `409 "NOT_TRASHED"`; default trash when `asset.deletedAt != null` ⇒ `409 "ALREADY_TRASHED"`). Default trash checks `countUsage` on `{ ownerId: asset.ownerId }`: if `usedCount > 0` and not `(force === "1" && user.role === "admin")`, it returns `409 "IN_USE"` with `{ usedCount, usage, usageHidden }`; otherwise it sets `deletedAt = now`, `deletedById = user.id`, `purgeWarnedAt = null` (logging `media_asset.trash` if `forced`) without deleting provider bits (`D-351`).
  Evidence:
  - decision: D-351
  - endpoint: DELETE /api/media/assets/{id}
  - code: src/app/api/media/assets/[id]/route.ts#DELETE
  - code: src/lib/auth.ts#isCourseTeacher
  - test: src/app/api/media/assets/[id]/route.test.ts › DELETE /api/media/assets/[id] › mặc định chỉ bỏ vào thùng rác, KHÔNG gọi provider cleanup
  - test: src/app/api/media/assets/[id]/route.test.ts › DELETE /api/media/assets/[id] › blocks a teacher with 409 when the asset is in use
  - test: src/app/api/media/assets/[id]/route.test.ts › DELETE /api/media/assets/[id] › admin ?force=1 vượt được 409 nhưng vẫn CHỈ vào thùng rác, không xoá ref
- **BR-064-2:** `DELETE /api/media/assets/{id}` with `?permanent=1` (on an already-trashed row) calls `purgeAsset`, which computes `findUsage` **before** deleting the `MediaAsset` row (causing `MediaBodyRef.assetId` to `SetNull` while `MediaBodyRef.usageKey` remains) and then calls `deleteProviderBits` best-effort (`deleteBunnyVideo`, `deleteObject` on R2, or `cloudinary.uploader.destroy`; provider errors are logged and swallowed). It logs `media_asset.delete` to `AdminAuditLog` whenever `forced || user.role === "admin" || refs.length > 0`.
  Evidence:
  - decision: D-351
  - endpoint: DELETE /api/media/assets/{id}
  - code: src/app/api/media/assets/[id]/route.ts#DELETE
  - code: src/lib/auth.ts#isCourseTeacher
  - code: src/lib/media-trash.ts#purgeAsset
  - code: src/lib/media-trash.ts#deleteProviderBits
  - test: src/app/api/media/assets/[id]/route.test.ts › DELETE /api/media/assets/[id] › ?permanent=1 trên row ĐÃ ở thùng rác ⇒ purge thật
  - test: src/lib/media-trash.test.ts › purgeAsset › tính ref TRƯỚC khi xoá row — tính sau thì mối nối đã đứt và báo-lỗ luôn rỗng
- **BR-064-3:** `POST /api/media/assets/{id}/restore` runs `requireAuth(req)` (`401`) → `user.role === "student"` (`403`) → `findUnique` → checks `user.role === "admin" || asset.ownerId === user.id` (`404` otherwise, excluding co-teachers) → `!asset.deletedAt` (`409 "NOT_TRASHED"`), then clears `deletedAt`, `deletedById`, and `purgeWarnedAt`.
  Evidence:
  - endpoint: POST /api/media/assets/{id}/restore
  - code: src/app/api/media/assets/[id]/restore/route.ts#POST
  - test: src/app/api/media/assets/[id]/restore/route.test.ts › POST /api/media/assets/[id]/restore › xoá cả deletedAt, deletedById và purgeWarnedAt
  - test: src/app/api/media/assets/[id]/restore/route.test.ts › POST /api/media/assets/[id]/restore › giáo viên khác (kể cả co-teacher ACCEPTED) ⇒ 404, không lộ sự tồn tại
- **BR-064-4:** `GET /api/cron/media-purge` requires `isCronAuthorized(req)` (`401` when `CRON_SECRET` is missing or bearer fails) and runs inside `withCronRun("media-purge", ...)` (which logs `CronRun` with no overlap lock against concurrent runs). Skipping `ownerId: null` orphans, it (1) warns up to `50` assets at `deletedAt <= now - 5d` (`TRASH_WARN_DAYS`) with one grouped `createTransactionalNotification` per owner and stamps `purgeWarnedAt = now` on all `toWarn` rows (even if a notification call fails), (2) purges up to `50` assets at `deletedAt <= now - 7d` (`TRASH_RETENTION_DAYS`) and `purgeWarnedAt <= now - 24h`, continuing on per-asset errors, and (3) sends a loss notification to `ownerId` whenever `refs.length || hiddenCount > 0`. (Related neighbours: `F-005` owner transfer restores trashed in-use video/audio and moves `ownerId`; `F-021` course delete sets `MediaAsset.courseId = null`; `F-022` lesson cleanup; `F-031` / `F-047` `#111`.)
  Evidence:
  - endpoint: GET /api/cron/media-purge
  - code: src/app/api/cron/media-purge/route.ts#GET
  - code: src/lib/cron/with-cron-run.ts#withCronRun
  - code: src/lib/media-trash.ts#TRASH_RETENTION_DAYS
  - test: src/app/api/cron/media-purge/route.test.ts › GET /api/cron/media-purge › cảnh báo ở ngày thứ 5 và stamp purgeWarnedAt để không gửi lại mỗi ngày
  - test: src/app/api/cron/media-purge/route.test.ts › GET /api/cron/media-purge › KHÔNG purge row chưa được cảnh báo, và KHÔNG purge row vừa cảnh báo < 24h
- **BR-064-5:** `trashedBytesForOwner` sums `sizeBytes` of trashed non-`FAILED` assets so trashed files continue counting toward `usedBytesForOwner` (`storage_max_mb`, see `F-055`). `findTrashedImageUrls` (`src/lib/trashed-media.ts`) extracts `contentImage` URLs via `collectImageUrls` and returns those whose `MediaAsset` has `deletedAt != null` so the player hides trashed images without mutating lesson docs (see `F-023`, `D-351`).
  Evidence:
  - code: src/lib/media-trash.ts#trashedBytesForOwner
  - code: src/lib/trashed-media.ts#findTrashedImageUrls
  - test: src/lib/media-trash.test.ts › trashedBytesForOwner › chỉ cộng row đang ở thùng rác, bỏ FAILED
  - test: src/lib/trashed-media.test.ts › findTrashedImageUrls › chỉ trả URL có row đang ở thùng rác

## Scenarios

### S-064-1 Trashing an unused asset sets deletedAt without touching provider bits

Role: teacher-owner, admin
Given an active, unused `MediaAsset` managed by the caller
When calling `DELETE /api/media/assets/{id}` without `permanent=1`
Then `deletedAt` and `deletedById` are set, `purgeWarnedAt` is cleared, no provider cleanup (`Bunny`/`R2`/`Cloudinary`) is called, and `200` returns `{ trashed: true }`
Evidence:

- decision: D-351
- code: src/app/api/media/assets/[id]/route.ts#DELETE
- test: src/app/api/media/assets/[id]/route.test.ts › DELETE /api/media/assets/[id] › mặc định chỉ bỏ vào thùng rác, KHÔNG gọi provider cleanup

### S-064-2 Student or anonymous caller rejected on DELETE and restore

Role: anonymous, student
Given an unauthenticated visitor or an authenticated `student`
When calling `DELETE /api/media/assets/{id}` or `POST /api/media/assets/{id}/restore`
Then `student` receives `403`, and `anonymous` receives `401` (unpinned by route tests; enforced by `requireAuth`)
Evidence:

- code: src/app/api/media/assets/[id]/route.ts#DELETE
- code: src/app/api/media/assets/[id]/restore/route.ts#POST
- test: src/app/api/media/assets/[id]/route.test.ts › DELETE /api/media/assets/[id] › returns 403 for a student
- test: src/app/api/media/assets/[id]/restore/route.test.ts › POST /api/media/assets/[id]/restore › student ⇒ 403, không truy vấn gì

### S-064-3 Trashing an in-use asset returns 409 IN_USE for non-admin

Role: teacher-owner, admin
Given an asset referenced by a lesson, course cover/background, quiz, bank, avatar, or `MediaBodyRef`
When a `teacher-owner` (or `admin` without `?force=1`) calls `DELETE /api/media/assets/{id}`
Then `409` `"IN_USE"` returns `{ usedCount, usage, usageHidden }` (using `countUsage` scoped to `asset.ownerId`), leaving `deletedAt` null
Evidence:

- code: src/app/api/media/assets/[id]/route.ts#DELETE
- test: src/app/api/media/assets/[id]/route.test.ts › DELETE /api/media/assets/[id] › blocks a teacher with 409 when the asset is in use
- test: src/app/api/media/assets/[id]/route.test.ts › DELETE — chặn ảnh đang dùng (pha B) › owner: ảnh đang làm ảnh bìa ⇒ 409 IN_USE kèm nơi xem được và số nơi bị ẩn
- test: src/app/api/media/assets/[id]/route.test.ts › DELETE — chặn ảnh đang dùng (pha B) › cầu chì tính theo CHỦ SỞ HỮU của asset, không theo người đang bấm

### S-064-4 Trash state guards reject double-trash and non-trashed permanent delete (409)

Role: teacher-owner, admin
Given an already-trashed asset without `?permanent=1` or an active asset with `?permanent=1`
When calling `DELETE /api/media/assets/{id}`
Then the route returns `409` `"ALREADY_TRASHED"` or `409` `"NOT_TRASHED"` respectively
Evidence:

- code: src/app/api/media/assets/[id]/route.ts#DELETE
- test: src/app/api/media/assets/[id]/route.test.ts › DELETE /api/media/assets/[id] › bỏ vào thùng rác lần hai ⇒ 409
- test: src/app/api/media/assets/[id]/route.test.ts › DELETE /api/media/assets/[id] › ?permanent=1 trên row CHƯA ở thùng rác ⇒ 409, không cho xoá vĩnh viễn một cú

### S-064-5 Admin ?force=1 trashes an in-use asset without clearing refs and logs audit

Role: admin
Given an `admin` calling `DELETE /api/media/assets/{id}` with `?force=1` on an in-use asset
When the request runs
Then the `IN_USE` `409` guard is bypassed, `deletedAt` is set (bits and refs remain untouched), and `media_asset.trash` is logged to `AdminAuditLog`
Evidence:

- code: src/app/api/media/assets/[id]/route.ts#DELETE
- test: src/app/api/media/assets/[id]/route.test.ts › DELETE /api/media/assets/[id] › admin ?force=1 vượt được 409 nhưng vẫn CHỈ vào thùng rác, không xoá ref

### S-064-6 Accepted co-teacher can trash unused course asset; outsider gets 404

Role: co-teacher, teacher
Given a course-scoped unused asset where the caller is an `ACCEPTED` co-teacher vs a non-team `teacher`
When calling `DELETE /api/media/assets/{id}`
Then the `ACCEPTED` co-teacher trashes it (`200`), whereas the non-team `teacher` receives `404`
Evidence:

- code: src/app/api/media/assets/[id]/route.ts#DELETE
- code: src/lib/auth.ts#isCourseTeacher
- test: src/app/api/media/assets/[id]/route.test.ts › quyền theo ĐỘI dạy (co-teacher) › DELETE: trợ giảng bỏ được tệp chưa dùng vào thùng rác
- test: src/app/api/media/assets/[id]/route.test.ts › DELETE /api/media/assets/[id] › refuses another teacher's asset with 404

### S-064-7 Permanent delete (?permanent=1) purges DB row and provider bits best-effort

Role: teacher-owner, admin
Given an already-trashed asset
When the owner or `admin` calls `DELETE /api/media/assets/{id}` with `?permanent=1`
Then `purgeAsset` computes `findUsage` first, deletes the `MediaAsset` row (`MediaBodyRef.assetId` becomes `null` via `SetNull`), deletes Bunny/R2/Cloudinary bits best-effort, logs `media_asset.delete` when `admin` or `refs.length > 0`, and returns `200` `{ deleted: true }`
Evidence:

- code: src/app/api/media/assets/[id]/route.ts#DELETE
- code: src/lib/media-trash.ts#purgeAsset
- test: src/app/api/media/assets/[id]/route.test.ts › DELETE /api/media/assets/[id] › ?permanent=1 trên row ĐÃ ở thùng rác ⇒ purge thật
- test: src/app/api/media/assets/[id]/route.test.ts › DELETE /api/media/assets/[id] › purge một row còn ref ⇒ ghi audit để có dấu vết cái lỗ vừa tạo ra
- test: src/lib/media-trash.test.ts › purgeAsset › provider lỗi thì row vẫn bị xoá (best-effort như route hiện tại)

### S-064-8 Restoring a trashed asset clears trash fields for owner/admin only (404 for co-teacher)

Role: teacher-owner, co-teacher, admin, teacher
Given a trashed asset (versus an active asset returning `409 "NOT_TRASHED"`)
When calling `POST /api/media/assets/{id}/restore`
Then the `owner` or `admin` clears `deletedAt`, `deletedById`, and `purgeWarnedAt` (`200` `{ restored: true }`), whereas a non-owner (including an `ACCEPTED` co-teacher) receives `404`
Evidence:

- code: src/app/api/media/assets/[id]/restore/route.ts#POST
- test: src/app/api/media/assets/[id]/restore/route.test.ts › POST /api/media/assets/[id]/restore › xoá cả deletedAt, deletedById và purgeWarnedAt
- test: src/app/api/media/assets/[id]/restore/route.test.ts › POST /api/media/assets/[id]/restore › row chưa ở thùng rác ⇒ 409
- test: src/app/api/media/assets/[id]/restore/route.test.ts › POST /api/media/assets/[id]/restore › giáo viên khác (kể cả co-teacher ACCEPTED) ⇒ 404, không lộ sự tồn tại
- test: src/app/api/media/assets/[id]/restore/route.test.ts › POST /api/media/assets/[id]/restore › admin khôi phục được asset của người khác (D-196)

### S-064-9 Media purge cron rejects missing or invalid CRON_SECRET (401)

Role: anonymous, student, teacher
Given `CRON_SECRET` unset or an incorrect/missing `Authorization: Bearer` header
When calling `GET /api/cron/media-purge`
Then `isCronAuthorized` fails and the route returns `401` `"Unauthorized"`
Evidence:

- code: src/app/api/cron/media-purge/route.ts#GET
- test: src/app/api/cron/media-purge/route.test.ts › GET /api/cron/media-purge › thiếu CRON_SECRET ⇒ 401 (không bao giờ để cron destructive mở)
- test: src/app/api/cron/media-purge/route.test.ts › GET /api/cron/media-purge › sai secret ⇒ 401

### S-064-10 Media purge cron sends grouped day-5 warnings and stamps purgeWarnedAt

Role: anonymous
Given an authorized cron caller (`CRON_SECRET`) and trashed assets `>= 5` days old with `purgeWarnedAt = null` and `ownerId != null`
When `GET /api/cron/media-purge` runs
Then it groups assets by `ownerId`, sends one `TRANSACTIONAL` notification per owner (up to `5` filenames), and stamps `purgeWarnedAt = now` on up to `50` rows
Evidence:

- code: src/app/api/cron/media-purge/route.ts#GET
- test: src/app/api/cron/media-purge/route.test.ts › GET /api/cron/media-purge › cảnh báo ở ngày thứ 5 và stamp purgeWarnedAt để không gửi lại mỗi ngày
- test: src/app/api/cron/media-purge/route.test.ts › GET /api/cron/media-purge › gộp nhiều file của cùng owner thành MỘT thông báo

### S-064-11 Media purge cron requires >=7 days in trash AND >=24h since warning, skipping orphans

Role: anonymous
Given trashed assets in `GET /api/cron/media-purge`
When an asset has `purgeWarnedAt = null`, `purgeWarnedAt < 24h` ago, or `ownerId = null`
Then it is not purged (only `ownerId != null`, `deletedAt <= now - 7d`, and `purgeWarnedAt <= now - 24h` are purged, up to `50` per run)
Evidence:

- code: src/app/api/cron/media-purge/route.ts#GET
- test: src/app/api/cron/media-purge/route.test.ts › GET /api/cron/media-purge › KHÔNG purge row chưa được cảnh báo, và KHÔNG purge row vừa cảnh báo < 24h
- test: src/app/api/cron/media-purge/route.test.ts › GET /api/cron/media-purge › bỏ qua asset mồ côi (ownerId null) — không có ai để cảnh báo
- test: src/app/api/cron/media-purge/route.test.ts › GET /api/cron/media-purge › giới hạn lô 50 vì Vercel cắt function ở 300s

### S-064-12 Media purge cron isolates per-asset failures and notifies owner of broken references

Role: anonymous
Given an authorized `GET /api/cron/media-purge` run where one asset throws during purge and another purged asset still has visible or hidden references
When the cron processes the batch
Then the failing asset increments `failed` without aborting the rest of the batch, and the referenced purged asset triggers a loss notification naming visible places plus `hiddenCount`
Evidence:

- code: src/app/api/cron/media-purge/route.ts#GET
- test: src/app/api/cron/media-purge/route.test.ts › GET /api/cron/media-purge › purge row còn ref ⇒ thông báo BÁO LỖ kèm danh sách bài học
- test: src/app/api/cron/media-purge/route.test.ts › GET /api/cron/media-purge › báo lỗ kể cả khi MỌI nơi đang dùng đều bị ẩn khỏi owner
- test: src/app/api/cron/media-purge/route.test.ts › GET /api/cron/media-purge › một asset purge lỗi KHÔNG làm chết cả lượt chạy

### S-064-13 MediaManager Trash tab surfaces daysLeft, trashedBytes, restore, and permanent delete

Role: teacher-owner, admin
Given `MediaManager` on `/teach/multimedia`
When viewing the Active tab (bulk-trash skips in-use files unless `isAdmin` passes `?force=1`) or switching to the `"trash"` tab (`?trashed=1`)
Then `MediaManager` displays `trashedBytes` and server-computed `daysLeft`, and exposes `restore` (`POST .../restore`) and `?permanent=1` (`DELETE ?permanent=1`) actions
Evidence:

- code: src/app/teach/multimedia/MediaManager.tsx#MediaManager
- code: src/lib/media-trash.ts#daysLeftBeforePurge
- test: src/app/teach/multimedia/MediaManager.test.tsx › MediaManager — thùng rác › tab Thùng rác gọi ?trashed=1 và hiện số ngày còn lại
- test: src/app/teach/multimedia/MediaManager.test.tsx › MediaManager — thùng rác › Khôi phục gọi POST /restore rồi tải lại danh sách
- test: src/app/teach/multimedia/MediaManager.test.tsx › MediaManager — thùng rác › Xoá vĩnh viễn gọi DELETE ?permanent=1 sau khi xác nhận
- test: src/app/teach/multimedia/MediaManager.test.tsx › an admin force-deletes an in-use file with the ?force=1 flag

### S-064-14 Co-teacher can permanently delete an owner's trashed course asset; restore after purge returns 404

Role: co-teacher, teacher-owner, admin
Given a trashed course-scoped asset (`courseId != null`)
When an `ACCEPTED` co-teacher calls `DELETE /api/media/assets/{id}` with `?permanent=1`, or anyone calls `POST /api/media/assets/{id}/restore` after the row is purged
Then `canManageAsset` lets the co-teacher permanently delete the owner's asset (irreversible), and `restore` after purge returns `404` `"Asset not found"`
Evidence:

- code: src/app/api/media/assets/[id]/route.ts#DELETE
- code: src/app/api/media/assets/[id]/restore/route.ts#POST
- code: src/lib/auth.ts#isCourseTeacher

### S-064-15 purgeAsset deletes DB row before provider bits; withCronRun has no overlap lock

Role: teacher-owner, co-teacher, admin, anonymous
Given `purgeAsset` running during `?permanent=1` or `GET /api/cron/media-purge`
When `prisma.mediaAsset.delete` commits and `deleteProviderBits` fails, or two `media-purge` cron requests overlap
Then provider errors leave a permanent remote orphan with no DB handle (`media-trash.ts`), and `withCronRun` provides no concurrency lock between overlapping cron runs
Evidence:

- code: src/lib/media-trash.ts#purgeAsset
- code: src/lib/cron/with-cron-run.ts#withCronRun
- test: src/lib/media-trash.test.ts › purgeAsset › provider lỗi thì row vẫn bị xoá (best-effort như route hiện tại)

## Endpoints

| Method & Path                       | Purpose                                                           |
| ----------------------------------- | ----------------------------------------------------------------- |
| DELETE /api/media/assets/{id}       | Soft-delete to 7-day trash (default) or purge (`?permanent=1`)    |
| POST /api/media/assets/{id}/restore | Restore a trashed asset and reset `deletedAt` / `purgeWarnedAt`   |
| GET /api/cron/media-purge           | Daily cron: warn at day 5, purge at day 7+24h, report broken refs |

## UI surfaces

- **teacher-owner / teacher / admin:** `/teach/multimedia` (`MediaManager`) — Active/Trash tabs, `trashedBytes` display, `daysLeft` column, single/bulk trash, restore, and permanent delete confirm dialogs.
  Evidence:
  - code: src/app/teach/multimedia/MediaManager.tsx#MediaManager
- **student / anonymous:** Trashed images in lesson bodies are hidden in the course player via the `trashedMedia` sidecar (`findTrashedImageUrls`, see `F-023`, `D-351`); `/teach/multimedia` calls `notFound()` and APIs return `403`/`401`.
  Evidence:
  - decision: D-351
  - code: src/lib/trashed-media.ts#findTrashedImageUrls

## Data

- `MediaAsset`
- `MediaBodyRef`
- `MediaKind`
- `MediaProvider`
- `MediaStatus`

## Open questions

- **OQ-064-1:** `GET /api/cron/media-purge` stamps `purgeWarnedAt = now` on all `toWarn` assets even when `createTransactionalNotification` throws for an owner, allowing purge 24h+ later with no warning — contradicting `D-351` notes (`"chỉ purge khi đã cảnh báo >= 24h"`). Tracked in #134.
  Evidence:
  - decision: D-351
  - code: src/app/api/cron/media-purge/route.ts#GET
- **OQ-064-2:** `POST /api/media/assets/{id}/restore` restricts access to `asset.ownerId === user.id || user.role === "admin"`, contradicting `D-395` (`"(2) trợ giảng bị 404 với tệp của chủ khoá vì cả ba handler so asset.ownerId !== user.id trong khi createMediaAsset gán ownerId = chủ khoá — nay đi qua canManageAsset"`) and creating an asymmetry where a co-teacher can trash and permanently delete (`?permanent=1`) an owner's course asset but cannot restore it. Tracked in #135.
  Evidence:
  - decision: D-395
  - code: src/app/api/media/assets/[id]/restore/route.ts#POST
- **OQ-064-3:** `PATCH /api/lessons/{id}` and `DELETE /api/lessons/{id}` (see `F-022`) call `deleteBunnyVideo` immediately when no other `Lesson` references the video, leaving the `MediaAsset` row `READY` pointing at a deleted Bunny video and still counting toward `storage_max_mb` quota — contradicting `D-351` (`"Thùng rác 7 ngày cho media, thay cho xoá thẳng"`). Tracked in #136.
  Evidence:
  - decision: D-351
  - code: src/app/api/lessons/[id]/route.ts#PATCH
  - code: src/app/api/lessons/[id]/route.ts#DELETE
