# Playful-Editorial — Course Authoring recompose (Teacher Studio, surface 1)

**Date:** 2026-07-08
**Epic:** "Playful Editorial" UI rebuild (D-162)
**Decision Log:** D-163
**Branch:** `feat/playful-editorial-ui`
**Approved mockup:** `scratchpad/authoring-recompose-mockup.html` → artifact `0bd574f9-6fc0-401e-a0fa-005023e561ed` (owner-approved 2026-07-08)

## 1. Context

Foundation A (type + tokens), B (icon system), and C (component restyles, 4 batches) of the
Playful-Editorial epic are complete and committed on `feat/playful-editorial-ui`. The next phase is the
**teacher-studio rollout** — applying the Playful-Editorial language, per-surface, to `/teach`. The owner
chose **course authoring** as the first surface and **"recompose layout"** as the degree of change (not a
pure in-place restyle): the authoring bố cục is reworked into the Playful-Editorial voice, while all data,
behaviour, routes, RBAC, and i18n are preserved.

This spec covers **course authoring only**. Out of scope (own surfaces later): the embedded
settings drawers (`CourseAccentPicker`, `CertificateSettings`, `CourseBackupSettings`), the classroom tab
(`AnnouncementsManager`, `CoTeachersManager`, `LiveSessionsPanel`), `AssignmentConfigPanel`, the quiz
builder (`QuizEditor`), question bank, and gradebook. Those keep their current styling until their own
rollout; this spec restyles only the **chrome that hosts them** (the action bar entry points stay, their
panel internals do not change).

## 2. Surfaces in scope

| Surface             | File(s)                                                                                                                                                  | Role                                                     |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Dashboard           | `src/app/teach/page.tsx`, `TeachCourseCard.tsx`, `TeachNav.tsx`, `CreateCourseButton.tsx`                                                                | Course list, stats, search, pagination                   |
| Editor shell        | `CourseEditor.tsx` (masthead, action bar, summary/readiness strip)                                                                                       | Course-level chrome + publish                            |
| Module tree         | `CourseEditor.tsx` internals: `SortableModuleCard`, `SortableSection`, `SortableLessonRow`, `lessonRow`, `OnboardingEmpty`, `DragHandle`, `BuilderAside` | The chapter→section→lesson tree — the heart of authoring |
| Lesson editor shell | `LessonEditor.tsx` (header, meta fields, save/publish chrome — **not** the BlockEditor internals)                                                        | Lesson-level authoring shell                             |

**Explicitly preserved unchanged:** drag-drop reorder (dnd-kit), all Prisma fields and API calls, all i18n
keys (new keys only where genuinely new copy appears), RBAC (`requirePermission` flows, `isOwner` gating),
the settings/classroom/cert/backup drawers, the BlockEditor itself, `ModernFormDrawer`,
`ModuleDialog`/`LessonDialog`/`SectionDialog`/`VisibilitySelector`/`CoverReposition` internals (their
form controls already ride the global themed inputs from Foundation C Batch 3).

## 3. Design principles (inherited from Foundation C)

1. **Palette unchanged** — Nhà Nhỏ (pine action / linen ground / son celebration / straw premium / leaf
   success / lake info / crimson error). Pull from `theme.palette.*` + brand tokens; never hardcode hex.
2. **Tokens** — radii from `src/styles/brand.config.ts` (`radius.xs 8 / sm 12 / md 18 / lg 24 / xl 34 /
pill`); display face for headings & numeric values, body face for text, **eyebrow = body face
   uppercase + letter-spacing** (mono retired from the eyebrow role).
3. **Primitives over bespoke** — use the shipped `ModernButton`, `ModernChip`, `ModernTabs`,
   `ModernDialog`, `ModernSnackbar`, `ModernAlert`, `ModernTable`, `ModernEmptyState`, `ModernDropzone`,
   `LessonTypeIcon`, and the custom `@/components/icons` set. Extend a primitive (add a prop) rather than
   fork; ask the owner before extending.
4. **Coexistence rule (icon/button debt)** — every MUI icon in an in-scope file is replaced with a custom
   `@/components/icons` icon; MUI `Button` → `ModernButton`; MUI `Chip` → `ModernChip`. No enforced lint;
   debt is burned down per-surface. Out-of-scope files keep their MUI icons for now.
5. **Restrained delight, reduced-motion-gated** — hover lift (1px), arrow-slide on primary actions,
   `LessonTypeIcon` hover tilt, hover-reveal row actions. All motion respects `prefers-reduced-motion`
   (via the existing `useReducedMotion` hook / CSS media query).
