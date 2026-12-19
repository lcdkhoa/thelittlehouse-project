---
name: component-reuse
description: Use when building or changing any UI (page, form, dialog, table, button, toast, upload, picker, toggle, icon), creating a file under `src/components/`, importing from `@mui/material`, or writing a colour, font size, radius or shadow value. Also use when two screens do the same job differently.
---

# Component reuse and tokens

One job has one component. A screen is assembled from the shared set; a new shared component is
the exception and needs the owner's yes.

## The decision, in order

1. **Search first.** `ls src/components/` and grep for the job (`grep -rn "<ModernDialog\b" src`).
   Read the candidate's props in its `index.tsx` and its `<Name>.stories.tsx` — the stories show
   every supported state with sample code (`npm run storybook` to see them, D-480).
2. **It fits ⇒ use it.**
3. **It almost fits ⇒ ask the owner, then extend it with a prop.** Do not fork a near-copy, and do
   not restyle it at the call site with a long `sx`.
4. **Nothing fits ⇒ ask the owner before adding to `src/components/`.** A component used by one
   feature lives beside that feature (`src/app/<area>/components/`) until a second area needs it.

"I only need it slightly different" is case 3, not case 4.

## Catalog — reach for these before `@mui/material`

**Page frame**

| Job                                            | Component                                                                                 |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Page inside `/teach`, `/my-learning`, `/admin` | `ModernAppPage` (`variant`: `list` · `form` · `workbench`)                                |
| Page outside the three shells                  | `ModernPageContainer` (`reading` 720 · `content` 1080 · `wide` 1280) + `ModernPageHeader` |
| Area shell and navigation rail                 | `AppShell/TeachShell` · `LearnShell` · `AdminShell` (one `rail/AppRail`)                  |
| Sub-navigation between sibling pages           | `ModernSectionNav`                                                                        |
| Breadcrumb                                     | `ModernBreadcrumb`                                                                        |
| Framed block with title, count, action         | `ModernPanel`                                                                             |
| Labelled config group                          | `ModernGroupCard`                                                                         |
| Sidebar information card                       | `ModernInformationCard`                                                                   |
| Row with a left margin column                  | `ModernMarginRow`                                                                         |
| Card with a tear-off stub                      | `ModernStubCard`                                                                          |
| Row of headline numbers                        | `ModernStatStrip`                                                                         |

**Actions and status**

| Job                          | Component                                                                                              |
| ---------------------------- | ------------------------------------------------------------------------------------------------------ |
| Button                       | `ModernButton` (`buttonVariant`: primary · secondary · ghost · son · straw · danger; native `loading`) |
| Copy to clipboard            | `ModernCopyButton`                                                                                     |
| Share / favourite            | `ModernShareButton` · `ModernFavoriteButton`                                                           |
| Chip, tag, status pill       | `ModernChip` (`tone`); order status ⇒ `ModernOrderStatusChip`                                          |
| Numbered badge               | `ModernNumberBadge`                                                                                    |
| Help text on hover           | `ModernHelpTooltip` — the only tooltip                                                                 |
| Inline message               | `ModernAlert`                                                                                          |
| Toast                        | `useSnackbar()` from `src/contexts/SnackbarContext` (`ModernSnackbar`)                                 |
| Blocking progress            | `ModernLoadingOverlay`; autosave state ⇒ `ModernSaveStatus`                                            |
| Nothing to show              | `ModernEmptyState`                                                                                     |
| Icon                         | `import { XIcon } from "@/components/icons"` — load the `icon-design` skill before adding one          |
| Lesson-type colour and glyph | `ModernLessonTypeIcon`; plan glyph ⇒ `ModernPlanIcon`                                                  |

**Forms and overlays**

| Job                                                           | Component                                                                                 |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Text, number, select input                                    | `ModernTextField`                                                                         |
| Any non-input field (group of radios, picker, custom control) | `ModernField` (label + error + `id`)                                                      |
| On/off                                                        | `ModernToggle` — the only file that imports MUI `Switch`                                  |
| Date, time, range                                             | `ModernDateTimePicker` (`mode`: `datetime` · `date` · `time` · `range`)                   |
| File drop                                                     | `ModernDropzone`; import menu ⇒ `ModernImportButton`                                      |
| Dialog / confirm                                              | `ModernDialog`                                                                            |
| Side form                                                     | `ModernFormDrawer`                                                                        |
| Media pick or upload                                          | `Media/MediaSourceDialog`, `MediaLibraryPicker`, `ImagePickerDialog`, `MediaUploadDialog` |
| Form error routing                                            | `useFormErrors()` from `src/hooks/useFormErrors`                                          |

**Data**

| Job            | Component                                           |
| -------------- | --------------------------------------------------- |
| Table          | `ModernTable` (declarative columns, URL pagination) |
| Pagination     | `ModernPagination`                                  |
| Tabs           | `ModernTabs`                                        |
| Search box     | `ModernSearchBar`                                   |
| Filter popover | `ModernFilter` + `apiFilterParams`                  |

