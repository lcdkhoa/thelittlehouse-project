# Playful Editorial — Student surface S1: Discovery & Overview (design spec)

_Date: 2026-07-10 · Epic: Playful Editorial UI rebuild (Decision Log D-162) · Phase: student-experience rollout, surface 1_

## Context

The "Playful Editorial" epic (D-162) rolls out per surface: **teacher studio → student experience → account/admin**. The teacher-studio phase is complete and merged (D-163→D-168); `/teach` is fully MUI-icon-free. This spec opens the **student-experience** phase with its first surface: **Discovery & Overview** — the learner's entry funnel before the player.

Owner decisions for this surface (2026-07-10):

- **Surface 1 = Discovery & Overview** (before player / activities / my-learning).
- **Degree = recompose** (not in-place icon swap) → an Artifact mockup must be approved **before** coding, per the D-163/164/167 process.
- Scope = **core** (following the teacher-studio precedent).

## Surface inventory (what S1 covers)

| Route / area               | File(s)                                                     | Current state                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/courses` index (listing) | `src/app/courses/components/CoursesIndexClient.tsx`         | Hero (welcome-back / inspirational) + filter chips + group rails / grid + `CourseCard` (inline). CourseCard already partly on the system (`ModernChip`, custom `StackIcon`/`BookIcon`/`ClockIcon`/`CheckCircleIcon`/`BookOpenIcon`). Still raw: MUI `Button` (resume + clear), raw `Chip` filters, MUI icons `SchoolOutlined`/`ArrowForward`/`Search`/`Favorite`, `LinearProgress`. |
| `/courses/[slug]` overview | `src/app/courses/components/overview/CourseOverview.tsx`    | Hero + overlapping stat card + `ModernTabs` (About/Content/Series) + sidebar. MUI icons: `AccessTimeOutlined`/`CategoryOutlined`/`CheckCircleOutlined`/`GridViewOutlined`/`MenuBookOutlined`/`SignalCellularAltOutlined`; raw `Chip` (category/vis/tags), raw `Stat` icons.                                                                                                         |
| — enroll CTA               | `overview/EnrollCta.tsx`                                    | 5-state button. MUI `Button` + icons `ArrowForward`/`InfoOutlined`/`PlayArrowOutlined`/`TuneOutlined`, `LinearProgress`.                                                                                                                                                                                                                                                            |
| — syllabus (Content tab)   | `overview/SyllabusAccordion.tsx`                            | MUI `Accordion` + a **local** `TYPE_ICON` map duplicating lesson-type icons (`MenuBookOutlined`/`PlayCircleOutlined`/`QuizOutlined`/`ForumOutlined`/`AssignmentOutlined`) + `ExpandMoreOutlined`, raw `Chip`.                                                                                                                                                                       |
| — series tab               | `overview/SeriesCoursesTab.tsx`                             | MUI `Card` rows + `SchoolOutlined`, raw `Chip`.                                                                                                                                                                                                                                                                                                                                     |
| — sidebar instructor       | `overview/InstructorCard.tsx`                               | MUI `Paper` + `Button` + `ArrowForward`.                                                                                                                                                                                                                                                                                                                                            |
| — sidebar Q&A placeholder  | `overview/QaPlaceholderCard.tsx`                            | MUI `Paper` + `Button` + `Chip` + `HelpOutlineOutlined`.                                                                                                                                                                                                                                                                                                                            |
| `/instructor/[id]` profile | `src/app/instructor/components/InstructorProfileClient.tsx` | Header + course grid. MUI `Card` + `Chip` + `SchoolOutlined`.                                                                                                                                                                                                                                                                                                                       |

Out of scope for S1: the player (`/courses/[slug]/learn`, S2), learning activities (quiz/discussion/notes/assignments, S3), `/my-learning` + momentum shells (S4), anonymous marketing Landing (deferred to a later polish/account phase).

## Design language (recap of the epic vocabulary)

Same component vocabulary the teacher studio landed on (D-163→168) — **palette unchanged, light-only**:

- Icons: `@mui/icons-material` → custom line-icons from `@/components/icons` (`currentColor`, `size` prop, `flicker`/`draw` motion gated by reduced-motion).
- Buttons: MUI `Button` → `ModernButton` (variants pine/outline/ghost/son/straw; **bordered = `buttonVariant="secondary"`**, NOT `outline`; `withArrow` for forward CTAs). Destructive stays MUI `color="error"`.
- Chips: MUI `Chip` → `ModernChip` (semantic tones + `brand`/`son`/`straw`).
- Editorial motifs carried from the quiz recompose (D-167): **numbered cards** with a pine `NumberBadge` (display font), **`GroupCard`** labelled sections (bordered card + uppercase pine eyebrow), **leaf success chips** for positive state.
- Tokens only — `tokens.radius.*`, `theme.palette.*`, `theme.typography.*`. No hardcoded hex, no `applyStyles("dark")`.

## Recompose intent per screen

Recompose = re-lay-out into the editorial vocabulary, **not** a logic rewrite. **Preserved unchanged everywhere:** data loaders, RBAC/enrollment behavior, all 5 EnrollCta states + server capacity/unenroll guards, filter URL semantics (`buildFilterLink`), group-rail-vs-grid switching, i18n key _meanings_, favorite/share behavior, series/anon visibility rules.

### A. `/courses` index

- **Hero** — keep both states (welcome-back with resume card / inspirational). Editorial refresh: display-font headline, pine uppercase eyebrow (drop the stale `var(--font-mono)` eyebrow per the ResumeHero precedent in D-162 Batch 4), resume CTA → `ModernButton withArrow`, progress via a token-styled bar. Mobile search field icon → `SearchIcon`.
- **Filter chips** — the category/level/favorite chip rows → `ModernChip` (clickable, `brand` tone active / `neutral` outline inactive; favorite active = `son`/`straw` with `HeartIcon`). Keep grouped rows + group labels + URL semantics.
- **Course rails / grid** — `CourseCard` is already ~90% on-system; polish only: replace the placeholder `SchoolOutlined`→already `BookOpenIcon` (done), keep custom meta icons; verify no residual MUI. Cover placeholder + heart already migrated.
- **Empty state** — the dashed "no courses" box → shared **`ModernEmptyState`** (tinted icon tile), clear-filters as `ModernButton buttonVariant="secondary"`.

### B. `/courses/[slug]` overview

- **Hero** — category/visibility chips → `ModernChip` (`brand` / semantic); instructor line keeps the avatar link; `EnrollCta` recomposed (below); favorite/share unchanged (already Modern\*).
- **Stat strip** — the overlapping `Paper` keeps the overlap motif but each `Stat` icon → custom icon: `GridViewOutlined`→`StackIcon` (modules), `MenuBookOutlined`→`BookOpenIcon` (lessons), `AccessTimeOutlined`→`ClockIcon` (duration), `SignalCellularAltOutlined`→`ChartBarIcon` (level), `CategoryOutlined`→`FolderIcon` (category). (`Stat`/`StatStrip` shared component accepts an icon node — no fork.)
- **About tab** — recompose the flat stack into **`GroupCard` labelled sections** (uppercase pine eyebrow): **What you'll learn** (outcomes as a two-column checklist, `CheckCircleIcon` in leaf/success), **About** (description), **Tags** (`ModernChip` outline row), **Details** (the `DetailRow` list). Read-at-a-glance grouping, same content.
- **EnrollCta** — all 5 states → `ModernButton`: primary contained = pine; "manage"/"preview" secondary; icons `PlayArrowOutlined`→`PlayIcon`, `TuneOutlined`→`GearIcon`, `ArrowForward`→`ArrowIcon` (or `withArrow`), `InfoOutlined`→`AlertIcon`. Progress bar token-styled. Unenroll text button keeps its low-emphasis role (ghost). `UnenrollDialog` is S1-incidental — swap its one MUI icon here too.

### C. Content tab — `SyllabusAccordion`

- **Reuse the shared `LessonTypeIcon`** primitive (already the single source used by CourseEditor + PlayerRail) instead of the local `TYPE_ICON` MUI map — **this is the reuse-not-duplicate rule in action** and removes 5 MUI icons.
- Module accordions → **numbered editorial module cards** (shared `NumberBadge` from the quiz recompose): pine number badge + module title + lesson/duration meta; expand chevron → `ChevronIcon`. Section sub-headers keep their uppercase eyebrow. Optional-lesson badge → `ModernChip`.

### D. Series tab + sidebar

- `SeriesCoursesTab` — numbered series cards (`NumberBadge`), `SchoolOutlined` placeholder → `BookOpenIcon`, chips → `ModernChip` (current = `brand`).
- `InstructorCard` — editorial card, "view profile" → `ModernButton buttonVariant="secondary" withArrow`.
- `QaPlaceholderCard` — `HelpOutlineOutlined`→`HelpIcon`, disabled CTA → `ModernButton` disabled, "coming soon" → `ModernChip neutral`.

### E. `/instructor/[id]` profile

- Header keeps avatar + name + bio; course grid cards → editorial (chips → `ModernChip`, `SchoolOutlined` placeholder → `BookOpenIcon`). Intentionally lighter than the catalog card (unchanged intent).

## Icon mapping & new icons

Existing custom icons cover most mappings (see `src/components/icons/index.ts`, 55 icons). Confirmed reuses: `ClockIcon`, `BookOpenIcon`, `StackIcon`, `ChartBarIcon`, `FolderIcon`, `CheckCircleIcon`, `SearchIcon`, `HeartIcon`, `ArrowIcon`, `PlayIcon`, `GearIcon`, `HelpIcon`, `ChatIcon`, `FileIcon`/`ClipboardCheckIcon`, `ChevronIcon`, `AlertIcon`.

**Possible new line-icons (Batch A, owner to confirm during mockup):**

- `GraduationCapIcon` — the recurring "school" identity (`SchoolOutlined` appears as cover placeholder + category avatar). Alternative: keep reusing `BookOpenIcon` (already the CourseCard placeholder) and add **no** new icon. **Recommendation: reuse `BookOpenIcon`, add none** unless the mockup shows a distinct "school" motif reads better.
- Level indicator: reuse `ChartBarIcon` (no new icon).

Net recommendation: **0–1 new icons.** Decide at mockup approval.

## Non-goals / guardrails

- No schema, API, loader, or RBAC changes. No route moves.
- No gamification here (streak/XP/badge shells are **S4**, deferred by D-162).
- Palette unchanged; light-only; no `applyStyles("dark")`.
- Reuse shared components; extend (don't fork) with owner sign-off if a prop is missing (e.g. `Stat`, `ModernEmptyState`, `NumberBadge`).
- Keep `npx tsc --noEmit`, `npm run lint`, and the relevant tests green per batch.

## Rollout

Batch + checkpoint (owner eyeballs each), TDD where a component has tests, commit per batch, Decision Log + memory updated after every batch. See the companion plan: `docs/superpowers/plans/2026-07-10-playful-editorial-student-discovery-overview.md`.
