# Audio Transcript + Listen-Count Report — Design

**Date:** 2026-07-25
**Status:** Approved design (pending spec review)
**Scope:** the two items left owing by **D-249/D-250**:

- **A.** Transcripts for audio — both AUDIO lessons (`Lesson.audioUrl`) and audio attached to
  quiz questions (`Question.mediaUrl` + `mediaKind=AUDIO`). This is sub-project **D** of the
  media epic (`docs/superpowers/specs/2026-07-16-audio-lessons-and-quiz-audio-design.md:163`),
  narrowed to **audio only** — VIDEO captions stay out.
- **B.** A teacher-facing report of **how many times each learner played a quiz question's
  audio**, using the `QuizAudioPlay` counter D-250 already writes but nobody can read.

## 1. Motivation

D-250 made the audio play budget real (server-counted, no seek bar) but left it write-only: a
teacher sets "listen at most 3 times" and then has no way to see who ran out, who kept hammering
the button, or which question the whole class exhausted. And a listening question without a
transcript is a dead end for the learner who got it wrong — every APTIS practice book prints the
transcript in its answer key.

## 2. Decisions (from brainstorming, 2026-07-25)

| #   | Decision                                                                                                                         | Owner's call                     |
| --- | -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| 1   | Transcript covers **both** AUDIO lessons and quiz-question audio, one batch                                                      | yes                              |
| 2   | Transcript text belongs to the **audio file** (`MediaAsset`), with a **per-usage override**                                      | yes                              |
| 3   | Reveal policy: **`always`** or **`after_submit`** only                                                                           | yes                              |
| 4   | Text is **typed/pasted by the teacher**; ASR deferred, but leave a `source` marker                                               | yes                              |
| 5   | Transcript is **free on every plan** — no `FEATURE_REGISTRY` key                                                                 | yes                              |
| 6   | Listen report lives in the **gradebook cell + the existing detail dialog**, shown for **every** course (not only proctored ones) | yes                              |
| 7   | Report carries the **full per-play timeline**, not just a counter                                                                | yes                              |
| 8   | Timeline is **lazy-loaded** via its own route, NOT embedded in the gradebook payload                                             | yes (agent's counter-proposal)   |
| 9   | `IntegrityDetailDialog` is **repurposed** into a general attempt-detail dialog that opens on unproctored courses too             | yes (behaviour change, accepted) |

### Rejected, and why

- **"Unlock the transcript once the learner runs out of plays."** Turns the penalty into a reward:
  the fastest way to get the script is to burn every play without listening.
- **"Unlock only on a correct answer."** Three problems. (a) It abandons exactly the learner who
  needs the script. (b) Correctness is only known at `/quiz/submit` for a normal quiz — the
  per-question grader `check/route.ts` accepts **in-video checkpoints only**
  (`atSeconds: { not: null }`, `check/route.ts:33`). (c) If it _were_ wired to live grading, the
  unlock state becomes a free answer oracle: flip an answer, watch whether the button lights up.
- **Timestamped / click-to-seek / karaoke-highlight transcript.** Directly re-opens the hole D-250
  closed: `LimitedAudioPlayer` deliberately has no seek bar. Deferred, and when it lands it is for
  AUDIO lessons only.
- **A child table for the play timeline.** `maxPlays` is hard-capped at 10
  (`AUDIO_MAX_PLAYS_LIMIT`, `src/lib/quiz-audio-plays.ts:16`) and unlimited questions create no row
  at all (`audio-play/route.ts:56`), so a row's timeline is bounded at ~a dozen entries. A table
  would be over-engineering.
- **A separate per-quiz class×question report page.** Genuinely useful ("question 4 exhausted the
  whole class ⇒ the audio is too hard") but a new route + page + i18n. Out of scope.
- **Listen counts in the gradebook CSV export.** Out of scope.

## 3. Part A — Transcript

### 3.1 Data model

Three write sites, one read path.

```prisma
model MediaAsset {
  // …
  // Transcript of an AUDIO asset (typed by the teacher). Belongs to the FILE, so
  // reusing the clip in another question/lesson carries the transcript with it.
  transcript       String?
  transcriptSource String? // "manual" | (future) "asr"
}

model Lesson {
  // …
  // Per-usage override for an AUDIO lesson. null = fall back to the asset's.
  audioTranscript String?
}
```

Quiz questions need **no migration**: the override goes in the existing `Question.data` JSON,
alongside `audioMaxPlays` which already lives there (`prisma/schema.prisma:1139`).

```ts
// Question.data additions
audioTranscript?: string;          // per-question override; absent ⇒ use the asset's
audioTranscriptReveal?: "always" | "after_submit";   // default "after_submit"
```

`after_submit` is the default on purpose: a teacher who never touches the setting gets the safe
behaviour, not a leaked exam.

An AUDIO **lesson** has no submission, so it has no reveal enum — its transcript is either present
(shown) or absent (tab stays empty). The enum is a quiz-question concept only. A lesson transcript
is withheld exactly like the audio itself when the module is locked for a non-owner:
`src/app/api/lessons/[id]/route.ts:32` already nulls `audioUrl` under a lock, and the transcript
must follow the same branch — otherwise it becomes a way to read a locked lesson's content.

**Prompt audio only.** A question can also carry audio on individual answers/matching cards
(`QuizQuestionItem.tsx:566`). Transcripts in this batch apply to the **prompt** clip
(`Question.mediaUrl`) only; per-answer clips get no transcript. Two reasons: an answer-level clip is
a word or phrase, not a passage worth transcribing, and giving each answer its own transcript would
hand the learner the answer key in text form.

Text is a **single plain string**, not `LocalizedString`: a transcript is already in the language
of its audio, so `resolveLocale` does not apply.

### 3.2 The one resolver

Two sources of truth is the price the owner accepted for override-ability. The thing that keeps it
from turning into a bug is that exactly one pure function decides which wins, and every reader —
quiz serve, quiz submit, lesson serve, teacher editors — calls it.

```ts
// src/lib/audio-transcript.ts  — PURE. No prisma, no server-only, no React.
export function resolveTranscript(
  usageOverride: string | null | undefined,
  assetTranscript: string | null | undefined,
): string | null;

export function resolveReveal(data: unknown): "always" | "after_submit";

/** May THIS reader see it yet? The single gate. */
export function canSeeTranscript(opts: {
  reveal: "always" | "after_submit";
  submitted: boolean; // this reader has a graded result in hand
  isOwnerOrAdmin: boolean; // author preview — always yes
}): boolean;
```

**Do NOT import `@/lib/api-helpers` here.** It pulls in `auth` → `prisma` and throws at import
time without `DATABASE_URL`, which is exactly what broke the pure parser's tests in D-248. Use
`@/lib/domain-error` if this module ever needs to throw. `src/lib/quiz-audio-plays.ts:9-12`
carries the same warning — follow it.

### 3.3 Serving it without leaking it

The rule that makes the whole feature real rather than decorative: **the server must not put the
transcript in the exam payload.** Shipping it and hiding it in the client is defeated by DevTools.

There is already an exact precedent to copy — `explanation`. The serve route nulls it for learners
(`src/app/api/lessons/[id]/quiz/route.ts:147`) and the submit route is where it appears
("explanations are only revealed here, after submission", `submit/route.ts:25`). Transcript rides
the same two channels:

| Reveal           | Where the transcript appears                                                                                                                                |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `always`         | the serve payload, next to `audioMaxPlays` (`route.ts:154`, `start/route.ts:137`)                                                                           |
| `after_submit`   | **absent** from the serve payload; present in the `results[]` of the submit response (`submit/route.ts:118` guest branch, `:263` learner branch)            |
| any, owner/admin | always in the serve payload — `gate.isOwnerOrAdmin` short-circuits at `route.ts:125`, mirroring how `audio-play/route.ts:56` skips the counter for previews |

Guests need no special case. A share-link guest does submit and is graded
(`submit/route.ts:37`), so `after_submit` resolves for them through the ordinary path; nothing is
persisted and nothing needs to be.

**To verify during implementation, not to assume:** what happens when a learner reloads after
submitting. If the review is reconstructed from the serve route rather than from the submit
response held in client state, the serve route must itself detect "this learner already has a
graded attempt" before attaching the transcript. D-228 already reasons about post-attempt reveal
state, so there is precedent to reuse — read it before writing, do not guess.

### 3.4 UI

**Learner, quiz question** — a collapsible "Transcript" block directly under the audio, rendered
inside `src/app/courses/components/QuizQuestionItem.tsx` where `QuizFieldMedia` already sits
(`:405` for the prompt, `:566` for per-answer media). This is the single renderer for every
question type in both the full-page runner and the in-video checkpoint dialog (D-183) and a GROUP
child goes through the same components (D-187). **Adding a second transcript renderer is the exact
bug those two decisions fixed** — extend this one.

**Learner, AUDIO lesson** — flip the `transcript` tab in `src/app/courses/components/LessonSideRail.tsx:52`
from `ready: false` to real content.

**Teacher, per-file** — a transcript field in the asset detail of `src/app/teach/multimedia/MediaManager.tsx`,
saved through the existing `PATCH /api/media/assets/[id]` (`assets/[id]/route.ts:81`), which
already edits name/description and already rejects students (`:84`).

**Teacher, per-usage** — an override field plus the reveal selector in `QuizEditor`, next to the
existing `audioMaxPlays` control; and an override field in `LessonEditor` next to the audio picker
(`LessonEditor.tsx:1488`).

Every new string goes through i18n in **both** vi and en.

### 3.5 Known limitation, accepted

Audio pasted as an **external direct-file URL** (allowed for lessons — `prisma/schema.prisma:754`)
has no `MediaAsset` row, so it has no file-level transcript. The per-usage override covers it, which
is precisely why the owner chose the override variant. The teacher UI should say so rather than
render a dead field.

## 4. Part B — Listen-count report

### 4.1 Schema

```prisma
model QuizAudioPlay {
  // …
  // One timestamp per granted play (D-250 counted plays but not when). Capped on
  // write — see below. Empty for every row written before this change; no backfill
  // is possible, so every reader must tolerate an empty array.
  playedAt DateTime[]
}
```

**Write rule** (in `audio-play/route.ts`, right where `plays` is incremented at `:86`): append the
timestamp but keep at most `AUDIO_MAX_PLAYS_LIMIT + 2` (= 12) entries. The cap is not cosmetic —
the route increments `plays` **before** checking the ceiling and deliberately never rolls it back
(`:86-101`), so a learner spamming the button past exhaustion keeps incrementing under a 60/min
rate limit (`:74`). `plays` stays uncapped, because its excess over `maxPlays` _is_ the signal
"kept trying after running out"; only the array is bounded.

### 4.2 Read path

The gradebook already eagerly loads `integrity` + `questionTimes` for **every cell of every
student** (`src/lib/gradebook.ts:124-148`), which is heavy enough as it is. A 40-student × 20-question
class would add thousands of timestamps to that response just to render one chip. So the data is
split by cost:

**Cheap aggregate, in the cell** — extend `GradebookCell` (`gradebook.ts:24`):

```ts
audio?: {
  limited: number;   // questions in this quiz with a play budget
  exhausted: number; // …of which the learner used up
  exceeded: boolean; // any question where plays > maxPlays ("kept trying")
} | null;
```

Renders as a `🎧 3/5` chip beside the existing risk chip in `GradebookView.tsx:104`, with a warning
mark when `exceeded`.

**Expensive timeline, lazy** — a new route, loaded only when the teacher opens the dialog:

```
GET /api/courses/[id]/audio-plays?userId=…&lessonId=…
→ { questions: [{ questionId, prompt, maxPlays, plays, exceeded, playedAt: string[] }] }
```

Authorised through `requirePermission` — course owner, **ACCEPTED co-teacher** (D-139/D-203), and
admin (admin bypasses ownership scoping, D-196). Learners have no access to this route.

### 4.3 Dialog

`src/app/teach/components/IntegrityDetailDialog.tsx` (144 lines) changes role from "proctoring
report" to "attempt detail": away-events timeline and per-question timing stay exactly as they are,
a listen-history section is added, and — the behaviour change — **the dialog becomes reachable on
courses that never enabled proctoring**, because the play budget works on every course while
`integrity` only exists under `CourseProctorConfig` (D-182). Its title and i18n keys move from
`teach.gradebook.integrity.*` to a neutral namespace; the risk chip and disclaimer
(`IntegrityDetailDialog.tsx:140`) remain, shown only when a proctoring report exists.

### 4.4 The number must not lie

For a quiz that creates **no attempt**, `attemptKey` is `""` and the counter therefore spans the
**lifetime of the question**, not one sitting (`quiz-audio-plays.ts:27-38`,
`prisma/schema.prisma:1136`). Only a quiz with attempts gets per-sitting figures. The UI must label
the two cases differently — "đã nghe 3/3 lượt (tổng cộng)" vs "trong lần làm này" — or a teacher
will read a lifetime total as this-attempt behaviour. Changing the scoping itself would change
D-250's semantics and is **not** in scope.

## 5. Files touched

**Migration** (hand-authored SQL under `prisma/migrations/`, then `npm run db:migrate:deploy` —
`migrate dev` is unreliable in this environment): `media_assets.transcript`,
`media_assets.transcript_source`, `lessons.audio_transcript`, `quiz_audio_plays.played_at`. All
additive; no drops.

| Area         | File                                                                                               |
| ------------ | -------------------------------------------------------------------------------------------------- |
| new pure lib | `src/lib/audio-transcript.ts` (+ `.test.ts`)                                                       |
| new route    | `src/app/api/courses/[id]/audio-plays/route.ts` (+ `.test.ts`)                                     |
| play write   | `src/app/api/lessons/[id]/quiz/audio-play/route.ts` (append + cap `playedAt`)                      |
| quiz serve   | `src/app/api/lessons/[id]/quiz/route.ts`, `…/quiz/start/route.ts`                                  |
| quiz submit  | `src/app/api/lessons/[id]/quiz/submit/route.ts` (transcript into `results[]`)                      |
| lesson serve | `src/app/api/lessons/[id]/route.ts`                                                                |
| asset edit   | `src/app/api/media/assets/[id]/route.ts` (accept `transcript`), `src/lib/validation.ts`            |
| gradebook    | `src/lib/gradebook.ts` (`audio` aggregate)                                                         |
| teacher UI   | `GradebookView.tsx`, `IntegrityDetailDialog.tsx`, `MediaManager.tsx`, `QuizEditor`, `LessonEditor` |
| learner UI   | `QuizQuestionItem.tsx`, `LessonSideRail.tsx`                                                       |
| i18n         | `src/i18n/messages/{vi,en}.ts`                                                                     |

## 6. Testing

Per **D-245** new UI tests are deferred, but **libs and routes are not exempt** — and the reveal
gate is precisely the kind of logic that must not ship untested:

- `src/lib/audio-transcript.ts` — `resolveTranscript` precedence (override / asset / neither),
  `resolveReveal` default, and `canSeeTranscript` across every combination of
  reveal × submitted × owner.
- `GET /api/courses/[id]/audio-plays` — **every role branch** per D-213: owner ✓, ACCEPTED
  co-teacher ✓, pending co-teacher ✗, unrelated teacher ✗, student ✗, admin ✓; plus a row with an
  empty `playedAt` (legacy data) and a row where `plays > maxPlays`.
- Quiz serve/submit — the leak test that matters: with `after_submit`, the **serve** payload must
  contain no transcript for a learner, and the **submit** response must contain it; with `always`
  it is in the serve payload. Assert both the student path and the owner-preview path reach the
  right result (D-213: the two roles run different code, which is how D-213's bug hid).
- `audio-play` route — `playedAt` grows by one per grant and stops at the cap while `plays` keeps
  climbing.

Coverage floor of 90% on all four metrics stays; `coverage-baseline.json` is never lowered.
`npm run build` (not just `tsc`) **and** `npm run lint` must be green before pushing.

## 7. Phasing

Parts A and B share nothing but the audio subject — A touches the transcript columns and the
quiz serve/submit payloads, B touches `playedAt` and the gradebook. They can ship as two
independent slices in either order, and the implementation plan should keep them separable so one
can be paused without stranding the other. A single migration covering all four columns is still
preferable to two.

## 8. Out of scope

- Timestamped / seekable / highlight-following transcript; VIDEO captions.
- Transcripts for per-answer / matching-card audio clips (prompt audio only, §3.1).
- ASR generation (`transcriptSource` is the only concession to it now).
- Listen counts in the gradebook CSV export.
- A per-quiz class×question listening report page.
- Re-scoping `QuizAudioPlay.attemptKey` so plain quizzes count per-sitting.
- Any change to the play-budget semantics of D-250.
