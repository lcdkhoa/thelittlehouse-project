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
>   Decided in D-287 → D-294; the summary lives in `docs/learning-platform-redesign.md` §1.2–§1.3.
> - **Learner surface = Coursera.** Public catalog, overview landing + Enroll CTA, the `/learn`
>   player (module rail, progress checks), notes/highlights, series, certificates. This is
>   **presentation**, not the product model — don't reason about capability from it.
> - **Commercials = neither.** Tiers (free/premium/ultra), **seats**, per-course caps — SaaS
>   constructs Moodle has no concept of. See the `entitlements` skill.
>
> **When the two models disagree, Moodle wins.** Worked example — _capacity_: the Coursera answer is
> cumulative sign-ups, the Moodle answer is a concurrent roster. **Seats are members of ACTIVE
> `MANAGED` classes (D-288).**
>
> Corollary — **the teacher is sovereign inside their own class.** Restrictions on a teacher's own
> course/class apply to **every** learner, e.g. module scheduling (`computeModuleLock` takes no class
> kind — D-307).
>
> Canonical docs, authoritative over this file:
>
> - `docs/learning-platform-redesign.md` — vision, architecture, roadmap (the North Star).
> - `docs/changelogs.html` — the **Decision Log**, data in its `DECISIONS[]` array (one object per
>   entry). ~100k tokens: `grep` a `D-###` or a keyword, or read the tail for recent entries;
>   **append** by editing the `];` tail. Never read it whole.
> - `docs/auth.md` — Better Auth, RBAC, email adapter.
> - `docs/product/features/F-*.md` + `GLOSSARY.md` — **as-is** behaviour per feature and per role
>   (Given/When/Then, each scenario cites code or tests; rules in `docs/product/README.md`). Read
>   the feature's spec before changing its behaviour. `docs/api/` is generated (OpenAPI, permission
>   matrix, ERD): `npm run docs:api` regenerates it, `npm run docs:check` fails on drift (D-494).
> - the `learning-platform` skill (`.agents/skills/learning-platform/`).
> - the topic skills `database`, `rbac`, `auth`, `component-reuse`, `legal-compliance` (see
>   **Topic skills**). Legal register: `docs/legal-compliance.md`.
> - `docs/agent-handbook/` — `ANTIGRAVITY.md` + `PROJECT_MEMORY.md` for the non-Claude implementer
>   (read before Task 0 of every plan, D-420); `CONTROLLER.md` for the session that delegates to it.

## Overview

Next.js 16 App Router, React 19, MUI 9 + Emotion, TypeScript, Prisma 7 on PostgreSQL (Supabase).
Structure is **Course → Module → Lesson**; reading bodies are Tiptap block JSON in Cloudflare R2.
Auth is **Better Auth** (roles admin/teacher/student). The app is **light-only** (D-157).

**Routing by role.** `/` shows the marketing Landing to signed-out visitors and redirects signed-in
users to `homeFor(role)` (`src/lib/home-for.ts`): student `/my-learning`, teacher (incl. co-teacher)
`/teach`, admin `/admin`. Every post-auth path lands on `/` so the server picks (D-437). Each area
has its own shell in `src/components/AppShell/` (`TeachShell` / `LearnShell` / `AdminShell`, one
shared `rail/AppRail` — D-450). The global `Header` appears only outside those shells, the player,
the auth split-panel and the landings; `src/components/Header/visibility.ts` is the authority.

**Deploy & release** ⇒ load the `release` skill (tag trigger, release order D-475). Two rules stay
here: **pushing a branch never deploys** (only a tag matching `*-v*` does), and **never tag without
the memory pack** (`npm run release:prep`).

## Commands

Scripts live in `package.json`. Two traps it doesn't confess:

- `npm run build` failing on stale route types ⇒ delete `.next` and rebuild.
- After editing `prisma/schema.prisma`, run `npm run db:generate` (and a migration) before relying
  on client types.

**Migrations.** `prisma migrate dev` refuses to run here (non-interactive, broken shadow DB).
Hand-author `prisma/migrations/<timestamp>_<name>/migration.sql` (match the `_init` format — drop
FKs then tables), then apply with `npm run db:migrate:deploy`.

## Environment

Copy `.env.sample` → `.env.local` (Vietnamese comments; only the Next.js, Database, Cloudinary and
Cloudflare R2 sections are still live). Prisma CLI loads `.env.local` via `prisma.config.ts`.

