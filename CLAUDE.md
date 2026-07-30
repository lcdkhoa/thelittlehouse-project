# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

> This is a **Coursera-style course platform** (Course → Module → Lesson) with Better Auth + RBAC, a
> Tiptap block editor, and a course player. It grew out of an old "Learning notes" blog whose `Learning`
> module (MDX notes + editor + `/learning` routes + `learning` table) has been **fully removed** — this
> file no longer documents it. Summary last reconciled **2026-07-15**; always confirm against the
> canonical docs, which are authoritative:
>
> - `docs/learning-platform-redesign.md` — vision, architecture, phased roadmap (the North Star; §9 now just points to the Decision Log).
> - `docs/changelogs.html` — the **Decision Log** (D-01 → **D-207**), a self-contained searchable/filterable page; data lives in its `DECISIONS[]` array (one object per line). This is the always-update record for decisions. **Don't read the whole file** (~100k tokens, mostly decision text): `grep` a specific `D-###`, or `Read` the last ~20 lines for recent entries; **append** by `Edit`ing the `];` tail — no full read needed.
> - `docs/auth.md` — Better Auth, RBAC, email adapter.
> - the `learning-platform` skill (`.claude/skills/learning-platform/`).
> - `docs/html/` + `docs/md/` — Vietnamese "blueprint" doc set (see **Blueprint documentation** below).

## Overview

A **course-platform** web app built with **Next.js 16 App Router**, React 19, MUI 9 (with Emotion), TypeScript, and Prisma 7 on PostgreSQL (Supabase). Structure is **Course → Module → Lesson** (reading/video/quiz/discussion); reading bodies are Tiptap block JSON in Cloudflare R2. Auth is **Better Auth** (roles admin/teacher/student). Teachers author under `/teach`; learners use the course player at `/courses/[slug]` with module gating (password/schedule) and progress tracking. Deploys to Vercel automatically when a PR is merged to `master`.

The root route `/` redirects to `/courses`. The site header has no nav menu: logo, clock widget, search, my-learning, notification bell, language toggle, and an auth control (sign-in / account menu) — no theme toggle (the app is light-only, D-157).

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
npm run db:seed          # Seed via prisma/seed.ts (tsx) — categories, plans/features/prices, admin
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
- Cloudflare R2 vars (`CLOUDFLARE_R2_*` / `CLOUDFLARE_API_TOKEN`) — required for lesson/assignment content bodies. See `src/utils/cloudflare-bucket.ts` for how the S3 credentials are derived.

## Architecture

### Content model: DB metadata + R2 bodies

Content is split across two stores, and this split is central:

- **PostgreSQL (via Prisma)** holds metadata for all platform entities. See `prisma/schema.prisma` (the authoritative list — verify against it, not this summary). Models, grouped:
  - **Subscription / entitlements & billing**: `Plan`, `Feature`, `PlanFeature`, `PlanPrice`, `Discount` (codes + AUTO campaigns, D-153/160), `Order`, `SubscriptionEvent`.
  - **Auth**: `User`, `Account`, `Session`, `Verification`, `DeviceLoginRequest`.
  - **Course platform (core)**: `Category`, `CourseSeries`, `Course`, `CourseFavorite`, `CourseInvite`, `CourseSetting`, `Module`, `Section`, `Lesson`, `Enrollment`, `LessonProgress`, `LessonNote` (notes/highlights), `DiscussionMessage`, `ModuleUnlock`.
  - **Quizzes & question bank**: `Quiz`, `Question`, `QuestionOption`, `QuizAttempt`, `BankQuestion`, `BankQuestionOption` (teacher-owned cross-course bank, D-137).
  - **Assignments & gradebook** (D-136): `Assignment`, `Submission`.
  - **Class & communication** (D-139): `CourseTeacher` (co-teachers), `LiveSession`.
  - **Certificates**: `CourseCertConfig`, `Certificate`, `CertRevocationRequest`.
  - **Ops**: `AdminAuditLog` (unified audit log — carries a `resource` discriminator since D-156; the old `CourseBackupAuditLog` was folded in), `Notification`, `NotificationReceipt`, `NotificationPreference`.
    Tables live in the dedicated `littlehouse` Postgres schema (the database is shared with another app), mapped via `@@schema("littlehouse")` and `@@map(...)`.
- **Cloudflare R2** (S3-compatible, via `src/utils/cloudflare-bucket.ts`) holds the actual lesson bodies as **Tiptap/ProseMirror JSON** at `courses/<courseId>/lessons/<lessonId>.json` (`src/utils/lesson-content.ts`) — _not_ MDX. The DB row is the source of truth for _which_ lessons exist; R2 is the source of truth for reading-lesson _content_. Assignment submissions and other uploads live in R2 too.

### Subscription / entitlements & Billing

