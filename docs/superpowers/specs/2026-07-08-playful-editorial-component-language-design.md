# Playful-Editorial component language — design spec

> **Status:** approved direction (visual), pending implementation plan.
> **Date:** 2026-07-08 · **Owner-facing goal:** rebuild the whole UI so it reads as a
> _learning platform for teens_, not generic content SaaS. **Palette stays fixed**
> (Nhà Nhỏ, `docs/design_philosophy.md`); this spec changes **type, shape, motion,
> iconography, and the shared component vocabulary** — not the color ramps.
> **Reference mockup:** the "Playful Editorial v2" lookbook (Baloo 2 + Be Vietnam Pro,
> rounded, live SVG icons) approved by the owner.

## 1. Why (problem statement)

The token system is strong but the **composition** reads as generic SaaS: a card grid + filter
chips + hero. Diagnosis agreed with the owner:

1. The **journey isn't the protagonist** — the catalog leads with a grid, not momentum.
2. **Teacher and student share the same neutral shell** — neither has character.
3. **Object identity is administrative** — lesson/question types are colored table rows, not
   distinct "rooms".
4. **Tests read as forms**, not activities.

**Thesis (approved): "Playful Editorial."** Rounded, Vietnamese-first type and editorial calm
keep the UI warm and trustworthy; the _play_ is game mechanics (momentum, streaks, badges,
celebration) expressed through **motion and lively icons**, held with restraint. Target learner:
**teen (12–18)** — "vui but cool," not childish.

## 2. Scope

**This spec = the foundation ("Phase 0"):** the design-token changes + the shared component
language. It defines _how every primitive looks and behaves_ and updates the design-system files.
It does **not** redesign individual pages — that is subsequent, per-surface work:

- Later spec A — **teacher studio** (authoring, quiz builder, question bank, gradebook) — **first**, per §10.
- Later spec B — **student experience** (catalog "my path" → overview → player → tests).
- Later spec C — **account / admin**.

**Non-goals here:** IA/route changes, new data models. Gamification _visuals_ are specified;
their _backing features_ are called out as separate future work (§7).

## 3. Typography change (design-system)

Replace the Nhà Nhỏ brand faces. Reason: teachers reported the current pairing reads poorly for
Vietnamese, and the owner wants **rounder** letterforms.

| Role                                  | Was           | **Now**            | Why                                                                                                                                                         |
| ------------------------------------- | ------------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Display (h1–h4, hero, titles, scores) | Lora (serif)  | **Baloo 2**        | Rounded, warm, has weight/presence; excellent Vietnamese diacritics; teen-friendly without being childish at 600–700.                                       |
| Body / UI (all reading text, labels)  | Nunito Sans   | **Be Vietnam Pro** | Purpose-built for Vietnamese; humanist, legible, soft. Replaces the mono eyebrow role too (letter-spaced uppercase) so Vietnamese labels render cleanly.    |
| Mono                                  | IBM Plex Mono | **dropped**        | Mono rendered Vietnamese poorly; eyebrows/labels now use Be Vietnam Pro 600 uppercase + tracking. Numeric columns use `font-variant-numeric: tabular-nums`. |

**Files touched:** `src/styles/brand.config.ts` (Nhà Nhỏ ramp/font block — the single re-theme
file), `src/app/layout.tsx` (`next/font/google` declarations — Baloo 2 + Be Vietnam Pro, subset
`vietnamese`, bound to the same `--font-display` / `--font-body` CSS vars), and
`docs/design_philosophy.md` §2 (update the type table). Weight discipline: **Baloo 2 at 600**
default, **700** only for hero/scores; **Be Vietnam Pro 400** body, **600** labels, **700**
buttons (down from 800 — a deliberate weight reduction the owner asked for).

> The Học Vui Online brand already uses Baloo 2; this brings Nhà Nhỏ's display closer to it while
> keeping distinct body faces. Both remain per-brand in `layout.tsx`.

## 4. Token adjustments (shape + weight)

Keep spacing, color ramps, elevation, motion timings. **Change only radius + type weight** to
match the rounder faces:

| Token                       | Was | **Now**                 |
| --------------------------- | --- | ----------------------- |
| radius `xs` (chip)          | 6   | **8**                   |
| radius `sm` (button, input) | 10  | **12**                  |
| radius `md` (card)          | 14  | **18**                  |
| radius `lg` (modal)         | 20  | **24**                  |
| radius `xl` (hero)          | 28  | **34**                  |
| button weight               | 800 | **700**                 |
| heading weight              | 700 | **600** (700 hero only) |

**File:** `src/styles/brand.config.ts` (`radius` scale) + `src/styles/theme.ts` (component weight
overrides). Because these are read through the theme, existing `sx` code inherits the change with
no per-component edits.

## 5. Icon system

Introduce a **cohesive line-icon set** — 24×24, `stroke-width` 2, round caps/joins (matches the
rounded type), delivered as an inline SVG `<symbol>` sprite so it themes via `currentColor` and
animates with CSS. Icons are **lively, not static**: lesson-type icons tilt+scale on hover, the
streak flame flickers, the quiz "correct" check self-draws, badges lift. All motion respects
`prefers-reduced-motion`.