- `DATABASE_URL` — pooled runtime connection (Supabase 6543). `src/lib/prisma.ts` throws without it.
- `DIRECT_URL` — direct connection (5432) for the Prisma CLI.
- `CLOUDFLARE_R2_*` / `CLOUDFLARE_API_TOKEN` — content bodies; see `src/utils/cloudflare-bucket.ts`.

## Architecture

### Content model: DB metadata + R2 bodies

- **PostgreSQL (Prisma)** holds metadata. `prisma/schema.prisma` is the authoritative model list.
  Tables live in the `littlehouse` schema via `@@schema("littlehouse")` + `@@map(...)`; `public`
  holds only Prisma's `_prisma_migrations` (no other app's schema — measured 2026-12-14, #77).
- **Cloudflare R2** holds reading-lesson bodies as **Tiptap/ProseMirror JSON** at
  `courses/<courseId>/lessons/<lessonId>.json` (`src/utils/lesson-content.ts`), plus submissions and
  uploads. The DB row decides _which_ lessons exist; R2 holds their _content_.

### Subscription / entitlements & billing

Tier is **independent of role** (`free` → `premium` → `ultra`). The single source of truth is
`FEATURE_REGISTRY` in `src/configs/features.ts`; the DB (`Plan`/`Feature`/`PlanFeature`) owns only
per-plan **values**. Invariants, everywhere:

- Gate through an accessor with a registry key (`requireFeature` / `getLimit` / `getFeatureValue` /
  `requireWithin` in `src/lib/entitlements.ts`) — `user.tier` is read only inside that layer.
- `admin` role bypasses tier checks.
- **Owner-tier vs actor-tier (D-219):** a gate the server resolves on the course-**owner's** tier
  (`requireFeatureForTier`) uses `useOwnerFeature`/`useOwnerLimit` (`OwnerEntitlementContext`) on
  the client, so a co-teacher on a different tier sees the same padlock the server enforces.
- A gate that **enables** paid behaviour is checked; the **disable/clear** path is always open.

Gate catalog, billing/IPN/proration, discounts, and assignments / question bank / co-teachers / live
sessions / certificates / backup ⇒ **load the `entitlements` skill** before touching any of them.

### Multi-brand white-label (D-154)

One app/DB serves multiple brands (a paying customer is an Ultra teacher with a different skin).
The registry is **code-owned** in `src/brands/` (only `nha-nho` remains since D-378; the
infrastructure stays). `src/proxy.ts` resolves the brand from the `Host` header through an exact
allowlist (sets `x-brand`; unknown host → default). Server: `getRequestBrand()`; client:
`BrandProvider`/`useBrand()`. `User.brandId` is set in Better Auth's
`databaseHooks.user.create.before`. Better Auth `trustedOrigins` derive from the registry plus
`www.` counterparts (`src/lib/auth-server.ts`). Auth emails use the brand's host; certificates take
the **course owner's** brand. `flags.billing:false` hides billing pages (hygiene only). Decision:
D-154. A brand is **not** a tenant: every brand shares one catalog, one user table and one RBAC
model, and the registry is fixed at build time (gap list in D-455).

### Bilingual content

Localizable fields are a plain string **or** `{ en, vi }` (`LocalizedString`). Read them with
`resolveLocale(field, locale)` (`src/utils/resolve-locale.ts`). The UI locale lives in the `locale`
cookie (`src/i18n/config.ts`, default `vi`), so Server Components read it too; `LocaleContext`
writes the cookie on switch.

### API routes

Handlers live in `src/app/api/**/route.ts`. Every write follows one contract:

- `src/lib/api-helpers.ts` — `jsonOk` / `jsonError` envelopes and `handleApiError(err, context)`
  (`AuthError`→401/403, `ZodError`→400, Prisma `P2025`→404, `P2002`→409). Wrap every handler body
  in try/catch delegating to it.
- `src/lib/validation.ts` — one zod schema per entity (`.partial()` for PATCH); writes validate here
  first.
- `src/lib/auth.ts` — `requirePermission(req, action, resource, opts)` is the **single chokepoint**
  for every write: session (401), role capability, per-row ownership (admin bypass). The `Resource`
  union is defined there.
- DB routes set `export const runtime = "nodejs"` and `export const dynamic = "force-dynamic"`.

`src/lib/prisma.ts` caches one client on `globalThis`, using `@prisma/adapter-pg` (URL supplied at
runtime by the adapter).