**Product**

| Job                              | Component                                                                    |
| -------------------------------- | ---------------------------------------------------------------------------- |
| Hide or lock by plan             | `ModernPremiumFeature`, `ModernUpgradeModal` — load the `entitlements` skill |
| Any quiz question, any surface   | `src/app/courses/components/QuizQuestionItem.tsx` and its per-type fields    |
| Lesson body                      | `renderDoc` (`src/components/BlockEditor/render/`)                           |
| Text with `$…$` math             | `MathText`                                                                   |
| String with authored line breaks | `ModernText`                                                                 |

## Rules

1. **No `@mui/material` import of a primitive that has a wrapper** — `Button`, `Chip`, `TextField`,
   `Switch`, `Dialog`, `Table`, `Tabs`, `Alert`, `Snackbar`, `Tooltip` — outside that wrapper's own
   folder. Layout primitives (`Box`, `Stack`, `Typography`, `Paper`, `IconButton`) are fine.
2. **No `@mui/icons-material`.** The package has zero imports since D-341.
3. **No literal colour, font size, radius or shadow.** Use `theme.palette.*`, palette keys in `sx`
   (`"text.secondary"`, `"primary.main"`), `theme.typography.*`, `var(--lh-radius-*)`,
   `var(--lh-text-*)`. `npm run test:style-literals` fails when the count of literals rises.
   A colour that belongs to data (note highlight, chart series, course accent) lives in one config
   map, not at the call site.
4. **Light only** (D-157): no `theme.applyStyles("dark")`, no `[data-color-scheme]`.
5. **MUI 9**: style with `sx`, never system props on `Box`/`Stack`/`Grid`/`Typography`/`Link`;
   `Drawer` takes `slotProps.paper`.
6. **Every input has `id`, `error` and `helperText`**; a non-input field sits in `ModernField`.
   `npm run test:input-labels` must stay at zero unnamed controls. Errors follow the three tiers:
   field ⇒ under the input; form ⇒ `ModernAlert severity="error"` at the top; system ⇒ toast.
7. **Every visible string goes through i18n**, in both `vi` and `en`.
8. **A button that starts a request shows `loading` on itself**, keyed per action
   (`{ id, action }`), and a confirm dialog stays open until the request settles.
9. **No `dangerouslySetInnerHTML` with a user-authored string** — see the `rbac` skill.
10. **A component with state, branches or handlers has a sibling `.test.tsx`.** Assert computed
    style with `getComputedStyle`, not `el.style`.
11. **Layout-bearing files** (listed in `scripts/check-layout-guard.ts`) need `npm run test:layout`
    in a real browser before merge; jsdom reports 0 for every measurement.

## Size limits for new work

- A new component file stays under ~400 lines. Past that, split by responsibility: data hook,
  pure helpers (`*.ts`, unit-tested), presentational parts.
- Do not add a feature to `QuizEditor.tsx`, `CourseEditor.tsx` or `LessonEditor.tsx` inline. Put it
  in its own file and mount it; those three are already 2400–3800 lines.

## Before you finish

- [ ] Searched `src/components/` and reused; any new shared component or new prop was approved.
- [ ] New or changed `Modern*` component ⇒ its story covers the new prop/state (no network, no
      hex/px, hooks in named components); `npx vitest run src/components/stories.test.tsx` passes.
- [ ] No wrapped MUI primitive imported directly; no MUI icon.
- [ ] `npm run test:style-literals`, `npm run test:input-labels`, `npm run lint` pass.
- [ ] `npm run test:mui-wrapped` passes (no new raw import of a wrapped MUI primitive).
- [ ] `vi` + `en` strings added.
- [ ] Looked at the result in a browser — a 200 response is not proof that a page reads well.

## Existing debt is not precedent

Measured 2026-11-16 (`D-455`); MUI counts re-measured 2026-12-19 after `D-502`. Neighbouring code
that breaks a rule is debt; do not copy it.

- Direct `@mui/material` imports outside `src/components/Modern*` (multi-line aware, same as
  `test:mui-wrapped`): `Button` in 60 files, `Tooltip` in 32, `Chip` in 15, `TextField` in 6.
- `ModernCopyButton` (`Button`, `Tooltip`), `ModernCampaignBadge` (`Chip`) and `ModernUpgradeModal`
  (`Button`) import raw MUI primitives. `test:mui-wrapped` skips `Modern*` folders, so since `D-502`
  no ratchet counts them.
- 66 hex and 45 `rgba(` literals outside `src/brands`, `src/themes`, `src/styles`.
- Feature components that only one area uses still dominate: `src/app/teach/components` (~22k
  lines), `src/app/courses/components` (~16k), `src/app/admin` (~12k).
- `BrandId` and `ThemeId` are TypeScript unions and each skin's semantic palette is hand-tuned, so a
  brand or skin cannot be added at runtime.