Covers at least: book-open, book, play, help, chat, clock, heart, check(-circle), x, arrow,
users, flame, target, medal, crown, stack, lock, globe, alert, hourglass, upload, file, chevron,
sprout, pencil, sparkle. Implementation as a React icon component (or sprite import) under
`src/components/` — reuse-first: check for an existing icon primitive before adding one.

## 6. Component vocabulary (the approved language)

Each shared primitive, restyled. Reuse-first per CLAUDE.md — extend existing `Modern*` primitives,
don't fork.

- **Buttons** — radius 12, weight 700, `textTransform:none`. Variants: primary (pine, solid),
  secondary (outline pine), ghost, **son** (rare — "Nộp bài" / destructive confirm only, ≤1 strong
  son per screen), **straw** (Ultra only). Delight = arrow icon slides on hover + 1px lift. No
  heavy shadows.
- **Course card** — **keep the full existing app layout & information** (owner requirement): 16/9
  cover with gradient/icon fallback, top-trim accent (course `accentKey`), glass favorite heart,
  overlaid badges (category / level / visibility), 2-line title, 2-line excerpt, instructor row,
  meta footer (**chương · bài · phút** with icons), progress bar (in-progress %) or "Đã hoàn
  thành" state. Restyle only: rounded corners, new icons, Baloo 2 title.
- **Lesson-type identity** — four "rooms": READING=pine, VIDEO=crimson, QUIZ=son, DISCUSSION=leaf.
  4px left border + tinted icon tile + label; icon tilts/scales on hover. Reuses the existing
  `*_META` palette convention, upgraded to SVG icons.
- **Quiz / question** — options are **clickable cards, not radios**; immediate correct/incorrect
  reveal (leaf/crimson), self-drawing check. This is the "sinh động" surface. Applies to
  `QuizRunner` and question-type rendering.
- **Momentum & gamification (visual)** — "Continue learning" momentum module (journey as hero),
  progress bars, streak pill (flame), XP ring, badge shelf (earned = straw, locked = greyed).
  Rendered editorially, restrained — see §7 for backing-feature caveat.
- **Forms** — label-on-top, focus ring = pine glow, helper text; text input, select (chevron),
  textarea. Extends `ModernTextField` / drawer field conventions.
- **Upload** — dashed dropzone + file chip (name/size/remove). For assignment submission.
- **Dialog + toast** — confirm dialog (icon, title, body, ghost + son actions) reuses
  `ModernDialog`; toast for save/celebration ("mở huy hiệu mới").
- **Status** — chips (semantic color + icon), alerts (success/warning/error), Ultra chip (straw +
  sparkle). Reuses semantic palette; feedback color ≠ brand color (leaf≠pine, crimson≠son).
- **Table** — `ModernTable` restyle: mono→sans uppercase headers, Baloo 2 scores, tabular nums,
  row hover. No hand-rolled tables.
- **Empty state** — icon tile + title + one-line invitation + primary CTA. Reuses
  `ModernEmptyState`.
- **Tabs / SectionNav** — pill nav, active = primary contained (unchanged behavior, restyled).

## 7. Gamification — visual vs. feature (important caveat)

The lookbook shows **streaks, XP, and badges**. These are **new product capabilities**, not just
restyles — they need data (daily activity streak, XP accrual rules, a badge/achievement model and
award triggers). **This foundation spec defines only their visual vocabulary.**

**Decision (2026-07-08): defer the gamification engine.** The foundation ships momentum visuals
driven **only by data that already exists** — course progress %, completed-lesson counts, "continue
learning" resume. Streak, XP, and badge/achievement components are **built as presentational shells
only** (no streak/XP/badge data, no award triggers); wiring them to a real engine is a **separate
future spec**. Do not add streak/XP/badge tables or accrual logic in this phase.

## 8. Impact & risk

- Font + radius + weight live in `brand.config.ts` / `theme.ts`, so the change is **global the
  moment the theme updates** — low per-file churn but **high blast radius**. Verify key surfaces
  (player reading column, `/teach` forms, admin tables) after the token swap; watch line-height
  and Baloo 2's larger x-height not breaking the 720px reading column rhythm.
- `next/font` build fails if a subset/name is misdeclared (safety net) — declare `vietnamese`.
- Học Vui brand unaffected (already Baloo 2); only Nhà Nhỏ's block changes.
- Reduced-motion: every new animation must be gated.

## 9. Deliverables of the foundation phase

1. Font swap (`brand.config.ts`, `layout.tsx`) + `design_philosophy.md` §2 update.
2. Radius/weight token update (`brand.config.ts`, `theme.ts`).
3. SVG icon set primitive.
4. Restyled shared primitives per §6 (buttons, card, lesson-type, quiz option, forms, upload,
   dialog, toast, chips/alerts, table, empty, tabs) + the new momentum/gamification visual
   components (data-light).
5. Decision Log entry (D-162) in `docs/learning-platform-redesign.md`.

## 10. Resolved decisions (2026-07-08)

1. **Gamification engine — DEFERRED.** Foundation uses only existing progress data; streak/XP/badge
   are presentational shells, backing engine is a later spec (§7).
2. **Rollout order — TEACHER STUDIO FIRST.** After the foundation phase, the first per-surface
   spec applies the language to `/teach` (authoring, quiz builder, question bank, gradebook), then
   the student experience, then account/admin.
3. **Serif dropped — CONFIRMED.** Owner approved Baloo 2 over Lora; revisit only if the 720px
   reading column feels off in live testing.