### Frontend conventions

- **Design system "Nhà Nhỏ"** — `docs/design_philosophy.md`. Tier-1 ramps in `src/styles/color.ts`;
  per-brand semantics via `buildSemantic(brand)` (`src/styles/semantic.ts`); `src/styles/theme.ts`
  builds one light MUI `cssVariables` theme. Pull colours and sizes from `theme.palette.*` /
  `theme.typography.*` and the `var(--lh-radius-*)` / `var(--lh-text-*)` scales (D-436;
  `test:style-literals` lets the literal count only fall). Light-only: `theme.applyStyles("dark")`
  and `[data-color-scheme]` selectors have no place here.
- **Theme skins (D-181).** A skin (`src/themes/`, `skins/*`) is colour+font+shadow+shape, decoupled
  from brand identity (logo/name/billing/domain stay host). Every user, any tier, picks one on
  `/account/theme` (D-356, D-364); stored on `User.themePreset` (null = host skin; the id `hoc-vui`
  stays valid as a skin). The root `ThemeRegistry` skins the whole app with the user's own skin
  (`resolveSkinId`, fail-closed); course pages wrap in `SkinThemeProvider` to show the **course
  owner's** skin to students. Per-course accent/background is the tier-gated part
  (`customize_appearance`).
- **Fonts.** `layout.tsx` declares the union of every skin's fonts via `next/font/google`, each
  behind its own variable, all attached to `<html>`. Skins reference those variables; the
  active-skin aliases `--font-display` / `--font-body` / `--font-mono` are emitted at `:root` and
  re-scoped per subtree. An alias name must differ from every next/font `variable` (a shared name
  self-references ⇒ empty font, D-449).
- **MUI 9.** System props are gone from `Box`/`Grid`/`Stack`/`Typography`/`Link` — use `sx`;
  `Drawer` takes `slotProps.paper`; icons come from `@/components/icons` (`@mui/icons-material` has
  zero imports since D-341). Contexts: `LocaleContext`,
  `DeviceContext` (`src/contexts/`), brand via `BrandProvider`.
- **Auth (client)** — `src/contexts/AuthContext.tsx` wraps `authClient.useSession()` / `signOut()`.
  Email verification is required; signup clamps role so admin is never self-assignable.
- Client components reading browser-only state render a default until `mounted` to avoid a
  hydration mismatch — preserve this in context providers.
- **Lesson authoring** is the Tiptap block editor (`src/components/BlockEditor/`); bodies are
  ProseMirror JSON (`@next/mdx` remains only for static pages).
- **Quizzes** (one renderer, answer comparison, answer-key review, math) ⇒ the `learning-platform`
  skill, section "Quiz conventions". Never hand-roll answer comparison (`trim().toLowerCase()`).
- **`/help`** drops `ModernPageContainer` for a full-bleed doc shell (D-185; widths in
  `src/components/HelpGuide/constants.ts`). Content is pre-compiled `.html` in
  `src/app/help/content/{teacher,student}/` with a `<!-- meta … -->` block parsed by
  `src/lib/help-content.ts` and `<section data-locale="vi|en">` wrappers (D-370).
- Favorites are server-persisted (`ModernFavoriteButton` → `/api/courses/[id]/favorite`, D-133);
  `src/hooks/useFavorites.ts` is legacy localStorage.

## Topic skills

Rules for the four layers every change touches live in skills, not in this file. **Load the skill
before the first edit in its area** — and when you delegate, name the skills in the brief.

| Skill              | Load before touching                                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `database`         | `prisma/schema.prisma`, a migration, any Prisma query, transaction or script                                       |
| `rbac`             | an API route, a guard, a role or ownership check, a webhook, cron, rate limit, or rendering of user-typed text     |
| `auth`             | sign-in/up/out, sessions, `User` fields, `src/proxy.ts`, `AuthGuard`, auth email                                   |
| `component-reuse`  | any UI, anything under `src/components/`, any `@mui/material` import or style value                                |
| `legal-compliance` | personal data (collect, show, export, log, delete), a third-party service, consent, minors, payments, user content |

Also: `learning-platform` (product model), `entitlements` (tiers, billing), `icon-design`,
`verify`, `release` (deploy trigger, release order). Each skill ends with an "existing debt is not
precedent" list — code that already breaks a rule is not a pattern to copy.

