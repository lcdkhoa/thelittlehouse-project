# F-065 Audio Transcripts & ASR

Domain: Media
Status: as-is (verified 2026-12-12)

## Summary

`AUDIO` assets store file-level `transcript`, `transcriptSource` (`"manual" | "asr"`), `transcriptVtt`, `transcriptStatus` (`"PENDING" | "RUNNING" | "DONE" | "FAILED"`), `transcriptError`, and `transcriptRequestedAt` (`D-251`, `D-395`). Teachers, `ACCEPTED` co-teachers, and admins trigger automatic speech recognition via `POST /api/media/assets/{id}/transcribe` (free on every plan, guarded by `ASR_MAX_SECONDS = 3600`, `ASR_MAX_BYTES = 100 MB`, and UTC daily budgets `7200s` global / `3600s` per owner), which stamps `PENDING`, schedules `runTranscription` via Next.js `after()` to call Cloudflare Workers AI (`@cf/openai/whisper-large-v3-turbo`, building `transcriptVtt` via `buildVtt`), and returns `202`. `GET /api/cron/asr-sweep` (`withCronRun`, every 10 minutes) sequentially restarts up to `3` non-trashed `PENDING`/`RUNNING` jobs older than `15` minutes. Learners read resolved transcripts (`resolveTranscript` favoring per-usage overrides over `MediaAsset.transcript`) in `LessonSideRail` (`AUDIO` lessons, gated by `lessonLock`) and `QuizQuestionItem` (`AudioTranscriptBlock`, gated by `canSeeTranscript`).

## Roles

| Role          | Access                                                                                                                                                                       |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-065-2, S-065-11, S-065-14 (`403` on `POST .../transcribe`; `401` on `GET /api/cron/asr-sweep` without bearer; reads resolved transcripts in player/quiz when unlocked) |
| teacher-owner | see S-065-1, S-065-3, S-065-4, S-065-5, S-065-6, S-065-7, S-065-8, S-065-9, S-065-10, S-065-13, S-065-14, S-065-15                                                           |
| co-teacher    | see S-065-1, S-065-4, S-065-5, S-065-6, S-065-14, S-065-15 (`canManageAsset` allows `transcribe` and `PATCH` on course-scoped `AUDIO` assets)                                |
| admin         | see S-065-1, S-065-4, S-065-5, S-065-6, S-065-7, S-065-8, S-065-9, S-065-10, S-065-13, S-065-14, S-065-15 (`canManageAsset` bypasses team/ownership checks)                  |
| teacher       | see S-065-3 (`404` on unowned `AUDIO` assets outside their teaching team)                                                                                                    |
| anonymous     | see S-065-2, S-065-8, S-065-9, S-065-11, S-065-12, S-065-15 (`401` on `GET /api/cron/asr-sweep` when bearer missing/invalid; `401` unpinned on `POST .../transcribe`)        |

## Rules

- **BR-065-1:** `POST /api/media/assets/{id}/transcribe` runs `requireAuth(req)` (`401`) → `user.role === "student"` (`403`) → `findUnique` + `canManageAsset` (`404`) → `kind !== "AUDIO"` (`400` `"errors.asr.audioOnly"`) → `deletedAt != null` (`409` `"ASSET_TRASHED"`) → `!providerKey` (`409` `"errors.asr.noBits"`) → `transcriptStatus` in `["PENDING", "RUNNING"]` (`409` `"ASR_ALREADY_RUNNING"`) → non-blank `transcript` without `?overwrite=1` (`409` `"ASR_TRANSCRIPT_EXISTS"`) → `durationSec > ASR_MAX_SECONDS` (`3600`, `413` `"ASR_FILE_TOO_LONG"`) → `assertDailyBudget` (`429` `"ASR_DAILY_LIMIT"` or `"ASR_OWNER_LIMIT"`), then stamps `transcriptStatus = "PENDING"`, `transcriptError = null`, `transcriptRequestedAt = now`, schedules `runTranscription(id)` via `after()` (falling back to fire-and-forget outside request scope), and returns `202` `{ status: "PENDING" }`.
  Evidence:
  - decision: D-395
  - endpoint: POST /api/media/assets/{id}/transcribe
  - code: src/app/api/media/assets/[id]/transcribe/route.ts#POST
  - code: src/lib/auth.ts#isCourseTeacher
  - test: src/app/api/media/assets/[id]/transcribe/route.test.ts › POST /api/media/assets/[id]/transcribe — bốn vai › chủ khoá ⇒ 202 và job được khởi động
  - test: src/app/api/media/assets/[id]/transcribe/route.test.ts › POST transcribe — cổng chặn › đóng dấu PENDING + mốc thời gian TRƯỚC khi trả về
