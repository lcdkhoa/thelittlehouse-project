# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

> ⚠️ **This file is partially stale (as of 2026-07-01).** The site has been redesigned from a flat
> "Learning notes" blog into a **Coursera-style course platform** with auth/RBAC, a Tiptap block
> editor, and a course player. The old `Learning` module (MDX notes + editor + `/learning` routes +
> `learning` table) has been **retired**. The canonical docs are:
>
> - `docs/learning-platform-redesign.md` (vision, architecture, phased roadmap, **Decision Log**)
> - `docs/auth.md` (Better Auth, RBAC, email adapter)
> - the `learning-platform` skill (`.claude/skills/learning-platform/`)
> - `docs/html/` + `docs/md/` (Vietnamese "blueprint" doc set — see **Blueprint documentation** section below)
>
> Sections below about the Learning module / MDX editor / `Learning` model describe removed code.
> The Prisma/env/design-system/migration notes (including schema name and model list) are current.

## Overview

A **course-platform** web app built with **Next.js 16 App Router**, React 19, MUI 9 (with Emotion), TypeScript, and Prisma 7 on PostgreSQL (Supabase). Structure is **Course → Module → Lesson** (reading/video/quiz/discussion); reading bodies are Tiptap block JSON in Cloudflare R2. Auth is **Better Auth** (roles admin/teacher/student). Teachers author under `/teach`; learners use the course player at `/courses/[slug]` with module gating (password/schedule) and progress tracking. Deploys to Vercel automatically when a PR is merged to `master`.

The root route `/` redirects to `/courses`. The site header is intentionally menu-less: logo, weather/clock widget, theme toggle, and an auth control (sign-in / account menu).

## Commands

```bash
npm run dev              # Next dev server (localhost:3000)
npm run build            # Production build. If types fail on stale routes (e.g. a
                         #   removed route still referenced), delete .next and rebuild.
npm run lint             # ESLint over the repo
npm run format           # Prettier write; format:check to verify only

npm run db:migrate       # prisma migrate dev — interactive; refuses non-interactively
                         #   when a change drops a non-empty table (see Migrations note)
npm run db:migrate:deploy# Apply pending migrations non-interactively (CI/destructive)
npm run db:seed          # Seed via prisma/seed.ts (tsx) — learning notes only
npm run db:studio        # Prisma Studio GUI
npm run db:reset         # Drop + re-migrate + reseed (destructive)
npm run db:generate      # Regenerate Prisma client after schema changes
```

There is no test runner configured. After editing `prisma/schema.prisma`, run `db:generate` (and a migration) before relying on the client types.

### Migrations note

`prisma migrate dev` is interactive and **refuses to run in this non-interactive environment** when a migration would drop a non-empty table (even with `--create-only`). To apply such a change: hand-author the migration SQL under `prisma/migrations/<timestamp>_<name>/migration.sql` (match the format of the existing `_init` migration — drop FKs then tables), then apply with `npm run db:migrate:deploy`.

## Environment

Copy `.env.sample` → `.env.local` (the docs in `.env.sample` are written in Vietnamese, and some keys there belong to removed features — only the Next.js, Database, Cloudinary, and Cloudflare R2 sections are still relevant). Prisma CLI loads `.env.local` explicitly via `prisma.config.ts`. Key points:

- `DATABASE_URL` — runtime pooled connection (Supabase port 6543). Required, or `src/lib/prisma.ts` throws on import.
- `DIRECT_URL` — direct connection (port 5432) used by the Prisma CLI for migrations.
- Cloudflare R2 vars (`CLOUDFLARE_R2_*` / `CLOUDFLARE_API_TOKEN`) — required for MDX content. See `src/utils/cloudflare-bucket.ts` for how the S3 credentials are derived.

## Architecture

### Content model: DB metadata + R2 bodies

Content is split across two stores, and this split is central:

