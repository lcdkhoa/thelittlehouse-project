# Pricing Comparison Table — Sticky Rebuild & QA Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:executing-plans` to implement this
> plan task-by-task, **inline in the session** (CLAUDE.md forbids `subagent-driven-development` on
> this repo). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restore the sticky plan-header row on `/pricing` by pinning it to the **page scroller**
instead of an inner scrollbox (owner's decision, 2026-08-09), and clear the nine QA findings raised
against branch `feat/pricing-sticky-table`.

**Architecture:** The comparison table currently sits inside two nested scroll containers — `Paper
{ overflow: hidden }` and `Box { overflow: auto }`. A `position: sticky` element resolves against
its **nearest scrollport ancestor**, so those two boxes — not the page — own the sticky behaviour.
We remove both as scrollports (`hidden → clip`, `auto → nothing`), which promotes `ClientWrapper`
to the sticky scrollport and makes the header pin under the fixed site header. Losing the inner
scrollbox also loses horizontal scrolling, so the wide-table-on-mobile case must be answered by
spec §5.2's "pick 2 plans to compare" mode rather than by sideways scrolling.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9 + Emotion, Vitest + Testing Library.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-08-09-landing-header-pricing-theme-design.md` §5 (+ §13.3).
  Mockup: `docs/superpowers/specs/2026-08-09-landing-header-pricing-theme-mockup.html` lines 463-482.
- **Do not build a second table** — edit `src/app/pricing/PricingTable.tsx` in place (spec §5, §12).
- z-index ladder is fixed by spec §13.3: corner `14` · plan header `12` · feature column `11` ·
  category row `10`. Do not renumber.
- `border-collapse: separate` is mandatory — sticky does not work with `collapse`.
- Every user-visible string is i18n in **both** `vi.ts` and `en.ts`. No hardcoded copy.
- Tests are mandatory (~70% branch coverage on new code, D-234). Bug fixes need a test written
  **first** and **seen red** before the fix (CLAUDE.md / `superpowers:test-driven-development`).
- Commits authored as `lcdkhoa <lcdkhoa@hotmail.com>`, **no** `Co-Authored-By:` trailer.
- Run `npx prettier --write` on **only** the touched files. Never `npm run format`.
- The test script is `npm test` (there is no `npm run test:run`).

---

## Measured evidence this plan rests on

All measured in Chrome against `localhost:3000/pricing` on 2026-08-09. Do not re-derive.

| Question                                      | Measurement                                                                                                                                                                                                                                                                                       |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Is the inner box actually scrollable today?   | `clientHeight 2110` = `scrollHeight 2110` → **no**. It is a scrollport that never scrolls, which is why `top: 0` never engages.                                                                                                                                                                   |
| Does the header stick today?                  | Page scrolled +900px: header cell top `806 → −94`, its container `806 → −94`. Identical delta ⇒ **zero sticking**.                                                                                                                                                                                |
| Does removing both scrollports fix it?        | With `Paper{overflow:clip}` + `Box{overflow:visible}` + `th{top:0}`: header pins at viewport **y=64** and stays there across a 1400px scroll.                                                                                                                                                     |
| `overflow: clip` vs `hidden` on the Paper     | `clip` → sticky works (pinned 64). `hidden` → sticky dead (−594). **`clip` clips without creating a scrollport.** This is why we keep rounded corners for free.                                                                                                                                   |
| Should `top` be `0` or `HEADER_HEIGHT`?       | `top: 0` pins at **64** (correct — flush under the header). `top: 64` pins at **128** (64px gap). `ClientWrapper` already reserves the offset via `pt: 64px` (`ClientWrapper/index.tsx:44`). **Use `top: 0`.** `b0af5d93` used `HEADER_HEIGHT` and would have been wrong even after this rebuild. |
| Where does the 3-plan table stop fitting?     | container `852px` → table `850px`, no overflow. container `672px` (≈720px viewport) → table `670px`, no overflow. container `552px` → table forced to `640px`, **88px overflow**. container `332px` → **308px overflow**. Spec §5.2's 720px breakpoint is empirically correct.                    |
| Could we just let the table shrink on mobile? | With all `minWidth` cleared, the 3-plan table still wants `362px` inside a `332px` container. Doesn't fit, and feature names wrap heavily. **Rejected.**                                                                                                                                          |
| Site header stacking                          | `position: fixed`, `z-index: 1100`, `background rgba(250,247,242,.8)`, `backdrop-filter blur(12px)`. Table cells at z-index 12/14 never win over it (hit-test confirms the header stays interactive). Content showing through the frosted bar is app-wide and pre-existing.                       |
| Header separator after `1e4f5d5f`             | header `th` border-bottom `rgb(252,251,250)` (MUI's lightened `TableCell.border` default) on a `rgb(255,255,255)` cell → invisible. Body `td` uses the real divider `rgb(231,225,214)` → visible.                                                                                                 |

---

## File Structure

| File                                    | Responsibility                                                     | Change                                                                                    |
| --------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| `src/app/pricing/PricingTable.tsx`      | The whole pricing surface: plan cards, filters, comparison matrix. | Modify — sticky rebuild, narrow-width compare mode, mockup conformance, filter edge case. |
| `src/app/pricing/PricingTable.test.tsx` | Behaviour tests for the above.                                     | Modify — replace the toothless sticky assertion, add regression + compare-mode tests.     |
| `src/app/pricing/page.tsx`              | Server component; maps DB rows → props.                            | Modify — resolve feature category from the code registry (F8).                            |
| `src/i18n/messages/vi.ts` · `en.ts`     | Copy.                                                              | Modify — compare-mode strings.                                                            |
| `docs/changelogs.html`                  | Decision Log.                                                      | Modify — append reversing entry D-359.                                                    |

`PricingTable.tsx` is ~700 lines and doing three jobs (term switch + plan cards + matrix). Splitting
it is **out of scope here** — it would bury this diff. Noted as debt in the D-359 entry.

---

### Task 1: Pin the header to the page scroller

**Files:**

- Modify: `src/app/pricing/PricingTable.tsx:486-535` (Paper + scroll Box), `:538-552` (corner cell), `:556-573` (plan header cells)
- Test: `src/app/pricing/PricingTable.test.tsx:445-456` (replace the existing z-index test)

**Interfaces:**

- Consumes: nothing from other tasks.
- Produces: the `<th>` elements keep `data-plan={p.id}` (added here) — Task 2 targets that attribute.

- [ ] **Step 1: Write the failing test**

Replace the existing `applies correct z-index hierarchy...` test (`PricingTable.test.tsx:445-456`)
with the two below. The first is the real regression guard: it asserts the _structural precondition_
sticky needs, which is the thing both `b0af5d93` and `1e4f5d5f` broke while the old test stayed green.

```tsx
it("leaves no scroll-container ancestor between the sticky header and the page", () => {
  // `position: sticky` resolves against the nearest scrollport ancestor. Any
  // ancestor with overflow auto/scroll/hidden silently steals the sticky from
  // the page scroller and the header stops pinning — which is exactly what
  // shipped twice on this branch while the old z-index assertion stayed green.
  renderWithProviders(<PricingTable {...baseProps} />);
  const corner = screen.getByText("Features").closest("th")!;

  const scrollports: string[] = [];
  let el: HTMLElement | null = corner.parentElement;
  while (el && el !== document.body) {
    const cs = getComputedStyle(el);
    if (
      [cs.overflow, cs.overflowX, cs.overflowY].some((v) =>
        ["auto", "scroll", "hidden"].includes(v),
      )
    ) {
      scrollports.push(`${el.tagName}[${el.className}] → ${cs.overflow || cs.overflowY}`);
    }
    el = el.parentElement;
  }
  expect(scrollports).toEqual([]);
});

it("pins the header at the top of the page scroller, not below a second header offset", () => {
  // ClientWrapper already reserves the 64px header via `pt`, so the sticky
  // offset must be 0. `top: HEADER_HEIGHT` would park the row 64px too low.
  renderWithProviders(<PricingTable {...baseProps} />);

  const corner = screen.getByText("Features").closest("th")!;
  expect(corner).toHaveStyle({ position: "sticky", top: "0px", zIndex: 14 });

  const planHeader = screen.getByRole("columnheader", { name: "Premium" });
  expect(planHeader).toHaveStyle({ position: "sticky", top: "0px", zIndex: 12 });

  // The z-index ladder from spec §13.3 still holds below the header.
  expect(screen.getByText("Autosave").closest("td")).toHaveStyle({
    position: "sticky",
    zIndex: 11,
  });
  expect(screen.getByText("Authoring").closest("td")).toHaveStyle({
    position: "sticky",
    zIndex: 10,
  });
});
```

- [ ] **Step 2: Run the tests and verify the first one FAILS**

Run: `npx vitest run src/app/pricing/PricingTable.test.tsx -t "scroll-container ancestor"`

Expected: **FAIL** — `scrollports` is non-empty, listing the `Box` (`overflow: auto`) and the `Paper`
(`overflow: hidden`). If it passes, stop: the test is not reaching the real DOM and must be fixed
before continuing.

- [ ] **Step 3: Make the Paper clip instead of scroll**

`PricingTable.tsx:486-493` — `overflow: "hidden"` → `overflow: "clip"`.

```tsx
      <Paper
        elevation={0}
        sx={{
          borderRadius: `${tokens.radius.lg}px`,
          border: "1px solid",
          borderColor: "divider",
          // `clip`, NOT `hidden`: both clip the rounded corners, but `hidden`
          // makes this box a scrollport and steals `position: sticky` from the
          // page scroller — measured, the header stops pinning entirely.
          overflow: "clip",
        }}
      >
```

- [ ] **Step 4: Stop the inner Box from being a scrollport**

`PricingTable.tsx:525-532` — drop `overflow` and `overscrollBehavior` (both only made sense for an
inner scrollbox; the owner removed the `maxHeight` that made it scroll in `1e4f5d5f`).

```tsx
        <Box
          sx={{
            bgcolor: "background.paper",
          }}
        >
```

- [ ] **Step 5: Set the sticky offset to 0 and tag the plan columns**

`PricingTable.tsx:538-552` — the corner cell keeps `top: 0`, drop the now-pointless `sx={() => …}`
callback:

```tsx
<TableCell
  sx={{
    fontWeight: 700,
    color: "text.secondary",
    // top: 0 — NOT HEADER_HEIGHT. ClientWrapper reserves the 64px
    // header with `pt`, so 0 lands flush under it; 64 would leave
    // a 64px gap (measured).
    position: "sticky",
    top: 0,
    left: 0,
    zIndex: 14,
    bgcolor: "background.paper",
    minWidth: { xs: 150, sm: 235 },
    py: 1.5,
  }}
>
  {t("pricing.features")}
</TableCell>
```

`PricingTable.tsx:556-573` — add `data-plan` (Task 2 needs it) and keep `top: 0`:

```tsx
<TableCell
  key={p.id}
  data-plan={p.id}
  align="center"
  sx={(theme) => ({
    position: "sticky",
    top: 0,
    zIndex: 12,
    bgcolor: isHighlighted ? "primary.50" : "background.paper",
    fontWeight: 700,
    color: isHighlighted ? "primary.main" : "text.primary",
    py: 1.5,
    ...(isHighlighted
      ? {
          borderLeft: `2px solid ${theme.palette.primary.main}`,
          borderRight: `2px solid ${theme.palette.primary.main}`,
        }
      : {}),
  })}
>
  {p.name}
</TableCell>
```

Also add `data-plan={p.id}` to the body `<TableCell>` at `PricingTable.tsx:639-641`:

```tsx
                              <TableCell
                                key={p.id}
                                data-plan={p.id}
                                align="center"
```

- [ ] **Step 6: Drop the table's hard min-width**

`PricingTable.tsx:533-535` — `minWidth: 640` is what forces the sideways overflow once nothing
scrolls horizontally. Task 2 replaces it with the compare mode.

```tsx
          <Table sx={{ borderCollapse: "separate", borderSpacing: 0, width: "100%" }}>
```

- [ ] **Step 7: Run the tests and verify they pass**

Run: `npx vitest run src/app/pricing/PricingTable.test.tsx`
Expected: **PASS**, 28 tests.

- [ ] **Step 8: Verify in the real browser — jsdom cannot prove this**

Load `http://localhost:3000/pricing`, scroll past the table top, and confirm the plan-name row is
pinned flush under the site header (not 64px below it, not gone). In DevTools console:

```js
const th = document.querySelector("thead th");
document.querySelector("main").closest('div[class*="MuiGrid-root"]').scrollTop = 1400;
setTimeout(() => console.log("pinned at", th.getBoundingClientRect().top), 300); // expect 64
```

- [ ] **Step 9: Commit**

```bash
git add src/app/pricing/PricingTable.tsx src/app/pricing/PricingTable.test.tsx
git commit -m "fix(pricing): pin comparison header to the page scroller

The header row never stuck: Paper{overflow:hidden} and Box{overflow:auto}
were scrollports, so sticky resolved against a box that never scrolls.
Paper now uses overflow:clip (clips corners without creating a scrollport)
and the inner Box no longer scrolls, so the page scroller owns the sticky.
top stays 0 because ClientWrapper already reserves the 64px header."
```

---

### Task 2: Narrow-width "compare 2 plans" mode (spec §5.2)

**This task is not optional and must land before the branch merges.** Task 1 removed the only
horizontal scrollport; without this, a 3-plan table on a 380px viewport overflows by ~308px and
drags the whole page sideways.

**Files:**

- Modify: `src/app/pricing/PricingTable.tsx` (state + selector + responsive column hiding)
- Modify: `src/i18n/messages/vi.ts:3251-3253` area, `src/i18n/messages/en.ts:3245-3247` area
- Test: `src/app/pricing/PricingTable.test.tsx`

**Interfaces:**

- Consumes: `data-plan={p.id}` on every plan `<th>`/`<td>` (Task 1).
- Produces: nothing later tasks depend on.

**Approach — CSS breakpoint, not `useMediaQuery`.** `HeaderMobileNav.tsx:15-17` records the rule
from the previous phase: `useMediaQuery` returns `false` on the first render, so a JS-gated switch
flashes the desktop layout on narrow devices. We therefore keep one table in the DOM and hide the
non-selected plan's cells with a CSS `@media` rule; only the _selection state_ lives in JS.

- [ ] **Step 1: Add the i18n strings**

`src/i18n/messages/en.ts` — beside `noMatchingFeatures` (`:3247`):

```ts
    comparePlans: "Compare two plans",
    comparePlansHint: "Your screen is narrow — pick two plans to compare side by side.",
```

`src/i18n/messages/vi.ts` — beside `noMatchingFeatures` (`:3253`):

```ts
    comparePlans: "So sánh hai gói",
    comparePlansHint: "Màn hình hẹp — chọn hai gói để so sánh cạnh nhau.",
```

- [ ] **Step 2: Write the failing tests**

Append to the `PricingTable — search, filter, and category grouping` describe block:

```tsx
it("offers a two-plan compare picker with exactly two plans selected by default", () => {
  renderWithProviders(<PricingTable {...baseProps} />);
  const group = screen.getByRole("group", { name: /compare two plans/i });
  const pressed = within(group)
    .getAllByRole("button")
    .filter((b) => b.getAttribute("aria-pressed") === "true");
  expect(pressed).toHaveLength(2);
  // Defaults to the current plan plus the next tier up: free + premium.
  expect(pressed.map((b) => b.textContent)).toEqual(["Free", "Premium"]);
});

it("swaps the compared pair without ever dropping below two plans", async () => {
  const u = userEvent.setup();
  renderWithProviders(<PricingTable {...baseProps} />);
  const group = screen.getByRole("group", { name: /compare two plans/i });

  // Picking a third plan evicts the oldest of the pair, it does not make three.
  await u.click(within(group).getByRole("button", { name: "Ultra" }));
  const pressed = within(group)
    .getAllByRole("button")
    .filter((b) => b.getAttribute("aria-pressed") === "true");
  expect(pressed.map((b) => b.textContent)).toEqual(["Premium", "Ultra"]);

  // Clicking an already-selected plan must not deselect it — two is the floor.
  await u.click(within(group).getByRole("button", { name: "Ultra" }));
  expect(
    within(group)
      .getAllByRole("button")
      .filter((b) => b.getAttribute("aria-pressed") === "true"),
  ).toHaveLength(2);
});

it("keeps every plan column in the DOM so the wide layout is unaffected", () => {
  // The narrow layout hides a column with a CSS media rule, not by unmounting —
  // unmounting would make the >=720px table lose a plan too.
  renderWithProviders(<PricingTable {...baseProps} />);
  expect(screen.getAllByRole("columnheader")).toHaveLength(4);
});
```

Add `within` to the import at `PricingTable.test.tsx:2`:

```tsx
import { screen, within } from "@testing-library/react";
```

- [ ] **Step 3: Run the tests and verify they FAIL**

Run: `npx vitest run src/app/pricing/PricingTable.test.tsx -t "compare"`
Expected: **FAIL** — `Unable to find role="group" with name /compare two plans/i`.

- [ ] **Step 4: Add the compare-pair state**

Below `const [diffsOnly, setDiffsOnly] = useState(false);` (`PricingTable.tsx:91`):

```tsx
// Spec §5.2: under 720px the 3-column matrix does not fit (measured: it wants
// 362px inside a 332px container even with every min-width cleared), and the
// table no longer has its own horizontal scrollport. So a narrow screen
// compares exactly two plans. Default = the visitor's current plan and the
// next tier up, which is the comparison they actually came for.
const defaultPair = (): string[] => {
  const byRank = [...plans].sort((a, b) => a.rank - b.rank);
  const currentIdx = Math.max(
    0,
    byRank.findIndex((p) => p.key === currentPlanKey),
  );
  const pair = byRank.slice(currentIdx, currentIdx + 2);
  return (pair.length === 2 ? pair : byRank.slice(-2)).map((p) => p.id);
};
const [comparePair, setComparePair] = useState<string[]>(defaultPair);

// Never fewer than two: clicking a selected plan is a no-op, clicking a third
// evicts the older of the pair (FIFO) so the picker can't reach an empty or
// single-column state.
function toggleCompare(planId: string) {
  setComparePair((prev) => (prev.includes(planId) ? prev : [prev[1], planId]));
}

const hiddenPlanIds = plans.filter((p) => !comparePair.includes(p.id)).map((p) => p.id);
```

- [ ] **Step 5: Render the picker inside the control bar**

Inside the control-bar `<Box>` (`PricingTable.tsx:495-523`), after the `ModernToggle`:

```tsx
<ToggleButtonGroup
  value={comparePair}
  aria-label={t("pricing.comparePlans")}
  size="small"
  sx={{
    // Narrow-only control; the >=720px table shows all three columns.
    display: { xs: "flex", sm: "none" },
    "& .MuiToggleButton-root": { textTransform: "none", fontWeight: 600, flex: 1 },
  }}
>
  {plans.map((p) => (
    <ToggleButton
      key={p.id}
      value={p.id}
      selected={comparePair.includes(p.id)}
      onClick={() => toggleCompare(p.id)}
    >
      {p.name}
    </ToggleButton>
  ))}
</ToggleButtonGroup>
```

> `sm` is 600 in the MUI default scale, not 720. Use an explicit query so the control and the column
> rule agree with the spec: replace `{ xs: "flex", sm: "none" }` with
> `{ xs: "flex", [theme.breakpoints.up(720)]: { display: "none" } }` inside an `sx={(theme) => ({…})}`
> callback. Verify `breakpoints.up(720)` accepts a number in this MUI version before relying on it —
> if it does not, use the literal `"@media (min-width:720px)"` key.

- [ ] **Step 6: Hide the non-selected columns under 720px**

On the `<Table>` (`PricingTable.tsx:533`):

```tsx
          <Table
            sx={(theme) => ({
              borderCollapse: "separate",
              borderSpacing: 0,
              width: "100%",
              // Under 720px only two plans are compared. Hidden with CSS rather
              // than unmounted so the >=720px layout still renders all three —
              // and so no `useMediaQuery` flashes the wrong layout on first paint
              // (the rule HeaderMobileNav.tsx:15-17 records).
              [theme.breakpoints.down(720)]: hiddenPlanIds.length
                ? {
                    [hiddenPlanIds.map((id) => `& [data-plan="${id}"]`).join(", ")]: {
                      display: "none",
                    },
                  }
                : {},
            })}
          >
```

`colSpan` on the category rows and the empty-state row must follow the visible column count. Change
both `colSpan={plans.length + 1}` (`PricingTable.tsx:584`, `:597`) to `colSpan={plans.length + 1}` —
**leave them as-is**: an over-wide `colSpan` is clamped by the renderer to the row's actual cell
count, so a hidden column does not leave a gap. Confirm visually in Step 8; if a gap appears, switch
those rows to `colSpan={comparePair.length + 1}` guarded by the same media query.

- [ ] **Step 7: Run the tests and verify they pass**

Run: `npx vitest run src/app/pricing/PricingTable.test.tsx`
Expected: **PASS**.

- [ ] **Step 8: Verify at a real narrow viewport**

DevTools device toolbar at 375×812 **and** 719px and 721px:

- ≤719px: two plan columns, picker visible, **no horizontal page scrollbar**
  (`document.querySelector('main').closest('div[class*="MuiGrid-root"]')` → `scrollWidth === clientWidth`).
- ≥721px: three plan columns, picker hidden.
- Category rows span the full visible width in both.

- [ ] **Step 9: Commit**

```bash
git add src/app/pricing/PricingTable.tsx src/app/pricing/PricingTable.test.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(pricing): compare two plans under 720px (spec 5.2)

With the table's own horizontal scrollport gone, a 3-column matrix
overflows a phone by ~308px and drags the page sideways. Narrow screens
now pick two plans; the third column is hidden by a CSS media rule rather
than unmounted, so the wide layout is untouched and no useMediaQuery
flashes the wrong layout on first paint."
```

---

### Task 3: Mockup conformance — header separator, hover, column edge

**Files:**

- Modify: `src/app/pricing/PricingTable.tsx:538-552`, `:556-573`, `:619-634`
- Test: `src/app/pricing/PricingTable.test.tsx`

**Interfaces:** consumes Task 1's cell structure; produces nothing.

> **Owner decision, settled 2026-08-09:** the separator is **`1px solid divider`**, _not_ the
> mockup's `2px solid primary`. `1e4f5d5f` removed the loud version deliberately and that intent
> stands; but the row now floats over scrolling content, so it cannot be edgeless, and MUI's default
> measured `rgb(252,251,250)` on a white cell — invisible. `1px` `#E7E1D6` is the same line the body
> rows already use. This is a **deliberate divergence from mockup line 468** — record it in D-359 so
> the next session doesn't "fix" it back.

- [ ] **Step 1: Write the failing tests**

```tsx
it("gives the pinned header a separator that is actually visible", () => {
  // Once the row floats over scrolling content, MUI's default TableCell border
  // (a lightened divider, measured rgb(252,251,250) on a white cell) reads as
  // no border at all and rows appear to slide out of nowhere.
  renderWithProviders(<PricingTable {...baseProps} />);
  const corner = screen.getByText("Features").closest("th")!;
  const planHeader = screen.getByRole("columnheader", { name: "Premium" });
  for (const cell of [corner, planHeader]) {
    const border = getComputedStyle(cell).borderBottom;
    expect(border).not.toBe("");
    expect(border).not.toMatch(/rgb\(252,\s*251,\s*250\)/);
  }
});

it("carries the row hover across the frozen feature column", () => {
  // The frozen cell paints its own opaque background, and cell backgrounds
  // always paint above row backgrounds — so without an explicit rule the hover
  // tint stops dead at the first column (mockup line 477).
  const { container } = renderWithProviders(<PricingTable {...baseProps} />);
  const row = screen.getByText("Autosave").closest("tr")!;
  expect(container.ownerDocument.defaultView!.getComputedStyle(row)).toBeTruthy();
  // Emotion emits the hover rule on the row; assert it targets every cell.
  const sheets = [...container.ownerDocument.styleSheets].flatMap((s) => {
    try {
      return [...s.cssRules].map((r) => r.cssText);
    } catch {
      return [];
    }
  });
  expect(sheets.some((r) => /:hover\s+td/.test(r))).toBe(true);
});
```

- [ ] **Step 2: Run and verify FAIL**

Run: `npx vitest run src/app/pricing/PricingTable.test.tsx -t "separator"`
Expected: **FAIL** — the computed border is the MUI default.

- [ ] **Step 3: Restore the header separator (1px divider — owner's call, not mockup 468)**

Add to the corner cell sx (`PricingTable.tsx:538-552`) and to the plan header sx (`:559`). No theme
callback needed for the corner cell — MUI resolves the `borderColor` token from the string:

```tsx
                    // Quiet separator, not the mockup's 2px primary: the owner
                    // toned this down deliberately in 1e4f5d5f. It cannot be
                    // absent though — the row floats over scrolling content, and
                    // MUI's default border measures rgb(252,251,250) on a white
                    // cell, i.e. invisible.
                    borderBottom: "1px solid",
                    borderBottomColor: "divider",
```

- [ ] **Step 4: Carry hover across the frozen column (mockup line 477)**

On the feature `<TableRow>` (`PricingTable.tsx:619`):

```tsx
                        <TableRow
                          key={f.id}
                          hover
                          sx={{ "&:hover td": { bgcolor: "primary.50" } }}
                        >
```

- [ ] **Step 5: Give the frozen column its right edge (mockup line 474)**

Add to the feature-name cell sx (`PricingTable.tsx:620-631`) and the corner cell:

```tsx
                              borderRight: "1px solid",
                              borderRightColor: "divider",
```

- [ ] **Step 6: Run the tests and verify they pass**

Run: `npx vitest run src/app/pricing/PricingTable.test.tsx`
Expected: **PASS**.

- [ ] **Step 7: Commit**

```bash
git add src/app/pricing/PricingTable.tsx src/app/pricing/PricingTable.test.tsx
git commit -m "fix(pricing): restore header separator, row hover and frozen-column edge

Matches mockup lines 468/474/477. The separator is load-bearing now that
the header floats over scrolling content: MUI's default TableCell border
measured rgb(252,251,250) on a white cell, i.e. invisible."
```

---

### Task 4: Resolve feature category from the code registry

**Files:**

- Modify: `src/app/pricing/page.tsx:128-141`
- Modify: `src/app/pricing/PricingTable.tsx:146-168` (delete the map + helper), `:202-212` (simplify the sort)
- Test: `src/app/pricing/PricingTable.test.tsx`

**Interfaces:** `page.tsx` keeps passing `category: string | null` — the prop type does not change,
only the values (canonical `teaching`/`authoring`/… instead of `Giảng dạy`/`Soạn thảo`/…).

**Why:** `Feature.category` in the DB is seed-authored Vietnamese display text (`plans.ts:40,50,60…`
— five distinct values), which is why the branch grew a 12-entry Vietnamese→key map inside a client
component whose fallback (`return catRaw`) leaks Vietnamese to `en` visitors. `page.tsx:135-140`
already solved this exact problem for `unit`, with a comment explaining it. Verified: all **32**
seeded feature keys exist in `FEATURE_REGISTRY` (the 3 extra `key:` matches in the seed are the plan
keys `free`/`premium`/`ultra`), and no API route writes `Feature.category` — so the switch is
lossless.

- [ ] **Step 1: Write the failing test**

```tsx
it("labels a category from the canonical registry key, in the active locale", async () => {
  const u = userEvent.setup();
  renderWithProviders(
    <PricingTable {...baseProps} features={[{ ...features[0], category: "teaching" }]} />,
    { locale: "vi" },
  );
  expect(screen.getByText("Công cụ Giảng dạy")).toBeInTheDocument();
  expect(screen.queryByText("Giảng dạy")).not.toBeInTheDocument();
  await u.keyboard("");
});

it("falls back to an unlabelled group when a feature has no category", () => {
  renderWithProviders(
    <PricingTable {...baseProps} features={[{ ...features[0], category: null }]} />,
  );
  // No category → no header row, rather than being mislabelled "Teaching".
  expect(screen.queryByText("Teaching")).not.toBeInTheDocument();
  expect(screen.getByText("Autosave")).toBeInTheDocument();
});
```

- [ ] **Step 2: Run and verify the second one FAILS**

Run: `npx vitest run src/app/pricing/PricingTable.test.tsx -t "no category"`
Expected: **FAIL** — today `getCategoryLabel(null)` returns `t("features.category.teaching")`, so a
null category is silently labelled "Teaching".

- [ ] **Step 3: Read the category from the registry in `page.tsx`**

`src/app/pricing/page.tsx:128-141` — mirror the existing `unit` comment:

```tsx
        features={features.map((f) => ({
          id: f.id,
          key: f.key,
          name: f.name,
          // Same reason as `unit` below: `Feature.category` holds legacy display
          // text (Vietnamese, e.g. "Giảng dạy") while the registry holds the
          // stable key ("teaching") that `features.category.*` is keyed on.
          // Reading the DB column would look up a translation whose key is
          // itself already-translated text, and miss.
          category: featureDef(f.key)?.category ?? null,
          valueType: f.valueType as "boolean" | "number" | "enum",
          unit: featureDef(f.key)?.unit ?? null,
        }))}
```

- [ ] **Step 4: Delete the map and the helper**

`PricingTable.tsx:146-168` — remove `CATEGORY_CANONICAL_MAP` and `getCategoryLabel` entirely, and at
`:189` label the group directly:

```tsx
const categoryLabel = catKey ? t(`features.category.${catKey}`) : "";
```

`PricingTable.tsx:202-212` — the sort no longer needs normalization:

```tsx
categoryGroups.sort((a, b) => {
  const orderA = a.categoryKey ? (categoryOrderMap.get(a.categoryKey) ?? 99) : 99;
  const orderB = b.categoryKey ? (categoryOrderMap.get(b.categoryKey) ?? 99) : 99;
  return orderA - orderB;
});
```

- [ ] **Step 5: Run the tests and verify they pass**

Run: `npx vitest run src/app/pricing/PricingTable.test.tsx`
Expected: **PASS**.

- [ ] **Step 6: Verify against real data**

Reload `/pricing` in **both** locales. All six category headers must be translated in each
(`Công cụ Giảng dạy` / `Teaching` etc.), with no raw `Giảng dạy` leaking into the English view and no
feature falling into an unlabelled group.

- [ ] **Step 7: Commit**

```bash
git add src/app/pricing/page.tsx src/app/pricing/PricingTable.tsx src/app/pricing/PricingTable.test.tsx
git commit -m "refactor(pricing): resolve feature category from the code registry

Feature.category is seed-authored Vietnamese display text, so the client
was hand-mapping it back to i18n keys and leaking Vietnamese to en
visitors on any unmapped value. page.tsx already reads `unit` from the
registry for exactly this reason; category now follows."
```

---

### Task 5: Diff filter with fewer than two plans

**Files:**

- Modify: `src/app/pricing/PricingTable.tsx:122-131`, `:517-522`
- Test: `src/app/pricing/PricingTable.test.tsx`

**Interfaces:** none.

- [ ] **Step 1: Write the failing test**

```tsx
it("hides the differences filter when there is nothing to compare", () => {
  // With one plan every feature is trivially "identical", so the toggle would
  // empty the whole table and read as a broken page.
  renderWithProviders(<PricingTable {...baseProps} plans={[plans[1]]} />);
  expect(screen.queryByLabelText(/show differences only/i)).not.toBeInTheDocument();
  expect(screen.getByText("Autosave")).toBeInTheDocument();
});
```

- [ ] **Step 2: Run and verify FAIL**

Run: `npx vitest run src/app/pricing/PricingTable.test.tsx -t "nothing to compare"`
Expected: **FAIL** — the toggle renders.

- [ ] **Step 3: Gate the toggle**

Wrap the `ModernToggle` (`PricingTable.tsx:517-522`):

```tsx
{
  plans.length > 1 && (
    <ModernToggle
      checked={diffsOnly}
      onChange={(e) => setDiffsOnly(e.target.checked)}
      label={t("pricing.showDiffsOnly")}
      size="small"
    />
  );
}
```

- [ ] **Step 4: Run the tests and verify they pass**

Run: `npx vitest run src/app/pricing/PricingTable.test.tsx`
Expected: **PASS**.

- [ ] **Step 5: Commit**

```bash
git add src/app/pricing/PricingTable.tsx src/app/pricing/PricingTable.test.tsx
git commit -m "fix(pricing): hide the differences filter with a single plan"
```

---

### Task 6: Full verification + Decision Log

**Files:**

- Modify: `docs/changelogs.html` (append to the `DECISIONS[]` tail)

- [ ] **Step 1: Full suite**

Run: `npm test`
Expected: green. The pre-session baseline is **654 files / 7355 tests** (D-358); the count rises by
the tests added here. Any red outside `src/app/pricing/**` is not from this work — check
`git log master..` before chasing it.

- [ ] **Step 2: Lint + build**

```bash
npx prettier --write src/app/pricing/PricingTable.tsx src/app/pricing/PricingTable.test.tsx src/app/pricing/page.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
npm run lint
npm run build
```

Expected: lint holds at exactly the 9 pre-existing errors in `src/components/icons/*.js`. If the
build fails inside `.next/dev/types/validator.ts`, `rm -rf .next` and rebuild — stale dev artefact,
known.

- [ ] **Step 3: Append the reversing Decision Log entry**

`Edit` the `];` tail of `DECISIONS[]` in `docs/changelogs.html` — do **not** read the whole file and
do **not** edit D-358 (history is not rewritten; a reversal is a new entry).

```js
,{ "id":"D-359", "date":"2026-08-09", "reverses": true,
   "decision":"**Bảng giá dính vào khung cuộn trang, không còn thanh cuộn trong bảng (đảo một phần D-358).** Owner chốt bỏ `maxHeight` của khung bảng. Hệ quả: `Paper` đổi `overflow:hidden` → **`clip`** (cắt góc bo mà **không** tạo scrollport) và `Box` bỏ hẳn `overflow` ⇒ `ClientWrapper` trở thành scrollport của `position:sticky`, hàng tên gói ghim ngay dưới header. Offset là **`top: 0`**, KHÔNG phải `HEADER_HEIGHT` — `ClientWrapper` đã chừa 64px bằng `pt`. Mất cuộn ngang nên thi hành luôn spec §5.2: **dưới 720px chọn 2 gói để so**, cột thứ ba ẩn bằng media query chứ không unmount.",
   "notes":"**Vì sao cần đảo:** `1e4f5d5f` bỏ `maxHeight` nhưng giữ `overflow:auto` ⇒ khung không bao giờ cuộn (đo: clientHeight 2110 = scrollHeight 2110) nên `top:0` không bao giờ kích hoạt; cuộn trang 900px thì ô header dịch 806→−94, **đúng bằng** độ dịch của khung ⇒ **không dính chút nào**. Thêm `max-height:580px` lúc chạy là dính lại ngay ⇒ quan hệ nhân quả đã chứng minh. **`clip` vs `hidden` (đo tận mắt):** `clip` → ghim ở 64; `hidden` → −594. `hidden` là scrollport, `clip` thì không — đây là lý do vẫn giữ được góc bo 24px. **Bẫy `top`:** `top:0` ghim ở 64 (đúng), `top:64` ghim ở 128 (hụt 64px) — `b0af5d93` viết `HEADER_HEIGHT` là sai kể cả sau khi gỡ scrollport. **Vì sao 720px:** đo container 852→bảng 850 (vừa), 672→670 (vừa), 552→bảng bị ép 640 (**tràn 88px**), 332→**tràn 308px**; kể cả xoá sạch `min-width` bảng 3 cột vẫn đòi 362px trong khung 332px ⇒ con số 720 của spec là đúng. Ẩn cột bằng **CSS media** chứ không `useMediaQuery` — theo đúng bài học `HeaderMobileNav.tsx:15-17` (render đầu trả false ⇒ nhấp nháy layout desktop trên máy hẹp). **Test cũ vô dụng, đã thay:** assertion z-index chỉ soi `position:sticky`+`zIndex`, hai thứ vẫn còn nguyên khi hành vi đã chết ⇒ 27/27 xanh qua **cả hai** lần hỏng. Thay bằng bất biến cấu trúc: **không ancestor nào giữa `th` dính và trang được có `overflow` auto/scroll/hidden** — đúng thứ cả `b0af5d93` lẫn `1e4f5d5f` đã phá. **Sửa kèm:** viền dưới header trả lại nhưng **`1px solid divider`, CỐ Ý lệch mockup:468 (`2px solid primary`)** — owner chốt giữ nguyên ý đồ làm nhẹ của `1e4f5d5f`, chỉ bác bỏ mức 'vô hình': mặc định MUI đo được `rgb(252,251,250)` trên ô trắng, mà giờ hàng header nổi trên nội dung đang cuộn nên viền là bắt buộc chứ không phải trang trí (phiên sau đừng 'sửa' ngược về 2px); hover kéo qua cột đông cứng (nền ô luôn vẽ trên nền hàng — mockup:477); cột đông cứng có viền phải (mockup:474); `Feature.category` đọc từ `FEATURE_REGISTRY` thay cho bản đồ tiếng Việt viết tay trong client (đúng tiền lệ `unit` ở `page.tsx:135-140`; đã kiểm: **32/32** key seed có trong registry, không route nào ghi `Feature.category`); ẩn công tắc 'chỉ hiện khác biệt' khi chỉ có 1 gói. **Cố ý KHÔNG làm (owner chốt):** `position:sticky; left:0` + thang z-index §13.3 **giữ nguyên, ở trạng thái ngủ**, dù sau pha này không còn cuộn ngang nên chúng thành no-op — rẻ, và đúng ngay nếu sau này có gói thứ tư làm bảng tràn trở lại. §13.3 **không** bị rút gọn. Ghi ở đây để phiên sau đừng xoá chúng như mã chết; tách `PricingTable.tsx` (~700 dòng, đang làm 3 việc) để lại thành nợ, tách bây giờ sẽ chôn mất diff này.",
   "tags":["Billing","Design","Frontend","Testing"] }
```

- [ ] **Step 4: Sync the spec**

In `docs/superpowers/specs/2026-08-09-landing-header-pricing-theme-design.md` §5.2, replace the
`border-collapse` bullet's neighbours with a note that the table has **no** inner scrollport and the
sticky resolves against `ClientWrapper` with `top: 0`. Keep the z-index table unchanged.

- [ ] **Step 5: Commit**

```bash
git add docs/changelogs.html docs/superpowers/specs/2026-08-09-landing-header-pricing-theme-design.md
git commit -m "docs: record D-359 (page-scroller sticky pricing table) and sync spec 5.2"
```

---

## Self-review

**Spec coverage.** §5.1(1) sticky plan row → Task 1. §5.1(2) sticky feature column → retained from
the branch (now a no-op; called out in D-359). §5.1(3) search + diff filter → already shipped in
`b0af5d93`, hardened by Task 5. §5.2 `border-collapse: separate` → unchanged. §5.2 corner z-index
ladder → asserted in Task 1 Step 1. §5.2 group headers self-hide → already shipped, covered by the
existing `groups features by category and auto-hides` test. §5.2 `<720px` two-plan mode → Task 2.
§5.3 term pricing → untouched, out of scope. §13.3 z-index table → asserted, not renumbered.

**Findings coverage.** F1 → Task 1. F2 → Task 1 Step 1. F3 → Task 3. F4 → Task 6. F5 → Task 2.
F6, F7 → Task 3. F8 → Task 4. F9 → Task 5.

**Type consistency.** `data-plan` is written in Task 1 (Steps 5) and read in Task 2 (Step 6).
`comparePair: string[]`, `hiddenPlanIds: string[]`, `toggleCompare(planId: string): void` are used
consistently. The `FeatureRow.category` prop stays `string | null` across Task 4 — only its values
change, so `PricingTable`'s interface at `:52` needs no edit.

**Known risks carried, not silently accepted.**

- `top: 0` couples the table to `ClientWrapper`'s `pt: ${HEADER_HEIGHT}px`. If a future route renders
  `PricingTable` where the header is hidden (`isHeaderHidden`), the row pins at viewport 0. Only
  `/pricing` renders it today; the comment in Task 1 Step 5 records the coupling.
- `overflow: clip` needs Chrome 90+ / Firefox 81+ / Safari 16+. Verified working in this Chrome; not
  verified on Safari. If Safari support matters, the fallback is `overflow: visible` plus per-corner
  `borderRadius` on the first/last cells.
- Task 2 Step 6 leaves `colSpan` over-wide on purpose and asks for a visual confirmation. If a gap
  appears at ≤719px, the guarded `colSpan` variant is written into the same step.
- The four-role sweep (student / teacher-owner / co-teacher / admin) is **not** meaningful here:
  `/pricing` renders identically for every role — only `isAuthenticated`, `currentPlanKey` and the
  brand's `flags.billing` change, and all three already have tests. Stated so the next session does
  not re-derive it.

---

## Decisions locked by the owner (2026-08-09) — do not re-open

1. **Header separator = `1px solid divider`** (Task 3), _not_ the mockup's `2px solid primary`. The
   toned-down intent of `1e4f5d5f` stands; only "invisible" is rejected. Deliberate mockup
   divergence — recorded in D-359.
2. **Default compared pair = current plan + next tier up** (Task 2). A free visitor lands on
   Free vs Premium, a premium visitor on Premium vs Ultra. This is what Task 2 Step 4 already
   implements via `defaultPair()`; no change needed.
3. **The sticky-left feature column and the §13.3 z-index ladder stay**, dormant, even though nothing
   scrolls horizontally after Task 2. They cost nothing and are correct the moment a fourth plan
   makes the table overflow again. §13.3 is **not** shrunk. Record the dormancy in D-359 so a future
   session doesn't delete them as dead code.