Tier is **independent of role**: role = what your job allows; tier = which features a plan unlocks. Three hierarchical plans (`free` → `premium` → `ultra`) are stored in `Plan`/`Feature`/`PlanFeature` (DB-driven, 60s TTL cache). Features are **typed** — each has a `valueType` of `boolean | number | enum`, and per-plan values live in `PlanFeature` (`enabled` for booleans, `value` for number/enum), all admin-editable. The **single source of truth in code** is the registry `FEATURE_REGISTRY` in `src/configs/features.ts` (key + type + fail-closed default + `category`); `FEATURES` string keys derive from it. Feature **display metadata is code-owned**: `category` is a typed **`FeatureCategory` enum** (Teaching/Authoring/Learning/Account/Customize/Support, ordered by `FEATURE_CATEGORY_ORDER`) and user-facing names/group labels live in **i18n** (`features.names.*`, `features.category.*`) — the DB `Feature` row's `name/icon/order/category` columns are legacy/unused by the UI. Accordingly `/admin/plans` has **no Add/Edit/Delete-feature UI** (features are code-defined): it shows a **read-only, category-grouped value matrix** that only edits per-plan values. The catalog's feature **set** is built from `FEATURE_REGISTRY` (not the DB rows) in `getCatalog`, so a feature that is deleted/disabled/renamed in the DB degrades to its registry default (the free baseline) instead of vanishing and failing a numeric gate to `0`. The DB owns only per-plan values + display metadata; the admin API (`DELETE /api/admin/features/[id]`) **refuses to delete a feature whose key is in the registry** (409), and `npm run test:features` (`scripts/check-feature-sync.ts`) guards registry↔seed drift. The pure resolver is `src/lib/entitlements-core.ts` (`resolveValue`/`hasFeature`, admin gets the most-generous value). Server accessors in `src/lib/entitlements.ts`: `requireFeature` (boolean gate), `getLimit` (number), `getFeatureValue` (enum), `requireWithin(req, key, current)` (quota gate → `FEATURE_LOCKED` with `limit`/`current`), plus `getLimitForTier(tier, key)` for Better Auth hooks. For a route gated by a single static boolean feature, prefer the `withFeature(key, handler)` HOF (`src/lib/with-feature.ts`) — it runs the gate before the handler and routes errors through `handleApiError`, e.g. `export const POST = withFeature(FEATURES.X, async (req, { params }) => {…})`. Quota gates (`requireWithin`) stay inline since they need a runtime count. Client: `<FeatureGate>` (`src/components/FeatureGate/`) and `useFeature` / `useLimit` / `useFeatureValue` from `EntitlementProvider` (actor-scoped). **Owner-tier client gates (D-219):** any authoring gate the server resolves on the course-**OWNER's** tier (`requireFeatureForTier`) must use `useOwnerFeature`/`useOwnerLimit` from **`OwnerEntitlementContext`**, NOT the actor's `useFeature` — else a co-teacher whose tier differs from the owner sees the wrong padlock (locked though the server would accept, or unlocked then 403 on save). The `/teach` lesson & course pages seed it from an owner-tier `buildSnapshot` (via `getLessonContext`/`getCourseOwner`). Currently owner-scoped in the client: QuizEditor's `quiz_media`/`interactive_chart`/`interactive_classification`/`question_groups`/`quiz_random_pool` and CourseEditor's `module_access_lock`; `quiz_import_docx` and CourseEditor's two `customize_appearance` controls (accent picker + background picker) stay **actor**-scoped by design — both edits are owner-only server-side, so the actor is the owner. **Rule:** never read `user.tier` directly outside the entitlement layer and never gate on a raw string — always a `FEATURES`/registry key through an accessor. `admin` role bypasses tier checks. The device-session limit (`device_limit`, free 2 / premium 5 / ultra 10) is a numeric feature resolved through this system (`src/lib/auth-server.ts`). Other gated features (Phase 2): `max_students_per_course` (enrollment cap by **course-owner** tier — a plain 403, not an upsell, `enroll` route), `quiz_retries` (per-plan attempts, backed by the `QuizAttempt` model, enforced in `quiz/submit` for QUIZ lessons only), `autosave` (boolean, client `LessonEditor`), `quiz_import_docx` (boolean, docx import route + button), `priority_support` (display-only), `max_private_courses` (number, free **0** / premium 30 / ultra 1000; `requireWithin` when a course flips **into** `PRIVATE` — `POST /api/courses` + `PATCH /api/courses/[id]`), `module_access_lock` (boolean, premium+; `requireFeature` when a module sets a password or scheduled window — module create/update routes; clearing is never gated), `customize_appearance` (boolean, premium+, category **Customize**; gates the course accent **and** the player's content background. Both are **owner-only** columns on `Course` (`accentKey`, `bgType`/`bgColor`/`bgImage` — the background moved off the per-learner `CourseSetting` row in D-278), both written through `PATCH /api/courses/[id]`, and both gated on the **actor** via `requireFeature` + `useFeature` — which is safe precisely because the route restricts the change to the owner, so actor tier _is_ owner tier (admin bypasses both). Turning a background on is gated; setting `bgType: "none"` never is, so a lapsed owner can always clear it. Learners cannot set a background at all — `PUT /api/courses/[id]/settings` now carries no gated field and is plain free reading prefs). Client lock badges use the shared `ModernPremiumFeature` (`src/components/ModernPremiumFeature/`) + `useFeature`/`useLimit`. Public pricing page at `/pricing` renders typed values (monthly prices only — the yearly toggle was deferred; prices sourced from `PlanPrice`). **The current registry (`src/configs/features.ts`) also gates, all resolved on the course-OWNER's tier via `requireFeatureForTier` unless noted:** `quiz_media` (bool — media on quiz Q/A, D-140), `interactive_chart` (bool — CHART questions, D-141), `course_certificate` (bool — issue completion certificates), `max_assignments_per_course` (number 2/20/∞) + `grading_rubric` (bool) + `gradebook_export` (bool, Ultra) [Phase 11], `question_bank_size` (number 50/500/5000) + `quiz_random_pool` (bool) [Phase 12], `co_teachers_per_course` (number 0/1/5) + `live_sessions` (bool) + `announcement_email` (bool, Ultra) [Phase 13], `course_backup_restore` (bool, Ultra-only, owner-only — not co-teachers), and `quiz_proctoring` (bool, premium+; D-182 — per-course `CourseProctorConfig` enabling clipboard poisoning + tab-away tracking + a retyped-pledge overlay + per-question timing, reported in the gradebook. Gated **only when enabling** — the disable path is never gated so a downgraded owner can always turn it off — and `getProctorPolicy` does not re-check the owner's tier, so already-enabled courses stay proctored until the owner disables them). Phase 14's `ai_generations_per_month` is specced but **not yet in the registry**. `src/configs/features.ts` is the authoritative list; `category` is the typed `FeatureCategory` enum (Teaching/Authoring/Learning/Account/Customize/Support).