- **BR-065-2:** `assertDailyBudget` sums `durationSec` of assets whose `transcriptRequestedAt >= 00:00 UTC` against `ASR_DAILY_SECONDS_GLOBAL` (`7200s`) and `ASR_DAILY_SECONDS_OWNER` (`3600s`, skipped when `ownerId = null`). Re-transcribing an asset on the same UTC day overwrites `transcriptRequestedAt`, and null `durationSec` contributes `0`.
  Evidence:
  - decision: D-395
  - code: src/lib/asr.ts#assertDailyBudget
  - test: src/lib/asr.test.ts › assertDailyBudget › vượt trần TOÀN HỆ THỐNG ⇒ ASR_DAILY_LIMIT
  - test: src/lib/asr.test.ts › assertDailyBudget › vượt trần MỘT CHỦ SỞ HỮU ⇒ ASR_OWNER_LIMIT
  - test: src/lib/asr.test.ts › assertDailyBudget › đếm từ 00:00 UTC của ngày chứa `now`
- **BR-065-3:** `runTranscription(assetId)` never throws: it marks `RUNNING`, calls `transcribeObject(providerKey)` (reading R2 bytes up to `ASR_MAX_BYTES = 100 MB` and sending the full base64-encoded audio to Cloudflare Workers AI `@cf/openai/whisper-large-v3-turbo`, global region per `docs/legal-compliance.md` §2.3, without forcing `language`, and building WebVTT from `segments[]` via `buildVtt`), and writes `transcript` (`null` if empty), `transcriptVtt`, `transcriptSource = "asr"`, `transcriptStatus = "DONE"`, `transcriptError = null`, plus `durationSec` when model duration `> 0`. Failures write `transcriptStatus = "FAILED"` and `transcriptError` (i18n code or `"ASR_UNKNOWN"`).
  Evidence:
  - decision: D-395
  - code: src/lib/asr-run.ts#runTranscription
  - code: src/lib/asr.ts#transcribeObject
  - code: src/lib/asr-vtt.ts#buildVtt
  - test: src/lib/asr-run.test.ts › runTranscription › ghi text, vtt và nguồn 'asr' khi thành công
  - test: src/lib/asr-run.test.ts › runTranscription › KHÔNG BAO GIỜ ném, kể cả khi chính lần ghi lỗi cũng hỏng
- **BR-065-4:** `GET /api/cron/asr-sweep` requires `isCronAuthorized(req)` (`401`), runs inside `withCronRun("asr-sweep", ...)`, queries up to `3` (`MAX_PER_SWEEP`) non-trashed (`deletedAt = null`) assets with `transcriptStatus` in `["PENDING", "RUNNING"]` and `transcriptRequestedAt < now - 15m` (`STUCK_AFTER_MS`), and runs `runTranscription(row.id)` sequentially to bound memory.
  Evidence:
  - decision: D-395
  - endpoint: GET /api/cron/asr-sweep
  - code: src/app/api/cron/asr-sweep/route.ts#GET
  - test: src/app/api/cron/asr-sweep/route.test.ts › GET /api/cron/asr-sweep › chỉ nhặt PENDING/RUNNING đã quá hạn, và bỏ qua tệp trong thùng rác
  - test: src/app/api/cron/asr-sweep/route.test.ts › GET /api/cron/asr-sweep › giới hạn số job mỗi lượt quét