**Specs and plans** for new work go in `docs/superpowers/specs/` and `docs/superpowers/plans/`. The
history before 2026-11-16 (231 files: `docs/superpowers/**` and the Vietnamese blueprint set
`docs/html/`, `docs/md/`, `docs/ux/`) was removed from the tree in D-455; read an old file with
`git show 0043196f:<path>`.

## Testing

Every change ships with tests. **~70% coverage on new code is enough to merge** (D-234, lowered
2026-07-29); maintenance rounds raise it. The global floor (90% × 4 metrics, `vitest.config.ts`) and
the bank `coverage-baseline.json` (~95.6% branches; `npm run test:coverage:ratchet` reports drops)
**only ever go up** — re-banking downward to go green is forbidden. Read **branches**, the strictest
metric. `master` sits below the bank (branches 90.35, CI 2026-12-14); the owner keeps the bank and
repays the gap in issue #23 (D-479).

- **New file** in `src/lib/`, `src/utils/`, `src/app/api/**`, `scripts/` ⇒ a sibling `.test.ts`. New
  component with logic (state / branches / handlers) ⇒ `.test.tsx`; pure presentational is exempt.
- **Bug fix** ⇒ a test reproducing the bug, written first and seen **red** before green
  (`superpowers:test-driven-development`).
- New `FEATURE_REGISTRY` key ⇒ registry + seed + `features.names` in **both** vi and en (D-200).
- **Behaviour across every role (D-213).** When behaviour branches by role — student / teacher-owner
  / co-teacher ACCEPTED / admin — or by mode (preview vs real attempt, locked vs unlocked, owner-tier
  vs actor-tier), cover **each** branch and assert observable behaviour (payload, what the user
  sees, side effects), not mock calls. Two roles that must agree get one test comparing both paths;
  intended differences get a test pinning the difference.
- Stop hooks (`.claude/settings.json`) run `test:new-files` and `test:layout-guard`; both inspect
  only **uncommitted** files, so green says nothing about history (D-304/305).
- Known noise: on Windows `src/brands/no-hardcoded-brand.test.ts` is red from CRLF alone (green on
  CI); `QuizEditor.test.tsx` / `CourseEditor.test.tsx` save-flow flakes; `format:check` reports
  ~873 CRLF files; stale `.next/dev/types` makes `tsc --noEmit` skip semantic checks (D-200).

### Layout invariants — vitest cannot prove them (D-393)

jsdom returns **0** for every layout measurement, so "which element actually scrolls?" is
unanswerable there (D-392: 8240 green tests, player broken in production). The **load-bearing
files** are listed in `scripts/check-layout-guard.ts`. Touching any of them ⇒

1. Run `npm run test:layout` (real browser) before merge and **paste the measurements** into the
   Decision Log. The player is measured on the fixed `qa-layout` course (`/courses/qa-layout/learn`,
   override with `LAYOUT_PLAYER_URL`); keep the gate off customer courses. (Admins see this private
   course in the catalog; that is intended.)
2. The layout gate signs in as the test student enrolled in `qa-layout` (`npm run seed:qa-layout`
   enrolls `STUDENT_EMAIL`), so "needs login" is never a reason to ship unmeasured (that is how
   D-392 slipped through D-390).
3. A red shell-shape test is an order to **audit**: list every surface relying on the old shape and
   re-measure each before touching the assertion. `[cầu chì]` tests pin CSS declarations at those
   seams — keep them and their thresholds.

**Deploy gate (D-393):** in `deploy-oracle.yml`, job `deploy` `needs: verify` (lint + typecheck +
i18n; its full-vitest step is commented out today, so red tests do **not** block deploy — D-478).
`layout-smoke` runs after deploy and only alarms — the real block is running `npm run test:layout`
locally before tagging. **Every change reaches `master` through a pull request; the owner presses
Merge (D-478).** `ci.yml` runs `checks` + 4 parallel vitest shards, plus a `coverage (report-only)`
job that merges the shards and runs the ratchet without blocking (D-479), **only on `push: master`**
(after Merge) and on manual `workflow_dispatch` — no PR, no `deploy/**` runs, and docs/`*.md`-only
pushes are skipped (D-484, Actions quota). A PR is therefore not checked by CI: run the gates locally
(or dispatch CI on the branch) before asking the owner to merge. `docs-check.yml` runs
`npm run docs:check` on push to `master` (paths include `docs/**`, unlike `ci.yml`) and only
alarms; run it locally before a PR that touches API routes, gates, the schema, `scripts/docs/` or
`docs/product/` (D-494).