**Billing Integration:** Three provider adapters exist in `src/lib/payments/` (`MOMO`, `VNPAY`, `VIETQR`). **The live flow is `VIETQR`: a self-rendered VietQR QR on the internal `/order` page + manual admin confirmation via `PATCH /api/admin/orders/[orderCode]/status` (see Decision Log D-114). MoMo/VNPay (signed gateway redirect + verified IPN) are implemented but hidden in the UI pending business registration.** Checkout requests (`POST /api/payments/checkout`) generate a signed gateway redirect URL for MoMo/VNPay, or an `/order` redirect + admin email for VietQR. Gateways communicate status asynchronously via verified IPN webhooks (`POST /api/payments/[provider]/ipn`), which act as the source of truth, updating `Order` status atomically within a transaction to prevent double-fulfillment. The user's tier is extended (`tierExpiresAt`) with proration logic (Google Play `IMMEDIATE_WITH_TIME_PRORATION` rules converting leftover value to bonus days at daily rate `monthly / 30`) or immediately downgraded (non-payment, credit-converting days extension). Daily cron (`GET /api/cron/subscriptions`, Vercel Cron endpoint) runs to expire user tiers and alert them 7 days prior. Active plan info, proration previews, and order history are rendered under `/account/payment` (detail at `/account/subscription`). An admin may grant a tier without an order **only** via `PATCH /api/admin/users/[id]/tier` (`{ tier, months }` → `grantTierByAdmin`, audited); `tier` is deliberately **not** in `adminUpdateUserSchema`, so a grant always sets `tierExpiresAt` and can never be perpetual (D-184). See specs at `docs/superpowers/specs/2026-06-30-payment-integration-design.md` (payment integration adapter and lifecycles) and `docs/superpowers/specs/2026-07-01-payment-integration-fe-design.md` (front-end payment integration).

**Discounts (D-153/160):** the `Discount` model backs both admin-managed **CODE**s (applied at checkout) and **AUTO** campaigns (auto-applied, strikethrough pricing + `CampaignBadge` countdown). Pure core `src/lib/discount-core.ts`; **no stacking** (best-for-buyer wins), 1000đ floor, redemption consumed at PENDING→PAID inside `applySubscriptionForOrder`. `Order.amount` stays the final payable amount (VietQR/IPN exact-match untouched); `originalAmount`/`discountAmount`/`discountId` are snapshot columns. Admin CRUD at `/admin/discounts`.

### Platform capabilities beyond the core (Phases 11–15)

Shipped since the original roadmap (see the Decision Log for each; specs under `docs/superpowers/specs/2026-07-04-phase-*`):

- **Assignments & gradebook (Phase 11, D-136):** `ASSIGNMENT` lesson type with text/file submissions in R2 (`Assignment`/`Submission`), teacher grading + rubric + feedback, per-course gradebook (teacher matrix + student view, CSV export). Since **D-256** an assignment may instead carry a list of writing questions (`Assignment.questions`: prompt + short/long box + word limits + points + sample answer), which **replace** the rubric as the grading breakdown (the two are mutually exclusive) and are scored per question via `Submission.rubricScores` matched on `questionId`. The R2 body is then `{ answers: { [questionId]: string | doc } }` — the legacy bare-doc shape still reads fine. Sample answers never travel with the config: they come from `GET /api/lessons/[id]/assignment/hints`, unlocked only once the student has submitted or submissions are permanently closed. Pure helpers (word count, both body shapes, hint stripping, unlock rule) live in `src/lib/assignment-questions.ts`. Every `ASSIGNMENT` lesson is guaranteed an `Assignment` row (**D-255**) — without one the player used to hide the submit form silently.
- **Question bank & exams (Phase 12, D-137):** teacher-owned cross-course bank (`BankQuestion`/`BankQuestionOption`, copy-on-use snapshots), quiz random pool + shuffle + time limit, docx→bank import.
- **Class & communication (Phase 13, D-139):** per-course announcements (COURSE-audience notifications), **co-teachers** (`CourseTeacher` + team-aware `requirePermission` — owner-only allowlist to invite, `courseTeamRole` gates on `status==="ACCEPTED"`), live-session schedule (`LiveSession`, `publishAt` reminders).
- **Course overview & series (Phase 15, D-147):** Coursera-style overview landing at `/courses/[slug]` (hero + Enroll CTA, tabs, instructor card); the **player moved to `/courses/[slug]/learn`**. PUBLIC-course overview + `/instructor/[id]` profile are anonymous-accessible (middleware allowlist + loader RBAC). `CourseSeries` is a light owner-only shelf.
- **Certificates:** owner-issued branded completion certificates (`CourseCertConfig`/`Certificate`/`CertRevocationRequest`), gated by `course_certificate` on the owner's tier.
- **Course backup & restore (D-155, Ultra, owner-only):** owner downloads a single JSON snapshot of authored content (no learner data) and restores via **ID-preserving diff-sync in one transaction** (`src/lib/course-backup-*.ts`) — never delete-then-recreate (would cascade-wipe `LessonProgress`/`QuizAttempt`/`Submission`). Rate-limited; audited into `AdminAuditLog` (`resource="course_backup"`), viewable at `/admin/audits`.
- **AI-assisted authoring (Phase 14, D-135):** specced (draft-only quiz/summary generation via `src/lib/ai/` + Anthropic API, `ai_generations_per_month` quota) but **not yet implemented**.

