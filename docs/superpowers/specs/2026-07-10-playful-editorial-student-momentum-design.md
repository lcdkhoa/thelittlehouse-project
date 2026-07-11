# Playful Editorial — Student S4 (My Learning + Momentum): design spec

_Epic D-162 / student phase, surface 4. Companion plan: `docs/superpowers/plans/2026-07-10-playful-editorial-student-momentum.md`. Degree = **recompose + one new feature (Momentum shells)**. Owner-approved mockup first (artifact `37dc632f-…`, real Nhà Nhỏ tokens). Follows S1 (D-169), S2 (D-170), S3 (D-171)._

## Scope

The learner's home area at `src/app/my-learning/` — four sub-routes behind `MyLearningNav` (In Progress / Completed / Notes / Certificates) — **plus a new "Momentum" panel** on the In-Progress dashboard (the deferred D-162 gamification, landing here as **shells only**).

Files:

- `page.tsx` (In-Progress dashboard) · `completed/page.tsx` · `certificates/page.tsx` · `notes/page.tsx` — server pages; mostly clean already (shared `PageHeader`/`PageContainer`/`CertificatesSection`).
- `components/ResumeHero.tsx` — "continue learning" hero (already on `ModernButton`; light polish).
- `components/CourseList.tsx` — enrolled-course rows (In-Progress + Completed). **Bears MUI icons.**
- `components/MyLearningNav.tsx` · `layout.tsx` — sub-nav + `AuthGuard` (clean; untouched).
- `notes/MyNotesList.tsx` — cross-course notes grid/detail (D-145). **Bears MUI icons.** (Reuses the already-recomposed S3 `NoteCard`.)
- `data.ts` — shared `getMyLearning()` loader.
- **NEW** `components/MomentumPanel.tsx` — the Momentum shells (streak / XP-level / badges).
- **NEW** `utils/momentum.ts` (or a helper inside `data.ts`) — a **pure, read-only** derivation of momentum stats. No model, no writes.

Only **two** existing files still import `@mui/icons-material`: `CourseList.tsx` (`ArrowForward`/`CheckCircle`/`LogoutOutlined`/`MenuBookOutlined`/`MoreVert`/`SchoolOutlined`) and `notes/MyNotesList.tsx` (`ArrowBackOutlined`/`EditNoteOutlined`/`LaunchOutlined`/`MenuBookOutlined`). Goal: both MUI-icon-free + recomposed; the rest recomposed lightly (editorial eyebrow + display heading + shared primitives); Momentum panel added.

## Non-negotiable: Momentum is shells-only

Owner decision (2026-07-10): S4 ships **visual momentum shells** — **NO** new Prisma model, **NO** award/write path, **NO** cron/hook, **NO** persisted streak/XP/badge state. Numbers are derived **read-time** from data the loader already has (or shown as `0`). A real gamification backend (streak tracking, XP events, `Badge`/`UserBadge`, award logic) is a **separate later phase**.

The `my-learning` write surface is otherwise unchanged: the enrollment `canUnenroll` rule (D-151), `UnenrollDialog` DELETE flow, and notes CRUD (`PATCH`/`DELETE /api/notes/[id]`, optimistic rollback) stay byte-for-byte. `computeCourseProgress` unchanged.

## Momentum data contract (pure, read-time, non-persisted)

A pure helper computes stats from existing rows only — **no DB writes, no new model**:

- **Inputs** (all already available / cheaply added to `getMyLearning`): `LessonProgress` rows (extend the existing `findMany` select with `completedAt` + `status`; already filtered `COMPLETED`), the certificate rows already queried in `data.ts`, and enrollments/progress.
- **Outputs** (display-only, recomputed every load):
  - `streak.current` — consecutive calendar days ending today that have ≥1 `completedAt` (server-day boundary; acceptable for a shell — documented).
  - `streak.record` — longest such run in history (same `completedAt` set).
  - `xp` — a **display mapping** of completed-lesson count (e.g. `completed × 10`); `level`, `xpIntoLevel`, `xpForLevel` derived for the bar. The exact formula is a display convention (confirm values at the batch), **not** a stored/awarded score.
  - `badges[]` — a **code-owned catalog** of milestone shells (e.g. first lesson, 5-day streak, first course completed, first certificate). Each `earned` flag is derived from existing data; locked ones render greyed. No `UserBadge` table.

