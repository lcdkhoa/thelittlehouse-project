# F-010 Video Watch Tracking

Domain: Learner progress
Status: as-is (verified 2026-12-10)

## Summary

`POST /api/lessons/{id}/video-watch` records continuous video-watch progress (`maxWatchedSec`, `durationSec`, `fullWatchedAt`, `rewatchCount`) into `VideoWatch` for enrolled `student` users on `VIDEO` lessons, rejecting `teacher`, `admin`, staff, and unenrolled callers with 403; `VideoWatch` is read only by the teacher research export (`addVideoSheet` / `classroom-excel-research.ts`, D-467), wiped by the teacher reset (D-468), and does not drive lesson completion (`WATCH_END` uses client `onWatchedEnough` + `localStorage`). The pure engine (`applyWatchEvent`) caps progress jumps at `2×` elapsed real time plus 20 seconds, uses server-side `MediaAsset.durationSec` for Bunny videos (for non-Bunny videos, a client-declared small `duration` can set `fullWatchedAt` early — accepted risk in D-467), sets `fullWatchedAt` once at `100 - WATCH_THRESHOLD_TOLERANCE_PCT` (99%), and counts rewatches on subsequent plays after completion. Separately, `POST /api/lessons/{id}/video-play` meters uploaded Bunny video bandwidth against the course owner's monthly allowance (including owner/admin previews) without ever blocking playback, notifying the owner at 80% and 100% usage.

## Roles

| Role          | Access                                                                                                                        |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-010-1, S-010-2, S-010-3, S-010-5, S-010-6                                                                               |
| teacher-owner | see S-010-4, S-010-5 (denied watch tracking; video-play still meters)                                                         |
| co-teacher    | see S-010-4, S-010-5 (denied watch tracking; video-play still meters)                                                         |
| admin         | see S-010-4, S-010-5 (denied watch tracking; video-play still meters)                                                         |
| teacher       | see S-010-4, S-010-5 (denied watch tracking; video-play meters on `PUBLIC` courses and `PRIVATE` courses they are invited to) |
| anonymous     | see S-010-7                                                                                                                   |

## Rules

- **BR-010-1:** `POST /api/lessons/{id}/video-watch` is rate-limited (30/60s per `userId`), rejects `teacher` (`assertLearner`), `admin` (`role === "admin"`), `gate.isOwnerOrAdmin` (defence in depth, since `getLessonGate` sets `isOwnerOrAdmin` only for `admin`/`teacher`), locked modules, and unenrolled users with 403, rejects non-`VIDEO` lessons with 400, and returns 404 when the lesson is missing or unviewable.
  Evidence:
  - decision: D-467
  - code: src/app/api/lessons/[id]/video-watch/route.ts#POST
  - code: src/lib/course-access.ts#getLessonGate
  - test: src/app/api/lessons/[id]/video-watch/route.test.ts › 403 giáo viên (assertLearner)
  - test: src/app/api/lessons/[id]/video-watch/route.test.ts › 403 admin, không ghi
  - test: src/app/api/lessons/[id]/video-watch/route.test.ts › 403 chủ khoá / co-teacher ACCEPTED (isOwnerOrAdmin) — không ghi
  - test: src/app/api/lessons/[id]/video-watch/route.test.ts › 400 khi bài không phải VIDEO
  - test: src/app/api/lessons/[id]/video-watch/route.test.ts › 403 khi chưa ghi danh
- **BR-010-2:** `applyWatchEvent` caps `maxWatchedSec` advances at `prevMax + elapsedSec * RATE_CAP_MULTIPLIER + RATE_CAP_GRACE_SEC` (`2×` elapsed + 20s, or 20s on the first event), never decreases `maxWatchedSec`, clamps to `durationSec`, and uses `MediaAsset.durationSec` over client-reported duration when available (for non-Bunny videos, a small client `duration` can set `fullWatchedAt` early — accepted risk in D-467).
  Evidence:
  - decision: D-467
  - code: src/lib/video-watch.ts#applyWatchEvent
  - test: src/lib/video-watch.test.ts › applyWatchEvent › nhảy cóc bị cắt theo 2× thời gian thực + 20s
  - test: src/lib/video-watch.test.ts › applyWatchEvent › serverDurationSec thắng duration client
  - test: src/lib/video-watch.test.ts › applyWatchEvent › không giảm khi position nhỏ hơn
