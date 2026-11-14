# AGENTS.md

This file provides guidance to Codex and other coding agents when working with code in this repository.

> **What this product actually is — read before designing anything.** A **teacher-run LMS shaped
> like Moodle**, wearing a **Coursera-shaped learner skin**, sold as **SaaS to individual teachers**.
> The three layers answer different questions — never infer one from another:
>
> - **Teaching & assessment = Moodle.** Teachers run _classes_ (`Class`/`ClassMembership`; every
>   course auto-gets one `OPEN` self-study class plus 0..n `MANAGED` rosters) and work a gradebook:
>   assignments + rubrics, a cross-course question bank, quiz attempts/pools/time limits,
>   proctoring, restrict-access (password/schedule), co-teachers, announcements, live sessions,
>   course backup & restore. Roster is **invite-based**: a teacher admits only already-enrolled
>   students; unknown emails become a `ClassInvite` the student must accept.
>   Decided in `docs/superpowers/specs/2026-07-29-class-cohort-management-design.md` §2:
>   _"mô hình Moodle/LMS … **không** theo mô hình MOOC/Coursera"_.
> - **Learner surface = Coursera.** Public catalog, overview landing + Enroll CTA, the `/learn`
>   player (module rail, progress checks), notes/highlights, series, certificates. This is
>   **presentation**, not the product model — don't reason about capability from it.
> - **Commercials = neither.** Tiers (free/premium/ultra), **seats**, per-course caps — SaaS
>   constructs Moodle has no concept of. See the `entitlements` skill.
>
> **When the two models disagree, Moodle wins.** Worked example — _capacity_: the Coursera answer is
> cumulative sign-ups, the Moodle answer is a concurrent roster. **D-288 deleted the 30-day enrolment
> window; seats are now members of ACTIVE `MANAGED` classes.** The class spec called the old cap
> _"mảnh Coursera cuối cùng còn sót lại"_.
>
> Corollary — **the teacher is sovereign inside their own class.** Don't invent restrictions on a
> teacher's own course/class in the name of "self-paced learners"; e.g. module scheduling applies to
> **every** learner, not just managed cohorts (`computeModuleLock` takes no class kind — D-307).
>
> Structure is Course → Module → Lesson, with Better Auth + RBAC, a Tiptap block editor, and a
> course player. (A legacy `learning` value survives in the RBAC `Resource` union; the old MDX
> "Learning notes" module itself is fully removed.) Always confirm against the canonical docs,
> which are authoritative:
>
> - `docs/learning-platform-redesign.md` — vision, architecture, phased roadmap (the North Star; §9 now just points to the Decision Log).
> - `docs/changelogs.html` — the **Decision Log** (D-01 → **D-412**), a self-contained searchable/filterable page; data lives in its `DECISIONS[]` array (one object per line). This is the always-update record for decisions. **Don't read the whole file** (~100k tokens, mostly decision text): `grep` a specific `D-###`, or `Read` the last ~20 lines for recent entries; **append** by `Edit`ing the `];` tail — no full read needed.
> - `docs/auth.md` — Better Auth, RBAC, email adapter.
> - the `learning-platform` skill (`.agents/skills/learning-platform/`).
> - `docs/html/` + `docs/md/` — Vietnamese "blueprint" doc set (see **Blueprint documentation** below).
> - `docs/agent-handbook/` — sổ tay cho agent **không phải Claude** (Antigravity…): `ANTIGRAVITY.md` (vai implementer, vòng lặp task, cổng, khi nào dừng hỏi) + `PROJECT_MEMORY.md` (bản chụp memory ngoài repo). Agent đó đọc hai file này trước Task 0 của mọi plan (D-420).

## Overview

A **course-platform** web app built with **Next.js 16 App Router**, React 19, MUI 9 (with Emotion), TypeScript, and Prisma 7 on PostgreSQL (Supabase). Structure is **Course → Module → Lesson** (reading/video/quiz/discussion); reading bodies are Tiptap block JSON in Cloudflare R2. Auth is **Better Auth** (roles admin/teacher/student). Teachers author under `/teach`; learners use the course player at `/courses/[slug]` with module gating (password/schedule) and progress tracking. Deploys to Oracle Cloud (Docker Compose) via GitHub Actions — triggered by pushing a **tag matching `*-v*`** (e.g. `prod-v1.8.2-2026`) or a manual `workflow_dispatch`, NOT by pushing a branch; the workflow SSHes in and runs `deploy/deploy.sh <ref>`, which checks the ref out on the box and passes it as `NEXT_PUBLIC_APP_VERSION` (the version string in the avatar menu).

The root route `/` redirects to `/courses`. The site header has no nav menu: logo, clock widget, search, my-learning, notification bell, language toggle, and an auth control (sign-in / account menu) — no theme toggle (the app is light-only, D-157).

## Commands

Scripts live in `package.json` (`dev`/`build`/`lint`/`format`, the `db:*` Prisma set, the `test:*`
Vitest + Playwright set). Two things that block are **not** guessable from there:

- `npm run build` — if types fail on stale routes (e.g. a removed route still referenced), delete
  `.next` and rebuild.
- After editing `prisma/schema.prisma`, run `npm run db:generate` (and a migration) before relying
  on the client types.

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

- **PostgreSQL (via Prisma)** holds metadata for all platform entities. `prisma/schema.prisma` is the
  authoritative list — read it, don't rely on a summary. Tables live in the dedicated `littlehouse`
  Postgres schema (the database is shared with another app), mapped via `@@schema("littlehouse")`
  and `@@map(...)`.
- **Cloudflare R2** (S3-compatible, via `src/utils/cloudflare-bucket.ts`) holds the actual lesson bodies as **Tiptap/ProseMirror JSON** at `courses/<courseId>/lessons/<lessonId>.json` (`src/utils/lesson-content.ts`) — _not_ MDX. The DB row is the source of truth for _which_ lessons exist; R2 is the source of truth for reading-lesson _content_. Assignment submissions and other uploads live in R2 too.

