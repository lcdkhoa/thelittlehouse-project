# Playful Editorial — Student S3 (Learning activities): implementation plan

_Companion to `docs/superpowers/specs/2026-07-10-playful-editorial-student-activities-design.md`. Epic D-162/D-169/D-170, student phase, surface 3. Degree = recompose (mockup `c221e23a-…` approved first). Same branch `feat/playful-editorial-student-discovery` (S1 merged; S2 committed ahead of master — owner chose to continue S3 on this branch, not merge S2 first)._

## Process gate

Recompose → **mockup Artifact → owner approved → then code.** Batch + checkpoint; commit per batch; Decision Log + memory after every batch. **No tests on these DB-writing widgets — every batch verified by driving the running app** (`/verify` / `/run`), not just tsc/lint. Never `npm run build` while the dev server runs (use `npx tsc --noEmit`).

## Batches (low-risk → high-risk)

### Batch A — new icons

Add 8 glyphs on `IconBase` + barrel + `IconName` union + `icons.test.tsx` **BATCH_J**: `SendIcon`, `QuoteIcon`, `StickyNoteIcon`, `GradeIcon`, `BoldIcon`, `ItalicIcon`, `BulletListIcon`, `NumberedListIcon`. Bump count assertion → **72**. Verify: icon test batch green + tsc/lint.

### Batch B — grades + assignment (`MyGrades` + `AssignmentSubmit` + `SubmissionEditor`)

`MyGrades` (read-only, lowest risk): editorial header, rows with `LessonTypeIcon tile={false}`, threshold-colored display scores, pine-50 average footer. `AssignmentSubmit`: status `ModernChip`s, status card + rubric/feedback `GroupCard`s + file-rows, submit/edit `ModernButton`, destructive file-remove `TrashIcon` (crimson). `SubmissionEditor`: toolbar icons → custom. **Preserve** the derived state machine, upload/submit APIs, and the `useEditor`/`getJSON` contract. Verify: open an assignment lesson → type body → attach/remove file → submit → (as another view) graded card with rubric/feedback; My grades list renders scores + average.

### Batch C — discussion (`DiscussionThread`)

Composer card, message cards (avatar + role `ModernChip` + linen bubble), Reply `ModernButton ghost`, empty `ModernEmptyState`; delete `IconButton` + confirm dialog keep MUI `color="error"`. **Keep `Composer`/`MessageItem` as top-level `memo` components** (focus-preservation) — do not inline. Verify: post a message, reply, upload image, delete (own + as moderator), preview-mode local post.

### Batch D — notes cluster (7 files) — HIGH RISK (D-145)

`CourseNotes`, `LessonNotesSection`, `NoteCard`, `SelectionPopover`, `HighlightEditPopover`, `VideoNoteComposer` recomposed; `ReadingAnnotator` is renderless (no MUI) — only its child popovers change. **Touch presentation only** — the range-anchoring, CSS Custom Highlight paint, `caretFromPoint` hit-testing, scroll-dismiss, video-time capture/seek, popover `onMouseDown`/derived-state rules, optimistic CRUD, and `formatTimestamp` export all untouched. Verify hard: select reading text → highlight in each color → add note → click highlight → edit color/body → delete; free lesson note create/edit/delete; video note capture-at-timestamp → seek → edit/delete; course-wide notes list + lesson filter + go-to-lesson.

### Batch E — quiz (`QuizRunner`) — HIGH RISK

Start/exam gate card, numbered question cards (`NumberBadge` + eyebrow + points), restyled option cards (MUI Radio/Checkbox kept inside), timer `ModernChip` (thresholds kept), result celebration (`MedalIcon`/leaf + straw fail), footer `ModernButton`s. **Touch only JSX** — timer/exam/autosave/validation/`submit`/`retake`/grading helpers + the un-picked-option non-reveal rule untouched; answer inputs stay MUI. Verify hard: take a quiz (single/multi/true-false/fill-blank/matching/chart) → submit → score banner + per-question review + explanation; retake; exam-mode countdown + auto-submit; retries 403 modal; localStorage autosave restore.

### Batch F — settings dialog (`CourseSettingsDialog`) — in-place

`PaletteOutlined` → `PaletteIcon`. Nothing else. Verify: open Gear dialog, color picker still opens + saves.

## Shared-primitive note

`NumberBadge`/`GroupCard`/`LessonTypeIcon`/`ModernEmptyState`/`ModernDropzone` already shared. No new shared primitives expected; if a "quiz option card" or "activity status card" shell is worth sharing, propose extraction with owner sign-off before adding — do not fork.

## Definition of done (surface)

- All 12 files MUI-icon-free; `Button`/`Chip` → `Modern*`; destructive delete/moderate keep MUI `color="error"`.
- Zero behavior change (quiz/assignment/notes/discussion/grades verified live).
- `npx tsc --noEmit` + `npm run lint` + prettier green; **manual app-drive verification per batch** (no test net; icon batch has unit tests).
- Decision Log (D-171) + memory updated per batch; epic memory "current work" advanced.