- **BR-010-3:** `isFullyWatched` marks `fullWatchedAt` once when `(maxWatchedSec / durationSec) * 100 >= 100 - WATCH_THRESHOLD_TOLERANCE_PCT` (99%); `rewatchCount` increments by 1 only on `event === "play"` after `fullWatchedAt` is set and either `sessionId` changed or `fromEnded === true`.
  Evidence:
  - decision: D-467
  - code: src/lib/video-watch.ts#isFullyWatched
  - code: src/lib/lesson-completion.ts#WATCH_THRESHOLD_TOLERANCE_PCT
  - test: src/lib/video-watch.test.ts › applyWatchEvent › đạt 99% ⇒ fullWatchedAt = now; lần sau không đổi
  - test: src/lib/video-watch.test.ts › applyWatchEvent › đã đủ, phiên mới ⇒ +1
  - test: src/lib/video-watch.test.ts › applyWatchEvent › đã đủ, cùng phiên, play lại sau pause ⇒ 0
  - test: src/lib/video-watch.test.ts › applyWatchEvent › đã đủ, cùng phiên, fromEnded ⇒ +1
- **BR-010-4:** `recordWatchEvent` executes in a `Serializable` transaction and retries once on `P2002` or `P2034`, falling back to reading the stored row on a second conflict instead of failing with 500.
  Evidence:
  - code: src/lib/video-watch-service.ts#recordWatchEvent
  - test: src/lib/video-watch-service.test.ts › recordWatchEvent › P2002 lần đầu ⇒ thử lại một lần và thành công
  - test: src/lib/video-watch-service.test.ts › recordWatchEvent › P2002 hai lần ⇒ trả trạng thái đang lưu, không ném
  - test: src/lib/video-watch-service.test.ts › recordWatchEvent › transaction chạy Serializable
- **BR-010-5:** `POST /api/lessons/{id}/video-play` is rate-limited (60/60s per `userId`), meters uploaded Bunny videos (`bunnyVideoId` + `MediaAsset`) against the course owner's monthly egress allowance without blocking playback when over quota, notifies the owner at 80% and 100%, and skips external embeds.
  Evidence:
  - decision: D-272
  - code: src/app/api/lessons/[id]/video-play/route.ts#POST
  - test: src/app/api/lessons/[id]/video-play/route.test.ts › học viên đăng nhập: ghi nhận egress cho chủ khoá, rate limit theo userId
  - test: src/app/api/lessons/[id]/video-play/route.test.ts › vượt ngưỡng 80% băng thông ⇒ gửi thông báo cho chủ khoá

## Scenarios

### S-010-1 Enrolled student records video watch events

Role: student
Given an enrolled `student` watching an unlocked `VIDEO` lesson
When the client sends `POST /api/lessons/{id}/video-watch` with `{ sessionId, event, position, duration }`
Then `VideoWatch` is upserted with rate-capped `maxWatchedSec` and `{ maxWatchedSec, durationSec }` is returned with 200
Evidence:

- test: src/app/api/lessons/[id]/video-watch/route.test.ts › học sinh hợp lệ ⇒ gọi recordWatchEvent(userId, lessonId, ev) và trả {maxWatchedSec, durationSec}

### S-010-2 Unenrolled, locked, or rate-limited student is rejected on video-watch

Role: student
Given a `student` who is unenrolled, viewing a locked module, or exceeding 30 requests/60s
When the student calls `POST /api/lessons/{id}/video-watch`
Then the server responds with 403 (unenrolled/locked) or 429 (rate limit) without calling `recordWatchEvent`
Evidence:

- test: src/app/api/lessons/[id]/video-watch/route.test.ts › 403 khi chưa ghi danh
- test: src/app/api/lessons/[id]/video-watch/route.test.ts › 403 khi bài bị khoá
- test: src/app/api/lessons/[id]/video-watch/route.test.ts › 429 khi vượt rate limit

### S-010-3 Non-VIDEO lesson, missing lesson, or invalid body returns 400/404 on video-watch

Role: student
Given an enrolled `student` calling `POST /api/lessons/{id}/video-watch` on a non-`VIDEO` lesson, missing lesson, or with an invalid payload
When validation and gating run
Then the server responds with 400 (non-`VIDEO` or invalid body) or 404 (missing/unviewable)
Evidence:

- test: src/app/api/lessons/[id]/video-watch/route.test.ts › 400 khi bài không phải VIDEO
- test: src/app/api/lessons/[id]/video-watch/route.test.ts › 400 khi body sai
- test: src/app/api/lessons/[id]/video-watch/route.test.ts › 404 khi không xem được bài (gate null và canView false)

### S-010-4 Staff, teachers, and admins are denied video-watch tracking

Role: teacher-owner, co-teacher, admin, teacher
Given a `teacher-owner`, `co-teacher`, `admin`, or non-team `teacher`
When the user calls `POST /api/lessons/{id}/video-watch`
Then `assertLearner` rejects `teacher`-role callers and the `role === "admin"` guard rejects `admin` with 403 without writing `VideoWatch` (with `gate.isOwnerOrAdmin` as defence in depth)
Evidence:

- code: src/lib/course-access.ts#getLessonGate
- test: src/app/api/lessons/[id]/video-watch/route.test.ts › 403 giáo viên (assertLearner)
- test: src/app/api/lessons/[id]/video-watch/route.test.ts › 403 admin, không ghi
- test: src/app/api/lessons/[id]/video-watch/route.test.ts › 403 chủ khoá / co-teacher ACCEPTED (isOwnerOrAdmin) — không ghi

### S-010-5 Authenticated viewer triggers Bunny bandwidth metering on video-play

Role: student, teacher-owner, co-teacher, admin, teacher
Given an authenticated user with `canView` (including a non-team `teacher` on a `PUBLIC` course) and unlocked access for non-staff playing a Bunny-hosted video lesson
When the client calls `POST /api/lessons/{id}/video-play`
Then `recordVideoPlay` meters the owner's bandwidth and returns `{ recorded }` with 200 (never blocking playback)
Evidence:

- code: src/app/api/lessons/[id]/video-play/route.ts#POST
- code: src/lib/course-access.ts#getLessonGate
- test: src/app/api/lessons/[id]/video-play/route.test.ts › học viên đăng nhập: ghi nhận egress cho chủ khoá, rate limit theo userId

### S-010-6 Student receives 403 on video-play when the module is locked

Role: student
Given a `student` whose module/section/lesson is locked
When the student calls `POST /api/lessons/{id}/video-play`
Then the server responds with 403
Evidence:

- test: src/app/api/lessons/[id]/video-play/route.test.ts › module bị khoá ⇒ 403

### S-010-7 Anonymous visitors receive 401 on video-watch and video-play

Role: anonymous
Given an unauthenticated visitor
When the visitor calls `POST /api/lessons/{id}/video-watch` or `POST /api/lessons/{id}/video-play`
Then `requireAuth` rejects the request with 401
Evidence:

- test: src/app/api/lessons/[id]/video-watch/route.test.ts › 401 khi chưa đăng nhập
- test: src/app/api/lessons/[id]/video-play/route.test.ts › không phiên ⇒ 401, không tăng egress chủ khoá

## Endpoints

| Method & Path                      | Purpose                                                              |
| ---------------------------------- | -------------------------------------------------------------------- |
| POST /api/lessons/{id}/video-watch | Record video watch position, full-watch timestamp, and rewatch count |
| POST /api/lessons/{id}/video-play  | Meter uploaded Bunny video playback against owner monthly bandwidth  |

## UI surfaces

- **student:** In `VideoLessonPlayer` (mounted by `LessonPane`), `useVideoWatchTracker` is enabled when `mediaTag === "video" && isAuthenticated && !preview && !simulate && user?.role === "student"`, posting `play`/`beat`/`ended` events to `POST /api/lessons/{id}/video-watch` (with 15s beat interval and `keepalive` on `pagehide`); `POST /api/lessons/{id}/video-play` fires once per mount on first `play` only when `kind === "hls" && isAuthenticated` (never for YouTube, Vimeo, direct, or `AUDIO`), and `strict` anti-seek is enforced when `watchEnforced && !completed`.
  Evidence:
  - decision: D-272
  - code: src/app/courses/components/VideoLessonPlayer.tsx#VideoLessonPlayer
  - code: src/app/courses/components/useVideoWatchTracker.ts#useVideoWatchTracker
  - code: src/app/courses/components/LessonPane.tsx#LessonPane
- **teacher-owner, co-teacher, admin, teacher:** In `VideoLessonPlayer`, `useVideoWatchTracker` is off because `user?.role === "student"` is false. `POST /api/lessons/{id}/video-play` still fires once per mount on first `play` when `kind === "hls" && isAuthenticated`. Staff opening `/courses/[slug]/learn` without `?preview=1` receive `preview = false` (`CoursePlayerPage`), so `strict` anti-seek (`watchEnforced && !completed && (!preview || simulate)`) is ON for them unless `?preview=1` (without `?simulate=1`) is passed; for a non-team `teacher`, `?preview=1` is ignored (`preview = sp.preview === "1" && data.isOwnerOrAdmin`), so `(!preview || simulate)` is always true and `strict` reduces to `watchEnforced && !completed`.
  Evidence:
  - code: src/app/courses/components/VideoLessonPlayer.tsx#VideoLessonPlayer
  - code: src/app/courses/[slug]/learn/page.tsx#CoursePlayerPage

## Data

- `VideoWatch`
- `Lesson`
- `MediaAsset`
- `Enrollment`
- `Notification`

## Open questions

None.
