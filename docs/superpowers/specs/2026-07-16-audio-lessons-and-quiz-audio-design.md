# Audio Lessons & Quiz Audio — Design

**Date:** 2026-07-16
**Status:** Approved design (pending spec review)
**Scope:** Sub-projects **B** (audio lessons) + **C** (audio in quizzes) of the larger
"user-uploaded media" epic. Sub-projects **A** (uploaded video hosting) and **D**
(transcripts) are explicitly **out of scope** here and will get their own spec → plan cycle.

## Motivation

Language teachers (English, other foreign languages) are a primary customer segment. Their
courses are listening-heavy: they want to (1) publish **audio lessons** with in-audio quiz
checkpoints, and (2) attach **audio clips to quiz questions** (listen-and-answer,
listen-and-type). Today the platform has no audio lesson type and no audio quiz media —
`QuizMediaKind` is `IMAGE | VIDEO` only, and there is no `LessonType.AUDIO`.

Key architectural insight that makes this the cheap/fast sub-project: a plain `<audio>`
element hosting an MP3 on **Cloudflare R2** exposes the full native media API
(`currentTime` / `pause` / `seekTo` / `timeupdate` / `ended`) — identical to the existing
`"direct"` video branch. So the in-video checkpoint / anti-seek / notes engine (D-143/145)
is **reused as-is**, and no third-party host is required (R2 egress is free).

## Decisions (from brainstorming)

1. **Audio is its own `LessonType.AUDIO`** — not a VIDEO sub-mode. Own icon/label, own
   authoring UI, but reuses the shared player engine.
2. **Sources:** upload to R2 **and** direct file link (`.mp3/.m4a/.wav/.ogg`). No external
   embeds (SoundCloud/Spotify/Drive) — their iframes lack a JS API, which would break
   checkpoints/anti-seek (the Google-Drive problem).
3. **Player features (all tiers, no per-feature gate):** in-audio quiz checkpoints,
   auto-complete by listened-%, anti-seek (teacher-configurable per lesson), playback-speed
   control, and A–B segment loop. Timestamped notes at parity with video (free, D-145).
4. **Gating = per-file size cap only.** Upload is allowed for **every** tier. A new numeric
   feature `audio_upload_max_mb`: **free 10 / premium 50 / ultra 200** MB per file. No other
   audio feature is tier-gated.
5. **Storage/serving:** presigned PUT direct client→R2; files served from a **public R2
   custom domain** with an unguessable `cuid` key (unlisted-URL model; signed URLs deferred).
6. **Quiz audio** extends the existing `quiz_media` (D-140) system: `QuizMediaKind.AUDIO` on
   prompt / option / matching card. **Dictation** = `FILL_BLANK` + audio prompt (no new
   question type).

## Data Model

