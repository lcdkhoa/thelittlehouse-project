# a11y fixes in shared components (#164–#166, #168, #169 + close labels) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox
> (`- [ ]`) syntax for tracking.

**Goal:** Clear the 6 axe findings filed from the D-502 Storybook run, in the shared components where
they live, so every consumer inherits the fix.

**Architecture:** Each fix is local to one `src/components/Modern*/index.tsx`, with a
behaviour test written first and seen red (CLAUDE.md, bug fix rule). The controller re-runs the
D-502 axe script (`design-review.local/a11y-storybook.mjs`) as the acceptance measurement; jsdom
cannot measure contrast.

**Tech Stack:** React 19, MUI 9, vitest + Testing Library (jsdom), axe-core 4.14 in Chromium.

**Spec:** the six issues #164–#169 (each holds the axe evidence) and the owner decision on #169
(option B, comment of 2026-12-19). Decision Log entry: D-504. **Start after PR #171 (D-503) merges: rebase on master first.** D-503 already fixed #167 (readable placeholder/helper colours) and rewrote the picker header and views, so line numbers below are approximate: locate by content.

## Global Constraints

- Every user-visible or announced string goes through i18n (`t(...)`), vi + en. Reuse existing
  keys: `common.close` ("Đóng"/"Close"), `common.processing`.
- No hex/px literals added (`test:style-literals` may only fall). Colours from `theme.palette`.
- Do not change layout, sizes or behaviour beyond the listed attributes and colours.
- Tests assert what a user or assistive technology observes (`getByRole(..., { name })`,
  `getComputedStyle`), not implementation details (D-213). A test written after the code must be
  shown red by reverting the fix.
- Load skills `component-reuse` and `rbac` (rendering user text) before the first edit.

## Review Focus

1. A test that queried a picker by its exact old name (`{ name: "Hạn nộp" }`) now fails because the
   name gains the value. Fix the query to a regex on the label; never revert the name.
2. `ModernDialog` / `ModernFormDrawer` with a non-string `title` (ReactNode): the id must sit on the
   element that renders it, so the name is still the title text.
3. Two dialogs open at once (dialog over drawer): ids come from `useId`, never a constant.
4. `ModernFilter` with `count = 0`: the name stays exactly the label (no "0").
5. Picker in `labelPlacement="above"`: the label is outside the trigger; the name must still be
   "label value", in that order.

---

### Task 1: `ModernFormDrawer` close button and dialog name (#164, #165 part 1)

**Files:** Modify `src/components/ModernFormDrawer/index.tsx`; Test
`src/components/ModernFormDrawer/index.test.tsx`.

- [ ] Red tests:
  - `getByRole("button", { name: "Đóng" })` (vi) exists and calls `onClose` on click.
  - `getByRole("dialog", { name: "<title>" })` exists.
- [ ] Fix: `IconButton` gets `aria-label={t("common.close")}`; the title `Typography` gets
      `id={titleId}` (`useId`), and the Drawer paper gets `aria-labelledby={titleId}` through
      `slotProps.paper`.
- [ ] Green, then commit `fix(a11y): name ModernFormDrawer and its close button (#164, #165)`.

### Task 2: `ModernDialog` dialog name and close label (#165 part 2)

**Files:** Modify `src/components/ModernDialog/index.tsx`; Test
`src/components/ModernDialog/index.test.tsx`.

- [ ] Red tests: `getByRole("dialog", { name: "<title>" })`; close button
      `getByRole("button", { name: "Đóng" })` (today it is the English literal `"close"`).
- [ ] Fix: title `Typography` (`component="h2"`) gets `id={titleId}` (`useId`); `Dialog` gets
      `aria-labelledby={titleId}`; close `aria-label={t("common.close")}`.
- [ ] `ModernUpgradeModal` inherits the fix; add one assertion to its test:
      `getByRole("dialog", { name: <upgradeTitle> })`.
- [ ] Commit `fix(a11y): name ModernDialog (#165)`.

### Task 3: progress spinners (#166)

**Files:** `src/components/ModernDropzone/index.tsx`, `src/components/ModernLoadingOverlay/index.tsx`
and their tests.

- [ ] Red tests: Dropzone with `busy` ⇒ `getByRole("progressbar", { name: "Đang xử lý…" })`;
      LoadingOverlay ⇒ progressbar named by its visible label (default `common.processing`, or the
      `label` prop when given).