### Multi-brand white-label (D-154)

One app/DB/codebase serves multiple brands (a paying customer is just an Ultra teacher with a different skin). Brand registry is **code-owned** in `src/brands/` (`types.ts`/`registry.ts`/`nha-nho.ts`/`hoc-vui.ts`/`server.ts`/`BrandContext.tsx`) — pure data, no write API. Resolved by `Host` header through an exact allowlist in `src/proxy.ts` (sets `x-brand`; unknown host → default). Server reads via `getRequestBrand()`, client via `BrandProvider`/`useBrand()`. `User.brandId` is captured server-side in Better Auth's `databaseHooks.user.create.before`. Auth emails rewrite the origin link to the brand's host; certificates take the brand of the **course owner**. `flags.billing:false` hides `/pricing`/`/upgrade`/`/account/payment` for a customer brand (hygiene only — server RBAC/billing unchanged). Operationally, a new domain must be added to Vercel + Better Auth `trustedOrigins` or login CSRF-fails. Spec: `docs/superpowers/specs/2026-07-06-multi-brand-white-label.md`.

### Bilingual content

Localizable text fields may be plain strings **or** `{ en, vi }` (`LocalizedString`). Use `resolveLocale(field, locale)` from `src/utils/resolve-locale.ts` to read them — never index a field directly. Locale is a client preference stored in `localStorage` via `LocaleContext` (`en` default). (Distinct from and unrelated to the per-brand/i18n `features.*` label strings.)

### API routes

Route handlers live in `src/app/api/**/route.ts`:

Top-level route groups: `account`, `admin`, `auth`, `bank`, `classes`, `class-invites`, `courses`, `cron`, `device-link`, `discussion`, `lessons`, `media`, `modules`, `notes`, `notifications`, `payments`, `sections`, `series`, `sessions`, `submissions`, `teacher-invites`. Representative endpoints:

- **`/api/courses`** (+ `/[id]`, `/[id]/enroll`, `/[id]/settings`, …) — course CRUD, enrollment, per-course settings.
- **`/api/modules`**, **`/api/sections`**, **`/api/lessons`** (+ `/[id]/quiz`, `/[id]/submit`, …) — the Course → Module → Section → Lesson tree and quiz/progress writes.
- **`/api/media`** — content uploads (lesson/assignment bodies + images to R2).
- **`/api/payments/checkout`** — creates a pending order; signed gateway redirect (MoMo/VNPay) or `/order` redirect (VietQR).
- **`/api/payments/[provider]/ipn`** — verifies and processes async payment gateway callbacks.
- **`/api/cron/subscriptions`** — daily cron executing subscription expiration and 7-day warnings.

Write routes follow a consistent contract using shared helpers in `src/lib/`:

- `api-helpers.ts` — `jsonOk(data)` / `jsonError(...)` envelopes (`{ success, data }` / `{ success, error }`) and `handleApiError(err, context)` which maps `AuthError`→401/403, `ZodError`→400, Prisma `P2025`→404, `P2002`→409. Wrap every handler body in try/catch delegating to it.
- `validation.ts` — zod schemas (one per entity, `.partial()` variants for PATCH). All writes validate here before touching the DB.
- `auth.ts` — **live RBAC layer** (Better Auth). `requirePermission(req, action, resource, opts)` is the single chokepoint every write flows through: it resolves the session (401 if none), enforces role capability, and checks per-row ownership (admin bypass), throwing `AuthError`. Also exports `requireAuth`/`requireAdmin`/`getAuthContext`/`getCurrentUser`. `Resource` is the union `course | series | module | section | lesson | quiz | bank_question | assignment | submission | discussion | note | notification | user` (plus a legacy `learning` value). Keep new write endpoints routing through `requirePermission`.
- Routes that hit the DB set `export const runtime = "nodejs"` and `export const dynamic = "force-dynamic"`.

### Prisma client

`src/lib/prisma.ts` exposes a single client cached on `globalThis` to survive dev hot-reload; it uses the `@prisma/adapter-pg` driver adapter (Prisma 7 supplies the connection URL at runtime via the adapter, not in the schema). Use the pooled URL at runtime; the CLI uses `DIRECT_URL` via `prisma.config.ts`.

