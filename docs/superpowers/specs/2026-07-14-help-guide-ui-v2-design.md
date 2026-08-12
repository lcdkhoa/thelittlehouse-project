# Help guide UI v2 — full-width documentation shell

**Date:** 2026-07-14
**Branch:** `feat/help-guide-ui`
**Status:** design approved, ready to plan

## Problem

`/help` shipped as a docs section built out of the standard app chrome: a
`PageContainer tier="wide"` (1280px) holding a flat 272px sidebar, the MDX body, and a
260px table of contents (`src/app/help/layout.tsx`, `src/app/help/[slug]/page.tsx`).

Three things fall down as the content grows:

1. **Not enough horizontal room.** Nine groups of step-by-step teacher documentation are
   squeezed into a ~700px content column inside a 1280px page.
2. **Screenshots are unreadable.** `<Step>` renders its screenshot as a 168×106 thumbnail
   in a third column (`src/components/HelpGuide/HelpSteps.tsx:50-71`); UI text inside the
   screenshot is illegible at that size, and steps without an image leave a dashed empty box.
3. **Navigation stops at the group level.** The sidebar lists 9 groups flat, with no
   sub-sections, no grouping, and no search — so a reader who knows what they want has to
   open a group and scroll.

## Goal

Rebuild `/help` as a real documentation surface: a full-viewport shell with a docked
navigation rail, in-document search, section-level navigation, and screenshots large
enough to read — while staying inside the "Nhà Nhỏ" design system and staying statically
rendered.

## Non-goals

- No change to the MDX content itself (except removing `image=` where the asset does not
  suit a large inline frame).
- No change to `src/proxy.ts` — `/help` is already in the public-path allowlist.
- No new routes. `/help` and `/help/[slug]` keep their URLs.
- No dark mode, no new colors. The palette comes from `theme.palette.*` (D-157, D-181).

## Visual direction

The reference (`orchestrator/.../LearnPage`) contributes **structure only**: docked left
rail, wide content, sticky TOC card, scroll-to-top. Its Tailwind blue/grey styling is not
carried over. Every color, radius, shadow and font in the new UI resolves through the
active theme skin (`theme.palette.*`, `var(--font-display)`), so `/help` re-skins with the
rest of the app.

**Signature element:** each step's screenshot sits in an _app-window frame_ — a rounded
surface with a hairline border and a slim top bar carrying three muted dots. It says "this
is the screen you are about to see" without a word of copy, and it is the one decorative
move on the page. Everything else (rail, TOC, pager) stays quiet.

## Layout

```
├────────────────── Header 64px (sticky, unchanged) ──────────────────┤
│  rail 288px      │  main (margin-left: 288)                         │
│  position:fixed  │   ┌──── centered block, max 1520 ───────────┐    │
│  top: 64         │   │  content (1fr, max 1120)  │  TOC 288    │    │
│  h: 100vh - 64   │   │  paper card, radius       │  sticky     │    │
│  own scroll      │   └───────────────────────────┴─────────────┘    │
```

- `/help/*` drops `PageContainer`. The layout renders the fixed rail plus a `<main>` offset
  by the rail width.
- The content column is capped at **1120px** (not edge-to-edge): screenshots land ~2.5×
  larger than today while prose line length stays readable on a 4K display. Content + TOC
  are centered in the remaining space above 1520px.
- Total usable width ≈ 1700px vs 1280px today.
- The window is the scroll container (`ClientWrapper` grows with content), so
  `position: sticky` and `window.scrollTo` keep working as they do now.

## Components

### `src/lib/help-content.ts` (extended)

Two new build-time readers, both pure Node/`fs` in a `"server-only"` module. Existing
`getAllGroups` / `getGroupBySlug` are untouched.

**`getHelpNav(): HelpNavCategory[]`** — the rail's data.

- Code-owned categories, mirroring the existing `HELP_GROUP_ORDER` convention:
  | category id                                                  | groups                                      |
  | ------------------------------------------------------------ | ------------------------------------------- |
  | `start`                                                      | `getStarted`                                |
  | `teach`                                                      | `authoring`, `quiz`, `grading`, `classroom` |
  | `advanced`                                                   | `certificates`, `appearance`, `backup`      |
  | `account`                                                    | `billing`                                   |
  | Labels live in i18n (`help.nav.start` …), never in the data. |
- Each group carries its **H2 sections per locale**: parse the raw MDX, track which
  `<LocaleContent locale="xx">` block each `## ` heading falls inside, and slugify with
  **`github-slugger`** so the ids match exactly what `rehype-slug` produces at render time
  (`src/components/HelpGuide/HelpMDXContent.tsx:12`). One slugger instance per file, in
  document order — that reproduces `rehype-slug`'s duplicate-suffix behaviour.
- `github-slugger` is currently only a transitive dependency of `rehype-slug`. Add it to
  `package.json` `dependencies` explicitly.

**`getHelpSearchIndex(): HelpSearchEntry[]`** — the search corpus.

- One entry per (group, H2 section, locale): `{ slug, sectionId, groupTitle, sectionTitle,
text, locale }`, where `text` is the section body stripped of JSX tags and MDX syntax to
  plain prose.
