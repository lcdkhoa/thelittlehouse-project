# Theme 2.0 — skin shapes, personal overrides, learner layouts — design (D-505)

Status: direction approved by the owner 2026-12-19 (decisions in §2). Interactive design:
[`assets/2026-12-19-theme-v2/index.html`](assets/2026-12-19-theme-v2/index.html) (open in a browser;
same page as the private artifact `https://claude.ai/artifact/NpAEr5VmvYYeRuLg8yFYux`). No code yet;
this spec feeds a plan.

## 1. Problem

A theme skin (D-181) changes colour, fonts and the page pattern. Shape does not change:

- `SkinShape` (`src/brands/types.ts:45`: `radius` xs…pill, `text` 2xs…xl, `shadowStrength`) already
  exists and already flows to `--lh-radius-*` (`src/styles/semantic.ts:98`) and to the MUI overrides
  in `src/styles/theme.ts`. But all six skins set `shape: DEFAULT_SHAPE`
  (`src/styles/default-shape.ts`), so every skin has the same corners, borders and shadows.
- ~269 `var(--lh-radius-*)` and ~125 MUI multipliers (`borderRadius: n` × `radius.md`) already follow
  the token. 58 hard-coded `borderRadius: "Npx"` strings do not (measured 2026-12-19 on `006b307b`).
- Pages are "a title + a grid of identical cards" (the theme page itself is the example). The learner
  home answers "what do I have" but not "what do I do today".

## 2. Decisions

Owner, 2026-12-19:

1. Every skin ships a **default** shape preset. A user may override it; a **Restore defaults** button
   returns to the preset.
2. **Layout** is also a user override with a default; Restore defaults resets it too.
3. Learner home ("Góc học tập", `/my-learning`): the user picks one of three layouts. The controller
   picks the default.
4. **Customization is paid: Premium and above.** Free users still switch skins (skins stay un-gated,
   D-356) but cannot customize. A teacher's per-course shape is tier-gated too.

Controller, 2026-12-19 (owner may overturn):

5. Default learner layout = **Bàn học** (desk) for every skin. Layout never follows the skin, so each
   layout is measured by `test:layout` once, not six times.
6. Reuse the existing `customize_appearance` key (enabled for premium + ultra, off for free in
   `prisma/seed-content/plans.ts`) — no new registry key. Personal overrides resolve on the
   **actor's** tier; course shape resolves on the **course owner's** tier (D-219), as today's accent
   and background pickers do.
7. Overrides are a **sparse patch** over the skin preset. Switching skin keeps the patch.
8. Downgrade: the patch stays stored but is **not applied** below Premium (fail-closed, like
   `resolveSkinId`); it reappears on re-upgrade. Restore defaults is always enabled, on any tier
   (the clear path is never gated).
9. Inside a course, the course owner's shape wins over a learner's personal patch (the teacher is
   sovereign in their own class). `CourseSetting` reading prefs (`fontScale`, `contentWidth`,
   `focusMode`) and `User.patternIntensity` are **not** part of the paid customization and stay free.

## 3. Token model

Extend `SkinShape`; defaults for `nha-nho` equal today's values so step 2 changes nothing visible.

| Group      | Field (proposed)                                                                            | CSS variable                          | Consumers                                         |
| ---------- | ------------------------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------- |
| Radius     | `radius` (exists) + `radiusScale`                                                           | `--lh-radius-xs…xl`                   | `theme.shape.borderRadius`, MUI overrides         |
| Controls   | `control.buttonShape: "radius" \| "pill"`, `control.input: "outlined" \| "underline"`       | `--lh-radius-btn`, `--lh-radius-chip` | `MuiButton`, `MuiChip`, `MuiTextField`            |
| Border     | `border.width`, `border.tone: "line" \| "ink"`                                              | `--lh-border-w`, `--lh-border-c`      | `MuiCard`, `MuiOutlinedInput`, bordered `Modern*` |
| Shadow     | `shadowStrength` (exists) + `shadowStyle: "none" \| "crisp" \| "soft" \| "cloud" \| "hard"` | `--lh-shadow-card`, `--lh-shadow-btn` | `buildShadows()`                                  |
| Surface    | `surface: "raised" \| "outlined" \| "filled"`                                               | —                                     | default `MuiCard` / `MuiPaper` variant            |
| Density    | `density: "compact" \| "regular" \| "airy"`                                                 | `--lh-ctl-h`, `--lh-pad`, `--lh-gap`  | control heights, card padding                     |
| Type scale | `text` (exists) + `typeRatio`, `headingWeight`                                              | `--lh-h1…h4`                          | `buildTypography()` h1–h4                         |

Density never touches `theme.spacing`: that would move every load-bearing layout file (D-393).

Storage: `User.themePreset` stays. New nullable JSON column on `User` (working name
`themeOverrides`, `null` = defaults) holds the patch, e.g.
`{ "radiusScale": 0.5, "density": "airy", "learnLayout": "board" }`. Restore defaults writes `null`.
Validate with a zod schema (enums + bounded `radiusScale` 0–2); unknown keys are dropped.

Skin presets (from the design page):

| Skin      | Radius × | Button | Border | Shadow | Surface  | Density | Ratio |
| --------- | -------: | ------ | -----: | ------ | -------- | ------- | ----: |
| Nhà nhỏ   |     1.00 | radius |      1 | soft   | raised   | regular |  1.25 |
| Trời xanh |     1.50 | pill   |      0 | cloud  | raised   | airy    |  1.25 |
| Hộp màu   |     1.30 | pill   |      2 | hard   | raised   | airy    | 1.333 |
| Mực tím   |     0.35 | radius |      1 | none   | outlined | regular |   1.2 |
| Bảng xanh |     0.20 | radius |      1 | none   | filled   | compact |   1.2 |
| Tia sáng  |     0.55 | radius |      1 | crisp  | outlined | compact |  1.25 |

## 4. Learner layouts (`/my-learning`)

- **Kệ sách** (shelf) — close to today: course grid.
- **Bàn học** (desk, default) — a large "Continue" band to the next lesson; below it the to-do list
  by deadline; weekly progress on the right.
- **Bảng tiến độ** (board) — week agenda (deadlines, live sessions) left; course list with progress
  right.

Each needs its own mockup and `test:layout` measurement before merge.

## 5. Order of work

1. Move the 58 hard-coded radii to `var(--lh-radius-*)` (no visual change; `test:style-literals`).
2. Extend `SkinShape` + emit the CSS variables + wire the MUI overrides (`theme.ts` is load-bearing ⇒
   `test:layout`).
3. Storybook: add "Radius" and "Density" toolbars beside "Skin" (`.storybook/preview.tsx`).
4. Give the six skins their presets (§3); review in Storybook and real screenshots.
5. Theme page `/account/theme`: large live preview, customization panel gated by
   `customize_appearance` (padlock on free), Restore defaults, the new `User` column + hand-written
   migration.
6. Three learner layouts, default desk.
7. Per-course shape in the course appearance settings (owner-tier gate).

## 6. Open points for the plan

- `ThemeGallery.test.tsx:232` pins that the skin gallery has **no** tier gate; the new panel must be a
  separate component so that test keeps meaning "skins are free".
- Does a learner's personal **layout** apply when a course owner's skin is shown? Layout is only on
  `/my-learning` (outside the course), so no conflict today.
- i18n: every new label in vi + en.
