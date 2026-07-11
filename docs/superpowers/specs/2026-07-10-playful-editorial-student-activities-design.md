# Playful Editorial — Student S3 (Learning activities): design spec

_Epic D-162 / student phase, surface 3. Companion plan: `docs/superpowers/plans/2026-07-10-playful-editorial-student-activities.md`. Degree = **recompose** (owner-approved mockup first, artifact `c221e23a-…`, real Nhà Nhỏ tokens). Follows S1 (D-169) + S2 (D-170)._

## Scope

The interactive learning widgets that live **inside** the course player at `/courses/[slug]/learn`, deliberately left out of S2's chrome/pane recompose. Twelve files under `src/app/courses/components/`:

- `QuizRunner.tsx` — quiz taking (timer, exam mode, retries, grading, review).
- `AssignmentSubmit.tsx` + `SubmissionEditor.tsx` — assignment submit / resubmit + grade/rubric/feedback display; the Tiptap mini-editor for the text body.
- `MyGrades.tsx` — the learner's own gradebook (read-only list).
- `DiscussionThread.tsx` — per-lesson discussion (post / reply / moderate).
- `notes/{CourseNotes, LessonNotesSection, NoteCard, ReadingAnnotator, SelectionPopover, HighlightEditPopover, VideoNoteComposer}.tsx` — notes + highlights + video-timestamped notes (D-145).
- `CourseSettingsDialog.tsx` — the Gear-button settings dialog. **In-place only** (not a learning activity): one icon swap, layout untouched.

All twelve currently import `@mui/icons-material`. Goal: all twelve MUI-icon-free and recomposed into the Playful-Editorial language (settings dialog = icon swap only).

## Non-negotiable: visual only

These files write the DB (quiz submit + `quiz_retries` gate, assignment submit/upload to R2, discussion post/reply/delete, notes CRUD, gradebook fetch) and **have no automated tests**. The recompose is **layout/presentation only** — every effect, API call, state machine, ref, and derived flag stays byte-for-byte. **Each batch is verified by driving the running app**, not just tsc/lint.

Preserve, per the inventory:

- **QuizRunner**: `answers`/`answersRef` state, the three answer setters, localStorage autosave, `QuizTimerContext` wiring + start overlay gating, exam mode (`handleExamStart`, served set, countdown auto-submit), client validation, `submit()` (+ preview/attempt params, FEATURE_LOCKED 403 retry modal), `retake()`, all grading/normalization helpers, and the correct-answer non-reveal rule on un-picked options. Radio/Checkbox/select answer inputs stay MUI (S3-quiz language, per S2 Batch-E precedent).
- **AssignmentSubmit**: `load()`, auth/preview gate, `handleFiles()` R2 upload + `maxFiles` cap, `submit()`, the derived state machine (`overdue`/`closed`/`allowsText`/`allowsFile`/`graded`/`canEdit`), index-based file removal, grade/rubric/feedback data flow.
- **SubmissionEditor**: the controlled `useEditor` contract (`buildExtensions`, `onUpdate → getJSON()`, `setEditable` sync, null-editor guard) — schema parity with `renderDoc` must hold.
- **MyGrades**: gradebook fetch + `cancelled` cleanup, `cells[lessonId]` join, percent/average maths, threshold coloring, status-driven ungraded copy, divide-by-zero guard.
- **DiscussionThread**: the top-level `memo`'d `Composer`/`MessageItem` (must stay stable top-level components — do not inline), image upload, load/post/reply/delete APIs, preview-mode local mutation, `canDelete` rule, thread `parentId` filtering, `busy` gating.
- **notes/**: **HIGH RISK D-145 core** — `virtualAnchorFromRect`, the CSS Custom Highlight paint effect (`resolveAnchor`, orphan-skip, `CSS.highlights.set`), selection toolbar `pointerup` deferral, click-to-edit `caretFromPoint` hit-testing, scroll-dismiss, `createFromSelection`, `rangeContains`, the popovers' `onMouseDown` preventDefault-while-not-composing rule, derived-state resets on anchor/note change, optimistic edit/delete rollback, the free-note vs highlight vs video-note filters, `formatTimestamp` (exported, cross-file), `startDraft`/`saveDraft` video-time capture + seek. All untouched.
- **CourseSettingsDialog**: `update()` save flow, `bgType` state machine, color input, `canCustomizeBg` gate (both Divider + section), font-scale bounds, locale coupling, `resetDefaults`. Untouched.

## Design language (unchanged from S1/S2)

Real Nhà Nhỏ tokens; palette unchanged; **light-only** (D-157). Coexistence rules:

- `@mui/icons-material` → `@/components/icons` (custom line icons).
- `Button` → `ModernButton` (bordered = `buttonVariant="secondary"`, no `outline`; `withArrow`; `ghost`; `straw`).
- `Chip` → `ModernChip` (tones: `brand`/`neutral`/`success`/`warning`/`info`/`son`).
- Reuse shared primitives: `NumberBadge`, `GroupCard`, `LessonTypeIcon`, `ModernAlert`, `ModernTextField`, `ModernDropzone`, `ModernEmptyState`, `ModernDialog`.
- **Destructive delete/moderate keep MUI `color="error"`** (message delete + confirm dialog; note/highlight deletes — surface a crimson-tinted control; the existing default-color note deletes MAY be aligned to error tint since they are destructive, at owner discretion).

## Per-surface recompose (from the approved mockup)

- **Quiz runner**: start/exam gate → editorial tile card (lake `info` tile + `ClockIcon`, display title, `ModernButton` primary). Timer chip → `ModernChip warning` with `ClockIcon`, flips `error` at ≤30s. Each question → editorial card: `NumberBadge` + eyebrow (type · points) + prompt; graded correct/incorrect → `ModernChip success`/`error` with `CheckCircleIcon`/`XIcon`. Option cards keep MUI Radio/Checkbox inside restyled 1.5px-hairline cards (radius.sm), pine-50 on select, leaf/crimson on graded, reveal `CheckCircleIcon`/`XIcon`. Result → celebration card: pass = leaf `success` + `MedalIcon` + big display score; fail = straw `warning` + `InfoIcon`. Footer → `ModernButton` submit primary / retake secondary + attempts caption.
- **Assignment**: status header → `ModernChip` (points neutral + `GradeIcon`; due-date neutral→warning→error). Graded status card → border keyed to status; status tile + title + grade `ModernChip success`; **rubric** + **feedback** as labelled `GroupCard`s; attachments as linen file-rows (`PaperclipIcon` + `DownloadIcon` + destructive `TrashIcon`); edit → `ModernButton secondary` (`RestoreIcon`). Submission form → `GroupCard` "your work": `SubmissionEditor` (toolbar icon-buttons → custom), existing `ModernDropzone`, file-rows, submit `ModernButton primary`.
- **SubmissionEditor**: toolbar glyphs `FormatBold/Italic/ListBulleted/ListNumbered/Quote` → `BoldIcon`/`ItalicIcon`/`BulletListIcon`/`NumberedListIcon`/`QuoteIcon`; editor contract untouched.
- **My grades**: editorial eyebrow + display title; card of rows — per-type `LessonTypeIcon` (`tile={false}`), title, display-font score colored by threshold (leaf ≥70 / straw ≥50 / crimson below / disabled ungraded); average footer on a pine-50 row.
- **Discussion**: title → editorial eyebrow + display heading. Composer → card (`ModernTextField` + image-attach icon-button `ImageIcon` + `ModernButton primary` Send + `SendIcon`). Message → avatar + author + role `ModernChip` (teacher = `brand`) + timestamp + body on a linen bubble; Reply → `ModernButton ghost` (`ArrowIcon` mirrored); delete → MUI `IconButton color="error"` (`TrashIcon`). Empty → `ModernEmptyState`. Delete-confirm dialog keeps MUI `color="error"`.
- **Notes**: `CourseNotes` editorial header + lesson-filter `ModernTextField select` + per-lesson groups (header + go-to-lesson `ModernButton ghost withArrow` `ExternalLinkIcon`). `NoteCard` keeps its colored left-bar; quote row `QuoteIcon` + italic; timestamp → `ModernChip info` (`PlayIcon`); edit/delete icon-buttons (delete crimson-tinted). `SelectionPopover`/`HighlightEditPopover` → editorial floating cards (swatch row + `StickyNoteIcon` add-note / `ModernButton`; highlight editor delete = crimson). `LessonNotesSection`/`VideoNoteComposer` → `StickyNoteIcon` + `ModernButton secondary` add-note, draft cards with timestamp `ModernChip`.
- **CourseSettingsDialog** (in-place): `PaletteOutlined` → `PaletteIcon`. Nothing else.

## New icons (Batch A → `icons.test.tsx` BATCH_J)

`SendIcon`, `QuoteIcon`, `StickyNoteIcon`, `GradeIcon` (star), `BoldIcon`, `ItalicIcon`, `BulletListIcon`, `NumberedListIcon` = **8** → icon set **72**. Everything else reuses existing (Trash/Pencil/Image/Play/Download/Calendar/Paperclip/Palette/ExternalLink/Restore/Check-circle/X/Clock/Lightbulb/Info/Medal + `LessonTypeIcon`); Discussion "Reply" = `ArrowIcon` mirrored (no new glyph).

## Definition of done (surface)

- All 12 files MUI-icon-free; raw `Button`/`Chip` → `Modern*`; destructive delete/moderate keep MUI `color="error"`.
- Zero behavior change — quiz/assignment/notes/discussion/grades flows verified **live** per batch.
- `npx tsc --noEmit` + `npm run lint` + prettier green each batch.
- Decision Log (D-171) + memory updated after every batch.