## Conventions

- **Evidence before claims.** Every statement about code behaviour rests on something just read in
  the repo or `node_modules`, or just run. Unverified ⇒ read / grep / run first, or say plainly it is
  unverified. Do only work that is grounded and agreed.
- **Self-review as a hard QA, per task, before each commit.** Hunt hidden behaviour (props injected
  by a parent's `cloneElement`, schema defaults, CSS order, `null` vs `undefined`), edge cases
  (empty, 0, negative, too long, duplicate, offline, double-click, unmount mid-flight) and **all
  four roles**. Name every risk found, fixed or not. Missing evidence (column/relation names,
  library behaviour, real data) ⇒ read/grep/query first or stop and ask the owner.
- **Roles (D-435, D-440): Claude does not write product code.**
  - **Controller** = the latest Claude Opus, effort `high`: writes spec, plan and brief, delegates,
    verifies, records Decision Log and memory. Wrong model/effort when delegation is due ⇒ stop and
    ask the owner to switch (`/model opus` + `/effort high`).
  - **Implementer** = OrcaRouter when a free model answers, otherwise agy (Antigravity, Senior
    Developer). All implementation and post-review fixes go there without asking the owner; no
    Sonnet or Claude subagent implements.
  - **Reviewer** = one independent `opus`/`high` subagent, four lenses (Tech Lead, PM, BA, QA), max 3
    rounds.
  - **Before delegating or reviewing, read `docs/agent-handbook/CONTROLLER.md`** — setup, hard rules
    for every brief, audit steps, review protocol.
- **Reuse shared components.** Before creating anything under `src/components/`, search there for
  one doing the same job. Almost right ⇒ extend it (e.g. a prop) **after asking the user**, rather
  than forking a near-duplicate (precedent: a redundant `ModernTooltip` beside `ModernHelpTooltip`).
  Date/time input = `ModernDateTimePicker` (`mode` `datetime`/`date`/`time`/`range`, D-161); on/off
  = `ModernToggle` (`label`, `size="small"`, D-285) — the only file importing MUI `Switch`.
- **Storybook is the reference for shared components (D-480).** Shared = every
  `src/components/Modern*`; each has `<Name>.stories.tsx` beside its `index.tsx` — read it before
  using the component. A new shared component is named `Modern*` and ships with a story; a new prop
  or state on one ⇒ update its story. `npm run storybook` (port 6006, skin + locale toolbar).
  Stories never call the network, use no hex/px literals, and keep hooks in named components.
  `src/components/stories.test.tsx` renders every story and fails when a `Modern*` folder has none.
- **Form errors = 3 tiers** (D-317 → D-324):
  1. **Field** — an error owned by one input (incl. `P2002`) ⇒ red border + helper text under it.
  2. **Form** — multi-field or business errors (`DomainError` without `field`, `FEATURE_LOCKED`) ⇒
     `ModernAlert severity="error"` banner at the top.
  3. **System** — 500 / offline / timeout ⇒ `ModernSnackbar` toast.

  Route by the envelope's `field`. The server returns **i18n keys** (`translate()` returns the key
  itself when missing — `src/i18n/index.ts:44` — so use the helper falling back to
  `errors.validation`). Every input takes `error` + `helperText` + **`id`** (MUI wires
  `aria-describedby` only with an `id`); non-input fields wrap in **`ModernField`**. Keep submit
  enabled: on submit, show errors and focus/`scrollIntoView` the first bad field; re-validate red
  fields on input. Clients surface the error body (`if (!res.ok) throw new Error("save failed")` is
  the bug).

- **Routes are English, lowercase, hyphenated (D-434)** — every static segment in `src/app/**`, query
  key and hash (`/learning`, not `/hoc-tap`). Vietnamese lives in i18n labels; user slugs are data.
- Path alias `@/*` → `src/*`. Server-only modules import `"server-only"` first (`src/lib/auth.ts`,
  `src/lib/course-access.ts`, `cert-*`, `course-backup-*`) and stay out of client components.
- Style: Prettier + ESLint (`eslint.config.mjs`). Run `npx prettier --write <changed files>` only —
  `npm run format` churns ~873 CRLF files. Keep `npm run lint` and `npm run build` green.
