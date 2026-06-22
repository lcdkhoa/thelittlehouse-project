# 🎓 Learning Platform Redesign — North Star

> **Status:** Living document. This is the single source of truth for the redesign of the
> Learning module from a flat MDX-notes blog into a **Coursera-style course platform** with
> **Google-Docs-style authoring**. Read this before touching any platform code. When a decision
> changes, update the **Decision Log** (§9) — do not let code and doc drift.

Related docs: [`auth.md`](./auth.md) · [`design_philosophy.md`](./design_philosophy.md) (Lumen) ·
[`MDX_EDITOR.md`](./MDX_EDITOR.md) (current editor, being superseded) · [`ENV_SETUP.md`](./ENV_SETUP.md)
Skill: `.claude/skills/learning-platform/SKILL.md` (invoke `/learning-platform` to load conventions).

---

## 1. Vision

Turn the current single-module "Learning notes" site into a structured **learning platform**:

| Pillar | Today | Target |
|---|---|---|
| **Structure** | Flat list of MDX notes | **Course → Module → Lesson item** hierarchy (Coursera) |
| **Authoring** | Raw-MDX CodeMirror split editor | **Block-based WYSIWYG** (Google-Docs feel), structured JSON |
| **Player** | Article page + TOC | **Course player**: module tree sidebar, progress checkmarks, top progress bar, item navigation |
| **Item types** | Reading only (MDX) | Reading · Video · Quiz · Discussion |
| **Access** | Public, no identity | **Auth + RBAC** (admin/teacher/student); per-module **password gate**, **scheduled release**, **progress tracking** |

The three reference experiences (from the original brief):
1. **Coursera** — module/lesson tree on the left, item content on the right, top progress bar, completion checks.
2. **Google Docs** — document-tree sidebar (sections → modules → lessons) + WYSIWYG editing with embedded media and discussion.
3. **Current MDX editor** — feature parity for callouts, video, images, alignment must survive the migration.

---

## 2. Content model

### 2.1 Hierarchy (confirmed: Course → Module → Lesson item)

```
Course                      "Công dân toàn cầu thời đại số"
 ├─ Module (section)        Intro / Module 1 / Module 2 / Quiz / References
 │   ├─ Lesson item         a single learning unit, has a TYPE
 │   │   • Reading          rich-text body (blocks) — replaces today's MDX note
 │   │   • Video            YouTube/Vimeo/uploaded, own completion
 │   │   • Quiz             graded questions
 │   │   • Discussion       per-lesson thread
 │   └─ ...
 └─ ...
```

- **Course** = the top-level container a learner enrolls in.
- **Module** = an ordered section. Some modules are "special" by `kind` (intro, quiz, references) to match the Coursera/Docs sidebar (GIỚI THIỆU / MODULES / TRẮC NGHIỆM / TÀI LIỆU THAM KHẢO).
- **Lesson item** = one consumable unit with a `type`. Completion is tracked per item.
- Depth is **fixed at 3** for v1 (no sub-lessons). Image 2's "Module 1.1 / 1.2" maps to **two lesson items inside Module 1**, not a 4th level. Revisit only if real content needs it (see Decision D-02).

### 2.2 Storage split (evolves the current DB-metadata + R2-body pattern)

The current pattern — **Postgres holds metadata, R2/Cloudflare holds bodies** — is kept and extended:

| Data | Store | Notes |
|---|---|---|
| Course/Module/Lesson **metadata, order, config** | Postgres (Prisma) | titles, slugs, `sortOrder`, type, password hash, availability window |
| Lesson **body** (reading blocks) | R2 as structured **JSON** (`courses/<courseId>/<lessonId>.json`) | replaces `learning/<id>.mdx`; block document, not MDX text |
| Quiz questions | Postgres | structured, queried for grading |
| Discussion messages | Postgres | needs identity + moderation |
| Progress / enrollment | Postgres (per-user) | see auth.md |
| Images / video uploads | Cloudinary (images) / R2 (files) | unchanged |

