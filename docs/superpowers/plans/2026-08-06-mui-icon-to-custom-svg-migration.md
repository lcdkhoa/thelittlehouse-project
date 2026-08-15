# MUI Icon → Custom SVG Icon Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: this repo's `CLAUDE.md` overrides the default
> handoff — **always use `superpowers:executing-plans` (Inline Execution)**, never
> `superpowers:subagent-driven-development`. Do not re-ask which mode to use. Steps use
> checkbox (`- [ ]`) syntax for tracking. Load the `icon-design` skill before Phase 1/2 tasks —
> it owns the 24×24 grid constants, the taken-metaphor collision table, and the render-and-look
> discipline this plan leans on throughout.

**Goal:** Stop using `@mui/icons-material` anywhere in the app. Every MUI icon either swaps to an
existing hand-drawn icon in `src/components/icons/`, or gets a new hand-drawn icon added to that
set first and then swaps. Three social brand marks (Google/Facebook/Messenger) get proper
components; Google replaces the ad-hoc inline SVG already in `SocialButtons.tsx`, Facebook and
Messenger are created but wired nowhere yet (explicit owner call, 2026-08-06 — "để đó trước, sau
này dùng tới": no new Facebook-login button, no share-platform menu — that is separate,
unscoped future work).

**Architecture:** No new abstraction. `src/components/icons/` already has a working pattern
(`IconBase` + per-glyph `.tsx` + `IconName` union + barrel `index.ts` + `geometry.test.ts` +
`icons.test.tsx`) — this plan draws more glyphs into it and repoints call sites. Brand marks
(multi-color, fixed hex, no stroke) do **not** go through `IconBase`; they live in a new
`src/components/icons/brands/` subfolder, which `geometry.test.ts` cannot see (it only
`readdirSync`s its own directory, non-recursively — verified by reading the file, not assumed).

**Tech Stack:** React 19, MUI 9 (only `@mui/material` — layout/Box/Menu/etc. — stays; only the
`@mui/icons-material` package is being evicted), Vitest + Testing Library, existing `IconBase`
SVG primitive.

## Global Constraints

- **Never introduce a new `@mui/icons-material` import.** Task 20 asserts the repo-wide import
  count is zero.
- Every new glyph follows the `icon-design` skill: 24×24 box, `IconBase`-owned stroke, keyline
  `r=9`, canonical tick, `data-dot`/`data-draw` conventions — **and must be rendered and looked
  at** (a throwaway HTML page, the glyph at 16/24/34/48px, next to whatever it must not be
  confused with) **before** being called done. Geometry-test-green is the floor, not the goal.
  Check the icon's real call-site size with `grep -rn "<TheIcon" src/` before judging legibility.
- **Prop conversion rules** (apply in every swap task):
  - `fontSize="small"` / a literal `sx={{ fontSize: N }}` on a MUI icon → `size={N}` on the custom
    one (both are px). There is no `fontSize="inherit"` equivalent — pick the nearest fixed px
    from the call site and hardcode it.
  - MUI `color="action"|"primary"|"error"|...` → drop the prop, move color to `sx={{ color:
"text.secondary" }}` (or whatever the palette token resolves to) on the custom icon — it
    forwards `sx` to the root `<svg>` via `IconBase`.
  - A `Record<string, ComponentType>` typed against MUI's `SvgIcon` (e.g.
    `src/components/HelpGuide/groupIcons.ts`) must have its type changed to
    `React.ComponentType<IconProps>` (`IconProps` from `@/components/icons`), and every consumer
    that calls `<Icon sx={{ fontSize: N }} />` through that map changes to `<Icon size={N} />`.
  - A test asserting `screen.getByTestId("XxxIcon")` (MUI auto-injects that testid) breaks on
    swap — Task 1 adds `data-testid` pass-through to `IconBase`; the swap task passes an explicit
    `data-testid="kebab-name-icon"` at that call site and updates the assertion string to match.
- **Testing:** per `CLAUDE.md`, a pure icon swap inside an already-presentational component needs
  no _new_ test — but any _existing_ test that named the old MUI icon (testid, snapshot, a prop
  only MUI icons have) must be updated in the same task, and the file's existing test suite must
  stay green.
- After every task that touches `src/components/icons/`: `npx vitest run src/components/icons/`.
  After every swap task: `npx vitest run <the touched component's test file(s)>`.
- `npx prettier --write` only the files a task actually changed — never `npm run format`.
- Commit as `lcdkhoa <lcdkhoa@hotmail.com>`, no `Co-Authored-By` trailer (repo convention).
- Some file/icon pairings below come from a codebase-wide audit agent rather than a line-by-line
  read by this session. Those are marked **[audited, not re-verified]** — the first step of that
  task is always to `grep` the file fresh and confirm the import is still there before editing.
  Everything **not** marked that way was read directly this session.

## Icon mapping reference

New generic glyph → the MUI icon(s) it replaces. (Brand marks are separate, see Phase 2.)

| New icon (kebab)                              | Replaces                                                | Notes                                                                                                     |
| --------------------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `copy`                                        | `ContentCopy`, `ContentCopyOutlined`                    |                                                                                                           |
| `undo`                                        | `Undo`                                                  |                                                                                                           |
| `redo`                                        | `Redo`                                                  |                                                                                                           |
| `align-left` / `align-center` / `align-right` | `FormatAlignLeft/Center/Right`                          | 3 distinct glyphs, one task                                                                               |
| `divider`                                     | `HorizontalRule`                                        |                                                                                                           |
| `strikethrough`                               | `StrikethroughS`                                        |                                                                                                           |
| `subscript` / `superscript`                   | `Subscript` / `Superscript`                             | mirrored pair                                                                                             |
| `table`                                       | `TableChartOutlined`                                    |                                                                                                           |
| `code`                                        | `Code`                                                  |                                                                                                           |
| `braces`                                      | `DataObject`                                            |                                                                                                           |
| `color-reset`                                 | `FormatColorReset`                                      | `FormatColorText`/`BorderColor` reuse `palette`, no new glyph                                             |
| `aspect-ratio`                                | `AspectRatio`                                           |                                                                                                           |
| `flip`                                        | `Flip`                                                  |                                                                                                           |
| `rotate-left` / `rotate-right`                | `RotateLeft` / `RotateRight`                            | mirrored pair                                                                                             |
| `swap-horizontal`                             | `SwapHoriz`                                             |                                                                                                           |
| `minus`                                       | `Remove`                                                | mirrors existing `plus`; also covers the pricing "not included" marker                                    |
| `bell`                                        | `NotificationsOutlined`, `NotificationsNoneOutlined`    | **one** glyph for both read/unread — the unread `Badge` already carries that signal, drop the conditional |
| `mark-all-read`                               | `DoneAll`                                               |                                                                                                           |
| `log-in`                                      | `Login`                                                 | mirrors existing `log-out`                                                                                |
| `user-circle`                                 | `AccountCircleOutlined`                                 | single-person avatar, distinct from plural `users`                                                        |
| `chalkboard`                                  | `CoPresentOutlined`                                     | **teacher** role icon — see Task 13, must stay visually distinct from `graduation-cap`                    |
| `alert-circle`                                | `ErrorOutlined`, `ErrorOutlineOutlined`, `ErrorRounded` | circle+! distinct from the existing triangle `alert` (= `WarningRounded`)                                 |
| `cancel-circle`                               | `Cancel`                                                | wrong-answer marker (chart quiz), distinct from bare `x`                                                  |
| `verified-badge`                              | `VerifiedOutlined`, `VerifiedUserOutlined`              |                                                                                                           |
| `eye-off`                                     | `VisibilityOffOutlined`                                 | mirrors existing `eye`                                                                                    |
| `chevron-double`                              | `KeyboardDoubleArrowLeft/Right`                         | mirrors existing `chevron`'s rotate-via-`sx` convention                                                   |
| `trending-up`                                 | `TrendingUpOutlined`                                    | distinct from `chart-bar`                                                                                 |
| `trophy`                                      | `EmojiEventsOutlined`                                   | distinct from `medal`/`crown`                                                                             |
| `list-check`                                  | `QuizOutlined`                                          | HelpGuide "quiz" topic group — must differ from `clipboard-check` (already "grading" in the same map)     |
| `gamepad`                                     | `SportsEsportsOutlined`                                 |                                                                                                           |

