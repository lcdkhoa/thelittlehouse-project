# F-012 In-Lesson Checkpoints

Domain: Learner progress
Status: as-is (verified 2026-12-10)

## Summary

`POST /api/lessons/{id}/quiz/check` grades a single mid-video checkpoint question (`atSeconds !== null`) during playback and returns `{ correct }` (without ever revealing the answer key or explanation), or `{ recorded: true }` when `recordOnly: true` is sent for optional checkpoints. For enrolled `student` users on `VIDEO` lessons, it also records the learner's first answer into `CheckpointFirstAnswer` keyed by `(userId, lessonId, ordinal)` using `createMany(..., { skipDuplicates: true })` so later retries never overwrite the initial response; `CheckpointFirstAnswer` is read only by the teacher research export (`addVideoSheet` / `classroom-excel-research.ts`, D-467) and wiped by the teacher reset (D-468). `teacher`, `admin`, staff (`isOwnerOrAdmin`), unenrolled viewers, and `AUDIO` lessons still receive `{ correct }` grading without writing `CheckpointFirstAnswer`.

## Roles

| Role          | Access                                                         |
| ------------- | -------------------------------------------------------------- |
| student       | see S-012-1, S-012-2, S-012-3, S-012-4, S-012-6                |
| teacher-owner | see S-012-5 (graded without recording `CheckpointFirstAnswer`) |
| co-teacher    | see S-012-5 (graded without recording `CheckpointFirstAnswer`) |
| admin         | see S-012-5 (graded without recording `CheckpointFirstAnswer`) |
| teacher       | see S-012-5 (graded without recording `CheckpointFirstAnswer`) |
| anonymous     | see S-012-7                                                    |

## Rules

- **BR-012-1:** `POST /api/lessons/{id}/quiz/check` returns `{ correct }` only (never answer keys or explanations), or `{ recorded: true }` when `recordOnly === true`, has no rate limit (no rate limit in code; `D-143` requires retry until correct — `D-143` originally persisted nothing, and `D-467` later added first-answer recording), and rejects choice questions with zero options (400) or non-checkpoint questions (`atSeconds: null`, 404).
  Evidence:
  - decision: D-143
  - decision: D-467
  - code: src/app/api/lessons/[id]/quiz/check/route.ts#POST
  - test: src/app/api/lessons/[id]/quiz/check/route.test.ts › POST /api/lessons/[id]/quiz/check › phản hồi không bao giờ chứa đáp án
  - test: src/app/api/lessons/[id]/quiz/check/route.test.ts › POST /api/lessons/[id]/quiz/check › recordOnly ⇒ trả {recorded:true}, không có correct
  - test: src/app/api/lessons/[id]/quiz/check/route.test.ts › POST /api/lessons/[id]/quiz/check › 400 when a CHOICE question has no options (nothing to grade against)
- **BR-012-2:** `CheckpointFirstAnswer` is written best-effort only when `user.role !== "teacher"`, `user.role !== "admin"`, `!gate.isOwnerOrAdmin` (defence in depth, since `getLessonGate` sets `isOwnerOrAdmin` only for `admin`/`teacher`), `gate.type === "VIDEO"`, and an `Enrollment` exists; `createMany` with `skipDuplicates: true` preserves the first answer per `(userId, lessonId, ordinal)`, and recording errors are logged via `reportError` without failing the response.
  Evidence:
  - decision: D-467
  - code: src/app/api/lessons/[id]/quiz/check/route.ts#POST
  - code: src/lib/course-access.ts#getLessonGate
  - test: src/app/api/lessons/[id]/quiz/check/route.test.ts › POST /api/lessons/[id]/quiz/check › học sinh ghi danh: ghi lần trả lời đầu với ordinal đúng
  - test: src/app/api/lessons/[id]/quiz/check/route.test.ts › POST /api/lessons/[id]/quiz/check › trả lời sai rồi đúng: lần 2 vẫn gọi createMany với skipDuplicates (DB giữ lần đầu)
  - test: src/app/api/lessons/[id]/quiz/check/route.test.ts › POST /api/lessons/[id]/quiz/check › createMany ném lỗi ⇒ vẫn 200 {correct}, reportError được gọi
- **BR-012-3:** `checkpointOrdinal` assigns 1-based ordinals by sorting checkpoints on `(atSeconds, sortOrder)` rather than referencing `Question.id` as a foreign key, because `PUT /api/lessons/{id}/quiz` recreates `Question` rows on save.
  Evidence:
  - decision: D-467
  - code: src/lib/video-watch.ts#checkpointOrdinal
  - test: src/lib/video-watch.test.ts › checkpointOrdinal › sắp xếp theo thời điểm rồi thứ tự

## Scenarios

### S-012-1 Enrolled student checks a checkpoint and records first answer

Role: student
Given an enrolled `student` answering a checkpoint on an unlocked `VIDEO` lesson
When the student posts to `POST /api/lessons/{id}/quiz/check`
Then `CheckpointFirstAnswer` is written with `skipDuplicates: true` for the 1-based `ordinal` and `{ correct }` (or `{ recorded: true }` if `recordOnly: true`) is returned with 200
Evidence:

- test: src/app/api/lessons/[id]/quiz/check/route.test.ts › POST /api/lessons/[id]/quiz/check › học sinh ghi danh: ghi lần trả lời đầu với ordinal đúng
- test: src/app/api/lessons/[id]/quiz/check/route.test.ts › POST /api/lessons/[id]/quiz/check › trả lời sai rồi đúng: lần 2 vẫn gọi createMany với skipDuplicates (DB giữ lần đầu)
- test: src/app/api/lessons/[id]/quiz/check/route.test.ts › POST /api/lessons/[id]/quiz/check › recordOnly ⇒ trả {recorded:true}, không có correct