- Built at build time, passed to the client as plain JSON through the layout. Expect
  ~30–50KB — acceptable for a docs surface, and it is static so it caches.

### `HelpSidebarNav` (rewritten)

Fixed rail. Search box on top, then categories → groups → H2 sections. The group matching
the current route is expanded; others collapse. Section links navigate to
`/help/<slug>#<sectionId>`. Active group and active section both get a state treatment
(pill + accent rail), driven by `usePathname()`; the active _section_ also tracks scroll
position, reusing the observer that already exists in `HelpTableOfContents`.

Below `md` the rail is hidden and `HelpMobileNav` renders it as a left drawer (upgraded
from today's horizontal chip strip, which cannot express categories or sections).

### `HelpSearch` (new)

Client component in the rail.

- Matching is **diacritic-insensitive** (normalize `NFD`, strip combining marks) so a
  teacher typing `chung chi` finds "Chứng chỉ". This matters more than fuzzy matching for
  Vietnamese and needs no dependency.
- Ranks title matches above body matches. Results render as `Group › Section` with a short
  snippet, the matched substring emphasized.
- Keyboard: `↑`/`↓` move, `Enter` navigates, `Esc` clears/closes. Results are an
  `aria-activedescendant` listbox.
- Only entries for the active locale are searched (`useLocale()`).

### `HelpSteps` / `Step` (rewritten)

Per step: a number badge in the display font, the step title, the body — then, if the step
has an image, the **app-window frame** at full content width below the text. No image ⇒ no
frame and no placeholder (today's dashed empty box goes away).

### `HelpImage` (new, help-scoped)

Renders the app-window frame around a `next/image`, and opens a full-screen zoom on click
(MUI `Modal`; `Esc`/backdrop closes). No existing lightbox in `src/components` to reuse
(checked), and this is not general enough to be a shared `Modern*` primitive — it stays in
`HelpGuide/`.

### `HelpTableOfContents` (restyled)

Keeps its `IntersectionObserver` active-heading logic. New: card surface with an accent
bar, H3 nested under its H2, active item highlighted with a left rail. Below `md` it moves
into a right drawer opened by a "Mục lục" button in the content header.

### `HelpPager` (new)

Previous / next group links at the foot of each content page, ordered by
`HELP_GROUP_ORDER`.

### `HelpScrollTop` (new)

Small floating button, appears after the reader passes the first viewport.

### Pages

- `src/app/help/layout.tsx` — full-bleed shell; reads `getHelpNav()` + `getHelpSearchIndex()`.
- `src/app/help/[slug]/page.tsx` — drops `PageHeader`; renders `ModernBreadcrumb` + title +
  description inside the content card, then the MDX body, then `HelpPager`.
- `src/app/help/page.tsx` — keeps the 9-card overview grid, now inside the shell; the wider
  column allows 3–4 columns. No TOC on this route.

Both pages stay statically renderable: no DB reads, no `runtime`/`dynamic` exports.

## i18n

New keys under `help.*` in both `src/i18n/messages/{vi,en}.ts`: `nav.start`, `nav.teach`,
`nav.advanced`, `nav.account`, `search.placeholder`, `search.noResults`,
`search.resultsCount`, `toc.open`, `pager.previous`, `pager.next`, `scrollTop`,
`image.zoomHint`. No user-facing string is hardcoded in a component.

## RSC boundaries

The rail, search, TOC, mobile drawer and image zoom are Client Components; the layout and
both pages stay Server Components and pass **plain data** only. Never pass a resolved `t`
across the boundary — client components call `useTranslation()` themselves (the rule that
`HelpSidebarNav.tsx:15-17` already documents).

## Testing

Vitest + RTL, alongside the existing `src/components/HelpGuide/*.test.tsx`:

- `help-content.test.ts` — `getHelpNav` extracts H2s per locale; ids match `rehype-slug`;
  categories cover every group in `HELP_GROUP_ORDER` exactly once.
- `HelpSearch.test.tsx` — diacritic-insensitive match; title outranks body; keyboard nav;
  empty state.
- `HelpSidebarNav.test.tsx` — active group expanded, others collapsed; section links carry
  the right anchor.
- `HelpSteps.test.tsx` — image renders inside the frame; no image ⇒ no placeholder.
- `HelpPager.test.tsx` — first group has no previous, last has no next.
- Existing `HelpTableOfContents` / `HelpMobileNav` / `HelpOverviewGrid` tests updated to the
  new markup.

## Risks

- **Anchor id drift.** If `getHelpNav`'s slugger diverges from `rehype-slug`, sidebar links
  point at nothing. Mitigated by using the same library and asserting it in a test.
- **Search payload.** If the index grows past ~100KB, drop section bodies from the payload
  and search titles only. Not a concern at 9 groups.
- **A full-bleed route.** `/help` becomes the only route without `PageContainer`. This is
  deliberate (a docs surface, not an app screen) and is recorded in the Decision Log.

## Decision Log

Add a `D-185` entry to `docs/learning-platform-redesign.md` recording the full-bleed help
shell, the section-level nav + search, and the inline screenshot frame.