Icons that already exist and just need wiring (no new glyph): `lock`, `check`, `check-circle`,
`x`, `graduation-cap`, `book-open`, `crown` (for every `WorkspacePremiumOutlined`/`DiamondOutlined`
call site — one consistent "premium tier" glyph), `search`, `video`, `arrow`, `tag`, `more-vert`,
`plus`, `trash`, `hourglass`, `clipboard-check`, `chat`, `credit-card`, `restore`, `ban`, `help`,
`sparkle`, `chevron`, `external-link` (also covers both `IntegrationInstructionsOutlined` call
sites — the toolbar's and the dialog's, same underlying "embed" feature), `info`, `bold`,
`italic`, `bullet-list`, `numbered-list`, `quote`, `image`, `lightbulb`, `calculator` (covers both
`CalculateOutlined` and `Functions`), `palette` (covers `FormatColorText` and `BorderColor`),
`heart`, `calendar`, `clock`, `send` (covers `IosShareOutlined` — a share glyph would visually
duplicate `upload`'s "tray + up arrow", already owned; `send`'s paper-plane reads as share without
colliding), `globe` (covers `TranslateOutlined`), `folder` (covers `PermMediaOutlined`), `gear`
(covers `AdminPanelSettingsOutlined`, `SettingsOutlined`), `menu` (covers `ListOutlined`),
`publish` (covers `RocketLaunchOutlined` in `groupIcons.ts` — same rocket metaphor, different
screen, not a second drawn glyph).

---

## Phase 0 — Foundation

### Task 1: `IconBase` forwards `data-testid`

**Files:**

- Modify: `src/components/icons/types.ts`, `src/components/icons/IconBase.tsx`
- Test: `src/components/icons/IconBase.test.tsx`

**Interfaces:**

- Produces: `IconProps` gains an optional `"data-testid"?: string`; every existing and future
  icon component accepts and forwards it (they all spread `IconProps` into `IconBase`).

- [ ] **Step 1: Add the prop to the type**

```ts
// src/components/icons/types.ts — inside IconProps
export interface IconProps {
  size?: number;
  title?: string;
  animate?: IconAnimation;
  className?: string;
  sx?: SxProps<Theme>;
  "data-testid"?: string;
}
```

- [ ] **Step 2: Forward it in `IconBase`**

```tsx
// src/components/icons/IconBase.tsx
export default function IconBase({
  size = 24,
  title,
  animate,
  className,
  sx,
  "data-testid": dataTestId,
  children,
}: IconProps & { children: ReactNode }) {
  // ...unchanged...
  return (
    <Box
      component="svg"
      className={className}
      data-testid={dataTestId}
      viewBox="0 0 24 24"
      // ...rest unchanged...
```

- [ ] **Step 3: Write the test**

```tsx
// src/components/icons/IconBase.test.tsx — add
it("forwards data-testid to the root svg", () => {
  render(
    <IconBase data-testid="my-icon">
      <path d="M4 4h16v16H4z" />
    </IconBase>,
  );
  expect(screen.getByTestId("my-icon")).toBeInTheDocument();
});
```

- [ ] **Step 4: Run it**

Run: `npx vitest run src/components/icons/IconBase.test.tsx`
Expected: PASS, including all pre-existing cases in that file.

- [ ] **Step 5: Commit**

```bash
git add src/components/icons/types.ts src/components/icons/IconBase.tsx src/components/icons/IconBase.test.tsx
git commit -m "feat(icons): forward data-testid through IconBase"
```

### Task 2: Complete the `IconName` union

**Files:**

- Modify: `src/components/icons/types.ts`

**Interfaces:**

- Produces: `IconName` includes `"pause" | "headphones" | "filter" | "home"`, matching the 4
  barrel exports (`PauseIcon`, `HeadphonesIcon`, `FilterIcon`, `HomeIcon`) that were missing from
  the union.

- [ ] **Step 1: Add the 4 missing names**

```ts
export type IconName =
  | "book-open"
  | "book"
  | "play"
  | "pause"
  | "headphones"
  | "help"
  // ...unchanged middle...
  | "filter"
  // ...unchanged middle...
  | "home"
  | "tag";
```

(Insert `"pause"` / `"headphones"` right after `"play"` and before `"help"`, matching barrel
export order; insert `"filter"` right after `"search"`; insert `"home"` right after `"ban"` and
before `"tag"` — matching `index.ts`'s declared order so the manifest stays easy to diff against
the barrel.)

- [ ] **Step 2: Verify no consumer breaks**

Run: `npx vitest run src/components/icons/`
Expected: PASS (this is additive to a string union; nothing currently exhaustively switches over
`IconName`, confirmed by `grep -rn "IconName" src/` returning only the declaration and re-export).

- [ ] **Step 3: Commit**

```bash
git add src/components/icons/types.ts
git commit -m "fix(icons): add pause/headphones/filter/home to IconName union"
```

---

## Phase 1 — New generic line icons

Each task below follows the `icon-design` skill's 5-step recipe per glyph: create
`XxxIcon.tsx` (⁠`IconBase` + markup, nothing else), export from `index.ts`, add the kebab name to
`IconName`, add a row to a batch table in `icons.test.tsx` **and bump that batch's count
assertion**, run the suite. Do this for every glyph in the task before moving to rendering.
When a glyph's standard visual convention isn't obvious from the metaphor name alone (e.g. what
exactly "align-center" or "aspect-ratio" looks like as a pictogram), check how a mainstream open
icon set draws it — Lucide (the set shadcn/ui pairs with) or Simple Icons for brand marks — for
the _silhouette/convention_ only, then hand-draw it fresh inside this set's 24×24 grid with this
set's stroke/keyline/tick rules; never import or trace a foreign icon's raw path data into this
repo.
**Before considering any glyph in a task done**, build `scratch/icon-preview.html` (outside the
repo's `src/`, e.g. under this session's scratchpad) with every new glyph in that task at
16/24/34/48px next to the existing glyph the skill's collision table says it's closest to, open
it, and look — this is the step every rationalization in the skill's table skipped.

### Task 3: Editor text-formatting icons (14 glyphs)

**Files:**

- Create: `src/components/icons/CopyIcon.tsx`, `UndoIcon.tsx`, `RedoIcon.tsx`,
  `AlignLeftIcon.tsx`, `AlignCenterIcon.tsx`, `AlignRightIcon.tsx`, `DividerIcon.tsx`,
  `StrikethroughIcon.tsx`, `SubscriptIcon.tsx`, `SuperscriptIcon.tsx`, `TableIcon.tsx`,
  `CodeIcon.tsx`, `BracesIcon.tsx`, `ColorResetIcon.tsx`
- Modify: `src/components/icons/index.ts`, `src/components/icons/types.ts`,
  `src/components/icons/icons.test.tsx`

**Interfaces:**

- Produces: 14 new named exports from `@/components/icons`, all 24×24 `IconBase` consumers, all
  in the `IconName` union.

- [ ] **Step 1: Confirm real render size before drawing**

```bash
grep -rn "FormatBold\|FormatAlign\|Undo\|Redo\|StrikethroughS\|Subscript\|TableChartOutlined\|<Code\|DataObject\|FormatColorReset" src/components/BlockEditor/
```

These all render inside `BlockEditor/Toolbar.tsx`'s toggle buttons at a small fixed size (confirm
the exact `fontSize`/`sx` on the existing `FormatBold` etc. in that file — draw for that size, not
24px default).

- [ ] **Step 2: Draw each glyph**, e.g.:

```tsx
// src/components/icons/CopyIcon.tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function CopyIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
    </IconBase>
  );
}
```