- **PostgreSQL (via Prisma)** holds metadata for all platform entities. See `prisma/schema.prisma`. The schema has the following models: `User`, `Plan`, `Feature`, `PlanFeature` (subscription/entitlements), `PlanPrice`, `Order`, `SubscriptionEvent` (billing), `Account`, `Session`, `Verification` (auth), `Category`, `Course`, `CourseInvite`, `Module`, `Section`, `Lesson`, `Quiz`, `QuizAttempt`, `Question`, `QuestionOption`, `Enrollment`, `LessonProgress`, `DiscussionMessage`, `ModuleUnlock`, `CourseSetting` (course platform), `AdminAuditLog`, `Notification`, `NotificationReceipt`, `NotificationPreference`, `DeviceLoginRequest` (ops). Tables live in the dedicated `littlehouse` Postgres schema (the database is shared with another app), mapped via `@@schema("littlehouse")` and `@@map(...)`.
- **Cloudflare R2** (S3-compatible, via `src/utils/cloudflare-bucket.ts`) holds the actual lesson bodies as **Tiptap/ProseMirror JSON** at `courses/<courseId>/lessons/<lessonId>.json` (`src/utils/lesson-content.ts`) — _not_ MDX. The DB row is the source of truth for _which_ lessons exist; R2 is the source of truth for reading-lesson _content_.

The fetch flow (`src/utils/get-learning-post.ts`): look up the DB row by slug → read `learning/<id>.mdx` from R2 → `gray-matter` parses frontmatter + body. Slugs are stored with the route prefix (`/learning/<slug>`); the helper strips/re-adds it.

### Subscription / entitlements & Billing

Tier is **independent of role**: role = what your job allows; tier = which features a plan unlocks. Three hierarchical plans (`free` → `premium` → `ultra`) are stored in `Plan`/`Feature`/`PlanFeature` (DB-driven, 60s TTL cache). Features are **typed** — each has a `valueType` of `boolean | number | enum`, and per-plan values live in `PlanFeature` (`enabled` for booleans, `value` for number/enum), all admin-editable. The **single source of truth in code** is the registry `FEATURE_REGISTRY` in `src/configs/features.ts` (key + type + fail-closed default + `category`); `FEATURES` string keys derive from it. Feature **display metadata is code-owned**: `category` is a typed **`FeatureCategory` enum** (Teaching/Authoring/Learning/Account/Customize/Support, ordered by `FEATURE_CATEGORY_ORDER`) and user-facing names/group labels live in **i18n** (`features.names.*`, `features.category.*`) — the DB `Feature` row's `name/icon/order/category` columns are legacy/unused by the UI. Accordingly `/admin/plans` has **no Add/Edit/Delete-feature UI** (features are code-defined): it shows a **read-only, category-grouped value matrix** that only edits per-plan values. The catalog's feature **set** is built from `FEATURE_REGISTRY` (not the DB rows) in `getCatalog`, so a feature that is deleted/disabled/renamed in the DB degrades to its registry default (the free baseline) instead of vanishing and failing a numeric gate to `0`. The DB owns only per-plan values + display metadata; the admin API (`DELETE /api/admin/features/[id]`) **refuses to delete a feature whose key is in the registry** (409), and `npm run test:features` (`scripts/check-feature-sync.ts`) guards registry↔seed drift. The pure resolver is `src/lib/entitlements-core.ts` (`resolveValue`/`hasFeature`, admin gets the most-generous value). Server accessors in `src/lib/entitlements.ts`: `requireFeature` (boolean gate), `getLimit` (number), `getFeatureValue` (enum), `requireWithin(req, key, current)` (quota gate → `FEATURE_LOCKED` with `limit`/`current`), plus `getLimitForTier(tier, key)` for Better Auth hooks. For a route gated by a single static boolean feature, prefer the `withFeature(key, handler)` HOF (`src/lib/with-feature.ts`) — it runs the gate before the handler and routes errors through `handleApiError`, e.g. `export const POST = withFeature(FEATURES.X, async (req, { params }) => {…})`. Quota gates (`requireWithin`) stay inline since they need a runtime count. Client: `<FeatureGate>` (`src/components/FeatureGate/`) and `useFeature` / `useLimit` / `useFeatureValue` from `EntitlementProvider`. **Rule:** never read `user.tier` directly outside the entitlement layer and never gate on a raw string — always a `FEATURES`/registry key through an accessor. `admin` role bypasses tier checks. The device-session limit (`device_limit`, free 2 / premium 5 / ultra 10) is a numeric feature resolved through this system (`src/lib/auth-server.ts`). Other gated features (Phase 2): `max_students_per_course` (enrollment cap by **course-owner** tier — a plain 403, not an upsell, `enroll` route), `quiz_retries` (per-plan attempts, backed by the `QuizAttempt` model, enforced in `quiz/submit` for QUIZ lessons only), `autosave` (boolean, client `LessonEditor`), `quiz_import_docx` (boolean, docx import route + button), `priority_support` (display-only), `max_private_courses` (number, free **0** / premium 30 / ultra 1000; `requireWithin` when a course flips **into** `PRIVATE` — `POST /api/courses` + `PATCH /api/courses/[id]`), `module_access_lock` (boolean, premium+; `requireFeature` when a module sets a password or scheduled window — module create/update routes; clearing is never gated), `customize_appearance` (boolean, premium+, category **Customize**; gates the player's content-background color/image **on the course-OWNER's effective tier** (D-152) — `requireFeatureForTier` when `CourseSetting.bgType` ≠ `none` in `PUT /api/courses/[id]/settings`, admin requester bypass; learners on a free-owner course have the section hidden, no upsell. The teacher-side accent picker still gates on the actor via `useFeature` + `PATCH /api/courses/[id]`). Client lock badges use the shared `ModernPremiumFeature` (`src/components/ModernPremiumFeature/`) + `useFeature`/`useLimit`. Public pricing page at `/pricing` renders typed values (monthly prices only — the yearly toggle was deferred; prices sourced from `PlanPrice`).