- **BR-065-5:** Learner transcript resolution uses `loadAssetTranscripts` + `resolveTranscript(usageOverride, assetTranscript)` (non-blank per-usage `Lesson.audioTranscript` or `Question.data.audioTranscript` overrides `MediaAsset.transcript`). `AUDIO` lessons gate via `lessonLock.locked` (`get-course-player.ts`, `GET /api/lessons/{id}`) and render in `LessonSideRail`; quiz prompts gate via `canSeeTranscript({ reveal: resolveReveal(q.data), submitted, isOwnerOrAdmin })` (defaulting to `"after_submit"` fail-closed) and render in `QuizQuestionItem` (`AudioTranscriptBlock`). `MediaAsset.transcriptSource` is not read on learner surfaces, and `MediaAsset.transcriptVtt` is written by `runTranscription`, copied by `replace`, and returned by no endpoint (`GET /api/media/assets/{id}` omits it).
  Evidence:
  - decision: D-251
  - code: src/lib/audio-transcript.ts#resolveTranscript
  - code: src/lib/audio-transcript.ts#canSeeTranscript
  - code: src/lib/audio-transcript-server.ts#loadAssetTranscripts
  - code: src/app/courses/components/LessonSideRail.tsx#LessonSideRail
  - code: src/app/courses/components/QuizQuestionItem.tsx#QuizQuestionItem
  - test: src/lib/audio-transcript.test.ts › resolveTranscript › prefers the per-usage override over the asset's
  - test: src/lib/audio-transcript.test.ts › canSeeTranscript › hides an after_submit transcript until the learner has submitted

## Scenarios

### S-065-1 Owner, co-teacher, or admin starts an ASR job (202)

Role: teacher-owner, co-teacher, admin
Given an active `AUDIO` asset with `providerKey` set and no running ASR job or existing transcript (or `?overwrite=1` passed)
When the owner, an `ACCEPTED` co-teacher, or an `admin` calls `POST /api/media/assets/{id}/transcribe`
Then the route stamps `transcriptStatus = "PENDING"` and `transcriptRequestedAt = now` before returning `202` `{ status: "PENDING" }`, and schedules `runTranscription(id)`
Evidence:

- decision: D-395
- code: src/app/api/media/assets/[id]/transcribe/route.ts#POST
- code: src/lib/auth.ts#isCourseTeacher
- test: src/app/api/media/assets/[id]/transcribe/route.test.ts › POST /api/media/assets/[id]/transcribe — bốn vai › chủ khoá ⇒ 202 và job được khởi động
- test: src/app/api/media/assets/[id]/transcribe/route.test.ts › POST /api/media/assets/[id]/transcribe — bốn vai › trợ giảng ACCEPTED ⇒ 202
- test: src/app/api/media/assets/[id]/transcribe/route.test.ts › POST /api/media/assets/[id]/transcribe — bốn vai › admin ⇒ 202 mà không cần thuộc đội

### S-065-2 Student or anonymous caller rejected on POST transcribe

Role: anonymous, student
Given an unauthenticated visitor or an authenticated `student`
When calling `POST /api/media/assets/{id}/transcribe`
Then `student` receives `403`, and `anonymous` receives `401` (unpinned by route test; enforced by `requireAuth`)
Evidence:

- code: src/app/api/media/assets/[id]/transcribe/route.ts#POST
- test: src/app/api/media/assets/[id]/transcribe/route.test.ts › POST /api/media/assets/[id]/transcribe — bốn vai › học sinh ⇒ 403, không chạm DB

### S-065-3 Missing or unauthorized asset returns 404 on POST transcribe

Role: teacher-owner, teacher
Given a non-existent asset ID or an asset the caller cannot manage via `canManageAsset`
When calling `POST /api/media/assets/{id}/transcribe`
Then the route returns `404` `"Asset not found"` without starting a job
Evidence:

