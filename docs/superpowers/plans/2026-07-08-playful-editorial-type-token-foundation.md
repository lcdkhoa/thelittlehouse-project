# Playful-Editorial Type + Token Foundation — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Swap the Nhà Nhỏ brand to rounded, Vietnamese-first type (Baloo 2 + Be Vietnam Pro) and adjust radius/weight tokens, so the whole app adopts the approved "Playful Editorial" shape — with no color, spacing, or layout changes.

**Architecture:** All type and shape live in the design-system layer — brand faces load once via `next/font` in `layout.tsx`, brand font stacks live in `src/brands/nha-nho.ts`, and geometry/weight live in `src/styles/brand.config.ts` + `src/styles/theme.ts`. Changing these propagates through the MUI theme to every component with zero per-component edits. This plan is the **first slice** of the foundation; the SVG icon set and per-primitive restyles are separate follow-up plans (see Handoff).

**Tech Stack:** Next.js 16 `next/font/google`, MUI 9 theme (`createBrandTheme`), TypeScript. Design system per `docs/design_philosophy.md`. Spec: `docs/superpowers/specs/2026-07-08-playful-editorial-component-language-design.md`.

## Global Constraints

- **Palette is FIXED** — do not change any color ramp or semantic value in `src/brands/nha-nho.ts` (only its `fonts` block).
- **Light-only** — never add `theme.applyStyles("dark", …)` or `[data-color-scheme]` (D-157).
- **Read type/shape through the theme** — components must not hardcode font families or radii; they inherit from the theme this plan edits.
- **Only the `nha-nho` brand changes** — `hoc-vui` (already Baloo 2 + Nunito) must be untouched and still build.
- **Verification gate for this plan is typecheck + build + visual**, not unit tests: `src/styles/**` is excluded from coverage and no vitest project globs it — asserting token constants would be tautological. Real behavioral tests belong to the icon/component follow-up plans.
- Finish with `npm run lint`, `npm run typecheck`, and `npm run build` all green.

---

### Task 1: Load Baloo 2 + Be Vietnam Pro for the Nhà Nhỏ brand

Swap the two `next/font` declarations that feed the `nha-nho` brand. Baloo 2 is already imported (used by `hoc-vui`); add Be Vietnam Pro; Lora and Nunito Sans become unused and must be removed from the import to keep lint green.

**Files:**

- Modify: `src/app/layout.tsx:2` (the `next/font/google` import) and `src/app/layout.tsx:27-38` (the `nhaNhoDisplay` / `nhaNhoBody` declarations)

**Interfaces:**

- Consumes: nothing from earlier tasks.
- Produces: `--font-display` now resolves to Baloo 2 and `--font-body` to Be Vietnam Pro for the `nha-nho` brand class in `FONT_CLASSES` (unchanged name at `layout.tsx:59`).

- [ ] **Step 1: Update the font import**

Replace `src/app/layout.tsx:2`:

```ts
import { Baloo_2, IBM_Plex_Mono, Lora, Nunito, Nunito_Sans } from "next/font/google";
```

with (drop `Lora` + `Nunito_Sans`, add `Be_Vietnam_Pro`; keep `Baloo_2`, `Nunito`, `IBM_Plex_Mono`):

```ts
import { Baloo_2, Be_Vietnam_Pro, IBM_Plex_Mono, Nunito } from "next/font/google";
```

- [ ] **Step 2: Swap the Nhà Nhỏ display + body declarations**

Replace `src/app/layout.tsx:27-38`:

```ts
// "Nhà Nhỏ": Lora (warm serif display) · Nunito Sans (body) · IBM Plex Mono.
const nhaNhoDisplay = Lora({
  subsets: ["latin", "vietnamese"],
  weight: ["600", "700"],
  variable: "--font-display",
  display: "swap",
});
const nhaNhoBody = Nunito_Sans({
  subsets: ["latin", "vietnamese"],
  variable: "--font-body",
  display: "swap",
});
```

with (rounded, Vietnamese-first — see spec §3):

```ts
// "Nhà Nhỏ": Baloo 2 (rounded warm display) · Be Vietnam Pro (Vietnamese-first body).
const nhaNhoDisplay = Baloo_2({
  subsets: ["latin", "vietnamese"],
  weight: ["600", "700"],
  variable: "--font-display",
  display: "swap",
});
const nhaNhoBody = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-body",
  display: "swap",
});
```

