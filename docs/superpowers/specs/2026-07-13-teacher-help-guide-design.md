# Teacher Help Guide ("Hướng dẫn sử dụng") — Design

**Date:** 2026-07-13
**Status:** Design only — mockup approved next, no implementation yet.
**Related:** i18n hard rule (all user-facing text vi/en), `ModernPremiumFeature` (tier-lock badge),
Playful Editorial design system (D-162/163), `src/configs/features.ts` (FEATURE_REGISTRY).

## 1. Goal

Ship an in-app, public docs-style page that teaches **teachers** how to use every teaching feature
the platform already has — a self-serve alternative to support DMs. Audience is teachers only for
v1 (students/admin guides are a separate future scope, not built here). An interactive Driver.js-style
walkthrough that overlays the real `/teach` UI is a deliberately separate, later epic — this spec is
the static reference-docs page only.

## 2. Scope: the 9 groups

Derived from a full scan of `src/app/**`, `src/components/**`, and `src/configs/features.ts`
(admin-only tools excluded — not teacher-facing):

1. **Bắt đầu** — Teach dashboard, tạo khóa học, visibility (Draft/Public/Private), mời học viên
2. **Soạn nội dung khóa học** — Module/Section/Lesson tree, block editor, autosave
3. **Quiz & Kiểm tra** — loại câu hỏi, ngân hàng câu hỏi, import docx, random pool, proctoring, số lần làm lại
4. **Bài tập & Sổ điểm** — assignment, rubric, gradebook, xuất CSV, submissions manager
5. **Lớp học & Giao tiếp** — thảo luận, thông báo, đồng giáo viên, buổi học trực tuyến
6. **Chứng chỉ** — cấu hình + phát hành certificate
7. **Giao diện & Thương hiệu khóa học** — accent color, theme skin, customize appearance
8. **Gói & Thanh toán** — nâng cấp gói, checkout VietQR, mã giảm giá, lịch sử đơn hàng
9. **Sao lưu & Khôi phục khóa học** (Ultra)

Each group maps 1:1 to a sidebar entry and a content section. Tier-gated topics (per
`FEATURE_REGISTRY`) carry a small Premium/Ultra badge reusing the existing lock-badge visual
language from `ModernPremiumFeature` — the guide does not invent a new badge style.

## 3. Route & shell

- Route: `/help` — public, no auth required (mirrors `/pricing`'s access model), so a
  prospective teacher can read it before signing up.
- Layout: sticky left sidebar listing the 9 groups (collapses to a top dropdown/drawer below the
  `md` breakpoint); right column is scrollable content. Clicking a sidebar item scrolls/jumps to its
  section (single page, anchor-based — no per-group sub-routes for v1; simplest to build and to
  keep search-indexable as one page).
- Visual language: Playful Editorial tokens already in the theme (`theme.palette.*`,
  `theme.typography.*`, Baloo 2 + Be Vietnam Pro) — no new design tokens introduced.
- Each topic renders as a card: title, short intro line, then numbered steps. Each step = a small
  index number + instruction text + a placeholder screenshot frame (real screenshots are a
  follow-up content pass, not part of this spec's implementation).

## 4. Content model

A typed config array, not hand-written JSX per section, so adding a future topic is a data change:

```ts
// src/content/help-guide.ts
interface HelpStep {
  id: string;
  titleKey: string;   // i18n key
  bodyKey: string;    // i18n key
  imagePlaceholder?: string; // label for the mockup frame, e.g. "quiz-editor-add-question"
}

interface HelpTopic {
  id: string;
  titleKey: string;
  gate?: { tier: "premium" | "ultra"; featureKey: string }; // renders the lock badge if set
  steps: HelpStep[];
}

interface HelpGroup {
  id: string;
  titleKey: string;
  icon: string; // MUI icon name, matches sidebar
  topics: HelpTopic[];
}

export const HELP_GUIDE: HelpGroup[] = [ /* 9 entries */ ];
```

A single generic `<HelpGroupSection>` / `<HelpTopicCard>` pair (in `src/components/HelpGuide/`)
renders any entry from this array. Actual copy lives in new `help.*` namespaces in the i18n JSON
(vi/en) — satisfies the project's hard rule that every user-facing string goes through i18n; the
config array holds keys and structure only, never raw strings.

**Why not MDX per section:** `@next/mdx` is enabled for static pages, and per-topic prose would be
easy to hand-write in MDX. Rejected because it would require a parallel `en`/`vi` MDX file per
topic, duplicating content outside the i18n system and risking translation drift — the typed
config + i18n keys approach keeps the whole page inside the existing i18n pipeline.

**Why not hand-written JSX per section:** would work, but 9 near-identical group/topic/step
layouts hand-coded in JSX repeats the same card/step markup 9+ times; a generic renderer over data
keeps every topic visually consistent for free and is a smaller, more reviewable diff.

## 5. Mockup step (this pass)

Before writing the Next.js implementation, produce a static self-contained HTML mockup of `/help`:
real sidebar/card layout, placeholder screenshot boxes, tier badges, sample teacher-facing copy
fully written out for 2–3 groups (e.g. Bắt đầu, Quiz & Kiểm tra, Bài tập & Sổ điểm), remaining
groups stubbed with titles only. Purpose is to validate layout/tone before investing in the i18n
content model and real component work.

## 6. Out of scope (explicitly deferred)

- Student-facing and admin-facing guide content (separate future specs).
- Interactive Driver.js-style overlay tour on the live `/teach` UI.
- Real screenshots (placeholders only for now).
- Search within the guide, and any CMS/admin-editable authoring of guide content (it's
  code-and-i18n-owned, like the rest of the app's copy).
- Per-group sub-routes / deep content pagination.