This keeps the shells honest (real numbers where data exists) while adding **zero** persistence. Anything needing history we don't store (award timestamps, cross-session streak repair, XP events) is deferred to the backend phase.

## Design language (unchanged from S1–S3)

Real Nhà Nhỏ tokens; palette unchanged; **light-only** (D-157). Coexistence:

- `@mui/icons-material` → `@/components/icons`.
- `Button` → `ModernButton` (bordered = `buttonVariant="secondary"`, no `outline`; `withArrow`; `ghost`).
- `Chip` → `ModernChip`.
- Reuse shared primitives: `NumberBadge`, `ModernEmptyState`, `ModernButton`, `ModernChip`, `LessonTypeIcon`, `PageHeader`, and the already-recomposed S3 `NoteCard`.
- **Destructive keeps MUI `color="error"`** (unenroll menu item / dialog is already its own `UnenrollDialog`; notes delete inside the reused `NoteCard`).

## Per-surface recompose (from the approved mockup)

- **Momentum panel** (new; top of In-Progress only, not Completed/Notes/Certificates): a `card` with a pine editorial eyebrow ("Đà học tập") + display title "Momentum"; a 3-stat grid — **Streak** (`FlameIcon`, straw tile) big number + record sub; **XP/Level** (`SparkleIcon`, pine tile) level + `xp/xpForLevel` + a pine gradient bar; **Badges** (`MedalIcon`, son tile) earned/total; then a badge row of circular chips (earned = toned/bordered, locked = dashed grey + `LockIcon`). All icons already exist.
- **Resume hero**: keep the existing editorial eyebrow + `ModernButton withArrow`; align typography to the display face + the shared progress-bar treatment (no structural change).
- **Course list** (`CourseList`): cover fallback `SchoolOutlined` → `GraduationCapIcon` in a pine-50 tile; owner caption + display title; progress `MenuBookOutlined` → `BookOpenIcon`; completed state `CheckCircle` → `CheckCircleIcon` (leaf); CTA `Button`+`ArrowForward` → `ModernButton` (in-progress primary `withArrow` / completed secondary); overflow `IconButton`+`MoreVert` → `MoreVertIcon`; menu item `LogoutOutlined` → `UserMinusIcon`. Empty → `ModernEmptyState` with `GraduationCapIcon`. **`UnenrollDialog` + `canUnenroll` + menu wiring untouched.**
- **My notes list** (`MyNotesList`): card cover fallback `MenuBookOutlined` → `GraduationCapIcon`/`BookOpenIcon`; back `ArrowBackOutlined` → `ModernButton ghost` + mirrored `ArrowIcon`; detail-header `MenuBookOutlined` → `BookOpenIcon`; "open course"/"go to lesson" → `ModernButton ghost`/`withArrow` + `ExternalLinkIcon`; empty `EditNoteOutlined` → `ModernEmptyState` with `StickyNoteIcon`. **Reuses S3 `NoteCard`; grouping/optimistic CRUD/API untouched.**
- **Page shells** (In-Progress / Completed / Notes / Certificates): keep `PageHeader`; ensure the eyebrow/heading read in the editorial idiom (shared `PageHeader` already provides this — verify, don't fork).

## New icons (Batch A → `icons.test.tsx` BATCH_K)

`MoreVertIcon` (vertical kebab ⋮) = **1** → icon set **73**. Momentum glyphs **already exist**: `FlameIcon` (streak), `SparkleIcon` (XP), `MedalIcon` (badge); plus `GraduationCapIcon`/`BookOpenIcon`/`CheckCircleIcon`/`ArrowIcon`/`ExternalLinkIcon`/`StickyNoteIcon`/`UserMinusIcon`/`LockIcon` all reused.

## Definition of done (surface)

- `CourseList` + `MyNotesList` MUI-icon-free; raw `Button`/`Chip` → `Modern*`; destructive keeps MUI `color="error"`.
- Momentum panel renders on the In-Progress dashboard from **read-time-derived** data; **no new Prisma model, no write path, no cron**.
- Zero behavior change to enrollment/unenroll, notes CRUD, progress, certificates — verified **live** per batch (no test net beyond the icon unit tests).
- `npx tsc --noEmit` + `npm run lint` + prettier green each batch.
- Decision Log (new D-row, D-172) + memory updated after every batch.