### Subscription / entitlements & Billing

Tier is **independent of role**: role = what your job allows; tier = which features a plan unlocks
(`free` → `premium` → `ultra`). The **single source of truth in code** is the typed registry
`FEATURE_REGISTRY` in `src/configs/features.ts` (key + `valueType` + fail-closed default + `category`);
the DB (`Plan`/`Feature`/`PlanFeature`) owns only per-plan **values**, never the feature set.

**Invariants — these hold everywhere, no exceptions:**

- Never read `user.tier` directly outside the entitlement layer, and never gate on a raw string —
  always a `FEATURES`/registry key through an accessor (`requireFeature` / `getLimit` /
  `getFeatureValue` / `requireWithin` in `src/lib/entitlements.ts`).
- `admin` role bypasses tier checks entirely.
- **Owner-tier vs actor-tier (D-219):** any authoring gate the server resolves on the course-**OWNER's**
  tier (`requireFeatureForTier`) must use `useOwnerFeature`/`useOwnerLimit` from
  **`OwnerEntitlementContext`** on the client — NOT the actor's `useFeature`. Otherwise a co-teacher
  whose tier differs from the owner sees the wrong padlock (locked though the server would accept,
  or unlocked then 403 on save).
- A gate that **enables** a paid behaviour is checked; the **disable/clear** path never is, so a
  downgraded owner can always turn something off.

Full detail — accessor semantics, the complete gate catalog, billing/IPN/proration, discounts, and the
Phase 11–15 capabilities (assignments & gradebook, question bank, co-teachers & live sessions,
certificates, course backup/restore) — lives in the **`entitlements` skill**
(`.agents/skills/entitlements/SKILL.md`). Load it before touching any of those.

### Multi-brand white-label (D-154)

One app/DB/codebase serves multiple brands (a paying customer is just an Ultra teacher with a different skin). Brand registry is **code-owned** in `src/brands/` (`types.ts`/`registry.ts`/`nha-nho.ts`/`hoc-vui.ts`/`server.ts`/`BrandContext.tsx`) — pure data, no write API. Resolved by `Host` header through an exact allowlist in `src/proxy.ts` (sets `x-brand`; unknown host → default). Server reads via `getRequestBrand()`, client via `BrandProvider`/`useBrand()`. `User.brandId` is captured server-side in Better Auth's `databaseHooks.user.create.before`. Auth emails rewrite the origin link to the brand's host; certificates take the brand of the **course owner**. `flags.billing:false` hides `/pricing`/`/upgrade`/`/account/payment` for a customer brand (hygiene only — server RBAC/billing unchanged). Operationally, a new domain must be added to Vercel + Better Auth `trustedOrigins` or login CSRF-fails. Spec: `docs/superpowers/specs/2026-07-06-multi-brand-white-label.md`.

### Bilingual content

Localizable text fields may be plain strings **or** `{ en, vi }` (`LocalizedString`). Use `resolveLocale(field, locale)` from `src/utils/resolve-locale.ts` to read them — never index a field directly. Locale is a client preference stored in `localStorage` via `LocaleContext` (`en` default). (Distinct from and unrelated to the per-brand/i18n `features.*` label strings.)

### API routes

Route handlers live in `src/app/api/**/route.ts` — browse that tree for the current groups and endpoints.

Write routes follow a consistent contract using shared helpers in `src/lib/`:

- `api-helpers.ts` — `jsonOk(data)` / `jsonError(...)` envelopes (`{ success, data }` / `{ success, error }`) and `handleApiError(err, context)` which maps `AuthError`→401/403, `ZodError`→400, Prisma `P2025`→404, `P2002`→409. Wrap every handler body in try/catch delegating to it.
- `validation.ts` — zod schemas (one per entity, `.partial()` variants for PATCH). All writes validate here before touching the DB.
- `auth.ts` — **live RBAC layer** (Better Auth). `requirePermission(req, action, resource, opts)` is the single chokepoint every write flows through: it resolves the session (401 if none), enforces role capability, and checks per-row ownership (admin bypass), throwing `AuthError`. Also exports `requireAuth`/`requireAdmin`/`getAuthContext`/`getCurrentUser`. `Resource` is the union `course | series | module | section | lesson | quiz | bank_question | assignment | submission | discussion | note | notification | user` (plus a legacy `learning` value). Keep new write endpoints routing through `requirePermission`.
- Routes that hit the DB set `export const runtime = "nodejs"` and `export const dynamic = "force-dynamic"`.

### Prisma client

`src/lib/prisma.ts` exposes a single client cached on `globalThis` to survive dev hot-reload; it uses the `@prisma/adapter-pg` driver adapter (Prisma 7 supplies the connection URL at runtime via the adapter, not in the schema). Use the pooled URL at runtime; the CLI uses `DIRECT_URL` via `prisma.config.ts`.

### Frontend conventions

