# Playful Editorial — Student S2 (Player core): implementation plan

_Companion to `docs/superpowers/specs/2026-07-10-playful-editorial-student-player-design.md`. Epic D-162/D-169, student phase, surface 2. Degree = recompose (mockup-approved-first)._

## Process gate

Recompose → **mockup Artifact → owner approves → then code.** Batch + checkpoint; commit per batch; Decision Log + memory after every batch. **No player tests exist and runtime logic is dense — every batch must be verified by driving the running app** (`/verify` / `/run`), not just tsc/lint. Never `npm run build` while the dev server runs (use `npx tsc --noEmit`).

## Batches

Ordered low-risk → high-risk so the dangerous logic (video/completion) is touched last, after the language is settled on safer surfaces.

### Batch A — new icons

Add the ~6–8 player glyphs (final list from the approved mockup) on `IconBase` + barrel + `IconName` union + `icons.test.tsx` **BATCH_I**: likely `MenuIcon`, `InfoIcon`, `LightbulbIcon`, `KeyIcon`, `CircleIcon`, `CalendarIcon`, `MaximizeIcon`/`MinimizeIcon`. Bump the icon-count assertion. Verify: icon test batch green.

### Batch B — player chrome (`PlayerShell` + `PlayerProgressBar`)

Top-bar glyphs → custom (Menu/focus/Gear/share/timer), quiz-timer chip token-styled (keep thresholds); progress pill display-font; popover → GroupCard breakdown reusing `LessonTypeIcon`, cert → `ModernButton`, chevron → `ChevronIcon`. Preserve timer logic, Esc-exit, `accentVars` on Drawer paper, mobile auto-close. Verify: open player, toggle focus mode + mobile drawer, open progress popover, (100% course) cert button.

### Batch C — rail (`PlayerRail`)

Numbered module rows (`NumberBadge`), status icons → `CheckCircleIcon`/`CircleIcon`, lock/key/schedule → custom, chevron → `ChevronIcon`, back-arrow → `ArrowIcon`, grades/notes entries → custom, empty `Chip` → `ModernChip`. Preserve active-lesson highlight, collapse heuristic, `preview` suffix, lock branching. Verify: navigate modules/lessons, collapse/expand, locked + password + schedule states, active highlight, preview mode.

### Batch D — lesson pane (`LessonPane`) — HIGH RISK

Header eyebrow+title, type/optional → `ModernChip`, congrats card (`MedalIcon`), locked view (`GroupCard` + Lock/Calendar), prev/next → `ModernButton withArrow`, scroll Fab glyph → `ChevronIcon`, requirement hint → `LockIcon`. **Touch only presentation** — leave the completion state machine, `scrollRef`/`handleScroll`, scroll-reset effect, MIN_TIME dwell, resume POST, notes overlays, body dispatch, `key={lessonId}`, teacher hiding untouched. Verify hard: reading SCROLL_END completion, MANUAL complete, MIN_TIME, prev/next, congrats+cert at 100%, notes overlays still mount, teacher preview hides actions.

### Batch E — interactive controls (`LessonActions` + `UnlockForm` + `VideoLessonPlayer`) — HIGH RISK

`LessonActions`: keep confetti/pop, restyle to pine/leaf + custom check glyph, enroll/sign-in → `ModernButton`; **preserve `POST …/progress` optimistic flip + rollback + locked gate + D-151 enroll-only**. `UnlockForm`: LockIcon + `ModernButton`. `VideoLessonPlayer`: result-alert + checkpoint-dialog buttons → `ModernButton` only; **do not touch** setup effect / anti-seek / quiz APIs / answer inputs. Verify hard: mark-complete (persisted + optimistic + rollback on failure), enroll, unlock a module, video watch-gate + checkpoint dialog + anti-seek snap-back.

### Batch F — shared content (`Callout` + `VideoEmbed`)

`Callout`: tip/info/warning → `LightbulbIcon`/`InfoIcon`/`AlertIcon` (type→palette map unchanged); `VideoEmbed`: `PlayIcon`. **Both are also editor NodeViews** — verify in BOTH the player renderer AND the Tiptap editor that callouts/embeds still render. Verify: a reading lesson with a callout + video embed, and the block editor inserting them.

## Shared-primitive note

`NumberBadge`/`GroupCard`/`LessonTypeIcon` already shared (from D-169). No new shared primitives expected; if the progress ring or a "player card" shell is worth sharing, propose extraction with owner sign-off before adding.

## Definition of done (surface)

- All 9 files MUI-icon-free; raw `Button`/`Chip` → `Modern*` (no destructive controls to keep MUI).
- Zero behavior change (completion/gating/watch/quiz/progress/notes/timer verified live).
- `npx tsc --noEmit` + `npm run lint` green; **manual app-drive verification per batch** (no test net).
- Decision Log (D-170 or next free) + memory updated per batch; epic memory "current work" advanced.

## Open decisions for owner (resolve at mockup approval)

1. Final new-icon list — confirm the ~6–8 (esp. one focus glyph vs Maximize+Minimize pair).
2. Rail: numbered module rows (`NumberBadge`) vs keep plain headers — how far to push the recompose vs restraint on the most-used surface.
3. Lesson-pane congrats: `MedalIcon` vs `CrownIcon`.
4. Any batch merges for fewer checkpoints.