- code: src/app/api/media/assets/[id]/transcribe/route.ts#POST
- test: src/app/api/media/assets/[id]/transcribe/route.test.ts › POST transcribe — cổng chặn › asset không tồn tại ⇒ 404
- test: src/app/api/media/assets/[id]/transcribe/route.test.ts › POST /api/media/assets/[id]/transcribe — bốn vai › giáo viên ngoài đội ⇒ 404, không khởi động job

### S-065-4 Transcribe rejects non-AUDIO (400), trashed (409), and missing-bits (409) assets

Role: teacher-owner, co-teacher, admin
Given an asset that is not `AUDIO`, has `deletedAt != null`, or has `providerKey = null`
When calling `POST /api/media/assets/{id}/transcribe`
Then the route returns `400` `"errors.asr.audioOnly"`, `409` `"ASSET_TRASHED"`, or `409` `"errors.asr.noBits"` respectively
Evidence:

- code: src/app/api/media/assets/[id]/transcribe/route.ts#POST
- test: src/app/api/media/assets/[id]/transcribe/route.test.ts › POST transcribe — cổng chặn › không phải AUDIO ⇒ 400
- test: src/app/api/media/assets/[id]/transcribe/route.test.ts › POST transcribe — cổng chặn › đang ở thùng rác ⇒ 409
- test: src/app/api/media/assets/[id]/transcribe/route.test.ts › POST transcribe — cổng chặn › chưa có bits ⇒ 409

### S-065-5 Transcribe blocks concurrent PENDING/RUNNING jobs (409) and allows FAILED retry

Role: teacher-owner, co-teacher, admin
Given an `AUDIO` asset whose `transcriptStatus` is `"PENDING"` or `"RUNNING"` vs `"FAILED"`
When calling `POST /api/media/assets/{id}/transcribe`
Then `"PENDING"` and `"RUNNING"` return `409` `"ASR_ALREADY_RUNNING"` without starting a second job, whereas `"FAILED"` starts a fresh run (`202`)
Evidence:

- code: src/app/api/media/assets/[id]/transcribe/route.ts#POST
- test: src/app/api/media/assets/[id]/transcribe/route.test.ts › POST transcribe — cổng chặn › đang PENDING ⇒ 409, không khởi động job thứ hai
- test: src/app/api/media/assets/[id]/transcribe/route.test.ts › POST transcribe — cổng chặn › đang RUNNING ⇒ 409
- test: src/app/api/media/assets/[id]/transcribe/route.test.ts › POST transcribe — cổng chặn › đã FAILED ⇒ cho chạy lại

### S-065-6 Existing non-blank transcript requires ?overwrite=1 (409)

Role: teacher-owner, co-teacher, admin
Given an `AUDIO` asset with non-blank `transcript` vs whitespace-only `transcript`
When calling `POST /api/media/assets/{id}/transcribe` without vs with `?overwrite=1`
Then non-blank without `?overwrite=1` returns `409` `"ASR_TRANSCRIPT_EXISTS"`, whereas whitespace-only or `?overwrite=1` proceeds (`202`)
Evidence:

- code: src/app/api/media/assets/[id]/transcribe/route.ts#POST
- test: src/app/api/media/assets/[id]/transcribe/route.test.ts › POST transcribe — cổng chặn › đã có transcript và KHÔNG có ?overwrite=1 ⇒ 409
- test: src/app/api/media/assets/[id]/transcribe/route.test.ts › POST transcribe — cổng chặn › đã có transcript và CÓ ?overwrite=1 ⇒ 202
- test: src/app/api/media/assets/[id]/transcribe/route.test.ts › POST transcribe — cổng chặn › transcript chỉ toàn khoảng trắng KHÔNG tính là đã có

### S-065-7 Duration cap (413) and UTC daily budget (429) enforced on transcribe