`prisma/schema.prisma` (hand-authored migration per the repo's non-interactive migration note):

- `enum LessonType { … AUDIO }` — add `AUDIO`.
- `model Lesson { … audioUrl String? }` — new dedicated column (owner confirmed a real audio
  field over reusing `videoUrl`). Holds the R2 public URL or an external direct-file URL.
- `enum QuizMediaKind { IMAGE VIDEO AUDIO }` — add `AUDIO`. Applies to `Question.mediaKind`,
  `QuestionOption.mediaKind`, `BankQuestion.mediaKind`, `BankQuestionOption.mediaKind`
  (columns already exist; only the enum grows).
- **Completion criteria:** AUDIO reuses VIDEO's config — `WATCH_END` + `completionEnforced`
  - `watchThresholdPct`. Anti-seek is on only when the teacher enables completion enforcement
    (respects that listening practice often needs re-listening).

No new tables. Per-file cap is checked at upload time, so no cumulative-storage schema is
needed in v1 (total-storage quota is explicitly deferred).

## Feature / Entitlements

- New numeric feature key `audio_upload_max_mb` in **`src/configs/features.ts`**
  (`FEATURE_REGISTRY`), `valueType: "number"`, fail-closed default = free baseline (10),
  `category: Authoring`.
- Per-plan values seeded in `prisma/seed.ts` `PlanFeature`: free 10 / premium 50 / ultra 200.
- Resolved on the **course-owner** tier (consistent with the platform's owner-tier content
  gating), admin bypass. For course-independent uploads (question-bank audio) resolve on the
  **actor** tier.
- Display name/label in i18n (`features.names.audio_upload_max_mb`, group label). No DB
  Feature-row UI (features are code-defined). `scripts/check-feature-sync.ts` guards drift.

## Upload & Serving

- **New route** `POST /api/media/audio-upload-url` (`runtime=nodejs`, `dynamic=force-dynamic`):
  - Auth: `requireAuth`, reject `student`.
  - Body: `{ fileName, contentType, size, courseId? }`. Validate MIME/extension against an
    allowlist (`audio/mpeg|mp4|wav|ogg|x-m4a`) and `size ≤ getLimit(audio_upload_max_mb) * 1MB`
    (owner tier when `courseId` given, else actor tier; admin bypass).
  - Returns a presigned S3 `PutObjectCommand` URL + the final public URL. Key:
    `courses/<courseId>/audio/<cuid>.<ext>` (course-scoped) or `audio/<userId>/<cuid>.<ext>`
    (bank). Client PUTs the file directly to R2, then saves the returned public URL to
    `Lesson.audioUrl` / quiz `mediaUrl`.
- **Serving:** new env `CLOUDFLARE_R2_PUBLIC_URL` (Cloudflare-fronted public bucket domain).
  `src/utils/cloudflare-bucket.ts` gains `presignAudioPut(key, contentType)` and
  `publicUrlFor(key)`. R2 serves HTTP Range natively, so `<audio>` seeking works. Security
  tradeoff accepted for v1: public-but-unguessable URL (like unlisted video); signed URLs are
  a future hardening item.
- **Direct link** path: no upload; validate the URL ends in an allowed audio extension.

## Player (reuse, do not fork)

Extend **`src/app/courses/components/VideoLessonPlayer.tsx`** rather than adding a parallel
`AudioLessonPlayer` (repo reuse rule; D-183/187 "never fork the renderer"):

- Add an `audio` render branch that mounts an `<audio>` element wired to the same `Controller`
  shape as the current `"direct"` branch (`getTime/getDuration/pause/play/seekTo` off the
  native element). **All** tick / checkpoint / anti-seek / completion / notes logic is reused
  unchanged. The branch is selected from the lesson type / a small `mediaTag` prop.
- **New audio-only controls** (a custom control strip under native controls; shown for audio,
  all tiers):
  - **Playback speed** — `0.5 / 0.75 / 1 / 1.25 / 1.5×` → sets `el.playbackRate`.
  - **A–B loop** — "Set A" / "Set B" mark two times; while active, the shared `tick` seeks
    back to A when `time ≥ B`. The A-seek is backward, so it never trips anti-seek. "Clear"
    resets. State is local to the player.
- Notes at parity with video (D-145) via the existing `onControllerReady` hand-off.
- Keeping the component name `VideoLessonPlayer` to minimise churn; it now handles audio too
  (documented in its header comment).

## Quiz Audio (part C)

- **`src/components/quiz/QuizFieldMedia.tsx`**: add an `AUDIO` case rendering
  `<audio controls preload="metadata">` (flat `{mediaUrl,mediaKind}` or nested `{url,kind}`,
  as today). Automatically flows through `QuizRunner`, the in-video checkpoint dialog, and
  `MatchingField`, since they all render through `QuizQuestionItem`.
- **`src/app/teach/components/QuizEditor.tsx`**: the media picker (prompt / option / matching
  card) gains an AUDIO option (upload via the route above, or paste a direct link). Same for
  bank questions (copy-on-use snapshot carries `mediaUrl/mediaKind`, existing mechanism).
- **Dictation** = a normal `FILL_BLANK` question whose **prompt** carries audio media — no new
  type. Verify the prompt-media render path covers `FILL_BLANK` (it should, via
  `QuizQuestionItem`'s shared prompt media).

## Validation

`src/lib/validation.ts`: add `AUDIO` to the lesson-type and `QuizMediaKind` zod enums; add
`audioUrl` (optional, URL) to the lesson schema; direct-link audio-extension check.

## i18n

All new strings in `src/i18n/messages/{vi,en}.ts` (hard rule: vi + en, never hardcoded):
audio lesson type label, audio source dialog, speed/A-B loop controls, upload errors
(too-large / bad-type), feature name/label.

## Testing

Follow the repo Vitest + RTL patterns:

- Unit: source/kind detection (audio vs video vs direct), `audio_upload_max_mb` resolution per
  tier, upload-route validation (size/type reject), `publicUrlFor`/presign helpers.
- Component: audio render branch mounts `<audio>`; A–B loop seeks back at B; speed sets
  `playbackRate`; `QuizFieldMedia` AUDIO renders `<audio>`.
- Reuse existing `VideoLessonPlayer` / `QuizEditor` test scaffolding; avoid the known-flaky
  `QuizEditor.test.tsx` case.

## Files Touched (map)

- `prisma/schema.prisma` + hand-authored migration — `LessonType.AUDIO`, `Lesson.audioUrl`,
  `QuizMediaKind.AUDIO`.
- `src/configs/features.ts`, `prisma/seed.ts`, `scripts/check-feature-sync.ts` (sync) —
  `audio_upload_max_mb`.
- `src/app/api/media/audio-upload-url/route.ts` (new).
- `src/utils/cloudflare-bucket.ts` — presign + public URL helpers; new env
  `CLOUDFLARE_R2_PUBLIC_URL` (+ `.env.sample`).
- `src/app/courses/components/VideoLessonPlayer.tsx` — audio branch + speed/A-B controls.
- `src/components/quiz/QuizFieldMedia.tsx` — AUDIO case.
- `src/app/teach/components/QuizEditor.tsx` + lesson editor — authoring UI (audio lesson +
  media picker AUDIO).
- `src/lib/validation.ts` — schemas.
- Lesson type icon/label map + `LessonTypeIcon`.
- `src/i18n/messages/{vi,en}.ts`.
- `docs/learning-platform-redesign.md` — Decision Log entry **D-192**.

## Out of Scope (later sub-projects)

- **Transcripts** (generation + interactive display) — sub-project D.
- **Uploaded video hosting** (Cloudflare Stream / Bunny / Mux decision) — sub-project A.
- **Cumulative per-owner storage quota** — v1 caps per file only.
- External audio embeds (SoundCloud/Spotify/Drive), signed/expiring media URLs.