- **Design system — "Nhà Nhỏ"** (warm, friendly EdTech; D-125→129), now **runtime multi-brand** (D-154) and **light-only** (dark mode fully removed, D-157). Tier-1 ramps live in `src/styles/color.ts`; **per-brand semantic values** come from the brand registry (`src/brands/*`) through `src/styles/semantic.ts` (`buildSemantic(brand)`), and `src/styles/theme.ts`'s `createBrandTheme(brandId)` (memoized) maps them into a single `light` MUI `cssVariables` theme. Since D-181 (**teacher-selectable theme skins**) the **union** of all theme fonts is declared in `layout.tsx` via `next/font/google`, each behind a stable per-font var (`--font-baloo2`/`--font-bevn`/`--font-nunito`/`--font-plex-mono`), and **all** are attached to `<html>` (a scoped reversal of the old "only the active brand's font loads" rule); each skin's `fonts` stacks reference the specific vars it needs, and the active-skin aliases `--font-display`/`--font-body`/`--font-mono` are emitted at `:root` (host) and re-scoped per subtree — the active-skin alias `--font-mono` must never share a name with a next/font `variable` (self-reference ⇒ empty var; D-449). Nhà Nhỏ = **Baloo 2 + Be Vietnam Pro + IBM Plex Mono**; Học Vui Online = **Baloo 2 + Nunito**. The design spec is `docs/design_philosophy.md`. **Don't hardcode colors/sizes**; pull from `theme.palette.*` / `theme.typography.*` (which resolve to the active brand). There is no dark mode — do not add `theme.applyStyles("dark", …)` or `[data-color-scheme]` selectors.
- **Theme skins (D-181).** A **theme** (`src/themes/`) is a swappable visual **skin** (color+font+shadow+shape) decoupled from host brand **identity**. Premium+ teachers pick one from the avatar menu (`HeaderAuth`, gated on `customize_appearance`). The **root `ThemeRegistry`** (client) builds the MUI theme from the signed-in user's own resolved skin (`resolveSkinId`, fail-closed via `ThemePreferenceContext`), so the switch re-skins the **whole app** for them — header, catalog, `/teach`, page background — like light/dark. Course pages **additionally** wrap in `SkinThemeProvider` to show the **course-owner's** skin to students (overrides MUI/`--lh-*` CSS vars on the subtree). Stored on `User.themePreset` (null = host skin). `theme.ts` builds from a skin (`buildSkinTheme`/`createThemeSkin`; `createBrandTheme` is a thin wrapper). Brand **identity** (logo/name/billing/domain) always stays host.
- **MUI 9 + Emotion**. `next.config.ts` enables the Emotion compiler; `ThemeRegistry` provides the MUI `ThemeProvider` (a single light theme from `createBrandTheme` — no `ThemeContext`/toggle since D-157). Per-request brand comes from `BrandProvider` (`src/brands/BrandContext.tsx`); locale/device are React contexts in `src/contexts/` (`LocaleContext`, `DeviceContext`). Note (MUI 9): system props are removed from `Box`/`Grid`/`Stack`/`Typography`/`Link` — pass layout/style via `sx`, not shorthand props; `Drawer` uses `slotProps.paper` (not `PaperProps`); icon names ending in `Outline` were dropped in favor of `Outlined`.
- The root `layout.tsx` renders a sticky `Header` (`src/components/Header`) above a `ClientWrapper` scroll container, wrapped in the live `AuthProvider`. The header has **no nav menu**: logo + `HeaderClockWidget` (clock-only — the old weather widget and `/api/weather` proxy are gone) + `HeaderSearchBar` + `HeaderMyLearningLink` + `HeaderNotificationBell` + `HeaderLanguageToggle` + `HeaderAuth` (composed via `UtilityControls`). **There is no theme toggle** (D-157). There is no `sections` concept: `/` renders a per-brand `Landing` for anonymous visitors and redirects signed-in users to `DEFAULT_ROUTE` (`/courses`). `ClientWrapper` sets the default `document.title` via `usePageTitle` (off `SITE_TITLE`) and offsets content by the 64px header height. Header visibility rules live in `src/components/Header/visibility.ts`.
- **Auth (live)**: client-side state lives in `src/contexts/AuthContext.tsx` using Better Auth's `authClient.useSession()` / `signOut()` (not a stub); routes `/login`, `/signup`, `/account`, `/verify-email` are real; server authorization in `src/lib/auth.ts`. Email verification is required; roles are admin/teacher/student (chosen at signup, clamped so admin is never self-assignable).
- Client components reading browser state (locale, device) guard against hydration mismatch by rendering a default until `mounted` — preserve this when editing context providers.
- **Lesson authoring** uses the Tiptap **block editor** (`src/components/BlockEditor/`) under `/teach`; reading-lesson bodies serialize to ProseMirror JSON in R2 (see the content-model section) — **not MDX**. (`@next/mdx` is still enabled in `next.config.ts` so `.md`/`.mdx` may be used for static _pages_, but it no longer renders lesson content.)
- **Quiz rendering is one component.** `src/app/courses/components/QuizQuestionItem.tsx` renders **every** question type for **both** the full-page `QuizRunner` and the in-video checkpoint dialog (`VideoLessonPlayer`) — D-183 removed a second, choice-only renderer that silently dropped media/math/non-choice types. Never add a parallel question renderer; extend this one (and `GroupField`/`MatchingField`/`ClassificationField` under it). **A GROUP child is not a new type** (D-187): it renders through the _same_ per-type components as a top-level question — `FillBlankField` (`FillBlankPrompt` renders the `<n>` markers **inline**, which both validators require the prompt to carry; `FillBlankStack` is the no-marker fallback), `ChoiceOptionCard`, `MatchingField`, `ClassificationField` — and is authored through the same editor blocks (`FillBlankFields`/`MatchingFields`/`ClassificationFields`/`ChoiceOptionsFields` in `QuizEditor`). A private copy inside `GroupField`/`GroupFields` is exactly the bug D-187 fixed (a literal `<1>` in the player, no formula button in the editor). Likewise **all answer comparison** — server grading and client colouring — goes through `src/lib/quiz-grade-core.ts` (which wraps `answerMatches`); never hand-roll `trim().toLowerCase()`. **Review reveals the correct answer for EVERY type (D-216):** after grading, `QuizQuestionItem` must reveal the answer key, not just colour the learner's own answer — FILL_BLANK via `FillBlankAnswerKey`, choice/TF by marking the correct option even if un-picked, MATCHING/CLASSIFICATION via a "correct →" caption. A VIDEO lesson shows this per-question review only **after the quiz is finalized** (`VideoLessonPlayer`, guard `result.results?.length`); the mid-video checkpoint reveals nothing (retry-until-correct).
- **Math in quizzes (D-186).** Quiz text fields are plain strings carrying inline LaTeX as `$…$` / `$$…$$` — **every** answer field (choice options, fill-blank answers + variants, matching pairs, classification labels/cards) offers the formula insert in `QuizEditor`, and **every** learner-facing render must go through `MathText` (`src/components/BlockEditor/render/MathText.tsx`) — a raw `{text}` is the bug D-186 fixed. FILL*BLANK is the only type the learner \_types*: a blank whose answer key contains math is flagged via the public `mathBlanks` payload (never the answer itself) and renders `MathAnswerField` (MathLive). **All** answer comparison — server grading (`quiz-grade.ts`, `group-question.ts`) _and_ client correct/wrong colouring — must use `answerMatches` from `src/lib/math-answer.ts`; do not hand-roll `trim().toLowerCase()`. **CHART labels cannot carry math**: they are drawn in SVG `<text>`, where KaTeX's HTML cannot render.
- **`/help` is the one route group that drops `PageContainer`** (D-185): a full-bleed documentation shell (fixed left rail + content column + sticky TOC, widths in `src/components/HelpGuide/constants.ts`), content authored as **pre-compiled `.html` files** in `src/app/help/content/{teacher,student}/` (D-370 — fully migrated from MDX; rendered via `HelpHTMLContent`/`dangerouslySetInnerHTML`). Each `.html` file carries a `<!-- meta ... -->` comment block (title-vi/en, description-vi/en, status) parsed at build time by `src/lib/help-content.ts`; locale sections use `<section data-locale="vi|en">` wrappers.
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
- `npm run test:new-files` (chạy tự động qua `Stop` hook, `.claude/settings.json`) cảnh báo file
  source mới thiếu test. Nó chỉ soi file **chưa commit** (`git status --porcelain`) — đã commit rồi
  thì hook không thấy nữa, nên đừng coi "xanh" là bằng chứng cho lịch sử. Hook này từng bị gỡ
  2026-07-25 → 2026-08-01 (D-304), để lại **21 file bắt buộc-có-test mà chưa có** — xem D-305.