Repeat for the other 13 — `undo`/`redo` as a mirrored curved-arrow pair, `align-left/center/right`
as three left/centered/right stroke groups of equal weight, `divider` as a single horizontal
`data-draw` tick, `strikethrough` as an "S" shape with a center-crossing stroke (filled, per the
skill's punctuation rule — a 2-unit-stroke "S" closes up at 24px), `subscript`/`superscript` as an
"x" with a small raised/lowered numeral mark, `table` as a 2×2 grid, `code` as `< >`,
`braces` as `{ }`, `color-reset` as a paint swatch with a diagonal strike.

- [ ] **Step 3: Export + register each**

```ts
// src/components/icons/index.ts — append
export { default as CopyIcon } from "./CopyIcon";
export { default as UndoIcon } from "./UndoIcon";
export { default as RedoIcon } from "./RedoIcon";
export { default as AlignLeftIcon } from "./AlignLeftIcon";
export { default as AlignCenterIcon } from "./AlignCenterIcon";
export { default as AlignRightIcon } from "./AlignRightIcon";
export { default as DividerIcon } from "./DividerIcon";
export { default as StrikethroughIcon } from "./StrikethroughIcon";
export { default as SubscriptIcon } from "./SubscriptIcon";
export { default as SuperscriptIcon } from "./SuperscriptIcon";
export { default as TableIcon } from "./TableIcon";
export { default as CodeIcon } from "./CodeIcon";
export { default as BracesIcon } from "./BracesIcon";
export { default as ColorResetIcon } from "./ColorResetIcon";
```

```ts
// src/components/icons/types.ts — append to IconName
  | "copy"
  | "undo"
  | "redo"
  | "align-left"
  | "align-center"
  | "align-right"
  | "divider"
  | "strikethrough"
  | "subscript"
  | "superscript"
  | "table"
  | "code"
  | "braces"
  | "color-reset";
```

- [ ] **Step 4: Add a batch table + bump the count in `icons.test.tsx`**

Follow the existing batch-table shape in that file (import each new component, add one row per
icon to a new or existing batch `describe`, bump that batch's `expect(...).toBe(N)`).

- [ ] **Step 5: Render-and-look, then run the suite**

Build the scratch preview page per the task-group intro, confirm every glyph reads correctly at
its real call-site size next to its nearest existing neighbor (`bold`/`italic` for weight,
`bullet-list`/`numbered-list` for the list pair already in the set).

Run: `npx vitest run src/components/icons/`
Expected: PASS, `ICON_FILES.length` now ≥ 96.

- [ ] **Step 6: Commit**

```bash
git add src/components/icons/*.tsx src/components/icons/index.ts src/components/icons/types.ts src/components/icons/icons.test.tsx
git commit -m "feat(icons): add editor text-formatting glyphs (copy/undo/redo/align/divider/strikethrough/subscript/superscript/table/code/braces/color-reset)"
```

### Task 4: Editor image-node icons (6 glyphs)

**Files:**

- Create: `src/components/icons/AspectRatioIcon.tsx`, `FlipIcon.tsx`, `RotateLeftIcon.tsx`,
  `RotateRightIcon.tsx`, `SwapHorizontalIcon.tsx`, `MinusIcon.tsx`
- Modify: `index.ts`, `types.ts`, `icons.test.tsx`

Same 6-step recipe as Task 3.

- [ ] **Step 1:** `grep -rn "AspectRatio\|Flip\|RotateLeft\|RotateRight\|SwapHoriz\|<Remove" src/components/BlockEditor/extensions/ImageNode.tsx` to confirm current sizes (image toolbar buttons, likely `fontSize="small"`).
- [ ] **Step 2:** Draw `aspect-ratio` (corner brackets, like a crop marker), `flip` (mirrored
      vertical arrow pair over a line), `rotate-left`/`rotate-right` as a mirrored pair (curved arrow
      around a corner, opposite direction), `swap-horizontal` (two horizontal arrows, opposite
      direction, offset rows), `minus` as the literal mirror of the existing `PlusIcon` (open
      `PlusIcon.tsx` first and reuse its horizontal stroke, dropping the vertical one).
- [ ] **Step 3:** export + register all 6, union entries `"aspect-ratio" | "flip" | "rotate-left" | "rotate-right" | "swap-horizontal" | "minus"`.
- [ ] **Step 4:** batch table + count bump in `icons.test.tsx`.
- [ ] **Step 5:** render-and-look at the `ImageNode.tsx` toolbar size; run `npx vitest run src/components/icons/`.
- [ ] **Step 6:** commit: `feat(icons): add image-toolbar glyphs (aspect-ratio/flip/rotate/swap-horizontal/minus)`.

### Task 5: Notifications & account icons (5 glyphs)

**Files:**

- Create: `src/components/icons/BellIcon.tsx`, `MarkAllReadIcon.tsx`, `LogInIcon.tsx`,
  `UserCircleIcon.tsx`, `ChalkboardIcon.tsx`
- Modify: `index.ts`, `types.ts`, `icons.test.tsx`

- [ ] **Step 1:** confirm sizes at the real call sites: `grep -rn "NotificationsOutlined\|NotificationsNoneOutlined\|DoneAll\|Login\|AccountCircleOutlined\|CoPresentOutlined" src/components/Header src/components/Notifications src/components/Auth`.
- [ ] **Step 2:** draw `bell` (single glyph, no filled/outline dual state — the unread `Badge`
      dot carries that signal, not the icon shape), `mark-all-read` (double check with a short
      underline, distinct from the existing single-stroke `check`), `log-in` as the literal mirror of
      the existing `LogOutIcon` (open it first — door + arrow, reverse the arrow direction),
      `user-circle` (a head-and-shoulders silhouette inside a circle, distinct from the plural
      `UsersIcon`), `chalkboard` (an easel/board with a short pointer stroke — **must** read
      differently from `graduation-cap` side-by-side; this is the icon that fixes the RoleChoiceCard
      bug in Task 13, so check it against `graduation-cap` specifically in the preview page, not just
      in isolation).
- [ ] **Step 3:** export + register; union: `"bell" | "mark-all-read" | "log-in" | "user-circle" | "chalkboard"`.
- [ ] **Step 4:** batch table + count bump.
- [ ] **Step 5:** render-and-look — specifically confirm `chalkboard` vs `graduation-cap` are
      unambiguous at 18-22px (the size both render at in `RoleChoiceCard`/`HeaderAuth`). Run
      `npx vitest run src/components/icons/`.
- [ ] **Step 6:** commit: `feat(icons): add notification/account glyphs (bell/mark-all-read/log-in/user-circle/chalkboard)`.

### Task 6: Feedback/status icons (5 glyphs)

**Files:**

- Create: `src/components/icons/AlertCircleIcon.tsx`, `CancelCircleIcon.tsx`,
  `VerifiedBadgeIcon.tsx`, `EyeOffIcon.tsx`, `ChevronDoubleIcon.tsx`
- Modify: `index.ts`, `types.ts`, `icons.test.tsx`

- [ ] **Step 1:** confirm sizes: `grep -rn "ErrorOutlined\|ErrorOutlineOutlined\|ErrorRounded\|<Cancel\|VerifiedOutlined\|VerifiedUserOutlined\|VisibilityOffOutlined\|KeyboardDoubleArrow" src/components/Media src/components/quiz src/components/ModernTextField src/components/ModernHelpTooltip src/app/verify src/components/Landing src/components/ModernDateTimePicker`.
- [ ] **Step 2:** draw `alert-circle` (circle + exclamation — open the existing `AlertIcon.tsx`
      first; it's a _triangle_ + exclamation, so `alert-circle` must differ only in the outer shape,
      keep the same exclamation mark for visual family), `cancel-circle` (circle + the existing `x`
      glyph's stroke, mirroring how `check-circle` wraps `check`), `verified-badge` (a scalloped
      badge/shield outline + a small tick — must not collide with `check-square`'s "framed card +
      tick" per the skill's taken-metaphor table: use a badge/shield outline, not a card), `eye-off`
      as the literal mirror of the existing `EyeIcon.tsx` (open it first, add the diagonal strike
      line), `chevron-double` following the existing `ChevronIcon.tsx`'s single-glyph-rotated-via-sx
      convention (two chevrons offset, not two separate LTR/RTL variants).
- [ ] **Step 3:** export + register; union: `"alert-circle" | "cancel-circle" | "verified-badge" | "eye-off" | "chevron-double"`.
- [ ] **Step 4:** batch table + count bump.
- [ ] **Step 5:** render-and-look, specifically `alert-circle` vs `alert` (triangle) side by side, and `cancel-circle` vs `x` alone (must not look identical at the 18px chart-quiz size). Run `npx vitest run src/components/icons/`.
- [ ] **Step 6:** commit: `feat(icons): add feedback/status glyphs (alert-circle/cancel-circle/verified-badge/eye-off/chevron-double)`.

### Task 7: Marketing/misc icons (4 glyphs)

**Files:**

- Create: `src/components/icons/TrendingUpIcon.tsx`, `TrophyIcon.tsx`, `ListCheckIcon.tsx`,
  `GamepadIcon.tsx`
- Modify: `index.ts`, `types.ts`, `icons.test.tsx`

- [ ] **Step 1:** confirm sizes: `grep -rn "TrendingUpOutlined\|EmojiEventsOutlined\|QuizOutlined\|SportsEsportsOutlined" src/components/Landing src/components/HelpGuide`.
- [ ] **Step 2:** draw `trending-up` (rising zigzag line + arrowhead, distinct from the existing
      bar-shaped `chart-bar`), `trophy` (a cup-with-handles silhouette, distinct from `medal`'s
      ribboned disc and `crown`'s points), `list-check` (three short list rows with a check on one —
      must read distinctly from `clipboard-check`, which is used for a _different_ HelpGuide topic
      group in the same map: no clipboard/clip element on this one, just bare rows), `gamepad`
      (rounded rectangle body + d-pad cross + two round buttons).
- [ ] **Step 3:** export + register; union: `"trending-up" | "trophy" | "list-check" | "gamepad"`.
- [ ] **Step 4:** batch table + count bump.
- [ ] **Step 5:** render-and-look — `list-check` next to `clipboard-check` specifically (they sit
      in the same `groupIcons.ts` map, Task 17). Run `npx vitest run src/components/icons/`.
- [ ] **Step 6:** commit: `feat(icons): add marketing/misc glyphs (trending-up/trophy/list-check/gamepad)`.

---

## Phase 2 — Brand icons

**Files (all three tasks):**

- Create: `src/components/icons/brands/GoogleIcon.tsx`, `src/components/icons/brands/FacebookIcon.tsx`, `src/components/icons/brands/MessengerIcon.tsx`, `src/components/icons/brands/index.ts`

These do **not** use `IconBase` — they're fixed-color, non-stroke brand marks (multi-color for
Google, single flat brand color for Facebook, gradient for Messenger), same category as the
`GoogleMark` already hardcoded in `SocialButtons.tsx`. `geometry.test.ts` only lists files
directly inside `src/components/icons/` (`readdirSync` is non-recursive), so this subfolder is
invisible to it — confirmed by reading `geometry.test.ts`, not assumed. For visual accuracy,
consult a standard reference icon set for the current official mark shape (e.g. simple-icons /
the icon library shadcn commonly pairs with react-icons for) — used only to get the path
geometry and brand colors right, not copied wholesale; keep the same 24×24 viewBox convention as
the rest of the set for consistent sizing at call sites.

### Task 8: Google brand icon — formalize and wire

**Files:**

- Create: `src/components/icons/brands/GoogleIcon.tsx`, `src/components/icons/brands/index.ts`
- Modify: `src/components/Auth/SocialButtons.tsx`
- Test: `src/components/Auth/SocialButtons.test.tsx` **[audited, not re-verified — grep first]**

**Interfaces:**

- Produces: `GoogleIcon` — a `{ size?: number }`-only component (no `IconBase`, fixed colors),
  default export, plus a named re-export from `brands/index.ts`.

- [ ] **Step 1: Move the mark verbatim**

```tsx
// src/components/icons/brands/GoogleIcon.tsx
/** Google's four-color "G". Fixed brand colors on purpose — Google's brand
 *  guidelines forbid recoloring the mark. Moved from SocialButtons.tsx
 *  verbatim; do not alter the path data. */
export default function GoogleIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden focusable="false">
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        fill="#EA4335"
      />
    </svg>
  );
}
```

- [ ] **Step 2: Barrel it**

```ts
// src/components/icons/brands/index.ts
export { default as GoogleIcon } from "./GoogleIcon";
```

- [ ] **Step 3: Wire into `SocialButtons.tsx`** — delete the local `GoogleMark` function and its
      comment block, import the new one instead:

```tsx
import { GoogleIcon } from "@/components/icons/brands";
// ...
<ModernButton
  // ...unchanged...
  startIcon={<GoogleIcon />}
```

- [ ] **Step 4: Check the existing test**

`grep -n "GoogleMark\|SocialButtons" src/components/Auth/SocialButtons.test.tsx` — if it queries
by role/name on the button (not by reaching into the SVG), it needs no change; if it asserts
anything about the inline `<svg>` structure, update it to import and render `GoogleIcon` directly
instead of duplicating path data (per the icon-design skill: never hardcode `d` strings outside
`src/components/icons/`).

- [ ] **Step 5: Run**

Run: `npx vitest run src/components/Auth/SocialButtons.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/components/icons/brands/ src/components/Auth/SocialButtons.tsx src/components/Auth/SocialButtons.test.tsx
git commit -m "refactor(icons): move GoogleMark into src/components/icons/brands/GoogleIcon"
```

### Task 9: Facebook brand icon (create only, not wired)

**Files:**

- Create: `src/components/icons/brands/FacebookIcon.tsx`
- Modify: `src/components/icons/brands/index.ts`

- [ ] **Step 1: Draw the official Facebook "f" mark** — flat brand blue circle/square + white "f",
      24×24 viewBox, same `{ size?: number }` shape as `GoogleIcon`.

```tsx
// src/components/icons/brands/FacebookIcon.tsx
/** Facebook's "f" mark. Fixed brand color (#1877F2) — not wired into any
 *  screen yet (owner call, 2026-08-06); available for a future login button
 *  or share target. */
export default function FacebookIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden focusable="false">
      <path
        d="M22 12a10 10 0 1 0-11.56 9.88v-6.99H7.9V12h2.54V9.8c0-2.5 1.49-3.89 3.78-3.89 1.09 0 2.24.2 2.24.2v2.46h-1.26c-1.24 0-1.63.77-1.63 1.56V12h2.78l-.44 2.89h-2.34v6.99A10 10 0 0 0 22 12z"
        fill="#1877F2"
      />
    </svg>
  );
}
```

- [ ] **Step 2: Barrel it**

```ts
// src/components/icons/brands/index.ts
export { default as FacebookIcon } from "./FacebookIcon";
```

- [ ] **Step 3: Render-and-look** at 18/24/32px in the same scratch preview page as Phase 1, next
      to the Google mark, confirm proportions read as a clean "f" glyph (not a lowercase letter blur
      at small size).

- [ ] **Step 4: Commit**

```bash
git add src/components/icons/brands/FacebookIcon.tsx src/components/icons/brands/index.ts
git commit -m "feat(icons): add Facebook brand icon (unwired, for future use)"
```

### Task 10: Messenger brand icon (create only, not wired)

**Files:**

- Create: `src/components/icons/brands/MessengerIcon.tsx`
- Modify: `src/components/icons/brands/index.ts`

- [ ] **Step 1: Draw the Messenger gradient chat-bubble mark** — the rounded bubble-with-tail
      shape and lightning-bolt glyph, `linearGradient` fill (purple→pink→orange, matching current
      Messenger brand colors), same `{ size?: number }` shape.

```tsx
// src/components/icons/brands/MessengerIcon.tsx
/** Messenger's gradient chat-bubble mark. Not wired into any screen yet
 *  (owner call, 2026-08-06); available for a future share target. */
export default function MessengerIcon({ size = 18 }: { size?: number }) {
  const gradientId = "lh-messenger-gradient";
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden focusable="false">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="24" x2="24" y2="0">
          <stop offset="0%" stopColor="#0099FF" />
          <stop offset="50%" stopColor="#A033FF" />
          <stop offset="100%" stopColor="#FF5280" />
        </linearGradient>
      </defs>
      <path
        d="M12 2C6.48 2 2 6.15 2 11.27c0 2.9 1.4 5.5 3.7 7.24V22l3.38-1.86c.93.26 1.9.4 2.92.4 5.52 0 10-4.15 10-9.27S17.52 2 12 2z"
        fill={`url(#${gradientId})`}
      />
      <path
        d="M7.5 13.2l3.02-4.79a.6.6 0 0 1 .9-.15l2.05 1.53a.6.6 0 0 0 .72 0l3.23-2.45c.42-.32.96.17.68.62l-3.02 4.79a.6.6 0 0 1-.9.15l-2.05-1.53a.6.6 0 0 0-.72 0l-3.23 2.45c-.42.32-.96-.17-.68-.62z"
        fill="#FFFFFF"
      />
    </svg>
  );
}
```

- [ ] **Step 2: Barrel it**

```ts
// src/components/icons/brands/index.ts
export { default as FacebookIcon } from "./FacebookIcon";
export { default as MessengerIcon } from "./MessengerIcon";
```

- [ ] **Step 3: Render-and-look** at 18/24/32px, confirm the gradient renders (not a solid
      fallback color) and the lightning-bolt glyph reads at small size.

- [ ] **Step 4: Commit**

```bash
git add src/components/icons/brands/MessengerIcon.tsx src/components/icons/brands/index.ts
git commit -m "feat(icons): add Messenger brand icon (unwired, for future use)"
```

---

## Phase 3 — Swap MUI icons for custom ones

Each task below: (1) `grep` the file(s) fresh to confirm the import line hasn't moved since this
plan was written, (2) replace the `@mui/icons-material` import(s) with the mapped
`@/components/icons` import(s) per the mapping reference table above, (3) replace every JSX usage,
applying the prop-conversion rules from Global Constraints, (4) fix any test in the same
directory that names the old icon, (5) run that file's test(s), (6) commit.

### Task 11: BlockEditor authoring toolbar

**Files:**

- Modify: `src/components/BlockEditor/Toolbar.tsx`, `src/components/BlockEditor/extensions/ImageNode.tsx`, `src/components/BlockEditor/richText/MathButton.tsx`, `src/components/BlockEditor/richText/SymbolPicker.tsx`, `src/components/BlockEditor/richText/ColorMenu.tsx`
- Test: whatever `.test.tsx` exists alongside each of the above (confirmed present: `Toolbar` and
  editor tests are called out in `CLAUDE.md` as flaky save-flow tests — do not attribute new
  flakiness to this swap; if a save-flow test is already flaky before this change, note it, don't
  chase it)

**Mapping for `Toolbar.tsx`** (verified import block, 21 icons):

| MUI import (as written in the file)                          | →                                                                |
| ------------------------------------------------------------ | ---------------------------------------------------------------- |
| `Code`                                                       | `CodeIcon`                                                       |
| `DataObject`                                                 | `BracesIcon`                                                     |
| `IntegrationInstructionsOutlined`                            | `ExternalLinkIcon`                                               |
| `LockOutlined`                                               | `LockIcon`                                                       |
| `FormatAlignCenter` / `FormatAlignLeft` / `FormatAlignRight` | `AlignCenterIcon` / `AlignLeftIcon` / `AlignRightIcon`           |
| `FormatBold`                                                 | `BoldIcon`                                                       |
| `FormatItalic`                                               | `ItalicIcon`                                                     |
| `FormatListBulleted`                                         | `BulletListIcon`                                                 |
| `FormatListNumbered`                                         | `NumberedListIcon`                                               |
| `FormatQuote`                                                | `QuoteIcon`                                                      |
| `HorizontalRule as HorizontalRuleIcon`                       | `DividerIcon` (drop the alias, import as `DividerIcon` directly) |
| `ImageOutlined`                                              | `ImageIcon`                                                      |
| `LightbulbOutlined`                                          | `LightbulbIcon`                                                  |
| `Redo`                                                       | `RedoIcon`                                                       |
| `StrikethroughS`                                             | `StrikethroughIcon`                                              |
| `Subscript as SubscriptIcon`                                 | `SubscriptIcon` (drop the alias)                                 |
| `Superscript as SuperscriptIcon`                             | `SuperscriptIcon` (drop the alias)                               |
| `TableChartOutlined`                                         | `TableIcon`                                                      |
| `Undo`                                                       | `UndoIcon`                                                       |
| `VideocamOutlined`                                           | `VideoIcon`                                                      |

**Mapping for `ImageNode.tsx`** (verified import block, 11 icons — `FormatAlignCenter/Left/Right`
reuse the same `AlignCenterIcon`/`AlignLeftIcon`/`AlignRightIcon` from Task 3, not redrawn):

`Add`→`PlusIcon`, `AspectRatio`→`AspectRatioIcon`, `DeleteOutlined`→`TrashIcon`, `Flip`→`FlipIcon`,
`FormatAlignCenter/Left/Right`→`AlignCenterIcon`/`AlignLeftIcon`/`AlignRightIcon`,
`Remove`→`MinusIcon`, `RotateLeft`/`RotateRight`→`RotateLeftIcon`/`RotateRightIcon`,
`SwapHoriz`→`SwapHorizontalIcon`.

**Mapping for `MathButton.tsx`**: `CalculateOutlined`→`CalculatorIcon`.
**Mapping for `SymbolPicker.tsx`**: `Functions`→`CalculatorIcon` (same icon as MathButton's — both
insert a formula; if this reads oddly once both are visible in the same editing surface, flag it
rather than silently drawing a second formula glyph, since `calculator` is the set's one
"insert/compute" metaphor).
**Mapping for `ColorMenu.tsx`**: `FormatColorReset`→`ColorResetIcon`, `FormatColorText`→`PaletteIcon`, `BorderColor as HighlightIcon`→`PaletteIcon` (drop the alias).

- [ ] **Step 1:** `grep -n "@mui/icons-material" src/components/BlockEditor/Toolbar.tsx src/components/BlockEditor/extensions/ImageNode.tsx src/components/BlockEditor/richText/MathButton.tsx src/components/BlockEditor/richText/SymbolPicker.tsx src/components/BlockEditor/richText/ColorMenu.tsx` — confirm every import above is still present as written.
- [ ] **Step 2:** Replace each file's import block per its mapping table; replace every JSX tag; convert `sx={{ fontSize: N }}` → `size={N}` at each call site (check each one individually — toolbar buttons are not all the same size).
- [ ] **Step 3:** `grep -rln "FormatBold\|ContentCopyIcon\|getByTestId(\"" src/components/BlockEditor/**/*.test.tsx` — fix any testid/snapshot assertion naming a swapped MUI icon.
- [ ] **Step 4:** Run: `npx vitest run src/components/BlockEditor/` — Expected: PASS (pre-existing flaky save-flow tests aside, per `CLAUDE.md`'s known-gotcha note).
- [ ] **Step 5:** `npx prettier --write` the 5 modified files.
- [ ] **Step 6:** Commit: `refactor(editor): swap MUI icons for custom set in BlockEditor toolbar/image-node/richText`.

### Task 12: Header & Notifications

**Files:**

- Modify: `src/components/Header/components/HeaderAuth.tsx`, `src/components/Header/components/HeaderSearchBar.tsx`, `src/components/Header/components/HeaderNotificationBell.tsx`, `src/components/Notifications/NotificationListItem.tsx`, `src/components/Notifications/NotificationInbox.tsx`

**Mapping for `HeaderAuth.tsx`** (verified import block):
`AccountCircleOutlined`→`UserCircleIcon`, `AdminPanelSettingsOutlined`→`GearIcon`, `Check`→`CheckIcon`, `HelpOutlineOutlined`→`HelpIcon`, `LockOutlined`→`LockIcon`, `Login`→`LogInIcon`, `MenuBookOutlined`→`BookOpenIcon`, `NotificationsNoneOutlined`→`BellIcon`, `PaletteOutlined`→`PaletteIcon`, `SchoolOutlined`→`GraduationCapIcon`.

**Mapping for `HeaderSearchBar.tsx`** (verified): `CloseOutlined`→`XIcon`, `SearchOutlined`→`SearchIcon`.

**Mapping for `HeaderNotificationBell.tsx`** (verified) — collapse the two-icon conditional into one:

```tsx
// before
{
  unread > 0 ? (
    <NotificationsOutlined sx={{ fontSize: 18 }} />
  ) : (
    <NotificationsNoneOutlined sx={{ fontSize: 18 }} />
  );
}
// after
<BellIcon size={18} />;
```

And `<DoneAll sx={{ fontSize: 16 }} />` (the "mark all read" button's `startIcon`) → `<MarkAllReadIcon size={16} />`.

**Mapping for `NotificationListItem.tsx`** **[audited, not re-verified]**: `CloseRounded`→`XIcon`.
**Mapping for `NotificationInbox.tsx`** **[audited, not re-verified]**: `DoneAll`→`MarkAllReadIcon`.

- [ ] **Step 1:** `grep -n "@mui/icons-material" <all 5 files>` — confirm imports.
- [ ] **Step 2:** Replace imports + JSX per the tables above, including the `HeaderNotificationBell.tsx` conditional collapse.
- [ ] **Step 3:** `grep -rn "getByTestId(\"" src/components/Header/ src/components/Notifications/` — fix any icon-testid assertions.
- [ ] **Step 4:** Run: `npx vitest run src/components/Header/ src/components/Notifications/` — Expected: PASS.
- [ ] **Step 5:** `npx prettier --write` the 5 modified files.
- [ ] **Step 6:** Commit: `refactor(header): swap MUI icons for custom set in header auth/search/notifications`.

### Task 13: Auth RoleChoiceCard — fix the two-role collision

**Files:**

- Modify: `src/components/Auth/RoleChoiceCard.tsx`

**Why this one is its own task:** the audit's first pass suggested mapping both `SchoolOutlined`
(student) and `CoPresentOutlined` (teacher) to `graduation-cap` — verified by reading the file
directly, that would make the Student and Teacher role-choice cards render the **identical**
icon, since `const Icon = role === "student" ? SchoolOutlined : CoPresentOutlined` is the only
thing visually distinguishing the two cards' icon boxes besides color. This is exactly the
"hidden behavior" `CLAUDE.md` requires flagging, not silently collapsing.

- [ ] **Step 1:** `grep -n "ChevronRight, CoPresentOutlined, SchoolOutlined" src/components/Auth/RoleChoiceCard.tsx` — confirm the import line.
- [ ] **Step 2:** Replace:

```tsx
// before
import { ChevronRight, CoPresentOutlined, SchoolOutlined } from "@mui/icons-material";
// ...
const Icon = role === "student" ? SchoolOutlined : CoPresentOutlined;
// ...
<Icon sx={{ fontSize: large ? 22 : 18 }} />
// ...
<ChevronRight className="lh-role-arrow" aria-hidden sx={{ ... }} />
```

```tsx
// after
import { ChalkboardIcon, ChevronIcon, GraduationCapIcon } from "@/components/icons";
// ...
const Icon = role === "student" ? GraduationCapIcon : ChalkboardIcon;
// ...
<Icon size={large ? 22 : 18} />
// ...
<ChevronIcon
  className="lh-role-arrow"
  size={20}
  sx={{ ml: "auto", flexShrink: 0, color: "text.disabled", transition: "color .15s ease, transform .15s ease" }}
/>
```

(Check `ChevronIcon`'s default pointing direction before dropping the `aria-hidden` prop — custom
icons are `aria-hidden` by default when no `title` is set, per `IconBase`, so the explicit prop is
redundant and can be dropped; confirm this by reading `IconBase.tsx`'s `aria-hidden={title ?
undefined : true}` line, already verified in this session.)

- [ ] **Step 3:** `grep -n "SchoolOutlined\|CoPresentOutlined\|getByTestId" src/components/Auth/RoleChoiceCard.test.tsx` (if it exists) and fix any assertion.
- [ ] **Step 4:** Run: `npx vitest run src/components/Auth/RoleChoiceCard.test.tsx` (or the nearest test covering `/signup` and `/onboarding/role`, since this one component serves both per its own file comment) — Expected: PASS.
- [ ] **Step 5:** Manually confirm in the render-and-look preview (or the dev server) that Student and Teacher cards now show visually distinct icons.
- [ ] **Step 6:** Commit: `fix(auth): give RoleChoiceCard's student/teacher icons distinct glyphs`.

### Task 14: Shared form/dialog primitives

**Files:**

- Modify: `src/components/ModernPremiumFeature/index.tsx`, `src/components/ModernFormDrawer/index.tsx`, `src/components/ModernTextField/index.tsx`, `src/components/ModernShareButton/index.tsx`, `src/components/ModernFavoriteButton/index.tsx`, `src/components/ModernDateTimePicker/index.tsx`, `src/components/SaveStatus/index.tsx`, `src/components/Buttons/ModernCopyButton.tsx`, `src/app/teach/components/LessonEditor.tsx`

**Mapping** (verified for `ModernTextField`, `ModernDateTimePicker`, `ModernShareButton`;
**[audited, not re-verified]** for the rest):

- `ModernPremiumFeature/index.tsx`: `LockOutlined`→`LockIcon`.
- `ModernFormDrawer/index.tsx`: `Close`→`XIcon`.
- `ModernTextField/index.tsx` (verified: `Close as CloseIcon, Search as SearchIcon,
VisibilityOffOutlined, VisibilityOutlined`): `CloseIcon`→`XIcon`, `SearchIcon`→`SearchIcon`
  (same local name, just repoint the import source), `VisibilityOffOutlined`→`EyeOffIcon`,
  `VisibilityOutlined`→`EyeIcon`.
- `ModernShareButton/index.tsx` (verified): `IosShareOutlined`→`SendIcon` — also drop the
  now-unnecessary size math if `SendIcon` needs a different visual weight than the iOS glyph did;
  render-and-look at 18/22px (this component's two call sizes) before finalizing.
- `ModernFavoriteButton/index.tsx`: `Favorite`/`FavoriteBorder`→`HeartIcon` (both MUI variants
  collapse to the one glyph — favorite state is carried by fill color via `sx`, not a different
  icon; confirm current code doesn't rely on the _shape_ difference between filled/outline
  Favorite before collapsing, i.e. check whether it toggles component or just color).
- `ModernDateTimePicker/index.tsx` (verified: `CalendarTodayOutlined, KeyboardArrowDown,
KeyboardArrowLeft, KeyboardArrowRight, KeyboardArrowUp, KeyboardDoubleArrowLeft,
KeyboardDoubleArrowRight, ScheduleOutlined`): `CalendarTodayOutlined`→`CalendarIcon`,
  `KeyboardArrow{Down,Left,Right,Up}`→`ChevronIcon` rotated per direction via `sx={{ transform:
"rotate(...)" }}` (check `ChevronIcon`'s default direction first, rotate relative to it — same
  convention the existing chevron usages elsewhere in the app already follow),
  `KeyboardDoubleArrow{Left,Right}`→`ChevronDoubleIcon` rotated the same way,
  `ScheduleOutlined`→`ClockIcon`.
- `SaveStatus/index.tsx`: `CheckCircleRounded`→`CheckCircleIcon`.
- `Buttons/ModernCopyButton.tsx`: `ContentCopyIcon` (from `@mui/icons-material/ContentCopy`)
  →`CopyIcon`. **First check** whether the `CheckIcon` used in the same ternary
  (`{copied ? <CheckIcon .../> : <ContentCopyIcon .../>}`) is already `@/components/icons`'s
  `CheckIcon` or still MUI's `Check` — the earlier grep only showed the `ContentCopyIcon` import
  line, not confirmation either way; if it's still MUI, swap it too (→`CheckIcon` from
  `@/components/icons`, same name).
- `app/teach/components/LessonEditor.tsx`: `ContentCopyOutlinedIcon`→`CopyIcon`.

- [ ] **Step 1:** `grep -n "@mui/icons-material" <all 9 files>` — confirm every import above, and specifically resolve the `ModernCopyButton.tsx` `CheckIcon` question.
- [ ] **Step 2:** Replace imports + JSX per the mapping, applying the `fontSize`→`size` and `color=`→`sx.color` conversion rules per call site.
- [ ] **Step 3:** Fix `src/components/Buttons/ModernCopyButton.test.tsx`'s two `getByTestId("ContentCopyIcon")` assertions (confirmed present) — pass `data-testid="copy-icon"` on `<CopyIcon />` at the call site (using Task 1's pass-through) and change both assertions to `getByTestId("copy-icon")`. Grep the other 8 files' tests for the same pattern.
- [ ] **Step 4:** Run: `npx vitest run src/components/ModernPremiumFeature src/components/ModernFormDrawer src/components/ModernTextField src/components/ModernShareButton src/components/ModernFavoriteButton src/components/ModernDateTimePicker src/components/SaveStatus src/components/Buttons/ModernCopyButton.test.tsx src/app/teach/components/LessonEditor.test.tsx` — Expected: PASS.
- [ ] **Step 5:** `npx prettier --write` the modified files.
- [ ] **Step 6:** Commit: `refactor(shared): swap MUI icons for custom set in shared form/dialog primitives`.