Role: teacher-owner, admin
Given an `AUDIO` asset with `durationSec > 3600` (or `null` contributing `0`), or an owner/global UTC daily sum exceeding `3600s` / `7200s`
When calling `POST /api/media/assets/{id}/transcribe`
Then `durationSec > 3600` returns `413` `"ASR_FILE_TOO_LONG"`, `durationSec = null` is allowed with `0` budget weight, and exceeding either daily budget returns `429` without starting the job
Evidence:

- code: src/app/api/media/assets/[id]/transcribe/route.ts#POST
- code: src/lib/asr.ts#assertDailyBudget
- test: src/app/api/media/assets/[id]/transcribe/route.test.ts › POST transcribe — cổng chặn › dài hơn ASR_MAX_SECONDS ⇒ 413
- test: src/app/api/media/assets/[id]/transcribe/route.test.ts › POST transcribe — cổng chặn › durationSec null ⇒ vẫn cho chạy, cộng 0 vào hạn mức
- test: src/app/api/media/assets/[id]/transcribe/route.test.ts › POST transcribe — cổng chặn › hết hạn mức ngày ⇒ 429 và KHÔNG khởi động job

### S-065-8 Background runTranscription persists transcript, VTT, durationSec, and source "asr"

Role: teacher-owner, admin, anonymous
Given `runTranscription(assetId)` executing after `POST .../transcribe`
When `transcribeObject` succeeds with segments and `durationSec > 0`
Then `MediaAsset` updates to `transcriptStatus = "DONE"`, `transcriptSource = "asr"`, `transcriptVtt` from `buildVtt`, `transcript` (or `null` if blank), and `durationSec`
Evidence:

- code: src/lib/asr-run.ts#runTranscription
- test: src/lib/asr-run.test.ts › runTranscription › ghi text, vtt và nguồn 'asr' khi thành công
- test: src/lib/asr-run.test.ts › runTranscription › ghi đè durationSec bằng số đo của model
- test: src/lib/asr-run.test.ts › runTranscription › text rỗng ⇒ ghi null chứ không ghi chuỗi rỗng

### S-065-9 Background runTranscription handles errors and missing/replaced assets safely

Role: teacher-owner, admin, anonymous
Given `runTranscription(assetId)` encountering a `DomainError` (`ASR_NOT_CONFIGURED`, `ASR_OBJECT_MISSING`, `ASR_FILE_TOO_LARGE`, `ASR_UPSTREAM`), an unexpected error, or a deleted/bitless asset
When it catches or short-circuits
Then missing/bitless assets exit silently without writing `FAILED`, `DomainError` writes its i18n code to `transcriptError` (`FAILED`), unknown errors write `"ASR_UNKNOWN"`, and `runTranscription` never rejects
Evidence:

- code: src/lib/asr-run.ts#runTranscription
- code: src/lib/asr.ts#transcribeObject
- test: src/lib/asr-run.test.ts › runTranscription › DomainError hạ cánh thành FAILED kèm đúng KHOÁ i18n
- test: src/lib/asr-run.test.ts › runTranscription › lỗi lạ hạ cánh thành ASR_UNKNOWN, không phải message thô
- test: src/lib/asr-run.test.ts › runTranscription › asset biến mất giữa chừng ⇒ im lặng dừng, không gọi model

### S-065-10 buildVtt builds HH:MM:SS.mmm WebVTT cues from segments[]

Role: teacher-owner, admin
Given `segments[]` from Workers AI (including durations `> 60` minutes, empty/zero-length/NaN segments, or embedded newlines)
When `buildVtt` formats the WebVTT output
Then it emits `HH:MM:SS.mmm` timestamps, collapses internal newlines to single spaces, drops invalid/zero-length cues, and returns `"WEBVTT\n"` when no valid cues remain
Evidence:

- code: src/lib/asr-vtt.ts#buildVtt
- test: src/lib/asr-vtt.test.ts › formatVttTime › tràn sang trường GIỜ sau mốc 60 phút
- test: src/lib/asr-vtt.test.ts › buildVtt › bỏ cue dài bằng 0
- test: src/lib/asr-vtt.test.ts › buildVtt › trả tài liệu chỉ có header khi danh sách rỗng