- Gotcha đã biết, đừng khám phá lại: `QuizEditor.test.tsx` / `CourseEditor.test.tsx` có test
  save-flow flaky sẵn; `format:check` báo ~873 file do CRLF; `.next/dev/types` cũ làm
  `tsc --noEmit` bỏ qua semantic check toàn repo (D-200).

### Bất biến layout — vitest KHÔNG chứng minh được (D-393)

vitest chạy trên jsdom, mà jsdom trả **0** cho mọi số đo layout. Câu hỏi quyết định của lớp lỗi
này — _"phần tử nào THẬT SỰ cuộn?"_ — không hỏi được ở đó. D-392 là bằng chứng: **8240 test xanh**
trong khi trang học bài hỏng hoàn toàn trên production.

**File CHỊU LỰC LAYOUT** — sửa nó có thể làm hỏng layout của một trang KHÁC mà không test nào đỏ.
Danh sách máy đọc được nằm ở `scripts/check-layout-guard.ts`; hiện gồm `ClientWrapper/index.tsx`,
`app/Providers.tsx`, `app/layout.tsx`, `styles/css/index.css`, `lib/player-route.ts`,
`Header/visibility.ts`, `Footer/visibility.ts`, `Footer/index.tsx`, `PlayerShell.tsx`,
`LessonPane.tsx`, `PlayerRail.tsx`, `LessonSideRail.tsx`, `Auth/AuthShell.tsx`, `AppShell/TeachShell.tsx`,
`AppShell/LearnShell.tsx`, `styles/theme.ts` (ba file cuối thêm ở đợt 1 "Lề vở", D-437).

Đụng vào bất kỳ file nào trong đó ⇒ **bắt buộc** ba việc:

1. **Chạy `npm run test:layout`** (Playwright, trình duyệt thật) trước khi merge, rồi **dán SỐ ĐO
   vào Decision Log** — không viết "đã kiểm, ổn". Trang học bài cần `LAYOUT_PLAYER_URL` trỏ tới một
   link `?share=`; **đừng commit token vào repo** (nó mở quyền xem một khoá riêng tư). Dữ liệu đo là
   khoá cố định `qa-layout`, dựng bằng `npm run seed:qa-layout` (idempotent, giữ nguyên token cũ) —
   **đừng trỏ cổng vào khoá của khách hàng**, vì khi đó cổng đỏ theo nội dung người ta sửa. Khoá này
   PRIVATE nên ẩn với khách và học sinh, **nhưng admin thấy mọi khoá** (`get-course.ts:32`), nên nó
   hiện trong danh mục của tài khoản admin — đó là chủ ý, không phải lỗi.
2. **"Chưa kiểm được vì cần đăng nhập" KHÔNG phải lý do được ship.** Link `?share=` vào thẳng trang
   học bài mà không cần tài khoản (D-233). Chính câu đó trong commit message của D-390 là chỗ D-392
   lọt lưới.
3. **Test hình-dạng-vỏ ĐỎ = lệnh đi RÀ, không phải lệnh sửa assertion.** Khi một test về hình dạng
   DOM / giá trị CSS của vỏ app đỏ lên, **cấm** sửa assertion cho khớp rồi đi tiếp: trước hết liệt kê
   mọi bề mặt đang dựa vào hình dạng cũ và đo lại từng cái. D-390 đã làm đúng cái bị cấm này —
   commit message tự ghi _"test reset-scroll đã đỏ và được sửa theo"_ — và trang học bài chết theo.