Leave `hocVuiDisplay`, `hocVuiBody`, `monoFont`, and `FONT_CLASSES` unchanged.

- [ ] **Step 3: Typecheck**

Run: `npm run typecheck`
Expected: PASS, no errors (confirms `Lora`/`Nunito_Sans` are fully removed and `Be_Vietnam_Pro` is a valid export).

- [ ] **Step 4: Build to validate the font subsets download**

Run: `npm run build`
Expected: build succeeds. `next/font` fetches Baloo 2 and Be Vietnam Pro with the `vietnamese` subset (it fails the build if a weight/subset name is invalid — the safety net noted in CLAUDE.md). If a stale `.next` causes a route-type error, delete `.next` and rebuild.

- [ ] **Step 5: Commit**

```bash
git add src/app/layout.tsx
git commit -m "feat(brand): load Baloo 2 + Be Vietnam Pro for Nhà Nhỏ (D-162)"
```

---

### Task 2: Point the Nhà Nhỏ brand font stacks at the new faces

The brand `fonts` block holds the CSS-variable-plus-fallback stacks the theme reads. Update the display and body fallbacks to match the new faces so pre-swap render and no-JS fallback are correct.

**Files:**

- Modify: `src/brands/nha-nho.ts:189-194` (the `fonts` block)

**Interfaces:**

- Consumes: `--font-display` / `--font-body` from Task 1.
- Produces: `nhaNho.fonts.display` / `.body` returning the new stacks that `buildTypography(brand)` in `theme.ts` consumes.

- [ ] **Step 1: Replace the fonts block**

Replace `src/brands/nha-nho.ts:189-194`:

```ts
  // Display serif (Lora) is restricted to h1–h4 — see docs/design_philosophy.md §2.
  fonts: {
    display: "var(--font-display), 'Lora', Georgia, 'Times New Roman', serif",
    body: "var(--font-body), 'Nunito Sans', -apple-system, 'Segoe UI', system-ui, sans-serif",
    mono: "var(--font-mono), 'IBM Plex Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace",
  },
```

with:

```ts
  // Rounded, Vietnamese-first type — Baloo 2 display (h1–h4) · Be Vietnam Pro body.
  // See docs/design_philosophy.md §2. Mono stack retained for code/IDs only; the
  // eyebrow role migrates to the body face during the component-restyle plan.
  fonts: {
    display: "var(--font-display), 'Baloo 2', system-ui, sans-serif",
    body: "var(--font-body), 'Be Vietnam Pro', -apple-system, 'Segoe UI', system-ui, sans-serif",
    mono: "var(--font-mono), 'IBM Plex Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace",
  },
```

- [ ] **Step 2: Typecheck**

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 3: Visual smoke — headings render Baloo 2, body renders Be Vietnam Pro**

Run: `npm run dev`, open `http://localhost:3000/courses`.
Expected: page titles/headings show the rounded Baloo 2 letterforms; body text and labels show Be Vietnam Pro. Check a Vietnamese-heavy string (e.g. a course title with dấu) renders diacritics cleanly. No serif (Lora) anywhere on the `nha-nho` brand.

- [ ] **Step 4: Commit**

```bash
git add src/brands/nha-nho.ts
git commit -m "feat(brand): Nhà Nhỏ font stacks → Baloo 2 + Be Vietnam Pro (D-162)"
```

---

### Task 3: Increase radii and lighten type weights

Adjust the brand-agnostic radius scale and the theme's weight overrides to match the rounder faces (spec §4). Because `theme.ts` reads `radius.*` and sets weights centrally, this is global with no per-component edits. Keep `h1` at 700 (hero) and `h4` at 600 (already).

**Files:**

- Modify: `src/styles/brand.config.ts:27-34` (the `radius` scale)
- Modify: `src/styles/theme.ts` — heading/button weights: `h2` (`:80`), `h3` (`:87`), `h5` (`:100`), `h6` (`:106`), the `button` variant (`:141`), and the `MuiButton` root override (`:266`)

**Interfaces:**

- Consumes: nothing from earlier tasks.
- Produces: `radius.md === 18` (theme `shape.borderRadius` at `theme.ts:235`), buttons/headings at the lighter weights below.