> **Migration:** existing `Learning` rows + `learning/<id>.mdx` bodies are imported into a seed
> course as `Reading` lesson items. MDX → blocks conversion runs once (see §7, Phase 4). Keep the
> old `Learning` table read-only until the import is verified, then retire it.

### 2.3 Bilingual content

The `LocalizedString` (`{ en, vi } | string`) convention and `resolveLocale()` stay. Block documents
store localized text per-block where needed. Locale remains a client preference (`LocaleContext`).

---

## 3. Authoring — block-based WYSIWYG (confirmed)

**Decision (D-03):** replace raw-MDX typing with a **block-based WYSIWYG editor** storing **structured JSON**.

- **Library:** to be finalized in the editor design doc (candidates: **BlockNote** — Notion-like, batteries-included, fastest; **Tiptap/ProseMirror** — maximum control; **Plate** — React/shadcn ecosystem). Leaning BlockNote for speed + custom-block support. (Decision D-08, pending editor spike.)
- **Custom blocks** must cover today's components: **Callout** (tip/info/warning/note), **Video** (YouTube/Vimeo/upload), **Image** (with caption/quote), **Alignment**, plus new **Quiz** and **Discussion** embed blocks.
- **Google-Docs feel:** document-tree sidebar (course → modules → lessons), slash-command block insertion, inline toolbar, autosave, live render matches the player.
- **Storage:** block JSON in R2. A renderer maps blocks → React (shared between editor preview and player, mirroring today's single component map in `MDXContent`/`EditorPreview`).
- **MDX sunset:** the CodeMirror MDX editor and `next-mdx-remote` pipeline are retired once parity + migration land. Until then they coexist; do not invest further in raw-MDX features.

---

## 4. Course player (Coursera-style)

- **Left rail:** collapsible module tree; each lesson shows type icon + completion check; current lesson highlighted.
- **Top bar:** "X / N items" progress + progress bar (per §6).
- **Main pane:** renders the lesson by type (reading blocks / video player / quiz / discussion).
- **Footer:** "Go to next item" advances through the flattened lesson order.
- **Responsive:** rail becomes a drawer on mobile (reuse `DeviceContext`, MUI 9 `Drawer` `slotProps.paper`).
- **Design:** strictly Lumen tokens (`docs/design_philosophy.md`) — no hardcoded colors/sizes.

---

## 5. Per-module configuration (confirmed)

Each module (and optionally course/lesson) carries config:

| Config | Behavior | Identity need |
|---|---|---|
| **Password gate** | Module locked → content **blurred** + unlock prompt. Verify against per-module hashed secret (bcrypt/argon). Unlock state stored per session/user. | none (works pre-auth) |
| **Scheduled release** | `availableFrom` / `availableUntil`. Before/after window → locked state with countdown. Server-enforced (don't trust client clock). | none |
| **Progress tracking** | Per-item completion, course % complete, "resume where you left off". | **per-user (auth)** — see auth.md |
| **Prerequisites (future)** | Module N locked until Module N-1 complete. | per-user |

Gating is **server-enforced**: the API never returns gated bodies to an unauthorized/locked request; the client only renders the lock UI.

---

## 6. Progress tracking

- **Now (auth being built):** per-user, server-persisted from day one (we are implementing real auth — see `auth.md`).
- **Model:** `Enrollment` (user↔course) + `LessonProgress` (user↔lesson: started/completed, timestamps, score for quizzes).
- **UI:** checkmarks in the rail, top progress bar, course-card progress, resume CTA.

> Original plan considered anonymous localStorage progress; superseded by D-04 (build real auth now).

---

## 7. Phasing & roadmap

Build in vertical, shippable slices. **Current focus: Phase 1.**

| Phase | Scope | Status |
|---|---|---|
| **0. Docs & skill** | This doc, `auth.md`, consistency skill, decision log | **in progress** |
| **1. Auth foundation** | Better Auth + Prisma schema (User/Account/Session/Verification + roles), email adapter, sign-in/up UI, RBAC wired into `requirePermission`, role-at-signup, email verification | **done** |
| **2. Course data model** | Prisma: Course/Module/Lesson/Quiz/Enrollment/Progress/Discussion + ModuleUnlock; CRUD APIs (courses/modules/lessons + R2 lesson content) via shared helpers; teacher-only writes | **done** |
| **3. Course player** | Coursera-style player at `/courses` + `/courses/[slug]`: rail, progress bar, per-type rendering; password + schedule gating (server-enforced, owner bypass); enrollment/progress/module-unlock endpoints | **done** |
| **4. Block editor + migration** | Tiptap WYSIWYG editor + shared `renderDoc`; teacher authoring UI (`/teach`); MDX→Tiptap converter; Learning module retired (table dropped, `/`→`/courses`) | **done** |
| **5. Quiz + discussion** | Quiz authoring (`/teach`), server-graded taking in the player; per-lesson threaded discussion with moderation. Player placeholders replaced | **done** |
| **6. QR login + devices + premium** | Cross-device scan-to-approve login (oneTimeToken + `DeviceLoginRequest`), device management (list/revoke), per-tier active-device limits (evict oldest) | **done** |

> **All planned phases (1–6) are complete.** The platform: Better Auth (admin/teacher/student) + QR
> login + device limits · Course→Module→Lesson · Tiptap block authoring under `/teach` · Coursera-style
> player with password/schedule gating + progress · quizzes (server-graded) · threaded discussion.

Each phase: keep `npm run lint` + `npm run build` green; update this doc's Decision Log + the affected design doc.

---

## 8. Cross-cutting conventions (must follow)

- **API contract:** every write routes through `requirePermission(req, action, resource)` (`src/lib/auth.ts`); responses use `jsonOk`/`jsonError` + `handleApiError` (`src/lib/api-helpers.ts`); inputs validated with zod (`src/lib/validation.ts`). DB routes set `runtime="nodejs"` + `dynamic="force-dynamic"`.
- **Server-only modules** import `"server-only"`.
- **Design:** Lumen tokens only — `theme.palette.*` / `theme.typography.*` / `tokens` from `@/styles/color`. Never hardcode.
- **MUI 9:** no system props on Box/Grid/Stack/Typography/Link — use `sx`; `Drawer` uses `slotProps.paper`; `Outlined` icons.
- **Hydration:** client components reading browser state render a default until `mounted`.
- **Prisma:** tables live in the `littlehouse` Postgres schema (`@@schema("littlehouse")` — note: CLAUDE.md says `mayguy`, the live schema is `littlehouse`; CLAUDE.md is stale here). After schema edits run `db:generate` + a migration; destructive migrations are hand-authored (see CLAUDE.md Migrations note).
- **Path alias:** `@/*` → `src/*`.

---

## 9. Decision Log

Append-only record of confirmed decisions (the "trace back" mechanism). Newest at bottom. If a decision is reversed, add a new entry that supersedes it — never silently edit history.

| ID | Date | Decision | Rationale / Notes |
|---|---|---|---|
| D-01 | 2026-06-22 | **Hierarchy = Course → Module → Lesson item** (3 levels) | Coursera model; matches reference screenshots. |
| D-02 | 2026-06-22 | Depth fixed at 3 for v1; "Module 1.1/1.2" = two lessons in a module, not a 4th level | Avoid nav/complexity cost; revisit if content demands. |
| D-03 | 2026-06-22 | **Authoring = block-based WYSIWYG**, structured JSON storage; MDX pipeline retired after parity | Google-Docs UX; structured data beats MDX text for a course platform. |
| D-08 | 2026-06-22 | **Editor library = Tiptap v3** (headless/ProseMirror). RESOLVED (was pending). Storage = ProseMirror JSON in R2; a standalone `renderDoc` (ProseMirror JSON → React) is the shared editor/player renderer | Headless → built with MUI for full Lumen consistency, no second UI stack (vs BlockNote/Mantine). Custom nodes: `callout`, `contentImage`, `videoEmbed`; shared display components in `src/components/content/`. |
| D-04 | 2026-06-22 | **Build real auth now** (was: anonymous localStorage progress) | User decision to do proper auth + RBAC first. |
| D-05 | 2026-06-22 | Item types v1 = **Reading, Video, Quiz, Discussion** | Full Coursera-like surface. |
| D-06 | 2026-06-22 | **Auth library = Better Auth** + Prisma adapter, self-hosted | TS-first, owns tables, first-class RBAC plugins, no lock-in. |
| D-07 | 2026-06-22 | **Roles = admin > teacher > student**; pick student/teacher at signup (no gatekeeping); admin seeded | User choice + need for a management/moderation tier. |
| D-08 | 2026-06-22 | Sign-in = email+password, Google, Microsoft, magic link; **email verification required** (open self-serve) | — |
| D-09 | 2026-06-22 | **QR login deferred** to Phase 6: scan-to-approve cross-device + device management + per-tier device limits (premium) | Custom build on one-time-token/device-auth + Redis; not needed for v1. |
| D-10 | 2026-06-22 | **Provider-agnostic email adapter**; default console (dev) + Resend (prod), swappable via `EMAIL_PROVIDER` | Future provider changes without code churn. |
| D-11 | 2026-06-22 | **Redis = Upstash** for secondary session storage / rate limiting / (future) QR & device tokens | Serverless-friendly, works on Vercel. |
| D-12 | 2026-06-22 | `role` stored as **String** (not a Prisma enum), constrained in app code to admin/teacher/student | Better Auth admin-plugin convention. Role chosen at signup via `intendedRole` (the admin plugin rejects a literal `role` input) + a `databaseHooks.user.create.before` clamp (admin never self-assignable); `POST /api/account/role` lets a signed-in user change student↔teacher later. |
| D-13 | 2026-06-22 | **Module-level gating** (password + schedule) on the `Module` model; password hashed with Node scrypt (`src/lib/module-password.ts`), exposed only as `hasPassword` | User asked for per-module config. Course has `published`; lesson-level gating not needed for v1. |
| D-14 | 2026-06-22 | Reading-lesson bodies stored as **block JSON in R2** at `courses/<courseId>/lessons/<lessonId>.json`; DB row is source of truth for existence | Extends the learning-note metadata/body split to courses. Block schema itself lands in Phase 4. |
| D-15 | 2026-06-22 | Validation uses **`z.enum` string-literal arrays** (`MODULE_KINDS`/`LESSON_TYPES`/`QUESTION_TYPES` in `validation.ts`), kept in sync with the Prisma enums by hand — NOT `z.nativeEnum` | Prisma 7's runtime enum object isn't reliably available in the bundled server runtime; `z.nativeEnum` threw `Cannot convert undefined or null to object`. |
| D-16 | 2026-06-22 | Phase-2 GET endpoints return published-course structure to anyone, drafts to owner/admin only (404 otherwise). **Module content gating (password/schedule) is NOT yet enforced** — deferred to Phase 3 (TODO in `GET /api/lessons/[id]/content`) | Player + gating enforcement is Phase 3; Phase 2 ships the authoring CRUD + structure. |
| D-17 | 2026-06-22 | Gating is **server-enforced** in one engine (`src/lib/module-gating.ts` + `getLessonGate`): content GET → 403 when locked, lesson GET nulls `videoUrl`, player payload omits gated `videoUrl`. Owners/admins bypass all gating. Password unlock = `ModuleUnlock` row (per user); schedule never password-bypassable | Supersedes the D-16 TODO. Single chokepoint keeps client/server consistent. |
| D-18 | 2026-06-22 | Player at **`/courses` + `/courses/[slug]`** (own namespace, not under `/learning`). Reading lessons use an **interim `ReadingView`** (minimal `{blocks}` renderer) — replaced by the shared block renderer in Phase 4 | Avoids slug collision with `/learning/[slug]`; rich reading rendering belongs with the editor. |
| D-19 | 2026-06-22 | Player presentational components that use MUI `component={Link}` (PlayerRail, LessonPane, ReadingView) are **Client Components**; the data fetch stays in the server page | RSC can't pass a component/function as a prop to a client component (`Functions cannot be passed directly to Client Components`). Caught by runtime smoke test, not the build. Index cards wrap `<Card>` in `<Link>` instead. |
| D-20 | 2026-06-22 | Validation uses `z.enum` arrays not Prisma enums (see D-15); editor toolbar inserts custom nodes via `insertContent` (no command augmentation); shared content components live in `src/components/content/` so they survive the Learning retire | Reduces coupling + TS friction. |
| D-21 | 2026-06-22 | Teacher authoring UI lives under **`/teach`** (dashboard, course editor with module gating + reorder, lesson editor mounting the block editor); guarded to teacher/admin. Reorder via sortOrder swap (no dnd dependency) | Full authoring surface on the Phase 2 APIs; minimal deps. |
| D-22 | 2026-06-22 | **Learning module RETIRED**: `learning` table dropped, MDX editor + `/learning` + `/api/learning` + `/api/mdx` deleted, `/`→`/courses`, sitemap lists courses. The MDX→Tiptap converter was built + unit-tested, then removed (one-time; the `learning` table was empty so the data migration was a no-op). **Original `learning/<id>.mdx` R2 objects were intentionally left as a backup.** CLAUDE.md is now stale re: the Learning module — see this doc + `auth.md` as the current source of truth. | User chose migrate-then-retire. No content lost (empty table); R2 backup retained for safety. |
| D-23 | 2026-06-22 | **Quiz**: saved whole (replace-all) via `PUT /api/lessons/[id]/quiz`; **graded server-side** in `/submit`; the answer key (`isCorrect`/`explanation`) is **stripped** from the student `GET`. Multiple-choice = all-or-nothing; pass = `score ≥ passingScore`; **unlimited retakes**; lesson completes only on pass | Never trust the client with answers; conventional grading. |
| D-24 | 2026-06-22 | **Discussion**: one-level threads per lesson (`DiscussionMessage.parentId`), gated like lesson content; delete allowed for author, course owner, or admin. Posting requires auth; reading follows lesson access | Matches the Phase 2 model; simple moderation. |
| D-25 | 2026-06-22 | **QR scan-to-approve login** (supersedes D-09's "deferred"): desktop creates a `DeviceLoginRequest` (DB table, 3-min TTL) → shows QR of `/link-device?req=<requestId>` → authenticated phone approves, attaching a Better Auth **one-time token** → desktop polls, claims via `oneTimeToken.verify` → session minted. requestId (high-entropy) is the secret channel; OTT is single-use | DB table chosen over Redis (works without Upstash creds). |
| D-26 | 2026-06-22 | **Per-tier device limit** (free=2, premium=5, `src/lib/device-limit.ts`): `session.create.after` hook evicts oldest sessions beyond the limit. **Must use `ctx.context.internalAdapter` (listSessions/deleteSessions), NOT `prisma.session`** — sessions live in **Upstash Redis secondary storage** (the DB `sessions` table is empty), so a Prisma query sees nothing. Tier is a manual flag (no billing). NOTE: Better Auth's `deleteSessions` leaves stale entries in the `active-sessions-<userId>` Redis list (validated away on read) — count valid sessions via `listSessions`, not the raw list. | Smoke test (not the build) caught that sessions are in Redis; this is the #1 gotcha for anyone touching sessions. |