**Cầu chì** (test có tiền tố `[cầu chì]`) chốt KHAI BÁO CSS ở các mối nối đó. Nó không chứng minh
hành vi; việc của nó là **đỏ lên để buộc người ta nhìn**. Đừng xoá, đừng nới ngưỡng. Hook `Stop`
`npm run test:layout-guard` nhắc lại danh sách này khi bạn sửa file chịu lực — nhưng nó chỉ soi file
**chưa commit**, y hệt `test:new-files`.

**Cổng ở deploy (D-393):** `deploy-oracle.yml` có job `verify` (lint + typecheck + i18n + toàn bộ
vitest) và `deploy` khai `needs: verify` ⇒ **test đỏ thì không deploy**. Job `layout-smoke` chạy
`test:layout` trên host thật **SAU** khi deploy: nó báo động chứ không chặn được, vì cổng layout cần
một app đang chạy có DB mà runner CI không có DB. Chặn thật vẫn là việc chạy `npm run test:layout`
tại máy TRƯỚC khi đánh tag. `ci.yml` vẫn giữ nguyên trên `push: master` — repo merge cục bộ chứ
không qua Pull Request, nên đó là cổng tự động duy nhất giữa hai lần đánh tag.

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
- **Hai quy tắc trên áp cho TỪNG TASK khi thi hành, không phải chỉ khi viết plan.** Mỗi task xong,
  trước khi commit: tự soi hành vi **ẩn** + **edge case** + **đủ 4 vai** (student / teacher-owner /
  co-teacher ACCEPTED / admin), và nói ra rủi ro đã thấy kể cả khi không sửa. Gặp chỗ chưa có chứng
  cứ (tên cột, tên quan hệ Prisma, hành vi thư viện, số liệu dữ liệu thật) thì **đọc/grep/truy vấn
  trước**, hoặc dừng hỏi owner — không đoán rồi viết như sự thật, không "tự ý làm nốt cho xong".
- **Làm việc theo vai: agy viết code, mọi vai của Claude dùng Opus effort `high` (owner chốt
  2026-11-03, D-435, thay D-409).** Mục đích là giảm token Claude: Claude không viết code sản phẩm.
  - **Implementer = agy (Antigravity), vai Senior Developer.** Mọi việc implement và sửa lỗi sau
    review đều giao cho agy, không cần hỏi owner trước. Không dùng Sonnet hay subagent Claude để
    implement, và đừng hỏi lại "chọn cách nào". agy đọc `docs/agent-handbook/ANTIGRAVITY.md`.
  - **OrcaRouter thay agy khi chạy được (owner 2026-11-09, D-440).** Đầu việc gọi thử model free
    (`deepseek/deepseek-v4.1-flash-free`, dự phòng `z-ai/glm-5.3-flash-free`); trả lời được ⇒
    OrcaRouter là implementer, không được ⇒ quay về agy. OrcaRouter chỉ nhận một tin nhắn, không đọc
    repo, không chạy lệnh: controller gửi brief + toàn bộ file cần sửa, nhận unified diff, áp bằng
    `git apply --check --recount` (diff hỏng khung ⇒ thêm dòng `diff --git`, lệch thụt lề ⇒
    `--ignore-whitespace` rồi prettier), rồi tự chạy mọi cổng và đột biến. Controller không tự sửa
    code; diff hoặc test hỏng thì gửi lỗi lại cho OrcaRouter. Không gửi `.env*`, khoá, dữ liệu học
    sinh thật. Cách gọi bằng script đọc file từ đĩa: xem D-440.
  - **Controller = phiên Claude Opus mới nhất, effort `high`.** Controller viết spec, plan và brief,
    gọi agy, kiểm kết quả, ghi Decision Log và memory. Controller **không tự viết code sản phẩm**.
    Owner chuyển bằng `/model opus` + `/effort high`. Phiên không chạy đúng model và effort đó mà
    tới việc gọi agy ⇒ dừng, nhắc owner chuyển, không tự làm tiếp.
  - **Reviewer = một subagent độc lập, model `opus`, effort `high`, đủ 4 vai.** Controller gọi nó
    sau khi cả nhánh qua cổng, trước merge, để review `git diff master...HEAD` + spec + plan với 4 vai:
    **Tech Lead/SA** (kiến trúc, nhất quán với Decision Log, bảo mật, hiệu năng, migration);
    **PM** (đúng phạm vi đã chốt — không thiếu, không thừa; rủi ro release/deploy);
    **BA** (quy tắc nghiệp vụ + tiêu chí chấp nhận cho từng vai student / teacher-owner / co-teacher
    ACCEPTED / admin, khách `?share=`, chế độ mô phỏng); **QA** (edge case, test theo hành vi đủ vai,
    đột biến chứng minh test đỏ được, cổng layout nếu đụng file chịu lực). Mỗi finding ghi mức độ,
    `file:line` và kịch bản lỗi. Finding chặn quay lại agy. Tối đa **3 vòng** review; từ vòng 2 chỉ
    review diff vừa sửa (`git diff FIX_BASE..HEAD`), gom finding theo nguyên nhân gốc, không báo lại
    finding cũ. Hết vòng 3 mà chưa sạch ⇒ dừng, báo owner.
  - **Chuẩn bị:** agy chạy trên nhánh việc tạo từ `master`, từ cây sạch, vì agy có thể ghi đè thay
    đổi chưa commit. Commit spec và plan đã duyệt trước; commit đó là `FIX_BASE`.
  - **Gọi agy:** dùng `bin/agy-delegate` của plugin `antigravity@antigravity-for-claude-code`
    (`~/.claude/plugins/cache/antigravity-for-claude-code/antigravity/<version>/bin/`). `agy-doctor`
    phải báo `All checks passed`. Luôn dùng `--dir <repo-root> --yolo --digest --timeout <theo cỡ
task>`, chạy nền. Mặc định `--tier flash`, và chỉ dùng tier hoặc model có trong `agy models`.
    Brief trỏ tới file spec và plan, không chép nội dung. Ghi model, tier, conversation id vào ledger.
  - **Luật cứng trong mọi brief, vì `--yolo` tự duyệt mọi lệnh:** không đọc hoặc in `.env*`; không
    chạy lệnh ghi DB (`db:migrate:deploy`, `db:push`, seed, script ghi DB), vì `.env.local` trỏ tới
    database thật dùng chung; không merge, push, tag; không đụng `deploy/*`; không `npm run format`;
    không chạy `next dev`. Việc cần app chạy thật (`npm run test:layout`, Playwright, đọc dữ liệu
    thật) do controller làm. Luật này là lời dặn, không phải cơ chế chặn, nên controller phải soát
    lại bằng `agy-trace`.
  - **Không tin digest của agy.** Controller kiểm bằng `agy-trace --audit <conversationId>`,
    `git status`, `git diff FIX_BASE`, rồi tự chạy lại các cổng và đột biến cho test mới. Thay đổi
    chỉ khác khoảng trắng hoặc xuống dòng ở file ngoài phạm vi thì hoàn tác. Cổng đỏ ⇒ gửi lỗi lại
    cho agy (`--conversation <id>`), controller không tự sửa tay. Mục đích của bước này là chặn bịa
    code: agy bắt đầu từ ngữ cảnh trắng, nên digest của nó không phải chứng cứ.
  - agy hết quota (exit 10) hoặc không hoàn thành được ⇒ dừng, báo owner, không tự chuyển implementer.
