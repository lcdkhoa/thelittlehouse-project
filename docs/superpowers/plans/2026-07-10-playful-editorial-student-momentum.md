# Playful Editorial — Student S4 (My Learning + Momentum): implementation plan

_Companion to `docs/superpowers/specs/2026-07-10-playful-editorial-student-momentum-design.md`. Epic D-162 / D-169 / D-170 / D-171, student phase, surface 4. Degree = recompose + one new feature (Momentum shells). Mockup `37dc632f-…` approved first._

## Branch

Owner chose (2026-07-10) to **merge S2+S3 first**: PR the `feat/playful-editorial-student-discovery` branch (18 commits ahead = S2+S3) into `master`, then open S4 on a **clean branch off the updated master** (e.g. `feat/playful-editorial-student-momentum`). Do not start Batch A until the PR is merged and the new branch is cut.

## Process gate

Recompose → **mockup Artifact → owner approved → then code.** Batch + checkpoint; commit per batch (use `git commit -F <file>` to avoid `@` shell issues); Decision Log + memory after every batch; then hand the owner a ready-to-paste prompt for the next batch and **stop for their app-drive eyeball**. **The `my-learning` loader/enroll/notes paths write the DB and have no automated tests beyond the icon units — every batch verified by driving the running app.** Never `npm run build` while the dev server runs (`npx tsc --noEmit`).

## Batches (low-risk → high-risk)

### Batch A — new icon

Add `MoreVertIcon` (vertical kebab ⋮) on `IconBase` + barrel + `IconName` union + `icons.test.tsx` **BATCH_K**. Bump the count assertion **72 → 73**. (Flame/Sparkle/Medal already exist — no other new glyph.) Verify: icon test batch green + `npx tsc --noEmit` + lint.

### Batch B — CourseList recompose

`CourseList.tsx`: `SchoolOutlined` cover fallback → `GraduationCapIcon` (pine-50 tile); progress `MenuBookOutlined` → `BookOpenIcon`; completed `CheckCircle` → `CheckCircleIcon` (leaf); CTA `Button`+`ArrowForward` → `ModernButton` (in-progress primary `withArrow` / completed secondary); overflow `MoreVert` → `MoreVertIcon`; menu `LogoutOutlined` → `UserMinusIcon`; empty → `ModernEmptyState` `GraduationCapIcon`. **Preserve** the `⋮` menu anchor state, `UnenrollDialog`, `canUnenroll` gating, `router.refresh()`, `computeCourseProgress`. Verify: In-Progress + Completed lists render; resume/review links work; ⋮ → unenroll dialog opens + unenrolls an eligible course; completed course shows no ⋮.

### Batch C — ResumeHero + MyNotesList recompose

`ResumeHero.tsx`: light polish — keep the eyebrow + `ModernButton withArrow`, align heading to the display face + shared bar treatment; no structural change; renders-null-when-empty preserved.
`notes/MyNotesList.tsx`: card cover fallback → `GraduationCapIcon`/`BookOpenIcon`; back button → `ModernButton ghost` + mirrored `ArrowIcon`; detail header `MenuBookOutlined` → `BookOpenIcon`; "open course"/"go to lesson" → `ModernButton ghost`/`withArrow` + `ExternalLinkIcon`; empty `EditNoteOutlined` → `ModernEmptyState` `StickyNoteIcon`. **Preserve** the `groups` memo (course→lesson map, newest-first), reused S3 `NoteCard`, `saveEdit`/`remove` optimistic CRUD + `ModernSnackbar` error, selected-course fallback. Verify: notes grid → open a course → grouped notes → edit/delete a note (optimistic) → back; go-to-lesson + open-course links.

### Batch D — Momentum shells (NEW) — highest risk (loader touch)

1. **`data.ts`**: extend the existing `lessonProgress.findMany` select with `completedAt` (+ `status` if needed) and surface the already-queried certificate rows; add a **pure** `computeMomentum(...)` (new `src/app/my-learning/utils/momentum.ts` or inline) returning `{ streak:{current,record}, xp, level, xpIntoLevel, xpForLevel, badges:[{key,earned}] }`. **No writes, no new model, no cron.**
2. **`components/MomentumPanel.tsx`** (new): the mockup panel — eyebrow + display title, 3-stat grid (Streak `FlameIcon` straw / XP-Level `SparkleIcon` pine + gradient bar / Badges `MedalIcon` son), badge row (earned toned+bordered / locked dashed + `LockIcon`). Real tokens; `NumberBadge`/`ModernChip` where they fit.
3. **`page.tsx`**: compute momentum in the server page and render `<MomentumPanel .../>` above `<ResumeHero/>` (In-Progress only). Add i18n keys under `myLearning.momentum.*`.
   Verify: dashboard renders the panel with real numbers (complete a lesson today → streak ≥1, XP/level move, a badge unlocks); Completed/Notes/Certificates tabs do **not** show the panel; no DB write occurs (network tab / server logs); empty-state learner (0 progress) renders 0s cleanly without error.

## i18n

New keys `myLearning.momentum.{eyebrow,title,streak,streakDays,streakRecord,xp,level,badges,badgesOf,locked,...}` + any badge labels, in both `en`/`vi`. Confirm exact copy at Batch D; keep the mockup's Vietnamese wording as the `vi` baseline.

## Shared-primitive note

No new shared primitives expected. `MomentumPanel` is `my-learning`-local (not a `src/components/` primitive) unless the owner wants momentum reused elsewhere later. If a "stat tile" shell looks worth sharing, propose extraction with owner sign-off — do not fork.

## Definition of done (surface)

- `CourseList` + `MyNotesList` MUI-icon-free; `Button`/`Chip` → `Modern*`; destructive keeps MUI `color="error"`.
- Momentum panel on the In-Progress dashboard, **read-time-derived**, **no model / no write / no cron**.
- Zero behavior change to enroll/unenroll, notes CRUD, progress, certificates — verified live per batch.
- `npx tsc --noEmit` + `npm run lint` + prettier green; manual app-drive per batch (icon batch has unit tests).
- Decision Log (D-172) + memory updated per batch; epic memory "current work" advanced.
