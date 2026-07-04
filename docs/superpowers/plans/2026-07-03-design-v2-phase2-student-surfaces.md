# Design System v2 — Phase 2: Student surfaces (plan)

> Epic: D-125/D-126/D-127/D-128 · Branch: `feat/design-system-v2`
> Scope confirmed by owner: "tiếp tục phase 2". The three depth choices below were
> presented 2026-07-03; owner was AFK, so the RECOMMENDED options were taken —
> each is an isolated commit and can be re-scoped on request.

## Scope (recommended options in effect)

| Surface                  | Chosen depth                                                                                                                                                                                                                                                     | Out of scope (deferred)                                           |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `/courses` catalog       | **Coursera-lite restructure**: compact hero, a prominent "Tiếp tục học" row (enrolled + in-progress first), upgraded course cards (cover ratio, subject/level chips, progress, owner), grouped-by-category browsing kept as chips (no per-category sections yet) | Full per-category horizontal rails; server-driven recommendations |
| Player `/courses/[slug]` | **Chrome + reading polish**: slim top bar tidy-up, rail visual refresh (states: done/current/locked), reading column typography pass (Lora headings, 720px measure), completion moment uses Son accent                                                           | Rail information-architecture changes, focus mode                 |
| Landing `/`              | **Keep mascot concept**, re-toned to Nhà Nhỏ (serif display headline, linen ground, pine/son CTA)                                                                                                                                                                | Full marketing landing (features/pricing/testimonials)            |

## Constraints (from D-128 — apply to every edit)

- Never read `theme.palette.mode`; use `theme.applyStyles("dark", …)` or ThemeContext.
- Never `alpha(theme.palette…)`; use `rgba(${(theme.vars || theme).palette.X.mainChannel} / a)`.
- Colors only from semantic tokens / `--lh-*` vars; no new hex.
- i18n (vi+en) for every string; AA in both schemes; `prefers-reduced-motion`.
- Reuse `Modern*` primitives; no near-duplicate components.

## Task list

1. Catalog: hero → compact band (Lora headline, linen ground, subtle pine/son
   tint); "Tiếp tục học" row pinned above the grid when the user has
   in-progress enrollments; course card v2 (cover 16:9, category+level chips,
   progress bar, owner avatar, hover raise) — one shared card used by both the
   my-courses row and the grid.
2. Player: top-bar/rail state colors (done=leaf, current=pine pill,
   locked=muted+straw lock), reading column typography (blockquote, headings,
   captions), completion celebration keeps confetti (already tokenized).
3. Landing: type/CTA/ground re-tone only.
4. Per surface: build + lint green, light/dark screenshot check, commit.