- **Reuse shared components — don't duplicate.** Before creating a new common/shared component (anything under `src/components/`, e.g. a `Modern*` primitive), search `src/components/` for one that already does the same or a similar job. If a suitable one exists, use it. If it's _almost_ right but missing something or needs customization, **extend that component (e.g. add a prop) and ask the user before doing so** — do not fork a near-duplicate. (Added after a redundant `ModernTooltip` was created alongside the existing `ModernHelpTooltip`.) For date/time input use the shared **`ModernDateTimePicker`** (`src/components/ModernDateTimePicker/`, D-161) with a `mode` of `datetime`/`date`/`time`/`range` — do **not** add native `<input type="datetime-local|date|time">` (all were migrated away). For on/off switches use the shared **`ModernToggle`** (`src/components/ModernToggle/`, D-285) with `label` (nó tự bọc `FormControlLabel` + bù spacing) và `size="small"` khi cần hàng dày — **không** import `Switch` của MUI nữa (toàn bộ đã migrate; `ModernToggle` là nơi duy nhất còn import nó).
- **Báo lỗi form = 3 tầng, không bao giờ dồn hết vào toast** (thiết kế đầy đủ:
  `docs/superpowers/specs/2026-08-03-form-error-handling-design.md`). **Tầng 1 — field**: lỗi thuộc
  về đúng một ô (kể cả `P2002` trùng unique) ⇒ **viền đỏ + helper text ngay dưới ô đó**, KHÔNG kèm
  toast. **Tầng 2 — form**: lỗi nhiều ô hoặc nghiệp vụ không thuộc ô nào (`DomainError` không có
  `field`, `FEATURE_LOCKED`) ⇒ banner `ModernAlert severity="error"` đầu form. **Tầng 3 — hệ
  thống**: 500 / mất mạng / timeout ⇒ toast `ModernSnackbar`. Định tuyến bằng trường `field` trong
  envelope lỗi; server trả **key i18n** chứ không trả câu tiếng Anh của zod (`translate()` trả về
  chính cái key khi thiếu message — `src/i18n/index.ts:44` — nên phải qua helper có fallback về
  `errors.validation`). Hệ quả bắt buộc: mọi component nhập liệu nhận `error`+`helperText`+**`id`**
  (thiếu `id`, MUI không nối `aria-describedby` — `TextField.js:137` — screen reader không đọc được
  lỗi); field phi-input (nhóm chip / toggle / dropzone) bọc trong **`ModernField`**; **không disable
  nút submit** để "chặn" lỗi (disable giấu mất ô nào sai) — submit rồi hiện lỗi + focus/`scrollIntoView`
  tới ô sai đầu tiên; validate lần đầu khi submit, sau đó re-validate khi gõ với ô đã đỏ. Client
  **không được** vứt body lỗi (`if (!res.ok) throw new Error("save failed")` là đúng cái bug này).
- **Route là tiếng Anh không dấu (owner chốt 2026-11-03, D-434).** Mọi đoạn tĩnh trong `src/app/**`,
  khoá query và hash viết bằng tiếng Anh, chữ thường, nối gạch ngang: `/learning`, không phải
  `/hoc-tap`. Tiếng Việt chỉ nằm ở nhãn hiển thị qua i18n. Slug do người dùng đặt
  (`/courses/[slug]`) là dữ liệu, không thuộc quy tắc này.
