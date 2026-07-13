# Teacher Help Guide — MDX Redesign

**Date:** 2026-07-13
**Status:** Design approved — implementation plan next.
**Supersedes:** `docs/superpowers/specs/2026-07-13-teacher-help-guide-design.md` (the typed-config +
i18n approach it specced has already shipped — commits `2013613`..`4274b15` — and is replaced by
this doc before any content was written for the 6 stub groups).
**Related:** i18n hard rule (all user-facing text vi/en), `ModernPremiumFeature` (tier-lock badge),
Playful Editorial design system (D-162/163), `src/configs/features.ts` (FEATURE_REGISTRY),
`docs/testing-strategy.md`.

## 1. Why redesign an already-shipped feature

The first pass (typed `HELP_GUIDE` config array + `help.*` i18n keys, single anchor-scrolled page)
shipped for 3 of the 9 groups. Two problems surfaced before the remaining 6 groups were written:

- **Content velocity.** Writing a new topic means editing a TS config array *and* two i18n message
  files in lockstep — fine for short UI strings, painful for paragraph-length doc prose across 9
  groups × ~20 topics.
- **No real visuals.** Every step renders a dashed "screenshot coming" placeholder. The guide's whole
  value is showing a teacher what to click; placeholders don't do that.

This spec replaces the delivery mechanism (MDX-per-group content files, real screenshots, a
proper docs-site routing shape) while keeping the app's existing design tokens, sidebar/nav shell,
and tier-badge visual language.

## 2. Routing & page shape

```
/help              → overview: a card per group (title, description, icon) — same idea as the
                      Claude docs use-case-guides index page
/help/[slug]       → one page per group: getStarted | authoring | quiz | grading | classroom |
                      certificates | appearance | billing | backup
```

Both routes stay public, statically renderable (`generateStaticParams` returns the 9 known slugs;
no DB reads, no `dynamic`/`runtime` exports — same constraint as today).

`src/app/help/layout.tsx` renders the persistent chrome around both routes: `HelpSidebarNav`
(desktop, all 9 groups, active slug highlighted) and `HelpMobileNav` (small screens). Both are
**adapted, not rewritten** — same markup and `groupIcons.ts` map as today, just swapping
`href="#${group.id}"` for `href="/help/${group.id}"` plus `usePathname()`-based active state.

`/help/[slug]/page.tsx` renders, left to right: the sidebar (via layout), the MDX body
(`HelpMDXContent`), and a right-hand `HelpTableOfContents` (hidden below `md`) built from the
page's own `h2`/`h3` headings — ported from the reference project's `TableOfContents.tsx`
(DOM-scan + `IntersectionObserver` for the active-heading highlight + scroll-progress bar), restyled
onto this app's `theme.palette.*`/`theme.typography.*` tokens instead of the reference's hardcoded
hex values (no new colors introduced, per CLAUDE.md).

## 3. Content storage & model

```
src/app/help/content/
  getStarted.mdx
  authoring.mdx
  quiz.mdx
  grading.mdx
  classroom.mdx
  certificates.mdx
  appearance.mdx
  billing.mdx
  backup.mdx
```

`src/lib/help-content.ts` (`server-only`, fs + `gray-matter`, same shape as the reference project's
`get-blog-post.ts`) exposes `getAllGroups(): HelpGroupMeta[]` and `getGroupBySlug(slug):
HelpGroup | null`.

**Frontmatter** (bilingual, matching the project's existing `LocalizedString` `{ en, vi }`
convention):

```yaml
---
title: { en: "Getting started", vi: "Bắt đầu" }
description: { en: "Create your first course and invite students.", vi: "..." }
status: comingSoon # optional — omit for a fully-written group; present → "Coming soon" chip
---
```

Icon and display order stay **code-owned**, not duplicated into frontmatter: `groupIcons.ts`
already maps slug → MUI icon (unchanged), and a fixed `HELP_GROUP_ORDER` array in
`help-content.ts` drives sort order — the same "display metadata is code-owned" pattern this
codebase already uses for feature categories (`src/configs/features.ts`).

**Body** — one `## H2` per topic, each topic's prose duplicated per locale:

```mdx
<LocaleContent locale="en">

## Create your first course

<TierBadge tier="premium" />

<Steps>
  <Step title="Open the dashboard" image="teach-dashboard">
    From `/teach`, click **New course**...
  </Step>
  <Step title="Set visibility" image="course-visibility">
    Choose Draft, Public, or Private...
  </Step>
</Steps>

</LocaleContent>

<LocaleContent locale="vi">
## Tạo khóa học đầu tiên
...
</LocaleContent>
```

