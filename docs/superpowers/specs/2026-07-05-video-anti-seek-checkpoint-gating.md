# Video anti-seek + required checkpoint gating (D-143)

**Date:** 2026-07-05 · **Status:** approved (owner Q&A) · **Scope:** VIDEO lessons in the course player

## Problem

1. Students can cheat `WATCH_END` by dragging the scrubber to the end — the tick intentionally
   counts `currentTime` (old Coursera-style decision, `VideoLessonPlayer.tsx`).
2. In-video checkpoint questions accept **any** answer mid-video; grading happens only at the end
   (`finalize()` → `/quiz/submit`). A student who answers wrong keeps watching.
3. Flag conflict: `quiz.required=true` + `completionEnforced=false` lets the learner mark the
   lesson complete manually, silently voiding the "required" quiz.

## Decisions (owner picks, 2026-07-05)

| #   | Decision                                                                                                                                                                                                                                                            |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Anti-seek is automatic** — no new flag. Active iff `type=VIDEO` ∧ `completionRule=WATCH_END` ∧ `completionEnforced=true` ∧ lesson not yet `COMPLETED` ∧ not preview. Completed lessons and teacher preview seek freely.                                           |
| 2   | **Wrong answer on a required checkpoint → retry in place with options reshuffled each wrong attempt.** Video stays paused until the answer is correct.                                                                                                              |
| 3   | **Client-only enforcement** (matches existing player gating). `maxWatchedSeconds` persists in `localStorage` per lesson so a refresh doesn't reset progress. No server heartbeat in v1; `/progress` stays as-is. Known limit: direct API callers bypass — accepted. |
| 4   | **`quiz.required=true` forces `completionEnforced=true`**, both directions, UI + server clamp.                                                                                                                                                                      |

## Behavior

### Anti-seek (strict playback)

- Track `maxWatchedSeconds` = furthest **continuously watched** position: the tick only advances it
  when `time − lastTime` ≤ poll interval + ~1.5 s margin (i.e. real playback, not a jump).
- Seeking backward: free. Seeking forward past `maxWatched` (+2 s grace): the player seeks back to
  `maxWatched` (`Controller.seekTo` — YT `seekTo`, Vimeo `setCurrentTime`, direct `currentTime=`)
  and shows a brief notice. Re-seeking forward _up to_ `maxWatched` is allowed.
- Under strict mode the `WATCH_END` threshold is computed from `maxWatched/duration` (not
  `currentTime`) — genuine watch time. Non-strict lessons keep the legacy seek-counts behavior.
- Persistence: `localStorage["lh:maxWatched:<lessonId>"]`, written throttled, read on mount.

### Required checkpoint = must answer correctly to continue

Only when `quiz.required=true` (unchanged when `false` — engagement-only, any answer continues):

- At a checkpoint, the answer is graded **immediately** via the new
  `POST /api/lessons/[id]/quiz/check` — body `{questionId, answers: string[]}`, response
  `{correct: boolean}` **only** (no correct ids, no explanation, nothing persisted). Same
  view/lock gates as `/quiz/submit`; question must belong to this lesson's quiz and have
  `atSeconds != null`.
- Wrong → inline error, the question's options are reshuffled (client-side Fisher–Yates), video
  stays paused. Correct → mark answered, resume playback.
- **Dialog buttons (D-144):** gradable required checkpoints show primary **"Trả lời"** (not
  "Tiếp tục học") plus a secondary **"Xem lại video"** from the moment the dialog opens — the
  latter closes the popup, clears the selection, seeks to `atSeconds − 10s` and auto-plays; the
  unanswered question re-triggers the dialog when playback reaches its timestamp again.
  Engagement-only, guest, and end-of-video questions keep the single "Tiếp tục học" button.
- End-of-video `finalize()` via `/quiz/submit` is unchanged and remains the official grade of
  record (checkpoints answered correctly along the way make it pass by construction; end-of-lesson
  questions `atSeconds=null` still run at the end).
- Guests: checkpoints can't be graded → the sign-in notice stays; required quizzes already can't
  complete for guests.

### Flag matrix (final)

| Config                                 | While watching                                 | Lesson completes when                                  |
| -------------------------------------- | ---------------------------------------------- | ------------------------------------------------------ |
| WATCH_END + enforced + quiz required   | anti-seek + checkpoints block on wrong answers | genuine watch ≥ threshold AND quiz passed              |
| WATCH_END + enforced, no required quiz | anti-seek                                      | genuine watch ≥ threshold                              |
| WATCH_END + not enforced               | free seek (legacy: seek counts)                | manual mark always allowed                             |
| MANUAL                                 | free seek                                      | manual mark                                            |
| `lesson.optional=true`                 | same playback rules apply                      | completion simply doesn't count toward the certificate |

### required ⇒ enforced clamp

- `PUT /api/lessons/[id]/quiz` with `required=true` → also sets the lesson's
  `completionEnforced=true` (same transaction).
- `PATCH /api/lessons/[id]` rejects `completionEnforced=false` (400) while the lesson has a quiz
  with `required=true`.
- Teacher UI: `LessonEditor` disables the enforced switch (locked ON, with a hint) when the
  lesson's quiz is required; `QuizEditor`'s required hint mentions the auto anti-seek + enforce.

## Touchpoints

- `src/app/courses/components/VideoLessonPlayer.tsx` — seekTo, maxWatched, strict tick, checkpoint
  check + shuffle-on-wrong; new prop `watchEnforced` (+`completed`).
- `src/app/courses/components/LessonPane.tsx` — pass `watchEnforced`/`completed`.
- New `src/app/api/lessons/[id]/quiz/check/route.ts`; zod `quizCheckSchema` in `validation.ts`.
- `src/app/api/lessons/[id]/quiz/route.ts` (PUT clamp) + `src/app/api/lessons/[id]/route.ts`
  (PATCH guard).
- `src/app/teach/components/LessonEditor.tsx`, `QuizEditor.tsx` — UI clamp + hints.
- i18n vi+en: seek-blocked notice, wrong-answer retry, teacher hints.

## Out of scope (v1)

Server-side watch heartbeat / server-held checkpoint state; anti-cheat for direct API calls;
brute-force-proofing checkpoints beyond option shuffling; blueprint docs (not a structural change).