6. **Momentum deferred** — no streak/XP/badge shells here (owner: built at the student-experience rollout).

## 4. Surface-by-surface design

### 4.0 New icons required (prerequisite)

The custom set (`@/components/icons`, 27 icons) covers most needs, but the coexistence rule ("restyled
surfaces use the custom set") means every MUI icon here must map to a custom one — and several targets do
**not exist yet**. Available today includes `BookIcon`, `BookOpenIcon`, `StackIcon`, `UsersIcon`,
`GlobeIcon`, `ClockIcon`, `LockIcon`, `PencilIcon` (edit), `CheckIcon`, `CheckCircleIcon`, `XIcon`,
`ArrowIcon`, `MedalIcon`, `CrownIcon`, `SparkleIcon`, `HourglassIcon`, `HelpIcon`, `ChatIcon`, `FileIcon`,
`ChevronIcon`. Lesson-type glyphs are already handled inside `LessonTypeIcon`.

**Missing — must be added to `@/components/icons` first** (24×24, stroke 2, round caps, `currentColor`, on
`IconBase`, per Foundation B conventions; each with a test in `icons.test.tsx`):

| New icon           | Replaces (MUI)                    | Used by                                                    |
| ------------------ | --------------------------------- | ---------------------------------------------------------- |
| `SearchIcon`       | `Search`                          | dashboard search, (later reused by header)                 |
| `EyeIcon`          | `VisibilityOutlined`              | course preview                                             |
| `TrashIcon`        | `DeleteOutlined`                  | delete course / module / section / lesson                  |
| `GearIcon`         | `SettingsOutlined`                | course Settings entry                                      |
| `ExternalLinkIcon` | `OpenInNew`                       | Preview (open in new tab)                                  |
| `ChartBarIcon`     | `GradeOutlined`                   | Gradebook entry                                            |
| `GripIcon`         | `DragIndicator`/`OpenWithRounded` | drag handles (module/section/lesson)                       |
| `PlusIcon`         | `Add`                             | add module / section / lesson                              |
| `FolderIcon`       | `FolderOutlined`                  | section (lesson group)                                     |
| `PublishIcon`      | `PublishOutlined`                 | Publish course (owner pick: draw new, not a rotated arrow) |
| `RestoreIcon`      | `SettingsBackupRestoreOutlined`   | Backup/restore entry (owner pick: draw new restore-arrow)  |

Reuse existing icons where semantics fit: certs → `MedalIcon`; classroom → `ChatIcon`. These **11 new
icons are the first task of Batch A** (owner pick — fold the icon step into the dashboard batch, not a
standalone Batch 0); they must land before the surface edits that consume them.

### 4.1 Dashboard (`/teach`)

Restyle-in-place with editorial polish (this surface is already close):

- **Masthead** — keep `PageHeader` title/subtitle + `CreateCourseButton`. Add an editorial **eyebrow**
  ("Bảng điều khiển", existing or new i18n key) above the title. `CreateCourseButton` → `ModernButton`
  (pine, with `+` custom icon).
- **StatStrip** — the three `Stat`s (`teach.dashboard.stats.*`) swap their MUI icons
  (`MenuBookOutlined`/`GroupsOutlined`/`PublicOutlined`) for custom icons (`BookIcon`/`UsersIcon`/
  `GlobeIcon`). `StatStrip`/`Stat` is a shared component consumed elsewhere — we only change the **icons
  passed in at the call site**, not the component. Numeric values already display in the display face via
  the Foundation A type scale.
- **Search box** — the hand-rolled inline `<form>` keeps its server-GET behaviour; swap the MUI `Search`
  icon for the custom search icon, move radius to `radius.sm` (12) token, keep the focus-within pine ring.
- **`TeachCourseCard`** — restyle in place (mirrors the Foundation C course-card treatment): `radius.md`,
  hover lift + shadow, cover thumbnail gradient fallback uses `BookOpenIcon`; meta icons
  (`GroupsOutlined`/`MenuBookOutlined`) → `UsersIcon`/`StackIcon`; visibility/co-teacher `Chip` →
  `ModernChip` (leaf=public, straw=draft, lake=private, son/secondary=co-teacher badge); preview/delete
  `IconButton`s keep behaviour, swap to the new custom `EyeIcon`/`TrashIcon`; the
  delete `ModernDialog` footer `Button`s → `ModernButton`.
- **Pagination** — `ModernPagination` unchanged.

### 4.2 Editor shell — masthead, action bar, readiness (`CourseEditor.tsx`)

The current top of the editor is a cramped inline title + a 7-button action row. Recompose into three
clear bands:

- **Masthead** — `ModernBreadcrumb` unchanged. Below it: editorial **eyebrow** ("Trình soạn khoá học",
  new i18n `teach.builder.eyebrow`), the course title (display face, existing clamp), visibility
  `ModernChip` inline, and the `/courses/<slug>` slug line (keep monospace — it is a URL/ID, a legitimate
  mono use). The primary **Publish** action moves up beside the title as a pine `ModernButton withArrow`
  (`isDraft`) / success "Published" state (`CheckCircleIcon`), preserving the `isOwner && isDraft` gate.
- **Action bar** — the remaining six buttons (Settings, Classroom, Certs, Backup, Gradebook, Preview)
  collapse into **one soft bar** (`radius.md`, paper, subtle border) grouped by kind: structural
  (Settings · Classroom · Certs · Backup) — divider — external (Gradebook · Preview). All → `ModernButton`
  (outline/ghost variants); MUI icons → custom set (`GearIcon`, `ChatIcon`, `MedalIcon`, `RestoreIcon`,
  `ChartBarIcon`, `ExternalLinkIcon`). The Settings button keeps its "unsaved changes" `Badge`-count
  affordance, re-implemented on `ModernButton` via a **small count adornment** (owner pick), preserving the
  existing `changedCount`/`hasAttemptedLeave` signal.
- **Summary + readiness strip** — the `StatStrip` (modules/lessons/locked/duration) and the separate
  completeness `LinearProgress` merge into **one card** (`radius.md`): stat cells left (custom icons
  `StackIcon`/`BookIcon`/`LockIcon`/`ClockIcon`), the readiness meter right (eyebrow "Mức hoàn thiện" +
  `ready/total` in display face + a pine gradient bar at `radius.pill`). Keep the `completionPct === 100`
  → success colour rule.

### 4.3 Module tree (`SortableModuleCard` / `SortableSection` / `SortableLessonRow`)

The heart of the recompose. Preserve all dnd-kit wiring and every add/edit/delete action; restyle the
composition:

- **`SortableModuleCard` → numbered chapter card** — `radius.md`, `DragHandle` (custom grip icon) at the
  leading edge, a **numbered pine badge** (`01`, `02`… — numbering is meaningful; modules are an ordered
  sequence) that turns **straw** when the module is gated (`locked` = password/schedule). Title (display
  face) + subline ("N bài học · M phần"). Gating chips (`hasPassword`/schedule) → `ModernChip`
  (straw + `LockIcon`, lake + `ClockIcon`). Edit/delete → custom-icon `IconButton`s.
- **`SortableLessonRow` → typed lesson row** — leading **readiness dot** (leaf = has content, faint =
  empty; surfaces the same `readiness[lesson.id]` signal row-level that the meter shows in aggregate),
  then the `LessonTypeIcon` (already the shared primitive, hover tilt), lesson title + a secondary
  meta line (type label · minutes / "chưa có nội dung" — the existing `incompleteLabel`), and
  **hover-reveal** edit/delete actions (calm resting state). Keep the existing
  `incomplete`/`incompleteLabel` semantics.
- **`SortableSection` → labelled left-rail group** — a pine hairline left rail with an uppercase section
  label (eyebrow style) + lesson count; its "add lesson to section" button → `ModernButton` ghost.
- **Add actions** — module-level add-lesson/add-section and the footer add-module dashed button →
  `ModernButton` / keep the dashed-outline affordance at `radius.md` with the pine hover fill.
- **`OnboardingEmpty` → `ModernEmptyState`** — replace the bespoke empty state with the shared
  `ModernEmptyState` (tinted pine icon tile, `BookOpenIcon`, friendly copy, pine `ModernButton` CTA).
- **`BuilderAside`** — restyle to a pine-tinted reference card (`radius.md`, eyebrow + checklist with
  `CheckIcon` bullets). Copy stays as-is unless the owner wants edits.

### 4.4 Lesson editor shell (`LessonEditor.tsx`)

Restyle the lesson-level chrome (header, breadcrumb, meta fields row, save/publish/back controls) with the
same primitives and icon swaps. **The BlockEditor toolbar/canvas is out of scope** — only the shell around
it changes. Because `LessonEditor` is large (1357 lines) and mostly the BlockEditor host, this is the
lightest-touch surface: swap MUI `Button`→`ModernButton`, MUI icons→custom, apply token radii to the
header/meta panels. No layout recompose of the editing canvas.

## 5. i18n

Almost all copy already has keys (`teach.*`). New keys only where genuinely new text appears — expected
additions:

- `teach.builder.eyebrow` — "Trình soạn khoá học" / "Course builder"
- `teach.dashboard.eyebrow` — "Bảng điều khiển" / "Dashboard" (if the masthead eyebrow is new copy)

Any new string lands in **both** `src/i18n/messages/vi.ts` (canonical) and `en.ts` (mirrored) — no
hardcoded literals (project rule). Data values (course titles, slugs, counts) are not translated.

## 6. Motion & accessibility

- All new motion (hover lift, arrow-slide, icon tilt, hover-reveal actions) is gated by
  `prefers-reduced-motion` — reuse the existing pattern (`useReducedMotion` / CSS media query) already
  established in Foundation B/C. Hover-reveal actions must remain **keyboard-reachable and visible on
  focus** (do not hide behind `:hover` only — use `:focus-within` too), preserving current a11y.
- Icon-only controls keep their `aria-label` / `Tooltip` (as today).
- Colour is never the sole signal: the readiness dot pairs with the existing text meta ("chưa có nội
  dung"); gated modules keep their chips + badge colour.
- Contrast: all foreground/background pairs use the AA-checked semantic values from the brand config.

## 7. Testing

Following the epic's TDD + batch discipline (Vitest + RTL, mocked where needed):

- **Component render/behaviour tests** for each restyled unit that has logic: `TeachCourseCard` (delete
  confirm flow, visibility chip mapping, co-teacher badge), the editor action bar (publish gate:
  `isDraft`/`isOwner` disabled states), the module tree (readiness dot from `readiness` prop, gated badge
  colour, add/edit/delete callbacks fire). Prefer asserting behaviour + accessible roles/labels over
  styling.
- **No visual regression harness** exists; rely on the owner's live eyeball per batch (epic precedent).
- Keep the full suite green (currently 1122 tests) and `npm run lint` + `npm run build` green at every
  commit.

## 8. Rollout — batches & checkpoints

Same batch+checkpoint cadence as Foundation C. Proposed batches (detailed steps land in the plan doc):

- **Batch A — New icons + Dashboard**: first task adds the 11 new icons (§4.0) to `@/components/icons` +
  tests (owner pick — folded in, no standalone icon batch); then restyle `page.tsx` + `TeachCourseCard` +
  `TeachNav` + `CreateCourseButton`. Lowest risk, sets the surface pattern. Owner checkpoint. (`page.tsx` + `TeachCourseCard` + `TeachNav` + `CreateCourseButton`): lowest
  risk, sets the surface pattern. Owner checkpoint.
- **Batch B — Editor shell** (masthead + action bar + summary/readiness in `CourseEditor.tsx`): the
  recomposed top bands. Owner checkpoint.
- **Batch C — Module tree** (`SortableModuleCard`/`SortableSection`/`SortableLessonRow`/`OnboardingEmpty`/
  `BuilderAside`): the heart; biggest diff. Owner checkpoint.
- **Batch D — Lesson editor shell** (`LessonEditor.tsx` chrome): lightest touch. Owner checkpoint.

Each batch: TDD, commit per task, lint/build/test green, owner live eyeball before the next.

## 9. Risks & mitigations

- **`CourseEditor.tsx` is 2816 lines.** Recomposing in place risks large diffs and merge friction. Mitigation:
  restyle the internal helper components (`SortableModuleCard` etc.) in place without extracting them to new
  files unless a component clearly wants isolation (raise with owner if so); keep edits surgical per batch.
- **Shared `StatStrip`/`Stat` reuse.** Changing icons at the call site is safe; do **not** alter the shared
  component's API. Same for `ModernPagination`, `ModernFormDrawer`.
- **Badge count on Settings button.** `ModernButton` has no built-in badge; the unsaved-count is
  re-implemented as a small count adornment (owner pick), signal preserved.
- **Out-of-scope panels host inside restyled chrome.** The action-bar entry points and drawers must keep
  working; only their triggers restyle, not their contents.

## 10. Decision Log

Logged as **D-163** in `docs/learning-platform-redesign.md`. This spec is authoritative for the course-
authoring recompose; the implementation plan (`docs/superpowers/plans/2026-07-08-playful-editorial-course-
authoring.md`) sequences it into batches.