### Task 15: Media dialogs

**Files [audited, not re-verified — grep every one before editing]:**

- Modify: `src/components/Media/ImagePickerDialog.tsx`, `src/components/Media/MediaUploadDialog.tsx`, `src/components/Media/MediaSourceDialog.tsx`, `src/components/Media/VideoUrlDialog.tsx`, `src/components/Media/MediaLibraryPicker.tsx`, `src/components/Media/AudioSourceDialog.tsx`
- Modify (verified): `src/components/Media/EmbedUrlDialog.tsx`

**Mapping:**

- `ImagePickerDialog.tsx`: `Close`→`XIcon`, `CloudUploadOutlined`→`UploadIcon`, `LinkOutlined`→`ExternalLinkIcon`.
- `MediaUploadDialog.tsx`: `CloudUploadOutlined`→`UploadIcon`, `CheckCircle`(any variant)→`CheckCircleIcon`, `ErrorOutlined`/`ErrorOutlineOutlined`/`ErrorRounded`→`AlertCircleIcon`.
- `MediaSourceDialog.tsx`: `VideocamOutlined`/`VideoFileOutlined`/`VideoLibraryOutlined`→`VideoIcon`, `LinkOutlined`→`ExternalLinkIcon`.
- `VideoUrlDialog.tsx`: `VideocamOutlined`→`VideoIcon`.
- `EmbedUrlDialog.tsx` (verified: `IntegrationInstructionsOutlinedIcon` used as `<ModernDialog ... icon={<IntegrationInstructionsOutlinedIcon />} />`): →`<ExternalLinkIcon />` (same "embed external content" metaphor as `content/ExternalEmbed.tsx`'s already-planned `external-link`, Task 19 — keep both consistent).
- `MediaLibraryPicker.tsx`: `AudiotrackOutlined`→`HeadphonesIcon`, `PermMediaOutlined`→`FolderIcon`.
- `AudioSourceDialog.tsx`: `AudiotrackOutlined`→`HeadphonesIcon`.

- [ ] **Step 1:** `grep -n "@mui/icons-material" <all 7 files>` — confirm every import above is still accurate; adjust the task if any has drifted (e.g. a file since split or an icon since removed) rather than forcing a stale mapping onto current code.
- [ ] **Step 2:** Replace imports + JSX, converting size/color props per file.
- [ ] **Step 3:** `grep -rln "getByTestId(\"" src/components/Media/*.test.tsx` — fix any icon-testid assertions.
- [ ] **Step 4:** Run: `npx vitest run src/components/Media/` — Expected: PASS.
- [ ] **Step 5:** `npx prettier --write` the modified files.
- [ ] **Step 6:** Commit: `refactor(media): swap MUI icons for custom set in media dialogs`.

### Task 16: Quiz ChartInteractive

**Files:**

- Modify: `src/components/quiz/ChartInteractive/index.tsx`, `src/components/quiz/ChartInteractive/PieBuilder.tsx`

**Mapping (verified — the exact JSX read this session):**

```tsx
// before (both files)
import { CheckCircle, Cancel } from "@mui/icons-material";
// ...
st === "correct" ? (
  <CheckCircle sx={{ fontSize: 18, color: "success.main" }} />
) : (
  <Cancel sx={{ fontSize: 18, color: "error.main" }} />
);
```

```tsx
// after
import { CancelCircleIcon, CheckCircleIcon } from "@/components/icons";
// ...
st === "correct" ? (
  <CheckCircleIcon size={18} sx={{ color: "success.main" }} />
) : (
  <CancelCircleIcon size={18} sx={{ color: "error.main" }} />
);
```

- [ ] **Step 1:** `grep -n "CheckCircle, Cancel" src/components/quiz/ChartInteractive/index.tsx src/components/quiz/ChartInteractive/PieBuilder.tsx` — confirm both.
- [ ] **Step 2:** Apply the replacement above to both files.
- [ ] **Step 3:** `grep -n "getByTestId\|CheckCircle\|Cancel" src/components/quiz/ChartInteractive/PieBuilder.test.tsx` — note the icon-design skill's own gotcha: this test file's `data-testid="lead-icon"` / `svg[role="img"]` scoping (mentioned in the skill) is a different stub, not this icon — confirm it isn't incidentally coupled before leaving it alone.
- [ ] **Step 4:** Run: `npx vitest run src/components/quiz/ChartInteractive/` — Expected: PASS.
- [ ] **Step 5:** `npx prettier --write` both files.
- [ ] **Step 6:** Commit: `refactor(quiz): swap MUI CheckCircle/Cancel for custom icons in ChartInteractive`.

### Task 17: HelpGuide

**Files:**

- Modify (verified): `src/components/HelpGuide/groupIcons.ts`, `src/components/HelpGuide/HelpGroupCard.tsx`, `src/components/HelpGuide/HelpNavList.tsx`
- Modify **[audited, not re-verified]**: `src/components/HelpGuide/HelpMobileNav.tsx`, `src/components/HelpGuide/HelpTierBadge.tsx`, `src/components/HelpGuide/HelpSearch.tsx`, `src/components/HelpGuide/HelpPager.tsx`, `src/components/HelpGuide/HelpScrollTop.tsx`, `src/components/HelpGuide/HelpTocDrawer.tsx`

**`groupIcons.ts`** (verified — full file read):

```ts
// before
import type SvgIcon from "@mui/material/SvgIcon";
import RocketLaunchOutlined from "@mui/icons-material/RocketLaunchOutlined";
import MenuBookOutlined from "@mui/icons-material/MenuBookOutlined";
import QuizOutlined from "@mui/icons-material/QuizOutlined";
import AssignmentTurnedInOutlined from "@mui/icons-material/AssignmentTurnedInOutlined";
import ForumOutlined from "@mui/icons-material/ForumOutlined";
import WorkspacePremiumOutlined from "@mui/icons-material/WorkspacePremiumOutlined";
import PaletteOutlined from "@mui/icons-material/PaletteOutlined";
import CreditCardOutlined from "@mui/icons-material/CreditCardOutlined";
import BackupOutlined from "@mui/icons-material/BackupOutlined";

export type IconComponent = typeof SvgIcon;

export const GROUP_ICONS: Record<string, IconComponent> = {
  getStarted: RocketLaunchOutlined,
  authoring: MenuBookOutlined,
  quiz: QuizOutlined,
  grading: AssignmentTurnedInOutlined,
  classroom: ForumOutlined,
  certificates: WorkspacePremiumOutlined,
  appearance: PaletteOutlined,
  billing: CreditCardOutlined,
  backup: BackupOutlined,
};
```

```ts
// after
import {
  BookOpenIcon,
  ChatIcon,
  ClipboardCheckIcon,
  CreditCardIcon,
  CrownIcon,
  ListCheckIcon,
  PaletteIcon,
  PublishIcon,
  RestoreIcon,
  type IconProps,
} from "@/components/icons";

export type IconComponent = React.ComponentType<IconProps>;

export const GROUP_ICONS: Record<string, IconComponent> = {
  getStarted: PublishIcon,
  authoring: BookOpenIcon,
  quiz: ListCheckIcon,
  grading: ClipboardCheckIcon,
  classroom: ChatIcon,
  certificates: CrownIcon,
  appearance: PaletteIcon,
  billing: CreditCardIcon,
  backup: RestoreIcon,
};
```

(Add `import type { ComponentType } from "react"` or use `React.ComponentType` per this file's
existing React import style — check whether it already imports `React` as a namespace or uses
the automatic JSX runtime, and match that convention rather than introducing a new import style.)

**Consumers** (verified): `HelpGroupCard.tsx:57` `{Icon ? <Icon sx={{ fontSize: 20 }} /> : null}` → `{Icon ? <Icon size={20} /> : null}`. `HelpNavList.tsx:96` `{Icon ? <Icon sx={{ fontSize: 18, opacity: 0.75 }} /> : null}` → `{Icon ? <Icon size={18} sx={{ opacity: 0.75 }} /> : null}`. Also fix `HelpNavList.tsx`'s separate `ExpandMoreOutlined`→`ChevronIcon` (rotated via `sx`) if present — confirm via grep first (not verified this session).

**Other files [audited, not re-verified]:** `HelpMobileNav.tsx`: `MenuBookOutlined`→`BookOpenIcon`. `HelpTierBadge.tsx`: `WorkspacePremiumOutlined`→`CrownIcon`. `HelpSearch.tsx`: `SearchOutlined`→`SearchIcon`. `HelpPager.tsx`: `ArrowBackOutlined`/`ArrowForwardOutlined`→`ArrowIcon` rotated via `sx`. `HelpScrollTop.tsx`: `ArrowUpwardOutlined`→`ArrowIcon` rotated via `sx`. `HelpTocDrawer.tsx`: `ListOutlined`→`MenuIcon`.

- [ ] **Step 1:** `grep -n "@mui/icons-material\|SvgIcon" src/components/HelpGuide/*.tsx` — confirm every import above; resolve the 6 audited-only files against current source before editing them.
- [ ] **Step 2:** Apply `groupIcons.ts`'s replacement exactly as shown; update `HelpGroupCard.tsx`/`HelpNavList.tsx` call sites exactly as shown; apply the remaining 6 files' mappings.
- [ ] **Step 3:** `grep -rln "getByTestId(\"" src/components/HelpGuide/*.test.tsx` — fix any icon-testid assertions, and specifically check any test that imports `GROUP_ICONS` directly and asserts a specific MUI component reference (a snapshot-by-reference test would need updating to assert the new custom component instead).
- [ ] **Step 4:** Run: `npx vitest run src/components/HelpGuide/` — Expected: PASS.
- [ ] **Step 5:** `npx prettier --write` the modified files.
- [ ] **Step 6:** Commit: `refactor(help): swap MUI icons for custom set in HelpGuide, retype GROUP_ICONS off SvgIcon`.

### Task 18: Landing & marketing

**Files (verified):**

- Modify: `src/components/Landing/MarketingSections.tsx`, `src/components/Landing/HocVuiLanding.tsx`

**Mapping for `MarketingSections.tsx`** (verified import block):
`ArrowForward`→`ArrowIcon`, `OndemandVideoOutlined`→`VideoIcon`, `TranslateOutlined`→`GlobeIcon`, `TrendingUpOutlined`→`TrendingUpIcon`, `WorkspacePremiumOutlined`→`CrownIcon`, `SchoolOutlined`→`GraduationCapIcon`.

**Mapping for `HocVuiLanding.tsx`** (verified import block):
`AutoStoriesOutlined`→`BookOpenIcon`, `EmojiEventsOutlined`→`TrophyIcon`, `LockOutlined`→`LockIcon`, `SportsEsportsOutlined`→`GamepadIcon`, `VerifiedUserOutlined`→`VerifiedBadgeIcon`.

- [ ] **Step 1:** `grep -n "@mui/icons-material" src/components/Landing/MarketingSections.tsx src/components/Landing/HocVuiLanding.tsx` — confirm both import blocks.
- [ ] **Step 2:** Replace imports + JSX, converting props per call site.
- [ ] **Step 3:** `grep -n "getByTestId\|SchoolOutlined\|WorkspacePremium" src/components/Landing/*.test.tsx` — fix any assertions (both files are white-label landing pages, D-154 — check the multi-brand test setup still resolves whichever brand each test renders).
- [ ] **Step 4:** Run: `npx vitest run src/components/Landing/` — Expected: PASS.
- [ ] **Step 5:** `npx prettier --write` both files.
- [ ] **Step 6:** Commit: `refactor(landing): swap MUI icons for custom set in marketing sections`.

### Task 19: Verify/pricing/plan/campaign/misc

**Files [audited, not re-verified — grep every one before editing]:**

- Modify: `src/app/verify/[code]/page.tsx`, `src/app/pricing/PricingTable.tsx`, `src/components/Auth/PlanBenefits.tsx`, `src/components/CampaignBadge/index.tsx`, `src/components/Buttons/UpgradeForm.tsx`, the payment result page (`src/app/payment/result/**` — locate exact filename via grep), `src/app/order/page.tsx`, `src/components/PlanIcon/index.tsx`, `src/app/courses/components/QualityMenu.tsx`, `src/components/ModernHelpTooltip/index.tsx`, `src/components/content/ExternalEmbed.tsx`

**Mapping:**

- `app/verify/[code]/page.tsx`: `BlockOutlined`→`BanIcon`, `VerifiedOutlined`→`VerifiedBadgeIcon`.
- `app/pricing/PricingTable.tsx`: `Check`→`CheckIcon`, `Remove`→`MinusIcon`.
- `Auth/PlanBenefits.tsx`: `Check`→`CheckIcon`.
- `CampaignBadge/index.tsx`: `LocalOfferOutlined`→`TagIcon`, `HourglassBottomOutlined`/`PendingOutlined`→`HourglassIcon`.
- `Buttons/UpgradeForm.tsx`: `ArrowForward`→`ArrowIcon`, `LocalOfferOutlined`→`TagIcon`.
- payment result page: `CheckCircle`(variant)→`CheckCircleIcon`, `ErrorOutlined`(variant)→`AlertCircleIcon`.
- `app/order/page.tsx`: `CheckCircleOutlined`→`CheckCircleIcon`, `ErrorOutlineOutlined`→`AlertCircleIcon`.
- `PlanIcon/index.tsx`: `SchoolOutlined`→`GraduationCapIcon`, `AutoAwesomeOutlined`→`SparkleIcon`, `DiamondOutlined`→`CrownIcon` (same "premium tier" glyph as `WorkspacePremiumOutlined` elsewhere — keep it one consistent icon for the whole app's premium-tier chrome).
- `app/courses/components/QualityMenu.tsx`: `SettingsOutlined`→`GearIcon`.
- `ModernHelpTooltip/index.tsx`: `InfoRounded`→`InfoIcon`; grep this file specifically for which error/warning icon it actually imports (audit flagged both `ErrorOutlineOutlined` and `WarningRounded` as possibilities without pinning down which) — map to `AlertCircleIcon` if it's the Error variant, `AlertIcon` if it's the Warning (triangle) variant; do not guess, read the file first.
- `content/ExternalEmbed.tsx`: `OpenInNew`→`ExternalLinkIcon` (keep consistent with Task 15's `EmbedUrlDialog.tsx` choice — same feature, same icon).

- [ ] **Step 1:** `grep -rln "@mui/icons-material" src/app/verify src/app/pricing src/components/Auth/PlanBenefits.tsx src/components/CampaignBadge src/components/Buttons/UpgradeForm.tsx src/app/payment src/app/order src/components/PlanIcon src/app/courses/components/QualityMenu.tsx src/components/ModernHelpTooltip src/components/content/ExternalEmbed.tsx` — this is the batch with the least prior verification; confirm every file above still exists at that path and still imports what's mapped, and locate the exact payment-result page filename (not pinned down this session).
- [ ] **Step 2:** Replace imports + JSX per the mapping, resolving the `ModernHelpTooltip` Error-vs-Warning question by reading that file first.
- [ ] **Step 3:** `grep -rln "getByTestId(\"" <all files' test siblings>` — fix any icon-testid assertions.
- [ ] **Step 4:** Run: `npx vitest run src/app/verify src/app/pricing src/components/Auth/PlanBenefits.test.tsx src/components/CampaignBadge src/components/Buttons/UpgradeForm.test.tsx src/app/payment src/app/order src/components/PlanIcon src/app/courses/components/QualityMenu.test.tsx src/components/ModernHelpTooltip src/components/content/ExternalEmbed.test.tsx` (drop any path that doesn't actually have a test file) — Expected: PASS.
- [ ] **Step 5:** `npx prettier --write` the modified files.
- [ ] **Step 6:** Commit: `refactor(misc): swap remaining MUI icons for custom set (verify/pricing/plan/campaign/help-tooltip/embed)`.

---

## Phase 4 — Close-out

### Task 20: Repo-wide verification + Decision Log

**Files:**

- Modify: `docs/changelogs.html` (append `D-337`)

- [ ] **Step 1: Assert zero remaining MUI icon imports**

Run: `grep -rn "@mui/icons-material" src/ | wc -l`
Expected: `0`. If not zero, that's a file this plan missed — go back, map it against the mapping
reference table (adding a new row if it's a genuinely new icon not covered above), and swap it
before continuing; do not close this task with a non-zero count.

- [ ] **Step 2: Full test suite + coverage**

Run: `npm run test:coverage` (or the project's equivalent full-suite command in `package.json`)
Expected: PASS, no new failures versus the pre-migration baseline (`known-preexisting-test-env-issues` memory: the pre-existing red count is 0, so anything red now is this branch's).

- [ ] **Step 3: Lint + build**

Run: `npm run lint && npm run build`
Expected: both green. If `build` fails on a stale route type, delete `.next` and rebuild per
`CLAUDE.md`'s documented gotcha before treating it as a real regression.

- [ ] **Step 4: Icon set sanity**

Run: `npx vitest run src/components/icons/`
Expected: PASS, `ICON_FILES.length` ≥ 116 (82 original + 34 new).

- [ ] **Step 5: Append the Decision Log entry**

Phase 0 close-out already claimed **D-337** (2026-08-06) for the foundation work
(`data-testid` pass-through + `IconName` union fix). Check
`grep -o "\"id\": \"D-3[0-9]*\"" docs/changelogs.html | sort | tail -1` for the actual latest ID
before writing this closing entry — do not assume the number below is still free.

```js
,{ "id":"D-<next>", "date":"2026-08-06", "decision":"**Evict `@mui/icons-material` app-wide, replace with the hand-drawn `src/components/icons/` set.** Every MUI icon either swapped to an existing custom glyph or got a new one drawn first (34 new line icons + Google/Facebook/Messenger brand marks under a new `src/components/icons/brands/` subfolder, invisible to `geometry.test.ts`'s non-recursive scan). `IconBase` now forwards `data-testid` so tests can still target a specific icon post-swap.",
   "notes":"Facebook/Messenger brand icons are created but wired nowhere (owner call: 'để đó trước, sau này dùng tới') — no new login provider, no share-platform menu. `RoleChoiceCard`'s student/teacher icons were about to collide on `graduation-cap` before rendering caught it — teacher now gets a dedicated `chalkboard` glyph. `HelpGuide/groupIcons.ts`'s `IconComponent` type moved off MUI's `SvgIcon` to `React.ComponentType<IconProps>`.",
   "tags":["Icons","Refactor","Design System"] }
```

- [ ] **Step 6: Session close-out memory**

Per this repo's session close-out rule, write a memory file summarizing: the new 34-icon +
3-brand-icon inventory, the `data-testid` pass-through addition, the RoleChoiceCard bug caught
during the swap, and that Facebook/Messenger are intentionally unwired — so a future session
doesn't rediscover or re-litigate any of this.

- [ ] **Step 7: Final commit**

```bash
git add docs/changelogs.html
git commit -m "docs: log D-337 MUI icon eviction"
```