- Path alias `@/*` → `src/*`.
- Server-only modules import `"server-only"` at the top (e.g. `src/lib/auth.ts`, `src/lib/course-access.ts`, the `cert-*`/`course-backup-*` libs) — don't import these into client components.
- Prettier + ESLint (flat config, `eslint.config.mjs`) are the source of truth for style. Run `npx prettier --write` **on just the files you changed** before committing — **never `npm run format`**, which reformats the whole repo (~873 files churn from CRLF and buries the real diff). Keep `npm run lint` and `npm run build` green before finishing a change.
- Additional feature docs live in `docs/` and `docs/superpowers/specs/` — some older ones describe removed features (URL safety, analytics, the Learning/MDX module); when in doubt, `docs/learning-platform-redesign.md` (North Star) + `docs/changelogs.html` (Decision Log) are the current source of truth.
- **Git commits.** Author every commit as `lcdkhoa <lcdkhoa@hotmail.com>` and do **NOT** add any `Co-Authored-By:` trailer (no Claude/agent co-author line). This overrides the default agent behaviour of appending a co-author.
- **Nhánh `deploy/*` là BẤT KHẢ XÂM PHẠM. Mọi việc đều đi từ `master`.**
  - `deploy/*` là **nhánh môi trường**, không phải nhánh việc. Hiện có **`deploy/oracle`** (máy
    Oracle Cloud); sau này sẽ thêm môi trường khác theo cùng tiền tố.
  - **TUYỆT ĐỐI KHÔNG**: `git branch -d/-D deploy/*`, `git push --delete`, `push --force`, rebase,
    reset, hay commit thẳng lên nó. Khi dọn nhánh cũ (`git branch --merged` rồi xoá hàng loạt),
    `deploy/*` **luôn nằm ngoài danh sách** — kể cả khi nó hiện ra là "đã merged", và kể cả khi đo
    ra nó **không chứa nội dung riêng nào**. Đây là quyết định của owner về một con trỏ môi trường,
    không phải suy luận từ nội dung nhánh; giữ hay xoá là quyền của owner, không phải của agent.
  - **Đo được 2026-08-12, ghi ra để đừng suy lung tung về nhánh này:** `deploy/oracle` đi trước
    `master` 8 commit nhưng **cả 8 đều là merge commit** (`git log --no-merges master..deploy/oracle`
    rỗng) và **tree hash của nó trùng khít master** ⇒ không có code riêng. Toàn bộ cấu hình deploy
    (`deploy/deploy.sh`, `deploy/crontab.oracle`, `deploy/run-cron.sh`, `docker-compose.yml`,
    `.github/workflows/deploy-oracle.yml`) nằm **trên `master`**. Workflow deploy **không tham chiếu
    nhánh này** — nó chạy `deploy.sh ${{ github.ref_name }}`, tức tên **tag**; còn `deploy.sh` mặc
    định `REF="${1:-master}"` rồi `git reset --hard origin/$REF`. Nhánh chỉ có tác dụng nếu ai đó
    chạy tay `deploy.sh deploy/oracle` trên máy.
  - **Điểm xuất phát của mọi thay đổi là `master`.** Tạo nhánh việc luôn kèm điểm gốc tường minh:
    `git checkout -b <tên> master`. Không bao giờ nhánh ra **từ** `deploy/*`, không cherry-pick
    ngược từ nó.
  - Code lên `deploy/*` **chỉ bằng một chiều**: merge `master` → `deploy/<env>`. Deploy thật do
    **tag `*-v*`** (ví dụ `prod-v1.8.2-2026`) hoặc `workflow_dispatch` kích hoạt — **push nhánh
    KHÔNG deploy** (xem mục Overview).
  - Trước khi commit, **luôn `git branch --show-current`**: môi trường có thể tự đổi nhánh giữa
    phiên (đã xảy ra 2026-08-12 — đầu phiên `deploy/oracle`, lúc commit lại là `master`). Đừng tin
    trạng thái đầu phiên. Nếu thấy mình đang đứng trên `deploy/*` hoặc `master`, **dừng lại và tạo
    nhánh việc trước**, đừng commit tại chỗ.
  - Đây là quy ước, **không phải cơ chế cưỡng chế** — git local không có branch protection. Chặn
    thật phải bật ở GitHub (Settings → Branches → protection rule cho `deploy/*`); chưa ai bật.
- **Trả lời theo ĐÚNG ngôn ngữ user vừa dùng (sửa 2026-08-10, đảo quy tắc "luôn tiếng Anh" của
  2026-08-07).** Phần văn bản trả lời cho user (không phải code/comment/commit message) đi theo
  ngôn ngữ của **tin nhắn user gần nhất**: user gõ tiếng Việt ⇒ trả lời tiếng Việt; gõ tiếng Anh ⇒
  trả lời tiếng Anh; ngôn ngữ khác ⇒ theo ngôn ngữ đó. Đổi ngôn ngữ giữa phiên thì đổi theo ngay ở
  câu trả lời kế tiếp. Code, tên biến, và các đoạn trích dẫn kỹ thuật (`file:line`, tên hàm) giữ
  nguyên như trong repo.
- **Giải thích vấn đề: soạn bằng ASD-STE100 trước, rồi mới dịch ngược ra ngôn ngữ trả lời (chốt
  2026-08-13).** Khi phải **giải thích** — nguyên nhân một bug, cách một cơ chế hoạt động, rủi ro,
  đánh đổi giữa các phương án, vì sao chọn cách này — trước hết diễn đạt nó **trong đầu (thinking)**
  bằng **Simplified Technical English (ASD-STE100)**: một câu một ý; câu mô tả ≤ 20 từ, câu chỉ dẫn
  ≤ 25 từ; **thể chủ động, chủ ngữ hiện rõ** ("the route rejects the request", KHÔNG "the request is
  rejected"); mỗi động từ dùng **đúng một nghĩa** và giữ nguyên từ đó xuyên suốt (không xoay vòng
  `check`/`verify`/`validate` cho cùng một việc); thời hiện tại đơn; không ẩn dụ, không thành ngữ,
  không từ hoa mĩ; không lược mạo từ / từ nối; một đoạn một chủ đề, điều kiện tách thành câu riêng.
  Sau đó **dịch chính bản STE đó** sang ngôn ngữ của tin nhắn user gần nhất (theo quy tắc ngay
  trên) và **chỉ in bản dịch** — bản STE là bước soạn nội bộ: **không in ra, không in song song hai
  bản**. Nếu ngôn ngữ trả lời vốn là tiếng Anh thì bản in ra **chính là** bản STE, không có bước
  dịch.
  - **Mục đích, để đừng làm hình thức:** ép ý thành câu ngắn chủ động thì chỗ mơ hồ tự lộ. Một ý
    **không viết nổi** bằng STE gần như luôn là ý mình **chưa hiểu** — lúc đó đi đọc / grep thêm,
    chứ không viết câu dài lồng nhiều mệnh đề để che.
  - **KHÔNG áp cho:** câu xác nhận ngắn ("Xong rồi."), câu hỏi lại, báo tiến độ, tiêu đề và bullet
    liệt kê thuần, commit message, code/comment. Bản dịch **giữ nguyên** mọi tên định danh kỹ thuật
    như trong repo (`file:line`, tên hàm, tên cột, tên biến, tên khoá `FEATURES`) — dịch tên định
    danh là lỗi.
  - **Dịch xong không được thêm ý mới.** Bản dịch phải nói đúng và đủ những gì bản STE nói; thêm
    mệnh đề lúc dịch là đi vòng qua chính quy tắc này.