**Billing Integration:** Three provider adapters exist in `src/lib/payments/` (`MOMO`, `VNPAY`, `VIETQR`). **The live flow is `VIETQR`: a self-rendered VietQR QR on the internal `/order` page + manual admin confirmation via `PATCH /api/admin/orders/[orderCode]/status` (see Decision Log D-114). MoMo/VNPay (signed gateway redirect + verified IPN) are implemented but hidden in the UI pending business registration.** Checkout requests (`POST /api/payments/checkout`) generate a signed gateway redirect URL for MoMo/VNPay, or an `/order` redirect + admin email for VietQR. Gateways communicate status asynchronously via verified IPN webhooks (`POST /api/payments/[provider]/ipn`), which act as the source of truth, updating `Order` status atomically within a transaction to prevent double-fulfillment. The user's tier is extended (`tierExpiresAt`) with proration logic (Google Play `IMMEDIATE_WITH_TIME_PRORATION` rules converting leftover value to bonus days at daily rate `monthly / 30`) or immediately downgraded (non-payment, credit-converting days extension). Daily cron (`GET /api/cron/subscriptions`, Vercel Cron endpoint) runs to expire user tiers and alert them 7 days prior. Active plan info, proration previews, and order history are rendered under `/account/payment`. See specs at `docs/superpowers/specs/2026-06-30-payment-integration-design.md` (payment integration adapter and lifecycles) and `docs/superpowers/specs/2026-07-01-payment-integration-fe-design.md` (front-end payment integration).

### Bilingual content

Frontmatter fields like `title`/`excerpt` may be plain strings **or** `{ en, vi }` (`LocalizedString`). Use `resolveLocale(field, locale)` from `src/utils/resolve-locale.ts` to read them — never index a field directly. Locale is a client preference stored in `localStorage` via `LocaleContext` (`en` default).

### API routes

Route handlers live in `src/app/api/**/route.ts`:

- **`/api/payments/checkout`** — creates pending order and redirects to MoMo/VNPay.
- **`/api/payments/[provider]/ipn`** — verifies and processes async payment gateway callbacks.
- **`/api/payments/orders/[orderCode]/status`** — polls order status.
- **`/api/payments/downgrade`** — processes credit-based tier downgrade.
- **`/api/cron/subscriptions`** — daily cron executing subscription expiration and 7-day warnings.
- **`/api/learning`** + `/api/learning/[id]` — content CRUD. `/api/learning/posts` and `/api/learning/upload-image` support the listing/editor.
- **`/api/files`** (upload/download) and **`/api/mdx/preview`** — used by the MDX editor.

Content routes follow a consistent contract using shared helpers in `src/lib/`:

- `api-helpers.ts` — `jsonOk(data)` / `jsonError(...)` envelopes (`{ success, data }` / `{ success, error }`) and `handleApiError(err, context)` which maps `AuthError`→401/403, `ZodError`→400, Prisma `P2025`→404, `P2002`→409. Wrap every handler body in try/catch delegating to it.
- `validation.ts` — zod schemas; `learningCreateSchema` is full, `learningUpdateSchema` is `.partial()` for PATCH. All writes validate here before touching the DB.
- `auth.ts` — **live RBAC layer** (Better Auth). `requirePermission(req, action, resource, opts)` is the single chokepoint every write flows through: it resolves the session (401 if none), enforces role capability, and checks per-row ownership (admin bypass), throwing `AuthError`. Also exports `requireAuth`/`requireAdmin`/`getAuthContext`/`getCurrentUser`. `Resource` is the union `learning | course | module | section | lesson | quiz | discussion | notification | user`. Keep new write endpoints routing through `requirePermission`. _(This paragraph previously described a placeholder that "allows everything" — that is stale; RBAC has been enforced since the auth phase shipped.)_
- Routes that hit the DB set `export const runtime = "nodejs"` and `export const dynamic = "force-dynamic"`.

### Prisma client

`src/lib/prisma.ts` exposes a single client cached on `globalThis` to survive dev hot-reload; it uses the `@prisma/adapter-pg` driver adapter (Prisma 7 supplies the connection URL at runtime via the adapter, not in the schema). Use the pooled URL at runtime; the CLI uses `DIRECT_URL` via `prisma.config.ts`.

### Frontend conventions

- **Design system — "Lumen"** (bright/premium EdTech): tokens live in `src/styles/color.ts` (`color` palette + `tokens` ramps/scales) and are mapped into the MUI theme in `src/styles/theme.ts`. Fonts (Be Vietnam Pro / Lexend / JetBrains Mono) load via `next/font/google` in `layout.tsx` as CSS variables (`--font-display`/`--font-body`/`--font-mono`). The full spec — palette, type scale, spacing, radius, shadows, layout, motion — is documented in `docs/design_philosophy.md`. **Don't hardcode colors/sizes**; pull from `theme.palette.*`, `theme.typography.*`, or import `tokens` from `@/styles/color`.
- **MUI 9 + Emotion**. `next.config.ts` enables the Emotion compiler; `ThemeRegistry` provides the MUI `ThemeProvider` (light/dark from `src/styles/theme.ts`). Theme/locale/device are React contexts in `src/contexts/` (`ThemeContext`, `LocaleContext`, `DeviceContext`). Note (MUI 9): system props are removed from `Box`/`Grid`/`Stack`/`Typography`/`Link` — pass layout/style via `sx`, not shorthand props; `Drawer` uses `slotProps.paper` (not `PaperProps`); icon names ending in `Outline` were dropped in favor of `Outlined`.
- The root `layout.tsx` renders a sticky `Header` (`src/components/Header`) above a `ClientWrapper` scroll container, all wrapped in `AuthProvider` (placeholder). The header is menu-less — logo + `HeaderWeatherWidget` + theme toggle only. There is no nav/`sections` concept anymore: `/` renders a `Landing` page for anonymous visitors and redirects signed-in users to `DEFAULT_ROUTE` (`/courses`). The header also includes a search bar, my-learning link, notification bell, and language toggle (it is not strictly menu-less). _(The old weather widget and `/api/weather` proxy no longer exist — the header widget is clock-only.)_ `src/configs/constants.ts` holds only `HOME`/`DEFAULT_ROUTE`/`SITE_TITLE` + an `AUTH` placeholder config; `ClientWrapper` sets the default `document.title` via `usePageTitle` (off `SITE_TITLE`, not per-route) and offsets content by the 64px header height.
- **Auth (live)**: client-side state lives in `src/contexts/AuthContext.tsx` using Better Auth's `authClient.useSession()` / `signOut()` (not a stub); routes `/login`, `/signup`, `/account`, `/verify-email` are real; server authorization in `src/lib/auth.ts`. Email verification is required; roles are admin/teacher/student (chosen at signup, clamped so admin is never self-assignable).
- The weather widget (`HeaderWeatherWidget` → `useWeather`/`useClockTick`/`WeatherIcon`) is backed by `/api/weather`, a key-less edge proxy over ip-api.com (geo) + Open-Meteo (weather) + Nominatim (reverse-geocode), cached client-side in `localStorage` for 15 min.
- Client components reading browser state (locale, theme, favorites) guard against hydration mismatch by rendering a default until `mounted` — preserve this when editing context providers.
- **MDX** is enabled site-wide (`@next/mdx`, `pageExtensions` includes `md`/`mdx`); `next-mdx-remote` renders R2-sourced MDX. The editor lives under `src/app/learning/{create,editor}` backed by `src/components/MdxEditor/`. Favorites are `localStorage`-only (`useFavorites`, no server persistence yet).
- The `learning` route owns its own copies of article/layout components under `src/app/learning/components/` (they are not shared with any other module).