- Older docs in `docs/` may describe removed features; the North Star + Decision Log win.
- **Git commits:** author `lcdkhoa <lcdkhoa@hotmail.com>`, **no `Co-Authored-By:` trailer**. Run
  `git branch --show-current` before committing (the branch has changed mid-session before); on
  `master` or `deploy/*`, create a work branch first: `git checkout -b <name> master`. Push it and
  open a PR with `gh pr create --base master`; never merge it yourself — the owner merges (D-478).
- **`deploy/*` are environment pointers, owned by the owner** (today `deploy/oracle`). Code reaches
  them one way only: merge `master` → `deploy/<env>`. Every other operation on them — delete, force
  push, rebase, reset, direct commit, branching or cherry-picking from them — is off limits, and
  they stay out of any `git branch --merged` cleanup even when "merged" and content-free. (Measured
  2026-08-12: `deploy/oracle` = master's tree + merge commits only; the deploy workflow uses the tag,
  `deploy.sh` defaults to `master`.) No branch protection exists; this is convention.
- **Reply in the language of the user's latest message**; code, identifiers and quoted technical
  references stay as in the repo.
- **Explanations (cause of a bug, how a mechanism works, risks, trade-offs): draft in ASD-STE100
  first, in thinking**, then translate that draft into the reply language and print only the
  translation. STE: one idea per sentence; ≤ 20 words descriptive, ≤ 25 instructional; active voice
  with a visible subject; one meaning per verb, kept throughout; simple present; no idioms or
  metaphors; conditions in their own sentence. An idea that won't fit STE is usually one not yet
  understood — go read more. The translation adds nothing and keeps identifiers verbatim. Exempt:
  short confirmations, questions, progress notes, headings/plain lists, commit messages,
  code/comments.

## Session close-out (mandatory — every agent, not only Claude Code)

> The repo keeps **two parallel instruction files at the root, identical in content** — one for
> Claude Code, one for other agents. Editing one without the other is a bug; regenerate the second
> from the first (title line, intro line, skill-directory prefix). Skipping this
> section is the main cause of drift between agents working the same files.

Before ending a session with significant changes (code / decisions / progress), update **both**:
**decisions → Decision Log; state & direction → memory.**

### 1. Decision Log — `docs/changelogs.html`

Append a `D-<n>` object at the end of `DECISIONS[]` by editing the `];` tail. Record every
architectural / behavioural / convention decision and every milestone. Reverse an old decision with
a **new** entry (`reverses: true`) — history stays as written. Pure bug-fix / coverage / refactor
with no decision may skip. `decision` / `notes` take inline Markdown. Update the related design doc
in the same change. Shape:

```js
{
  id: "D-<n>",
  date: "YYYY-MM-DD",
  decision: "**Bold summary.** Detail…",
  notes: "Evidence, measurements, what was deliberately NOT done, traps for the next session…",
  tags: ["Docs", "Testing"],
},
```

### 2. Memory — a directory **outside** the repo

`<HOME>/.claude/projects/<repo path with every non-alphanumeric char replaced by "-">/memory/` —
per machine (e.g. `D:\local-repo\thelittlehouse-project` → `D--local-repo-thelittlehouse-project`).
New machine with an empty directory ⇒ `npm run memory:restore` (unpacks `.memory-backup/memory.zip`;
existing memory moves to `memory.bak-<stamp>`). Before leaving a machine ⇒ `npm run memory:pack` and
commit. Bare-machine fallback: `.memory-backup/README.md` (D-385).

One fact = one `.md` file, plus one index line in that directory's `MEMORY.md`
(`- [Title](file.md) — short hook`); `MEMORY.md` is only an index. Frontmatter:

```markdown
---
name: <kebab-case-slug>
description: <one line, used to decide whether to recall it>
metadata:
  type: user | feedback | project | reference
---
```

Record what the repo cannot tell: epic progress, owner decisions, next direction, new gotchas,
what was tried and failed. Merge into an existing file over creating a duplicate; link with
`[[other-file]]`.

> **Agent unable to write outside the repo?** Say so in the final message, with the content that
> should have been written, so the user can paste it. Silence loses context for the next session.

## Codebase lookup

Use `Grep` / `Glob` / `Read` directly. graphify was measured and removed (D-286: ~8× the tokens of
grep, wrong answers, stale index mid-session).

## Agent skills

### Issue tracker

Issues live in GitHub Issues on `lcdkhoa/thelittlehouse`, via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one root `GLOSSARY.md` (exists since D-483), with the Decision Log `docs/changelogs.html` in place of `docs/adr/`. See `docs/agents/domain.md`.