## Session close-out (bắt buộc mỗi phiên — MỌI agent, không riêng Claude Code)

> **Đọc kỹ nếu bạn không phải Claude Code.** Repo giữ **hai file hướng dẫn song song, bắt buộc
> giống hệt nhau về nội dung** — một cho Claude Code, một cho các agent khác (cả hai ở thư mục
> gốc). **Sửa file này mà không sửa file kia là lỗi.** Repo này được nhiều agent cùng làm, và bỏ
> qua mục dưới đây là nguyên nhân số một gây lệch: phiên sau — của bạn hoặc của agent khác — mất
> sạch ngữ cảnh rồi hai bên đi hai hướng trên cùng một file. **Đây là luật của repo, không phải
> gợi ý.**

Trước khi kết thúc một phiên có thay đổi đáng kể (code / quyết định / tiến độ), **luôn** cập nhật
**cả hai** nơi dưới đây. Nói ngắn: **quyết định → Decision Log; trạng thái & định hướng → memory.**

### 1. Decision Log — `docs/changelogs.html` (trong repo)

Thêm một object `D-<n>` mới vào **cuối** mảng `DECISIONS[]` bằng cách `Edit` phần đuôi `];` — không
cần đọc cả file (~100k token; trang tự sort newest-first theo ID). Ghi cho **mọi quyết định kiến
trúc / hành vi / quy ước** hoặc mốc hoàn thành một mảng việc. Đảo quyết định cũ bằng **một entry
thay thế** (đặt `"reverses": true`) — **không sửa lịch sử**. `decision`/`notes` nhận Markdown inline
(`**bold**`, `` `code` ``, `$LaTeX$`). Chỉ bug-fix / coverage / refactor thuần, không đổi quyết
định thì được bỏ qua. Cập nhật doc thiết kế liên quan trong cùng thay đổi để docs không lệch code.

Hình dạng một entry:

```js
,{ "id":"D-307", "date":"2026-08-01", "decision":"**Tóm tắt in đậm.** Chi tiết…",
   "notes":"Bằng chứng, số đo, thứ cố ý KHÔNG làm, bẫy cho phiên sau…",
   "tags":["Docs","Testing"] }
```

### 2. Memory — thư mục **NGOÀI** repo

```
C:\Users\lcdkhoa\.claude\projects\D--personal-repo-littlehouse-project\memory\
```

Quy tắc suy ra đường dẫn nếu máy khác: `<HOME>/.claude/projects/<đường-dẫn-repo-thay-mọi-ký-tự-
không-phải-chữ-số-bằng-dấu-gạch-ngang>/memory/` — ở đây `D:\personal_repo\littlehouse-project` →
`D--personal-repo-littlehouse-project`.

**Máy mới, thư mục đó rỗng?** Nó có bản sao trong repo: `npm run memory:restore` giải nén
`.memory-backup/memory.zip` về đúng chỗ (memory đang có được dời sang `memory.bak-<stamp>`, không bị
ghi đè). Trước khi rời một máy: `npm run memory:pack` gói + commit lại. Đường thoát khi `npm install`
chết trên máy trần: `.memory-backup/README.md` (D-385).

Mỗi sự việc = **một file `.md` riêng** trong thư mục đó, **cộng một dòng chỉ mục** trong
`MEMORY.md` cùng thư mục (`- [Tiêu đề](ten-file.md) — móc câu ngắn`). `MEMORY.md` **chỉ là mục
lục** — đừng nhét nội dung vào đó. Frontmatter của file memory:

```markdown
---
name: <slug-kebab-case>
description: <một dòng, dùng để quyết định có nạp lại hay không>
metadata:
  type: user | feedback | project | reference
---
```

Ghi cái **không suy ra được từ repo**: mốc tiến độ epic, quyết định của owner, hướng đi tiếp theo,
gotcha mới, "thứ đã thử và thất bại". **KHÔNG** ghi thứ code / git / Decision Log đã nói. Gộp vào
file memory sẵn có thay vì tạo file trùng; liên kết bằng `[[ten-file-khac]]`.

> **Nếu agent của bạn không ghi được file ngoài repo:** đừng im lặng bỏ qua. Nói thẳng trong tin
> nhắn cuối phiên rằng bạn không ghi được memory, kèm **nội dung lẽ ra phải ghi**, để người dùng
> dán vào. Im lặng bỏ qua = phiên sau mất ngữ cảnh mà không ai biết.

## Tra cứu codebase

Dùng thẳng `Grep` / `Glob` / `Read`. **Không dùng graphify cho repo này** — đã đo và gỡ ngày
2026-07-29 (D-286): nó tốn token gấp ~8× grep cho cùng câu hỏi mà trả về sai, `explain` hỏng với
câu hỏi khái niệm, và index lệch pha ngay trong phiên đang sửa code nên còn gây hiểu nhầm.
