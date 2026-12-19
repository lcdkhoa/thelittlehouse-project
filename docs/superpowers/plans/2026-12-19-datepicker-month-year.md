# ModernDateTimePicker: fixed 6-week grid + direct month/year selection — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox
> (`- [ ]`) syntax for tracking.

**Goal:** The picker popup stops changing height between months, and a user can reach any month and
year directly (e.g. 12/03/1992 in three clicks, or by typing the year).

**Architecture:** All changes stay inside `src/components/ModernDateTimePicker/index.tsx` (+ its
test, its story and the vi/en messages). A new internal state `calView: "day" | "month" | "year"`
switches what the calendar body shows; the existing `view: Date` (first visible month) stays the
single source of the visible month. No prop is added or removed, so the 9 call sites and
`ModernFilter` keep working unchanged.

**Tech Stack:** React 19, MUI 9, date-fns (already imported), vitest + Testing Library.

**Spec:** the approved mockup https://claude.ai/artifact/KyFwuJwT4TgYZbX68ZNMmF (owner approved
2026-12-19, incl. the four assumptions below). Decision Log: D-503. Also closes #167.

## Global Constraints

- Owner-approved decisions (2026-12-19):
  1. Header month label is numeric: vi `Tháng 12`, en the short month name (`Dec`).
  2. Typed/selectable years are clamped to 1900–2100. Years and months wholly outside
     `minDateTime`/`maxDateTime` are disabled.
  3. Placeholder, helper text (non-error), weekday header and outside-month days use
     `text.secondary`, not `text.disabled` (#167: `text.disabled` measured 2.24–2.65:1 on white
     in all 6 skins, `text.secondary` 5.10–7.58:1).
  4. Look follows the "Nhà Nhỏ" tokens through the theme (no new hex/px literals;
     `test:style-literals` may only fall).
- Every new visible or announced string through i18n, vi + en.
- Load skills `component-reuse` (the year field is a `ModernTextField`) before the first edit.
- Do not change: the trigger, its accessible name logic (Đ-7, separate a11y plan), presets, footer
  buttons, time wheel, range start/end logic, `onChange` payloads.
- Bug fix rule: the 6-row test is written first and seen red.

## Review Focus

1. February 2027 starts on a Monday and has 28 days: today it renders 4 rows. It must render 6.
2. Reopening the popover after leaving it in month/year view must show the day view of the
   current value's month.
3. Typing "199" (3 digits) must not jump; "1992" jumps; "0000" or "3000" must not jump.
4. `minDateTime = 2026-12-10`: in year view years < 2026 are disabled; in month view of 2026 months
   before December are disabled; a disabled cell does nothing on click.
5. `range` mode with `numberOfMonths={2}`: choosing a month sets the LEFT month; the right month
   follows (`view + 1`). Both month grids have 6 rows.

---

### Task 1: fixed 6-week grid + readable secondary text (#167)

**Files:** `src/components/ModernDateTimePicker/index.tsx` (`monthDays` ~line 503, colours at
~521, ~854, ~892), `index.test.tsx`.

- [ ] Red tests:
  - `it("renders 42 day cells for every month (Dec 2026, Nov 2026, Feb 2027)")`. Open the popover
    with each value. Count the day buttons inside the calendar grid: 42 each. Feb 2027 is red today
    (28).
  - `it("placeholder, helper text and weekday header use text.secondary")`. Use `getComputedStyle`
    colour, equal to the theme's `palette.text.secondary`.
- [ ] Fix: `monthDays(m)` = 42 consecutive days from `startOfWeek(startOfMonth(m), { weekStartsOn })`
      (`addDays(start, i)`, i = 0..41). Change the colours of the weekday header (~521), the
      outside-month day (`s.dim` branch), the placeholder (~854) and the non-error helper text
      (~892) to `text.secondary`. Keep `text.disabled` for disabled days and `opacity: 0.4`.
- [ ] Commit `fix(picker): fixed 6-week month grid; readable secondary text (#167, D-503)`.

### Task 2: month and year views

**Files:** `index.tsx`, `index.test.tsx`, `src/i18n/messages/{vi,en}.ts`.

**Interfaces:**

- Produces internal state `calView: "day" | "month" | "year"`, reset to `"day"` in `openPop`,
  `applyPreset`, the footer "Hôm nay" handler, and after a month is picked.
- i18n keys under `datetimePicker`:

  | key          | vi             | en                  |
  | ------------ | -------------- | ------------------- |
  | `monthLabel` | `Tháng {n}`    | `{name}`            |
  | `yearInput`  | `Gõ năm`       | `Type a year`       |
  | `prevYears`  | `20 năm trước` | `Previous 20 years` |
  | `nextYears`  | `20 năm sau`   | `Next 20 years`     |

  `{name}` = `fmtDate(month, "LLL", { locale: dfLocale })`.