### S-012-2 Unenrolled student or AUDIO lesson is graded without recording

Role: student
Given a `student` who is not enrolled in the course, or a checkpoint on an `AUDIO` lesson
When the student calls `POST /api/lessons/{id}/quiz/check`
Then `{ correct }` is returned with 200 without writing `CheckpointFirstAnswer`
Evidence:

- test: src/app/api/lessons/[id]/quiz/check/route.test.ts › POST /api/lessons/[id]/quiz/check › chưa ghi danh ⇒ không ghi, vẫn trả {correct}
- test: src/app/api/lessons/[id]/quiz/check/route.test.ts › POST /api/lessons/[id]/quiz/check › bài không phải VIDEO (AUDIO) ⇒ không ghi

### S-012-3 Missing lesson or missing checkpoint returns 404

Role: student
Given an authenticated `student` and a non-existent lesson, unviewable course, or non-checkpoint question
When the student calls `POST /api/lessons/{id}/quiz/check`
Then the server responds with 404
Evidence:

- test: src/app/api/lessons/[id]/quiz/check/route.test.ts › POST /api/lessons/[id]/quiz/check › 404 when the lesson gate is missing
- test: src/app/api/lessons/[id]/quiz/check/route.test.ts › POST /api/lessons/[id]/quiz/check › 404 when the checkpoint question is not found

### S-012-4 Invalid payload or empty-option choice question returns 400

Role: student
Given an authenticated `student` sending an invalid body or targeting a choice question with no options
When `POST /api/lessons/{id}/quiz/check` runs
Then the server responds with 400
Evidence:

- test: src/app/api/lessons/[id]/quiz/check/route.test.ts › POST /api/lessons/[id]/quiz/check › 400 when the body is invalid (zod)
- test: src/app/api/lessons/[id]/quiz/check/route.test.ts › POST /api/lessons/[id]/quiz/check › 400 when a CHOICE question has no options (nothing to grade against)

### S-012-5 Teaching staff, admins, and non-team teachers are graded without recording

Role: teacher-owner, co-teacher, admin, teacher
Given a `teacher-owner`, `ACCEPTED` `co-teacher`, `admin`, or non-team `teacher` with view access
When the user calls `POST /api/lessons/{id}/quiz/check`
Then `{ correct }` is returned with 200 without writing `CheckpointFirstAnswer`
Evidence:

- test: src/app/api/lessons/[id]/quiz/check/route.test.ts › POST /api/lessons/[id]/quiz/check › admin ⇒ vẫn chấm, không ghi
- test: src/app/api/lessons/[id]/quiz/check/route.test.ts › POST /api/lessons/[id]/quiz/check › teacher ⇒ không ghi
- test: src/app/api/lessons/[id]/quiz/check/route.test.ts › POST /api/lessons/[id]/quiz/check › chủ khoá / co-teacher (isOwnerOrAdmin) ⇒ vẫn chấm {correct}, không ghi

### S-012-6 Locked module rejects student checkpoint check with 403

Role: student
Given a `student` whose module/section/lesson is locked
When the student calls `POST /api/lessons/{id}/quiz/check`
Then the server responds with 403
Evidence:

- code: src/app/api/lessons/[id]/quiz/check/route.ts#POST

### S-012-7 Anonymous visitors receive 401 even with a share token

Role: anonymous
Given an unauthenticated visitor (with or without `?share=`)
When the visitor calls `POST /api/lessons/{id}/quiz/check`
Then the server responds with 401
Evidence:

- test: src/app/api/lessons/[id]/quiz/check/route.test.ts › POST /api/lessons/[id]/quiz/check › không phiên + ?share=<token hợp lệ> ⇒ 401, body không có dữ liệu bài

## Endpoints

| Method & Path                     | Purpose                                                              |
| --------------------------------- | -------------------------------------------------------------------- |
| POST /api/lessons/{id}/quiz/check | Grade a mid-video checkpoint and record `CheckpointFirstAnswer` once |

## UI surfaces

- **student:** On `VIDEO` and `AUDIO` (`mediaTag="audio"`) lessons in `VideoLessonPlayer` (mounted by `LessonPane`), required checkpoints pause playback and post to `POST /api/lessons/{id}/quiz/check`; a wrong answer keeps playback paused, shows `courses.video.checkpointWrong`, clears the selection, and reshuffles options until answered correctly. Non-required checkpoints on `VIDEO` outside `?preview=1`/`?simulate=1` (`trackingEnabled`) send one fire-and-forget `recordOnly: true` post to `POST /api/lessons/{id}/quiz/check` when continuing, with no grading.
  Evidence:
  - decision: D-143
  - code: src/app/courses/components/VideoLessonPlayer.tsx#VideoLessonPlayer
  - code: src/app/courses/components/LessonPane.tsx#LessonPane
- **teacher-owner, co-teacher, admin, teacher:** Required checkpoints in `VideoLessonPlayer` are graded via `POST /api/lessons/{id}/quiz/check` (including in `?preview=1` and `?simulate=1`, without sending a `?preview` flag), without recording `CheckpointFirstAnswer`; non-required checkpoints send no request because `trackingEnabled` is false.
  Evidence:
  - code: src/app/courses/components/VideoLessonPlayer.tsx#VideoLessonPlayer

## Data

- `CheckpointFirstAnswer`
- `Question`
- `Lesson`
- `Enrollment`

## Open questions

None.