### S-065-11 ASR sweep cron rejects unauthorized callers (401)

Role: anonymous, student
Given `CRON_SECRET` unset or a missing/invalid `Authorization: Bearer` header
When calling `GET /api/cron/asr-sweep`
Then `isCronAuthorized` fails and the route returns `401` `"Unauthorized"`
Evidence:

- code: src/app/api/cron/asr-sweep/route.ts#GET
- test: src/app/api/cron/asr-sweep/route.test.ts › GET /api/cron/asr-sweep › thiếu bearer ⇒ 401
- test: src/app/api/cron/asr-sweep/route.test.ts › GET /api/cron/asr-sweep › sai bearer ⇒ 401
- test: src/app/api/cron/asr-sweep/route.test.ts › GET /api/cron/asr-sweep › CRON_SECRET chưa đặt ⇒ 401 chứ không phải mở cửa

### S-065-12 ASR sweep cron restarts up to 3 stuck non-trashed jobs sequentially

Role: anonymous
Given an authorized `GET /api/cron/asr-sweep` run
When non-trashed assets have `transcriptStatus` in `["PENDING", "RUNNING"]` and `transcriptRequestedAt < now - 15m`
Then it runs `runTranscription` sequentially for up to `3` assets, isolates individual failures, and returns `200` `{ restarted }`
Evidence:

- code: src/app/api/cron/asr-sweep/route.ts#GET
- test: src/app/api/cron/asr-sweep/route.test.ts › GET /api/cron/asr-sweep › chỉ nhặt PENDING/RUNNING đã quá hạn, và bỏ qua tệp trong thùng rác
- test: src/app/api/cron/asr-sweep/route.test.ts › GET /api/cron/asr-sweep › giới hạn số job mỗi lượt quét
- test: src/app/api/cron/asr-sweep/route.test.ts › GET /api/cron/asr-sweep › một job hỏng KHÔNG chặn job còn lại

### S-065-13 MediaManager polls ASR status and triggers overwrite confirmation

Role: teacher-owner, admin
Given an `AUDIO` asset opened in `MediaManager`'s detail drawer
When the user clicks Transcribe (and confirms overwrite when `409 ASR_TRANSCRIPT_EXISTS` returns)
Then `MediaManager` sets `PENDING`, polls `GET /api/media/assets/{id}` until `DONE` or `FAILED`, and updates `savedTranscript` on `DONE` so subsequent metadata saves preserve `transcriptSource = "asr"` (`D-403`)
Evidence:

- decision: D-403
- code: src/app/teach/multimedia/MediaManager.tsx#MediaManager
- test: src/app/teach/multimedia/MediaManager.asr.test.tsx › MediaManager — transcript tự động (D-394) › xong thì nạp lại nội dung transcript vào ô soạn
- test: src/app/teach/multimedia/MediaManager.asr.test.tsx › MediaManager — transcript tự động (D-394) › đã có transcript ⇒ hỏi xác nhận, rồi gọi lại kèm ?overwrite=1
- test: src/app/teach/multimedia/MediaManager.asr.test.tsx › MediaManager — Lưu không làm mất dấu nguồn transcript (D-397) › chỉ đổi tên ⇒ PATCH KHÔNG mang trường transcript

### S-065-14 Learners view resolved transcripts in LessonSideRail and QuizQuestionItem

Role: student, teacher-owner, co-teacher, admin
Given an `AUDIO` lesson or a quiz audio question referencing a `MediaAsset` with a transcript (and optional per-usage override)
When `lessonLock.locked` is `false` (for lessons) or `canSeeTranscript` is `true` (`reveal === "always"`, `submitted`, or `isOwnerOrAdmin`)
Then `resolveTranscript` returns the per-usage override or falls back to `MediaAsset.transcript` in `LessonSideRail` and `QuizQuestionItem` (`AudioTranscriptBlock`), without showing an automatic-ASR label
Evidence:

- decision: D-251
- code: src/lib/audio-transcript.ts#resolveTranscript
- code: src/lib/audio-transcript-server.ts#loadAssetTranscripts
- code: src/app/courses/components/LessonSideRail.tsx#LessonSideRail
- code: src/app/courses/components/QuizQuestionItem.tsx#QuizQuestionItem
- test: src/lib/audio-transcript-server.test.ts › loadAssetTranscripts › maps each url to its asset transcript
- test: src/lib/audio-transcript.test.ts › canSeeTranscript › shows an always-transcript before submitting

### S-065-15 ASR race conditions on replace, manual PATCH, and 15-minute sweep

Role: teacher-owner, co-teacher, admin, anonymous
Given an `AUDIO` asset with `transcriptStatus` in `["PENDING", "RUNNING"]`
When `replace` swaps `B` into `A`, a teacher or `ACCEPTED` co-teacher sends `PATCH /api/media/assets/{id}` with a manual `transcript`, or `15` minutes elapse without refreshing `transcriptRequestedAt`
Then `replace` sets `A.transcriptStatus` to `B`'s (null for a fresh upload) while an in-flight `runTranscription(A.id)` can still overwrite `A` with the old audio's transcript, `runTranscription` overwrites the manual `PATCH` (`transcriptSource = "asr"` with no status guard), and `asr-sweep` re-runs a slow job still in `RUNNING`
Evidence:

- code: src/lib/asr-run.ts#runTranscription
- code: src/app/api/media/assets/[id]/replace/route.ts#POST
- code: src/app/api/cron/asr-sweep/route.ts#GET

## Endpoints

| Method & Path                          | Purpose                                                          |
| -------------------------------------- | ---------------------------------------------------------------- |
| POST /api/media/assets/{id}/transcribe | Queue background Workers AI ASR transcription for an AUDIO asset |
| GET /api/cron/asr-sweep                | Cron (every 10m): sequentially restart stuck ASR jobs (>15m)     |

## UI surfaces

- **teacher-owner / teacher / admin:** `/teach/multimedia` (`MediaManager`) detail drawer — Transcript field (`PATCH`), Transcribe button, overwrite confirmation dialog, ASR hint/error `ModernAlert` (`#asr-error`), and polling loop.
  Evidence:
  - code: src/app/teach/multimedia/MediaManager.tsx#MediaManager
- **student / teacher-owner / co-teacher / admin:** `LessonSideRail` (`transcript` tab on `AUDIO` lessons, mounted in `LessonPane`) and `QuizQuestionItem` (`AudioTranscriptBlock` on quiz audio prompts, mounted in `QuizRunner` and `VideoLessonPlayer`).
  Evidence:
  - code: src/app/courses/components/LessonSideRail.tsx#LessonSideRail
  - code: src/app/courses/components/LessonPane.tsx#LessonPane
  - code: src/app/courses/components/QuizQuestionItem.tsx#QuizQuestionItem
  - code: src/app/courses/components/QuizRunner.tsx#QuizRunner
  - code: src/app/courses/components/VideoLessonPlayer.tsx#VideoLessonPlayer

## Data

- `MediaAsset`
- `MediaKind`

## Open questions

- **OQ-065-1:** `loadAssetTranscripts`, `LessonSideRail`, `QuizQuestionItem`, and `MediaManager` do not read or display `MediaAsset.transcriptSource`, so AI-generated (`"asr"`) transcripts are shown without an automatic-generation label — contradicting `.agents/skills/legal-compliance/SKILL.md` (`"Shows content an AI model produced (transcript, suggestion, grading)"` | `"Label it as automatic (R-22)."`), tracked in `docs/legal-compliance.md` §6 (`R-22`). Tracked in #137.
  Evidence:
  - code: src/lib/audio-transcript-server.ts#loadAssetTranscripts
  - code: src/app/courses/components/LessonSideRail.tsx#LessonSideRail
  - code: src/app/courses/components/QuizQuestionItem.tsx#QuizQuestionItem
  - code: src/app/teach/multimedia/MediaManager.tsx#MediaManager