- [ ] Red tests (`describe("month and year views")`):
  - Header shows two buttons: `Tháng 12` and `2026` (value 2026-12-19). Neither has an
    `aria-label`, so the name equals the visible text (no new `label-content-name-mismatch`).
    `aria-expanded` is true on the one whose view is open.
  - Click `2026` ⇒ 20 year buttons `2020`…`2039`. Click the next arrow (name `20 năm sau`) ⇒
    `2040`…`2059`.
  - Click `2026`, the previous arrow twice ⇒ `1980`…`1999`. Click `1992` ⇒ 12 month buttons
    `Tháng 1`…`Tháng 12`. Click `Tháng 3` ⇒ day view, header `Tháng 3` / `1992`, still 42 day cells.
  - Click `Tháng 12` (month button) ⇒ month grid for 2026 directly. Its arrows step one year.
  - Year field: name `Gõ năm`. Typing `199` keeps the year view. Typing `1992` ⇒ month view of 1992.
    Typing `3000` ⇒ stays in the year view, no jump.
  - `minDateTime = 2026-12-10`: year `2025` disabled; month view 2026: `Tháng 11` disabled,
    `Tháng 12` enabled; clicking a disabled cell changes nothing.
  - Close and reopen after opening the year view ⇒ day view.
  - `mode="range"`, 2 months: month/year views replace both month grids; picking `Tháng 3` of
    `1992` shows March and April 1992.
  - en locale: month button reads `Dec`.
- [ ] Implement:
  - Header for `date`/`datetime` (`monthTitle` + `nav`, ~line 789 and ~1098): left a row of two
    text buttons (`ModernButton` `buttonVariant="ghost"`, `size="small"`, with a down chevron `ChevronIcon`):
    month (`t("datetimePicker.monthLabel", { n, name })`) and year. In year view the left side
    is the year `ModernTextField` (size small, `id` from `useId`, `inputMode: "numeric"`,
    `maxLength: 4`, accessible name `yearInput`) followed by the range text `1980 – 1999`.
    The arrows keep their place. Their step and name follow the view: day = month
    (`prevMonth`/`nextMonth`), month = year (`prevYear`/`nextYear`), year = 20 years
    (`prevYears`/`nextYears`).
  - Range dual header (~line 962): the LEFT title becomes the same two buttons. The right title
    stays text. The existing year arrows stay.
  - Body: a container with a fixed height equal to the day grid (weekday row + 6 rows × `cellSx`).
    Month view: a 3 × 4 grid. Year view: a 4 × 5 grid of the 20 years `floor(year / 20) * 20 + i`,
    clamped to 1900–2100. Cells are real `<button>`s styled like the day cells:
    - selected value's month/year: `primary.main` fill;
    - the current view's month/year: a light primary tint;
    - the current year: an inset 1.5px primary ring;
    - disabled when the whole month/year lies outside `minDateTime`/`maxDateTime`.
  - Picking a year sets `view` to the same month in that year and opens the month view. Picking a
    month sets `view` to that month and opens the day view. In range mode both work on the left month.
- [ ] Commit `feat(picker): direct month and year selection (D-503)`.

### Task 3: story

- [ ] `ModernDateTimePicker.stories.tsx`: add `BirthDate` (mode `date`, label `Ngày sinh`, no
      presets, value `null`, JSDoc "Use when the date is far from today (birth dates): the year
      view reaches any year fast."). Commit with Task 2 or separately.

### Task 4 (controller): gates, visual check, review, record

- [ ] Gates: `typecheck`, `lint`, `test:style-literals`, `test:mui-wrapped`, `test:input-labels`,
      full vitest (only known red: `src/brands/no-hardcoded-brand.test.ts`), `build-storybook`.
- [ ] Mutation: revert `monthDays` ⇒ the 42-cell test goes red on Feb 2027.
- [ ] Real browser (`verify` skill or Storybook static + Playwright): measure the popover height
      across Oct/Nov/Dec 2026 and Feb 2027 (must be equal) and across day/month/year views; walk
      the 1992 flow; compare with the mockup side by side (owner rule: UI must match the approved
      mockup).
- [ ] axe re-run on the picker stories: no new rule.
- [ ] Reviewer (opus/high, 4 lenses), max 3 rounds. D-503, memory, PR closing #167. Then rebase the
      a11y branch, renumber it to D-504, and drop #167 from its Task 5.