### Frontend conventions

- **Design system — "Nhà Nhỏ"** (warm, friendly EdTech; D-125→129), now **runtime multi-brand** (D-154) and **light-only** (dark mode fully removed, D-157). Tier-1 ramps live in `src/styles/color.ts`; **per-brand semantic values** come from the brand registry (`src/brands/*`) through `src/styles/semantic.ts` (`buildSemantic(brand)`), and `src/styles/theme.ts`'s `createBrandTheme(brandId)` (memoized) maps them into a single `light` MUI `cssVariables` theme. Since D-181 (**teacher-selectable theme skins**) the **union** of all theme fonts is declared in `layout.tsx` via `next/font/google`, each behind a stable per-font var (`--font-baloo2`/`--font-bevn`/`--font-nunito`/`--font-mono`), and **all** are attached to `<html>` (a scoped reversal of the old "only the active brand's font loads" rule); each skin's `fonts` stacks reference the specific vars it needs, and the active-skin aliases `--font-display`/`--font-body`/`--font-mono` are emitted at `:root` (host) and re-scoped per subtree. Nhà Nhỏ = **Baloo 2 + Be Vietnam Pro + IBM Plex Mono**; Học Vui Online = **Baloo 2 + Nunito**. The design spec is `docs/design_philosophy.md`. **Don't hardcode colors/sizes**; pull from `theme.palette.*` / `theme.typography.*` (which resolve to the active brand). There is no dark mode — do not add `theme.applyStyles("dark", …)` or `[data-color-scheme]` selectors.
- **Theme skins (D-181).** A **theme** (`src/themes/`) is a swappable visual **skin** (color+font+shadow+shape) decoupled from host brand **identity**. Premium+ teachers pick one from the avatar menu (`HeaderAuth`, gated on `customize_appearance`). The **root `ThemeRegistry`** (client) builds the MUI theme from the signed-in user's own resolved skin (`resolveSkinId`, fail-closed via `ThemePreferenceContext`), so the switch re-skins the **whole app** for them — header, catalog, `/teach`, page background — like light/dark. Course pages **additionally** wrap in `SkinThemeProvider` to show the **course-owner's** skin to students (overrides MUI/`--lh-*` CSS vars on the subtree). Stored on `User.themePreset` (null = host skin). `theme.ts` builds from a skin (`buildSkinTheme`/`createThemeSkin`; `createBrandTheme` is a thin wrapper). Brand **identity** (logo/name/billing/domain) always stays host.
- **MUI 9 + Emotion**. `next.config.ts` enables the Emotion compiler; `ThemeRegistry` provides the MUI `ThemeProvider` (a single light theme from `createBrandTheme` — no `ThemeContext`/toggle since D-157). Per-request brand comes from `BrandProvider` (`src/brands/BrandContext.tsx`); locale/device are React contexts in `src/contexts/` (`LocaleContext`, `DeviceContext`). Note (MUI 9): system props are removed from `Box`/`Grid`/`Stack`/`Typography`/`Link` — pass layout/style via `sx`, not shorthand props; `Drawer` uses `slotProps.paper` (not `PaperProps`); icon names ending in `Outline` were dropped in favor of `Outlined`.
- The root `layout.tsx` renders a sticky `Header` (`src/components/Header`) above a `ClientWrapper` scroll container, wrapped in the live `AuthProvider`. The header has **no nav menu**: logo + `HeaderClockWidget` (clock-only — the old weather widget and `/api/weather` proxy are gone) + `HeaderSearchBar` + `HeaderMyLearningLink` + `HeaderNotificationBell` + `HeaderLanguageToggle` + `HeaderAuth` (composed via `UtilityControls`). **There is no theme toggle** (D-157). There is no `sections` concept: `/` renders a per-brand `Landing` for anonymous visitors and redirects signed-in users to `DEFAULT_ROUTE` (`/courses`). `ClientWrapper` sets the default `document.title` via `usePageTitle` (off `SITE_TITLE`) and offsets content by the 64px header height. Header visibility rules live in `src/components/Header/visibility.ts`.
- **Auth (live)**: client-side state lives in `src/contexts/AuthContext.tsx` using Better Auth's `authClient.useSession()` / `signOut()` (not a stub); routes `/login`, `/signup`, `/account`, `/verify-email` are real; server authorization in `src/lib/auth.ts`. Email verification is required; roles are admin/teacher/student (chosen at signup, clamped so admin is never self-assignable).
- Client components reading browser state (locale, device) guard against hydration mismatch by rendering a default until `mounted` — preserve this when editing context providers.
- **Lesson authoring** uses the Tiptap **block editor** (`src/components/BlockEditor/`) under `/teach`; reading-lesson bodies serialize to ProseMirror JSON in R2 (see the content-model section) — **not MDX**. (`@next/mdx` is still enabled in `next.config.ts` so `.md`/`.mdx` may be used for static _pages_, but it no longer renders lesson content.)
- **Quiz rendering is one component.** `src/app/courses/components/QuizQuestionItem.tsx` renders **every** question type for **both** the full-page `QuizRunner` and the in-video checkpoint dialog (`VideoLessonPlayer`) — D-183 removed a second, choice-only renderer that silently dropped media/math/non-choice types. Never add a parallel question renderer; extend this one (and `GroupField`/`MatchingField`/`ClassificationField` under it). **A GROUP child is not a new type** (D-187): it renders through the _same_ per-type components as a top-level question — `FillBlankField` (`FillBlankPrompt` renders the `<n>` markers **inline**, which both validators require the prompt to carry; `FillBlankStack` is the no-marker fallback), `ChoiceOptionCard`, `MatchingField`, `ClassificationField` — and is authored through the same editor blocks (`FillBlankFields`/`MatchingFields`/`ClassificationFields`/`ChoiceOptionsFields` in `QuizEditor`). A private copy inside `GroupField`/`GroupFields` is exactly the bug D-187 fixed (a literal `<1>` in the player, no formula button in the editor). Likewise **all answer comparison** — server grading and client colouring — goes through `src/lib/quiz-grade-core.ts` (which wraps `answerMatches`); never hand-roll `trim().toLowerCase()`. **Review reveals the correct answer for EVERY type (D-216):** after grading, `QuizQuestionItem` must reveal the answer key, not just colour the learner's own answer — FILL_BLANK via `FillBlankAnswerKey`, choice/TF by marking the correct option even if un-picked, MATCHING/CLASSIFICATION via a "correct →" caption. A VIDEO lesson shows this per-question review only **after the quiz is finalized** (`VideoLessonPlayer`, guard `result.results?.length`); the mid-video checkpoint reveals nothing (retry-until-correct).
- **Math in quizzes (D-186).** Quiz text fields are plain strings carrying inline LaTeX as `$…$` / `$$…$$` — **every** answer field (choice options, fill-blank answers + variants, matching pairs, classification labels/cards) offers the formula insert in `QuizEditor`, and **every** learner-facing render must go through `MathText` (`src/components/BlockEditor/render/MathText.tsx`) — a raw `{text}` is the bug D-186 fixed. FILL*BLANK is the only type the learner \_types*: a blank whose answer key contains math is flagged via the public `mathBlanks` payload (never the answer itself) and renders `MathAnswerField` (MathLive). **All** answer comparison — server grading (`quiz-grade.ts`, `group-question.ts`) _and_ client correct/wrong colouring — must use `answerMatches` from `src/lib/math-answer.ts`; do not hand-roll `trim().toLowerCase()`. **CHART labels cannot carry math**: they are drawn in SVG `<text>`, where KaTeX's HTML cannot render.
- **`/help` is the one route group that drops `PageContainer`** (D-185): a full-bleed documentation shell (fixed left rail + content column + sticky TOC, widths in `src/components/HelpGuide/constants.ts`), content authored as per-group MDX.
- Course favorites are **server-persisted** (`ModernFavoriteButton` → `POST/DELETE /api/courses/[id]/favorite` → `CourseFavorite` model, D-133). The older `src/hooks/useFavorites.ts` is a `localStorage`-only helper (legacy).

