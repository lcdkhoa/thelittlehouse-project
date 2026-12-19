---
name: icon-design
description: Load before adding, redrawing or reviewing any icon in `src/components/icons/`, or when judging whether a glyph reads correctly at the size it ships. Use when a new glyph is needed, an existing one looks off, or an icon's metaphor is in question. Carries the grid constants, the taken-metaphor list, and the rules a test cannot check.
---

# Icon design — Nhà Nhỏ line set

Every glyph sits on **one** grid (bản soát 02, D-336). Before this, the set was drawn one glyph at a
time and ended up with two parallel keyline circles (r=9 and r=8.5) and four different tick
marks. Keep it to one.

## The mechanical rules are already automated — do not re-derive them

`src/components/icons/geometry.test.ts` enforces 9 invariants: filled dots, `pathLength={24}`
on `data-draw`, no zero-length segments, no local `stroke-width`, arc chord ≤ diameter,
keyline r=9, inside the 24-box. It picks up new files automatically.

```bash
npx vitest run src/components/icons/
```

**A green run is the floor, not the goal.** It proves the geometry is _sound_; it cannot tell
you the glyph reads as the thing it is supposed to be. That is what the rest of this file is for.

## The Iron Law

**Render it and look at it, at the size it actually ships. Geometry reasoning is not evidence.**

Every design conclusion reached by arithmetic alone in this set's redesign was wrong when
rendered — see the rationalization table. First check the Storybook story `Icons/Gallery`
(`npm run storybook`), which renders every exported icon at any size and theme colour; for an
unexported candidate, build a throwaway HTML page with it at **16 / 24 / 34 / 48px** side by side,
open it, and look. Include the glyph it must not be confused with.

**Find the real size before judging legibility — grep the call sites.**

```bash
grep -rn "MyIcon" src/ --include=*.tsx | grep -v components/icons/
```

A design was once rejected for being "illegible at 16px" when its only consumer
(`QuestionTypeIcon`) renders it at **34px**, where it read fine.

## Grid constants

| Thing               | Value                                                                  |
| ------------------- | ---------------------------------------------------------------------- |
| viewBox / live area | `0 0 24 24`, everything inside 2..22                                   |
| Keyline circle      | `cx=12 cy=12 r=9` — the only container ring radius                     |
| Keyline square      | `x=3 y=3 w=18 h=18 rx=5`                                               |
| Container radius    | 22–28% of the short side (min 2.5); never a hard 90° corner            |
| Stroke              | 2, round caps/joins — set by `IconBase`, never per-icon                |
| Canonical tick      | `M4.5 12.5 9 17 19 6.5`; in a circle/square `M7.5 12.5 10.5 15 16.5 9` |
| Dots                | `data-dot` + `r=1.35` (control) / `1.15` (punctuation), filled         |
| Row rhythm          | 6 units (6 / 12 / 18)                                                  |
| Coordinates         | 0.5 grid; sub-0.5 precision never lands on a device pixel              |

Reuse the canonical tick — do not draw a fifth one. Mark every dot `data-dot`; `IconBase`
supplies `fill`/`stroke:none` so it cannot render as a ring.

Filled glyphs are legitimate where the form is inherently solid — currently `play`, `pause`,
`sparkle`, `quote`, and `medal`'s inner star. Punctuation and typographic marks drawn as 2-unit
strokes close up at 24px. `grade` is deliberately a **stroked** outline star, not a filled one.

## Metaphors already taken — collision is the usual failure

Check this before inventing a glyph; three of four candidates for `publish` were rejected for
colliding with something already in the set.

| Metaphor             | Owned by                                                     |
| -------------------- | ------------------------------------------------------------ |
| tray + up arrow      | `upload` / `download` (a mirrored pair — keep them mirrored) |
| rocket               | `publish`                                                    |
| door + arrow out     | `log-out`                                                    |
| framed card + tick   | `check-square`                                               |
| broadcast waves      | reads as wifi — unusable                                     |
| toggle / pill + knob | `ModernToggle`'s job, not an icon's                          |
| star                 | `grade`; 4-point star is `sparkle`                           |
| circle + ring + dot  | `target`; circle + dot is `radio-dot`                        |
| clock face           | `clock` — a circle with two radii is a clock, never a chart  |

Also: if the consuming control already carries an arrow (`ModernButton withArrow`), an arrow in
the glyph is a double arrow. Check the call site.

## Adding a new icon

1. `NewIcon.tsx` — `IconBase` + the markup, nothing else.
2. Export it from `index.ts`.
3. Add the kebab name to the `IconName` union in `types.ts` (currently unused outside this
   directory, but it is the set's manifest — keep it complete).
4. Add a row to a batch table in `icons.test.tsx` **and bump that batch's count assertion**
   (`expect(...).toBe(N)`), or the count test fails.
5. Run the suite. `geometry.test.ts` needs no edit.

## Never hard-code path data outside this directory

Four test files once pasted copies of `d` strings to identify which icon rendered; redrawing the
set broke all four. Read the path off the component at run time instead:

```tsx
beforeAll(() => {
  const { container, unmount } = renderWithProviders(<CheckCircleIcon />);
  CHECK_PATH = container.querySelector("path[data-draw]")?.getAttribute("d") ?? "";
  unmount();
});
```

## Rationalizations — every one of these was believed, then disproved by rendering

| Excuse                                                   | What actually happened                                                                                              |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| "6 fat teeth read better than 8 thin ones at 16px"       | 6 teeth rendered as a **flower**. 8 teeth at 9° half-angle read as a gear.                                          |
| "A symmetric flame is cleaner"                           | Symmetric always reads as a **water drop**. A flame must lean and carry an inner tongue.                            |
| "Quote marks as 2-unit strokes"                          | Bowls close up; renders as the letters **"gg"** or "66". Punctuation is a filled form.                              |
| "Two marks in one 24-box can't be legible"               | True at 7 units each; false when each fills its own half — and the consumer rendered at 34px anyway.                |
| "This arc exceeds its diameter, the browser rescales it" | It was 98% of the diameter. Marginal ≠ broken. Let the test decide; it found three _real_ ones I had missed by eye. |
| "A stroked r=1.5 sun is a ring"                          | Inner hole is Ø1 — already nearly solid. Make it a dot.                                                             |
| "One guide SVG per cell is fine"                         | 164 inline SVGs stalled first paint. One CSS background image, reused.                                              |

## Red flags — stop

- About to state a glyph "reads as X" without having rendered it
- About to call geometry a defect without measuring it (chord vs diameter, extents vs 2..22)
- Judging legibility at a size you have not confirmed from the call sites
- Drawing a second tick, a second keyline radius, or a bare small `<circle>`
- Pasting a `d` string into a file outside `src/components/icons/`
- Adding `stroke-width` or `strokeLinecap` to a glyph — `IconBase` owns both

## Reference

Full before/after of the D-336 set, with the keyline overlay and the reason each one changed,
is the bản soát 02 sheet (an Artifact, not in the repo) — linked from the
`icon-set-redesign-ban-soat-02` memory entry. Decision: **D-336** in `docs/changelogs.html`.
