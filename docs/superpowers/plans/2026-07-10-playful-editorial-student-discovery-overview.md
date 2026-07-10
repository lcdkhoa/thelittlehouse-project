# Playful Editorial — Student S1 (Discovery & Overview): implementation plan

_Companion to `docs/superpowers/specs/2026-07-10-playful-editorial-student-discovery-overview-design.md`. Epic D-162, student-experience phase, surface 1. Degree = recompose (mockup-approved-first)._

## Process gate

This is a **recompose**, so: **build the mockup Artifact → owner approves → then code.** Per `[[owner-working-style]]`: batch + checkpoint, TDD where tests exist, `npx tsc --noEmit` + `npm run lint` + relevant tests green per batch, commit per batch, Decision Log + memory updated **after every batch**. Never `npm run build` while the dev server runs. Heavy DOM tests (QuizEditor et al.) run in the background — but S1's tests are lighter.

## Batches

Ordered so shared pieces land first and each batch is independently eyeball-able.

### Batch A — icons (only if the mockup calls for new ones)

- Add any net-new line-icons on `IconBase` + barrel + `IconName` union + `icons.test.tsx` batch (following the D-168 Batch A pattern).
- **Expected: 0–1 icons.** Recommendation is to reuse `BookOpenIcon` for the "school" placeholder and add none; only add `GraduationCapIcon` if the approved mockup shows a distinct school motif.
- If zero new icons: skip this batch, note it in the Decision Log.

### Batch B — `/courses` index (`CoursesIndexClient.tsx`)

- Hero (both welcome-back + inspirational states): editorial headline/eyebrow, `SearchIcon` in the mobile search field, resume CTA → `ModernButton withArrow`, progress bar token-styled.
- Filter chips (favorite / category groups / level) → `ModernChip` clickable, preserving `buildFilterLink` URL semantics + grouped rows + labels.
- Empty state → `ModernEmptyState`; clear-filters → `ModernButton buttonVariant="secondary"`.
- `CourseCard` polish: confirm fully MUI-icon-free (mostly already is); no layout change.
- Remaining MUI icons removed: `SchoolOutlined`, `ArrowForward`, `Search`, `Favorite`. Raw `Button`/`Chip`/`LinearProgress` migrated.
- Tests: no existing test for this file; add a light render/interaction test if practical (filter chip href, resume CTA present).

### Batch C — overview hero + stat strip + About tab (`CourseOverview.tsx` + `EnrollCta.tsx` + `UnenrollDialog`)

- Hero chips → `ModernChip`; instructor line unchanged.
- Stat strip icons → custom (`StackIcon`/`BookOpenIcon`/`ClockIcon`/`ChartBarIcon`/`FolderIcon`) via the `Stat` component's icon slot.
- About tab → `GroupCard` labelled sections (What you'll learn / About / Tags / Details); outcomes checklist uses `CheckCircleIcon` (success). Tags → `ModernChip` outline.
- `EnrollCta` all 5 states → `ModernButton` + custom icons (`PlayIcon`/`GearIcon`/`ArrowIcon`/`AlertIcon`); progress bar token-styled; unenroll keeps low-emphasis (ghost). Swap `UnenrollDialog`'s one MUI icon.
- Preserve every EnrollCta branch + server-guard behavior.

### Batch D — Content tab + Series tab + sidebar (`SyllabusAccordion.tsx` + `SeriesCoursesTab.tsx` + `InstructorCard.tsx` + `QaPlaceholderCard.tsx`)

- `SyllabusAccordion`: **reuse `LessonTypeIcon`** (delete the local `TYPE_ICON` MUI map — reuse-not-duplicate); module accordions → numbered cards (`NumberBadge`); chevron → `ChevronIcon`; optional badge → `ModernChip`.
- `SeriesCoursesTab`: numbered series cards, `BookOpenIcon` placeholder, `ModernChip` (current = `brand`).
- `InstructorCard`: editorial card, view-profile → `ModernButton secondary withArrow`.
- `QaPlaceholderCard`: `HelpIcon`, `ModernButton` disabled, `ModernChip neutral`.
- If `NumberBadge`/`GroupCard` are not yet shared primitives (they were introduced inside the quiz editor in D-167), **extract them to `src/components/` and ask the owner before doing so** (reuse-not-duplicate). Otherwise import from their existing home.

### Batch E — `/instructor/[id]` profile (`InstructorProfileClient.tsx`)

- Course grid cards → editorial (`ModernChip`, `BookOpenIcon` placeholder). Header unchanged. Lightest batch; closes the surface.

## Shared-primitive note

`NumberBadge` and `GroupCard` came from the D-167 quiz recompose. Before Batch D, check where they live: if still local to the quiz editor, propose extracting them into `src/components/` as shared primitives (owner sign-off per the reuse convention) so S1 and the quiz builder share one source. If extraction is declined, replicate the minimal editorial motif inline with a note.

## Definition of done (surface)

- All S1 files MUI-icon-free; raw MUI `Button`/`Chip` migrated to `Modern*` (destructive stays MUI `color="error"`).
- No behavior/loader/RBAC/URL/i18n-meaning change.
- `npx tsc --noEmit` + `npm run lint` green; existing tests green + any added tests.
- Decision Log entry (D-169, or next free) + memory (`playful-editorial-epic.md`) updated per batch; the epic memory's "current work" pointer advanced.

## Open decisions for owner (resolve at mockup approval)

1. New icons: none vs a `GraduationCapIcon` (recommend none).
2. Extract `NumberBadge`/`GroupCard` to shared `src/components/`? (recommend yes).
3. Any batch merges (e.g. D+E) if the owner prefers fewer checkpoints.