## Blueprint documentation (`docs/html/` + `docs/md/`)

The "blueprint" doc set is a Vietnamese-language explanation of the system for the non-technical project owner — how it works, why it was built this way, and what to watch out for, so it can also serve as a reference for building a similar system from scratch. It covers 8 topics (numbered `01`–`08`) plus an index (`00-tong-quan`): database/Prisma, authentication, RBAC, enrollment, the block editor, subscription/entitlements, manual (VietQR) payment, and gateway (MoMo/VNPay) payment. **Each topic has two parallel files with the same content**: `docs/html/NN-*.html` (styled, Mermaid diagrams, analogies, FAQ — for the human owner) and `docs/md/NN-*.md` (terse, exact `file:line` references — for future Claude Code sessions). Shared CSS lives at `docs/html/assets/style.css`.

**Update policy (be sparing to save tokens).** Do **not** touch the blueprint docs for routine or small changes. Update them **only when a change is a large/structural technical shift** to a covered area — e.g. a new payment path, a new auth/RBAC model, a new schema for a covered model, or a whole new gated capability class — not for value tweaks, copy edits, a single new feature flag, refactors, or bug fixes. When you do update, change **both** the matching `docs/md/NN-*.md` **and** `docs/html/NN-*.html` in the same change (verify against real code first — grep/read, cite real `file:line`, match existing style; don't guess). The Decision Log in `docs/learning-platform-redesign.md` — not the blueprint — is the always-update record for decisions; `docs/*.md` and `docs/superpowers/` remain the deeper technical sources.

## Conventions

- **Reuse shared components — don't duplicate.** Before creating a new common/shared component (anything under `src/components/`, e.g. a `Modern*` primitive), search `src/components/` for one that already does the same or a similar job. If a suitable one exists, use it. If it's _almost_ right but missing something or needs customization, **extend that component (e.g. add a prop) and ask the user before doing so** — do not fork a near-duplicate. (Added after a redundant `ModernTooltip` was created alongside the existing `ModernHelpTooltip`.)
- Path alias `@/*` → `src/*`.
- Server-only modules import `"server-only"` at the top (`auth.ts`, `get-learning-post.ts`) — don't import these into client components.
- Prettier + ESLint (flat config, `eslint.config.mjs`) are the source of truth for style; run `npm run format` before committing. Keep `npm run lint` and `npm run build` green before finishing a change.
- Additional feature docs live in `docs/` — some describe removed features (URL safety, analytics); treat database/env/MDX-editor docs as current.