- [ ] Fix: Dropzone `CircularProgress` gets `aria-label={t("common.processing")}`. LoadingOverlay:
      the label `Typography` gets `id` (`useId`), the `CircularProgress` gets `aria-labelledby`.
- [ ] Commit `fix(a11y): name progress spinners (#166)`.

### Task 4: `ModernFilter` trigger name keeps the count (#168)

**Files:** `src/components/ModernFilter/parts.tsx`; Test `src/components/ModernFilter/index.test.tsx`.

- [ ] Red tests: `count = 2` ⇒ the trigger's accessible name contains both "Bộ lọc" and "2", label
      first; `count = 0` ⇒ the name is exactly "Bộ lọc".
- [ ] Fix: replace `aria-label={label}` with `aria-label={count > 0 ? `${label} ${count}` : label}`
      (the visible text order is label then count; a number needs no translation).
- [ ] Commit `fix(a11y): ModernFilter trigger announces the active count (#168)`.

### Task 5: `ModernDateTimePicker` name = label + value (#169)

**Files:** `src/components/ModernDateTimePicker/index.tsx`; Test `index.test.tsx`; plus any test in
the list below that breaks.

- [ ] Red tests:
  - With `label="Hạn nộp"` and a value ⇒ the trigger's name is `"Hạn nộp <formatted value>"`.
  - Empty ⇒ `"Hạn nộp <placeholder>"`.
  - The same with `labelPlacement="above"`.
  - Without `label` ⇒ the name is the display text.
- [ ] Fix (#169, option B):
  - The display-text `Box` (line ~846) gets `id={valueId}`, built like `labelId` (`${id ?? autoId}-value`).
  - The trigger gets `aria-labelledby={labelId ? `${labelId} ${valueId}` : valueId}`.
  - In notched mode, move the label `Typography` before the display-text `Box` in the JSX. It is
    `position: absolute`, so nothing moves on screen.
  - Update the Đ-7 comment to say the name is now label + value, and why.
- [ ] Run every test that renders the picker and fix exact-name queries to regexes:
      `src/hooks/useFormErrors.test.tsx`, `src/app/admin/discounts/DiscountFormDialog.test.tsx`,
      `src/components/ModernFilter/{index,FilterDateGroup}.test.tsx`,
      `src/app/teach/classroom/[courseId]/schedule/ClassOverrideDialog.test.tsx`,
      `src/app/teach/classroom/[courseId]/components/ClassBar.test.tsx`,
      `src/app/teach/components/AssignmentConfigPanel.owner-gate.test.tsx`,
      `src/app/teach/components/classroom/AnnouncementsManager.test.tsx`,
      `src/app/teach/components/CourseEditor.branches4.test.tsx`,
      `src/app/teach/components/classroom/LiveSessionsPanel{,.branches}.test.tsx`.
- [ ] Commit `fix(a11y): picker name carries its value; (#169)`.

### Task 6: `ModernAlert` and `ModernSnackbar` close labels (owner added 2026-12-19)

**Files:** `src/components/ModernAlert/index.tsx` (~line 80) + `index.test.tsx`; `src/components/ModernSnackbar/index.tsx` (~line 87) + a NEW `src/components/ModernSnackbar/index.test.tsx` (it has none today).

- [ ] Red tests: with `onClose`, the close button is `getByRole("button", { name: "Đóng" })` (vi) and `"Close"` (en), and clicking it calls `onClose`. Today both read the English literal `"close"` in every locale.
- [ ] Fix: `aria-label={t("common.close")}` in both (`useTranslation` from `@/contexts/LocaleContext`).
- [ ] After this, `rg -n "aria-label=\"close\"" src` returns nothing.
- [ ] Commit `fix(a11y): translated close label in ModernAlert and ModernSnackbar (D-504)`.

### Task 7 (controller): measure, review, record

- [ ] Gates: `typecheck`, `lint`, `test:style-literals`, `test:mui-wrapped`, `test:input-labels`,
      full vitest (only known red: `src/brands/no-hardcoded-brand.test.ts`), `build-storybook`.
- [ ] Re-run `node design-review.local/a11y-storybook.mjs` ⇒ zero `button-name`,
      `aria-dialog-name`, `aria-progressbar-name`, `color-contrast`, `label-content-name-mismatch`.
      `region` stays (harness noise, D-502).
- [ ] Reviewer (opus/high, 4 lenses), max 3 rounds. D-504, memory, PR closing #164, #165, #166, #168, #169.

**Out of scope:** `region` landmarks; an a11y CI gate.
