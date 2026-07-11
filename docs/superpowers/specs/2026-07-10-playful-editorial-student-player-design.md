# Playful Editorial — Student surface S2: Player core (design spec)

_Date: 2026-07-10 · Epic: Playful Editorial UI rebuild (Decision Log D-162/D-169) · Phase: student-experience rollout, surface 2_

## Context

S1 (Discovery & Overview) shipped and merged (D-169). This spec opens **S2 — the course player** at `/courses/[slug]/learn`: the focused reading/learning environment learners spend the most time in. Owner picked **degree = recompose** → an Artifact mockup must be approved **before** coding. Scope = **core**.

**Critical constraint — there are NO tests for the player and the runtime logic is dense.** The recompose is **layout/visual only**; every behavior below must be preserved byte-for-byte, and each batch must be **verified by driving the running app** (the `/verify` or `/run` skill), not just tsc/lint.

## Surface inventory (what S2 covers)

| File                     | Role                                                                                                                                                               | Runtime sensitivity                                                                                                                                                                                                                                                     |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PlayerShell.tsx`        | Player chrome: top bar (progress pill, timer, share, focus, settings) + rail/pane region; mobile rail `Drawer`; focus mode                                         | Med — quiz-timer countdown/toasts, Esc-to-exit, `accentVars` re-applied to Drawer paper, mobile drawer auto-close, keyed slot fragments                                                                                                                                 |
| `PlayerRail.tsx`         | Left nav: collapsible module tree, per-module progress, lesson status + lock states; already uses `LessonTypeIcon`                                                 | Med — active-lesson highlight, collapse heuristic, `preview` suffix on hrefs, lock-reason branching                                                                                                                                                                     |
| `PlayerProgressBar.tsx`  | Center progress pill + popover breakdown + cert download                                                                                                           | Med — cert `GET /api/account/certs/[id]`, 100%+`!preview` gate, popover anchor                                                                                                                                                                                          |
| `LessonPane.tsx`         | Main content area: header, congrats/cert card, locked view, body dispatch (reading/video/quiz/discussion/assignment), notes overlays, prev/next footer, scroll Fab | **HIGH** — completion state machine (MANUAL/WATCH_END/MIN_TIME/SCROLL_END), scroll handler drives both SCROLL_END + Fab, scroll-reset-on-change, MIN_TIME dwell, resume POST, notes gating, stable callbacks, `key={lessonId}` video remount, teacher action-bar hiding |
| `LessonActions.tsx`      | Mark-complete (animated + confetti) + enroll + sign-in                                                                                                             | **HIGH (progress writes)** — `POST …/progress`, optimistic flip + rollback, enroll, preview-only local complete, locked gate, D-151 enroll-only rule                                                                                                                    |
| `VideoLessonPlayer.tsx`  | YouTube/Vimeo/file player, watch-tracking, anti-seek (D-143), in-video checkpoint quiz                                                                             | **VERY HIGH** — `[kind,url]`-only setup effect (callbacks via refs), anti-seek/snap-back, localStorage furthest-watched, checkpoint pause/resume, quiz APIs, parent contracts                                                                                           |
| `UnlockForm.tsx`         | Password unlock for gated module                                                                                                                                   | Low-med — `POST …/unlock` + refresh                                                                                                                                                                                                                                     |
| `content/Callout.tsx`    | Shared callout block (tip/info/note/warning) — **also used by the Tiptap editor**                                                                                  | Low (presentational); icon/type-map change also affects authoring                                                                                                                                                                                                       |
| `content/VideoEmbed.tsx` | Shared passive video embed — **also used by the editor**                                                                                                           | Low (presentational)                                                                                                                                                                                                                                                    |

Out of scope: S3 activities (QuizRunner/DiscussionThread/notes/AssignmentSubmit/MyGrades/SubmissionEditor) and S4 (my-learning + momentum). Note `VideoLessonPlayer`'s **checkpoint-quiz option inputs** overlap S3's quiz language; S2 only restyles its buttons/dialog chrome, not the quiz-taking widgets.

## Design language

Same vocabulary as S1 (palette unchanged, light-only): custom icons from `@/components/icons`; `ModernButton` (bordered=`secondary`, `withArrow`); `ModernChip`; shared `NumberBadge` / `GroupCard` / `LessonTypeIcon`; editorial eyebrows (pine body-font, no `var(--font-mono)`). Destructive actions stay MUI `color="error"` — **the player has none** (nav/complete/cert/unlock only).

## Recompose intent per screen

### Player chrome (`PlayerShell` + `PlayerProgressBar`)

- Top bar → an editorial player header: pine progress pill center (display-font %), icon controls (`MenuIcon` hamburger, focus enter/exit, `GearIcon` settings, share), quiz timer as a token chip (`ClockIcon`/`HourglassIcon`, keep red/yellow/green thresholds). IconButtons kept as MUI hosts, glyphs → custom.
- `PlayerProgressBar` popover → a `GroupCard`-framed breakdown: overall % ring/bar, per-type rows using **`LessonTypeIcon` (`tile={false}`)** instead of the local `TYPE_ICON` MUI map (reuse-not-duplicate), cert button → `ModernButton` (leaf/`success`-toned via sx). Chevron → `ChevronIcon`.

### Rail (`PlayerRail`)

- Module headers → **numbered editorial rows** (`NumberBadge`) with title + lock glyph + `done/total` + token progress bar; collapse chevron → `ChevronIcon`. Lesson rows keep `LessonTypeIcon`; status `CheckCircle`/`RadioButtonUnchecked` → `CheckCircleIcon`/`CircleIcon`; lock/key/schedule glyphs → custom (`LockIcon`/`KeyIcon`/`CalendarIcon`); active-lesson pine left-border kept. `ArrowBack` → `ArrowIcon` (rotated). "My grades"/"My notes" entries → custom icons. Empty `Chip` → `ModernChip`.

### Lesson pane (`LessonPane`)

- Header → **eyebrow (lesson type, LessonTypeIcon + label) + display-font title**; type/optional badges → `ModernChip`.
- Course-complete congrats `Paper` → a celebratory card (`MedalIcon`/`CrownIcon` instead of `EmojiEvents`), cert `ModernButton`.
- `LockedView` → a `GroupCard`/editorial locked panel (`LockIcon`/`CalendarIcon`), embeds `UnlockForm`.
- Prev/next footer → `ModernButton` (prev `ghost`/`secondary`, next `primary withArrow`), `ArrowIcon`.
- Scroll-to-top `Fab` → keep `Fab` host, glyph → `ChevronIcon` (up). Requirement hint → `LockIcon`.
- **Preserve** the whole completion state machine, scroll handler, notes overlays, body dispatch, teacher hiding.

### Interactive controls (`LessonActions`, `UnlockForm`, `VideoLessonPlayer`)

- `LessonActions` mark-complete: **keep the confetti + pop delight**; restyle the button to the pine/leaf language (custom check glyph `CheckIcon`→`CheckCircleIcon` swap), enroll/sign-in → `ModernButton`. Preserve all progress-write logic + optimistic flip + locked gate.
- `UnlockForm`: `LockOutlined`→`LockIcon`, submit `Button`→`ModernButton`.
- `VideoLessonPlayer`: result-alert + checkpoint-dialog buttons → `ModernButton`; checkpoint answer inputs (Radio/Checkbox/select) left as-is (S3 quiz language). **Do not touch** the setup effect, anti-seek, or quiz APIs.

### Shared content (`Callout`, `VideoEmbed`) — also editor-facing

- `Callout`: `Lightbulb/Info/Warning` → custom (`LightbulbIcon`/`InfoIcon`/`AlertIcon`); the `CalloutType`→palette map is unchanged. Since the editor NodeView renders the same component, authoring gets the new glyphs too (consistent, intended).
- `VideoEmbed`: `PlayCircleOutline` → `PlayIcon`.

## New icons (Batch A — finalize at mockup approval)

The player needs glyphs with no current custom equivalent. Proposed additions on `IconBase` (BATCH_I):

- `MenuIcon` (hamburger — mobile rail toggle)
- `InfoIcon` (circle-i — Callout info/note; also retro-fits EnrollCta's teacher notice later)
- `LightbulbIcon` (Callout tip)
- `KeyIcon` (password-gated module)
- `CircleIcon` (hollow circle — lesson "not complete", pairs with `CheckCircleIcon`)
- `CalendarIcon` (schedule lock — opens-at / closed-at)
- `MaximizeIcon` + `MinimizeIcon` (focus-mode enter/exit) — or reuse one "focus" glyph; owner to pick.

Reused existing: `GearIcon`, `ClockIcon`/`HourglassIcon`, `ChevronIcon`, `ArrowIcon`, `LockIcon`, `CheckCircleIcon`, `CheckIcon`, `DownloadIcon`, `MedalIcon`/`CrownIcon`, `PlayIcon`, `LessonTypeIcon`. Estimate: **~6–8 new icons** (largest icon batch since foundation) — final count decided on the approved mockup.

## Non-goals / guardrails

- No schema/API/loader/RBAC/route changes. No behavior change to completion, gating, watch-tracking, quiz, progress, notes, timer.
- Palette unchanged; light-only; reuse shared primitives (extend-not-fork with owner sign-off).
- No gamification shells here (S4).
- **Because there are no automated tests, each batch is verified by driving the running app** — enroll → open a course → navigate lessons → complete a reading (SCROLL_END + MANUAL) → play a video (watch-gate) → hit a gated module → download a cert. Regressions here are user-visible and silent to CI.

## Rollout

Batch + checkpoint (owner eyeballs each), commit per batch, Decision Log + memory after every batch. Companion plan: `docs/superpowers/plans/2026-07-10-playful-editorial-student-player.md`.