## Blueprint documentation (`docs/html/` + `docs/md/`)

The "blueprint" doc set is a Vietnamese-language explanation of the system for the non-technical project owner — how it works, why it was built this way, and what to watch out for, so it can also serve as a reference for building a similar system from scratch. It covers 8 topics (numbered `01`–`08`) plus an index (`00-tong-quan`): database/Prisma, authentication, RBAC, enrollment, the block editor, subscription/entitlements, manual (VietQR) payment, and gateway (MoMo/VNPay) payment. **Each topic has two parallel files with the same content**: `docs/html/NN-*.html` (styled, Mermaid diagrams, analogies, FAQ — for the human owner) and `docs/md/NN-*.md` (terse, exact `file:line` references — for future Claude Code sessions). Shared CSS lives at `docs/html/assets/style.css`.

**Update policy (be sparing to save tokens).** Do **not** touch the blueprint docs for routine or small changes. Update them **only when a change is a large/structural technical shift** to a covered area — e.g. a new payment path, a new auth/RBAC model, a new schema for a covered model, or a whole new gated capability class — not for value tweaks, copy edits, a single new feature flag, refactors, or bug fixes. When you do update, change **both** the matching `docs/md/NN-*.md` **and** `docs/html/NN-*.html` in the same change (verify against real code first — grep/read, cite real `file:line`, match existing style; don't guess). The Decision Log in `docs/changelogs.html` — not the blueprint — is the always-update record for decisions; `docs/*.md` and `docs/superpowers/` remain the deeper technical sources.

## Testing

> **▶ ĐÃ NỐI LẠI (owner, 2026-07-29):** giai đoạn tạm dừng test (2026-07-25 → 2026-07-29) **kết
> thúc**. Code mới **phải kèm test** trở lại. Đổi lại, ngưỡng hạ xuống: **chỉ cần ~70% coverage
> trên phần code mới** là đủ để merge (trước là ~80%/90%). Mỗi **đợt maintain** sau này sẽ **nâng
> dần** tỉ lệ bao phủ — 70% là sàn khởi động, không phải đích.

Mọi thay đổi phải kèm test. **Ngưỡng cho một feature: ~70% coverage trên phần code mới là
ĐỦ để merge** (không bắt buộc kéo test tới mức `coverage-baseline.json` cho từng feature) —
phần còn thiếu (inline-arrow, catch-block, nhánh hiếm) được phép **top-up ở đợt maintain sau**
(D-234, hạ ngưỡng 2026-07-29). Vẫn KHÔNG được hạ `coverage-baseline.json` hay floor trong
`vitest.config.ts`: bank là mục tiêu aspirational, giữ nguyên; chỉ ngưỡng **cho từng feature** mới
hạ. Nợ test là nợ hoãn, không phải nợ xoá.

- **File mới** trong `src/lib/`, `src/utils/`, `src/app/api/**`, `scripts/` ⇒ **phải** có `.test.ts`
  cùng thư mục. Component mới **có logic** (state / nhánh / handler) ⇒ **phải** có `.test.tsx`.
  Component thuần presentational (chỉ props → JSX, không nhánh) được miễn.
- **Bug fix** ⇒ **phải** kèm test tái hiện bug, viết TRƯỚC khi sửa, và phải thấy nó ĐỎ trước rồi
  mới xanh (`superpowers:test-driven-development`). Không có test đỏ ⇒ chưa chứng minh được là bug.
- **Coverage: floor cứng 90% cả 4 metric** trong `vitest.config.ts` là ngưỡng **toàn repo**, giữ
  nguyên — không đụng vào. `coverage-baseline.json` (hiện ~95.6% branches) là **bank aspirational**
  — `npm run test:coverage:ratchet` báo khi tụt dưới bank, nhưng từ D-234 **KHÔNG còn là cổng chặn
  merge cho từng feature**: một feature đạt **~70%** trên code mới là đủ (2026-07-29), phần dôi
  top-up ở đợt maintain sau. **Tuyệt đối không hạ `coverage-baseline.json` hay floor để làm xanh**
  (bank chỉ đi lên khi có đợt top-up thật sự nâng số đo, không bao giờ re-bank xuống). Đọc theo
  **branches** — metric chặt nhất.
- Thêm key `FEATURE_REGISTRY` ⇒ vẫn theo D-200: registry + seed + `features.names` ở **cả** vi & en.
- **Test theo HÀNH VI, đủ mọi ROLE (bắt buộc, chuẩn ngành — D-213).** Bất kỳ đơn vị nào
  (route/component/lib) mà hành vi **rẽ theo vai trò** — `student` / `teacher` (owner) /
  **co-teacher** (ACCEPTED, D-139/203) / `admin` — hoặc theo **chế độ** (preview vs real attempt,
  locked vs unlocked, owner-tier vs actor-tier) thì test **phải phủ TỪNG nhánh đó**, không chỉ nhánh
  "happy" một role. Assert **hành vi quan sát được** (payload trả ra, cái người dùng thấy/không thấy,
  副 effect), KHÔNG assert lời gọi mock hay chi tiết triển khai. Quy tắc ra đời sau bug quiz-render
  (D-213): học sinh (exam-serve) và giáo viên (preview) đi **hai đường code khác nhau** → ảnh đề bài
  bị rớt và đồng hồ hiển thị khác chỗ, mà test cũ chỉ phủ đường giáo viên nên không bắt được. Khi hai
  role phải cho **cùng một hành vi**, viết một test **so cả hai đường tới cùng kết quả**; khi khác
  nhau có chủ đích, có test riêng chốt đúng sự khác biệt đó. Điểm cần soi: server strip/serve theo
  role, gate mở/khoá, gate resolve trên **tier của owner chứ không phải actor** (co-teacher!), chrome
  hiển thị theo role.
- `npm run test:new-files` (chạy tự động qua `Stop` hook) cảnh báo file source mới thiếu test.
- Gotcha đã biết, đừng khám phá lại: `QuizEditor.test.tsx` / `CourseEditor.test.tsx` có test
  save-flow flaky sẵn; `format:check` báo ~873 file do CRLF; `.next/dev/types` cũ làm
  `tsc --noEmit` bỏ qua semantic check toàn repo (D-200).

## Conventions

- **KHÔNG BỊA CODE. Có chứng cứ mới được làm.** Mọi khẳng định về hành vi của code phải dựa trên
  thứ vừa **đọc tận mắt** trong repo hoặc `node_modules` — không suy từ trí nhớ, không "chắc là
  MUI/Prisma/Next làm thế". Chưa xác minh được thì **đọc file / grep / chạy thử trước**, hoặc nói
  thẳng là chưa chắc; tuyệt đối không đoán rồi viết như sự thật. Không tự ý làm phần việc chưa có
  căn cứ hay chưa được chốt.
- **Tự phản biện như một QA khó tính.** Sau khi viết xong, đọc lại code bằng con mắt đi tìm lỗi,
  không phải đi tìm sự đồng thuận: hành vi **ẩn** (prop bị component cha `cloneElement` bơm vào,
  default của schema, thứ tự CSS/override, giá trị `null` vs `undefined`), **edge case** (rỗng, 0,
  âm, quá dài, trùng, mất mạng, double-click, unmount giữa chừng), và **mọi nhánh vai trò**
  (student / teacher-owner / co-teacher / admin). Nêu ra rủi ro đã thấy kể cả khi không sửa —
  im lặng cho qua là vi phạm quy tắc này.
- **LUÔN thi hành plan bằng Inline Execution — KHÔNG dùng subagent.** Khi một plan đã viết xong và
  tới lúc làm, dùng `superpowers:executing-plans` (làm tuần tự trong phiên, dừng ở checkpoint để
  owner xem). **Không** dùng `superpowers:subagent-driven-development`, và **đừng hỏi lại "chọn cách
  nào"** — mặc định là Inline. Lý do: subagent bắt đầu từ ngữ cảnh trắng nên phải suy lại những thứ
  phiên này đã **xác minh tận mắt**; nó không biết chứng cứ nào đã đọc, nên đúng cái nó dễ làm nhất
  là **bịa code** và bỏ sót nhánh vai trò — hai thứ hai quy tắc trên tồn tại để chặn.
- **Hai quy tắc trên áp cho TỪNG TASK khi thi hành, không phải chỉ khi viết plan.** Mỗi task xong,
  trước khi commit: tự soi hành vi **ẩn** + **edge case** + **đủ 4 vai** (student / teacher-owner /
  co-teacher ACCEPTED / admin), và nói ra rủi ro đã thấy kể cả khi không sửa. Gặp chỗ chưa có chứng
  cứ (tên cột, tên quan hệ Prisma, hành vi thư viện, số liệu dữ liệu thật) thì **đọc/grep/truy vấn
  trước**, hoặc dừng hỏi owner — không đoán rồi viết như sự thật, không "tự ý làm nốt cho xong".
- **Reuse shared components — don't duplicate.** Before creating a new common/shared component (anything under `src/components/`, e.g. a `Modern*` primitive), search `src/components/` for one that already does the same or a similar job. If a suitable one exists, use it. If it's _almost_ right but missing something or needs customization, **extend that component (e.g. add a prop) and ask the user before doing so** — do not fork a near-duplicate. (Added after a redundant `ModernTooltip` was created alongside the existing `ModernHelpTooltip`.) For date/time input use the shared **`ModernDateTimePicker`** (`src/components/ModernDateTimePicker/`, D-161) with a `mode` of `datetime`/`date`/`time`/`range` — do **not** add native `<input type="datetime-local|date|time">` (all were migrated away). For on/off switches use the shared **`ModernToggle`** (`src/components/ModernToggle/`, D-285) with `label` (nó tự bọc `FormControlLabel` + bù spacing) và `size="small"` khi cần hàng dày — **không** import `Switch` của MUI nữa (toàn bộ đã migrate; `ModernToggle` là nơi duy nhất còn import nó).
- Path alias `@/*` → `src/*`.
- Server-only modules import `"server-only"` at the top (e.g. `src/lib/auth.ts`, `src/lib/course-access.ts`, the `cert-*`/`course-backup-*` libs) — don't import these into client components.
- Prettier + ESLint (flat config, `eslint.config.mjs`) are the source of truth for style. Run `npx prettier --write` **on just the files you changed** before committing — **never `npm run format`**, which reformats the whole repo (~873 files churn from CRLF and buries the real diff). Keep `npm run lint` and `npm run build` green before finishing a change.
- Additional feature docs live in `docs/` and `docs/superpowers/specs/` — some older ones describe removed features (URL safety, analytics, the Learning/MDX module); when in doubt, `docs/learning-platform-redesign.md` (North Star) + `docs/changelogs.html` (Decision Log) are the current source of truth.
- **Git commits.** Author every commit as `lcdkhoa <lcdkhoa@hotmail.com>` and do **NOT** add any `Co-Authored-By:` trailer (no Claude/agent co-author line). This overrides the default agent behaviour of appending a co-author.

## Session close-out (bắt buộc mỗi phiên)

Trước khi kết thúc một phiên có thay đổi đáng kể (code/quyết định/tiến độ), **luôn** cập nhật cả hai:

1. **Decision Log** (`docs/changelogs.html`) — thêm một object `D-<n>` mới vào **cuối** mảng
   `DECISIONS[]` bằng cách `Edit` phần đuôi `];` (không cần đọc cả file ~100k token; trang tự sort
   newest-first theo ID) cho **mọi quyết định kiến trúc/hành vi/quy ước**
   hoặc mốc hoàn thành một mảng việc; đảo quyết định cũ bằng một entry thay thế (đặt `"reverses": true`,
   không sửa lịch sử). `decision`/`notes` nhận Markdown inline (`**bold**`, `` `code` ``, `$LaTeX$`).
   Chỉ bug-fix/coverage/refactor thuần, không đổi quyết định thì được bỏ qua Decision Log. Cập nhật doc
   thiết kế liên quan trong cùng thay đổi để docs không lệch code.
2. **MEMORY.md** (auto-memory, `…/memory/`) — thêm/cập nhật một dòng chỉ mục cho những gì **không suy ra
   được từ repo**: mốc tiến độ epic, quyết định của owner, hướng đi tiếp theo, gotcha mới. Theo nguyên tắc
   "tiết kiệm": KHÔNG lưu thứ code/git/Decision Log đã ghi; gộp vào memory sẵn có thay vì tạo trùng.

Nói ngắn: **quyết định → Decision Log; trạng thái/định hướng phiên → MEMORY.md.** Đừng đóng phiên mà bỏ trống cả hai.

## Tra cứu codebase

Dùng thẳng `Grep` / `Glob` / `Read`. **Không dùng graphify cho repo này** — đã đo và gỡ ngày
2026-07-29 (D-286): nó tốn token gấp ~8× grep cho cùng câu hỏi mà trả về sai, `explain` hỏng với
câu hỏi khái niệm, và index lệch pha ngay trong phiên đang sửa code nên còn gây hiểu nhầm.