- [ ] **Step 1: Update the radius scale**

Replace `src/styles/brand.config.ts:27-34`:

```ts
export const radius = {
  xs: 6, // chips, tags, small controls
  sm: 10, // buttons, inputs
  md: 14, // cards (theme default)
  lg: 20, // modals, large panels
  xl: 28, // hero containers, feature blocks
  pill: 9999, // pills, avatars, toggles
} as const;
```

with:

```ts
export const radius = {
  xs: 8, // chips, tags, small controls
  sm: 12, // buttons, inputs
  md: 18, // cards (theme default)
  lg: 24, // modals, large panels
  xl: 34, // hero containers, feature blocks
  pill: 9999, // pills, avatars, toggles
} as const;
```

- [ ] **Step 2: Lighten heading weights (h2, h3, h5, h6)**

In `src/styles/theme.ts`, change `h2` (`:80`) and `h3` (`:87`) `fontWeight: 700` → `fontWeight: 600`, and `h5` (`:100`) and `h6` (`:106`) `fontWeight: 800` → `fontWeight: 700`. Leave `h1` (`:73`, 700 — hero) and `h4` (`:94`, 600) unchanged. For example, the `h2` entry becomes:

```ts
    h2: {
      fontFamily: display,
      // …existing size/lineHeight/letterSpacing…
      fontWeight: 600,
    },
```

Apply the same single-line `fontWeight` change to `h3` (→600), `h5` (→700), and `h6` (→700). Do not touch any other property.

- [ ] **Step 3: Lighten button weight (variant + component override)**

In `src/styles/theme.ts`, change the `button` typography variant (`:141`) `fontWeight: 800` → `fontWeight: 700`, and the `MuiButton` root override (`:266`) `fontWeight: 800` → `fontWeight: 700`. Update the `:266` comment to reflect the reduction:

```ts
            borderRadius: radius.sm, // 12px
            fontWeight: 700, // rounded faces read solid at 700 — lighter than the old 800
```

- [ ] **Step 4: Typecheck + lint**

Run: `npm run typecheck && npm run lint`
Expected: PASS.

- [ ] **Step 5: Visual smoke — rounder corners, lighter weights**

Run: `npm run dev`, open `http://localhost:3000/courses` and `http://localhost:3000/teach`.
Expected: cards/buttons/inputs have visibly larger corner radii; buttons and section titles read a touch lighter (not chunky). Nothing overlaps or clips.

- [ ] **Step 6: Commit**

```bash
git add src/styles/brand.config.ts src/styles/theme.ts
git commit -m "feat(theme): larger radii + lighter type weights (D-162)"
```

---

### Task 4: Update the design doc §2/§5 and add Decision Log D-162

Keep the canonical docs truthful: the type table and radius scale changed, and this is a logged decision.

**Files:**

- Modify: `docs/design_philosophy.md` — §2 Typography (the display/body/mono table + the "serif discipline" note) and §5 Border radius (the value line)
- Modify: `docs/learning-platform-redesign.md` — append a `D-162` entry to the Decision Log

**Interfaces:** none (documentation).

- [ ] **Step 1: Update the Typography table (§2)**

In `docs/design_philosophy.md` §2, change the three type-role rows so Display = **Baloo 2** ("rounded warm display, excellent Vietnamese diacritics — the friendly-but-confident voice of a teen learning platform"), Body/UI = **Be Vietnam Pro** ("humanist, purpose-built for Vietnamese; carries all reading text and labels"), and mark Mono = **retained for code/IDs only** (the eyebrow role moved to the body face). Update the "Kỷ luật serif" note: the display face is no longer a serif — replace it with a note that Baloo 2 is used for h1–h4 only and body labels use Be Vietnam Pro 600 uppercase + tracking for eyebrows.

- [ ] **Step 2: Update the radius scale (§5)**

In `docs/design_philosophy.md` §5, replace the radius line with:

```
`xs 8` (chip) · `sm 12` (button, input) · `md 18` (card — theme default) · `lg 24` (modal) · `xl 34` (hero) · `pill 9999`.
```

- [ ] **Step 3: Add the Decision Log entry**

Append to the Decision Log in `docs/learning-platform-redesign.md`:

```
- **D-162 (2026-07-08) — "Playful Editorial" UI rebuild, foundation phase.** Full-UI-rebuild
  epic (component-library-first) to make the app read as a teen (12–18) learning platform.
  Palette unchanged. This phase: Nhà Nhỏ type → **Baloo 2** (display) + **Be Vietnam Pro** (body),
  replacing Lora + Nunito Sans (teachers reported the old pairing read poorly for Vietnamese;
  owner wanted rounder). Radius scale enlarged (card 14→18, button 10→12, hero 28→34) and type
  weights lightened (button 800→700, h2/h3 700→600, h5/h6 800→700). Mono retained for code/IDs.
  Gamification (streak/XP/badges) deferred to a later spec — momentum uses existing progress data.
  Rollout after the foundation: teacher studio first. Spec:
  `docs/superpowers/specs/2026-07-08-playful-editorial-component-language-design.md`.
  Follow-up plans: SVG icon set, then per-primitive restyles.
```

- [ ] **Step 4: Format check**

Run: `npm run format:check`
Expected: PASS (or run `npm run format` then re-check).

- [ ] **Step 5: Commit**

```bash
git add docs/design_philosophy.md docs/learning-platform-redesign.md
git commit -m "docs: type + radius change, Decision Log D-162"
```

---

### Task 5: Whole-app visual verification (acceptance gate)

No code change — confirm the token swap looks right across the surfaces most sensitive to type and radius, since the blast radius is the whole app.

**Files:** none.

**Interfaces:** none.

- [ ] **Step 1: Build and start production**

Run: `npm run build && npm run start`
Expected: build + start succeed.

- [ ] **Step 2: Eyeball the high-risk surfaces**

Open each and confirm the checklist below:

- `/courses` — catalog cards: rounded corners, Baloo 2 titles, meta legible, no clipping.
- `/courses/<slug>/learn` (a reading lesson) — the 720px reading column rhythm still reads well with Be Vietnam Pro's x-height; body at 17px is comfortable; no line-height crowding.
- `/teach/courses/<id>` — form fields, tabs, `PageHeader` titles.
- An admin table (e.g. `/admin/courses`) — headers/rows, tabular numbers aligned.
- A dialog and a chip/badge — corner radii and weights consistent.
  Expected: consistent rounded, lighter-weight look; Vietnamese diacritics clean everywhere; nothing overlaps, clips, or scrolls sideways.

- [ ] **Step 3: Confirm `hoc-vui` brand is unaffected**

If a `hoc-vui` host/preview is available, load it and confirm it still renders Baloo 2 + Nunito exactly as before (this plan must not have touched it).
Expected: no visual change on `hoc-vui`.

- [ ] **Step 4: Final green check**

Run: `npm run lint && npm run typecheck && npm run build`
Expected: all PASS. Foundation slice complete.

---

## Self-Review

- **Spec coverage:** Spec §3 (fonts) → Tasks 1–2. §4 (radius+weight) → Task 3. §9.1 (font swap), §9.2 (tokens), §9.5 (D-162) → Tasks 1–4. Docs (§3/§4 references to `design_philosophy.md`) → Task 4. §9.3 (icon set) and §9.4 (restyled primitives) are **intentionally out of scope** for this slice — see Handoff. §7 (gamification deferred) and §10 (decisions) are recorded in the D-162 entry.
- **Placeholder scan:** No TBD/TODO; every edit shows exact before/after code; every verification step has a command + expected output.
- **Type consistency:** Font export names (`Baloo_2`, `Be_Vietnam_Pro`, `Nunito`, `IBM_Plex_Mono`) match `next/font/google`; `radius` keys and `--font-*` variable names match the existing files; no new symbols referenced that a task doesn't define.

## Execution Handoff

This plan covers only the **type + token foundation**. After it merges, two follow-up plans complete the foundation, then per-surface rollout begins (teacher studio first):

- **Follow-up plan A — SVG icon system** (spec §5): a rounded, animated icon primitive + starter set, with real RTL tests (icon renders the correct symbol; hover/reduced-motion behavior).
- **Follow-up plan B — component restyles** (spec §6): buttons, course card, lesson-type identity, quiz option, forms, upload, dialog, toast, chips/alerts, table, empty, tabs — grouped into testable batches, TDD where behavior exists (e.g. quiz option correct/incorrect reveal).