**Custom MDX component map** (`src/components/HelpGuide/mdx-components.tsx`):

- `LocaleContent` — ported near-verbatim from the reference project; renders children only when
  `useLocale()` matches.
- `Steps` / `Step` — replaces `HelpStepRow`: numbered circle + title + body + image frame. `image`
  is a bare id (e.g. `"teach-dashboard"`) resolved to `/images/help/<group>/<id>.png`; omitted →
  falls back to today's dashed "coming soon" placeholder frame (kept for the handful of screens
  that can't get a real capture — see §5).
- `TierBadge` — thin wrapper reusing `ModernPremiumFeature`'s lock-badge visual language (no new
  badge style, per the original design spec's constraint).
- `h2`/`h3` overrides — add slug ids via `rehype-slug` (already a dependency) so
  `HelpTableOfContents` can anchor to them; `rehype-autolink-headings` for the hover-anchor link,
  matching the reference project's `MDXContent.tsx` options.

## 4. The i18n hard-rule exception (explicit, scoped)

The project's hard rule is "every user-facing string goes through i18n." This spec carves out one
explicit exception:

- **UI chrome** (sidebar labels, "On this page," tier-badge text, breadcrumb, page title/subtitle,
  empty/error states) — stays in `help.*` i18n JSON, unchanged from today.
- **Long-form doc prose** (topic headings, step titles/bodies) — lives in MDX, both languages
  side by side in the same file via `<LocaleContent>`, not in the i18n JSON.

Rationale: paragraph-length prose duplicated across `vi.ts`/`en.ts` as flat dotted keys (today's
`help.topics.*.steps.*.title/body`) is what made the first pass slow to extend. Keeping both
languages in one file, one diff, one review is the same trade-off the reference blog already makes
successfully. This is a deliberate, scoped carve-out — not a precedent for hardcoding UI copy
elsewhere.

## 5. Screenshots

**Pipeline:** a one-off script, `scripts/capture-help-screenshots.ts` (Playwright, run via `tsx`,
**not** part of the `e2e/` Vitest/CI suite):

1. Start `npm run dev` locally; the email provider defaults to console-logging in dev
   (`src/lib/email/index.ts`), so a signup's verification link appears in server stdout instead of
   being emailed.
2. Sign up one throwaway teacher account, extract the verification link from console output,
   verify, log in, save Playwright `storageState`.
3. Reuse existing dev-DB content **read-only** for topics it already covers: 3 courses, 13 quizzes,
   2 certificates, 6 co-teacher relations already exist and can be screenshotted directly.
4. For groups with no existing data (assignments, live sessions, announcements, discount codes,
   backup/restore, theme skins), create one clearly-named demo course ("Help Guide Demo Course"),
   owned by the throwaway account, with the minimum records each screen needs. The 3 pre-existing
   real courses are never modified.
5. Script navigates to each target URL at a fixed 1280×800 viewport and saves
   `public/images/help/<group>/<step-id>.png`.

**Known gaps (placeholder stays):** a *completed* VietQR payment depends on manual admin
confirmation and MoMo/VNPay are hidden pending business registration — those specific steps keep
the dashed placeholder frame rather than a fabricated "success" screenshot. The implementation plan
enumerates the exact step list so gaps are named, not silently missing.

## 6. Retired

- `src/configs/help-guide.ts`
- `src/components/HelpGuide/{HelpGroupSection,HelpTopicCard,HelpStepRow,HelpStubGroupCard,HelpGuideView}.tsx`
  and their `.test.tsx` files
- The prose portions of `help.*` in `src/i18n/messages/{vi,en}.ts` (`help.topics.*`,
  `help.stubTopics.*`); chrome keys (`help.title`, `help.subtitle`, nav/TOC/badge labels) stay.

**Kept, adapted:** `HelpSidebarNav`, `HelpMobileNav`, `groupIcons.ts` (anchor → route links, add
active-state).

## 7. Testing

- Delete tests for retired components.
- New: `help-content.test.ts` (gray-matter parsing, `getAllGroups`/`getGroupBySlug`), MDX
  component tests (`Steps`/`Step`/`TierBadge`/`LocaleContent` render behavior), adapted
  `HelpSidebarNav.test.tsx`/`HelpMobileNav.test.tsx` (route links + active state), smoke render
  tests for `/help` and `/help/[slug]`.
- Vitest + RTL, consistent with `docs/testing-strategy.md` — no new test runner.

## 8. Out of scope (unchanged from the original spec)

Student-facing and admin-facing guide content, an interactive Driver.js-style overlay tour on the
live `/teach` UI, in-guide search, CMS/admin-editable authoring of guide content.
