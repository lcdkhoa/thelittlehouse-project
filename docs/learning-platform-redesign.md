# 🎓 Learning Platform Redesign — North Star

> **Status:** Living document and the single source of truth for the platform's **product model**.
> Read this before touching any platform code. When a decision changes, update the **Decision Log**
> (§9) — do not let code and doc drift.
>
> **Renamed in spirit, 2026-08-01 (D-306).** This started life as a plan to turn a flat MDX-notes
> blog into a "Coursera-style course platform". That migration finished long ago, and the product
> then kept moving — toward a **teacher-run LMS**. §1 below now describes what the thing _is_, not
> what it was migrating from.

Related docs: [`auth.md`](./auth.md) · [`design_philosophy.md`](./design_philosophy.md) (Nhà Nhỏ) ·
[`BLOCK_EDITOR.md`](./BLOCK_EDITOR.md) · [`ENV_SETUP.md`](./ENV_SETUP.md) · index of every doc: [`README.md`](./README.md)
Skills: `learning-platform` (product model) plus the topic skills `database`, `rbac`, `auth`,
`component-reuse` — the rules an implementer must follow, layer by layer.

---

## 1. Vision — what this product is

A **teacher-run LMS shaped like Moodle**, wearing a **Coursera-shaped learner skin**, sold as
**SaaS to individual teachers**. Three layers, each answering a different question. **Never infer
one from another** — most design mistakes here come from reading capability off the skin.

| Layer                     | Shaped like      | What it owns                                                                                                                                                                                               |
| ------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Teaching & assessment** | **Moodle / LMS** | Classes & rosters, gradebook, assignments + rubrics, cross-course question bank, quiz attempts/pools/time limits, proctoring, restrict-access, co-teachers, announcements, live sessions, backup & restore |
| **Learner surface**       | **Coursera**     | Public catalog, course overview landing + Enroll CTA, `/learn` player (module rail, progress checks), notes & highlights, series, certificates                                                             |
| **Commercials**           | **Neither**      | Tiers (free/premium/ultra), **seats**, per-course caps, discounts, orders — SaaS constructs Moodle has no concept of and Coursera solves at institution scale, not per-teacher                             |

### 1.1 The governing rule

**When the Moodle model and the Coursera model disagree, Moodle wins.** The learner surface is
_presentation_. Worked example — **capacity**: the Coursera answer is cumulative sign-ups, the
Moodle answer is a concurrent roster. **D-288** deleted the 30-day enrolment window and made a seat
= a member of an ACTIVE `MANAGED` class; the class spec called the old cap _"mảnh Coursera cuối
cùng còn sót lại"_.

**Corollary: the teacher is sovereign inside their own course.** Don't invent restrictions on a
teacher's own course or class in the name of "protecting self-paced learners" — module gating
(password _and_ schedule) applies to every learner regardless of class kind (§5, D-307).

### 1.2 Where the shift was decided

Not here — this doc is catching up. The call was made in
the class & cohort design spec, §2 (D-287 → D-294; the file was removed from the tree in D-455 — read it with
`git show 0043196f:docs/superpowers/specs/2026-07-29-class-cohort-management-design.md`):

> Nền tảng đi theo **mô hình Moodle/LMS** (giáo viên quản lý lớp chặt), **không** theo mô hình
> MOOC/Coursera. Sản phẩm thực tế đã đi hướng này từ lâu — `RosterTable`, `GradingQueue`,
> `FallingBehindPanel`, `StudentJourney`, sổ điểm đều là công cụ quản lý lớp; trần đếm-ghi-danh
> -tích-luỹ là mảnh Coursera cuối cùng còn sót lại.

### 1.3 What "class" means structurally

`Course` = **the syllabus**. `Class` = **a cohort running it** (own roster, own schedule, own
gradebook). One course → many classes. Every course auto-gets exactly one `OPEN` class (self-study,
costs no seat) plus 0..n `MANAGED` classes the teacher creates (each member costs a seat). Every
`Enrollment` belongs to exactly one class.

Roster management is **invite-based, not force-enrol**: a teacher admits only students already
enrolled on the course; an unknown email becomes a `ClassInvite` the student must accept
(`src/app/api/classes/[id]/members/route.ts`).

### 1.4 Authoring

Block-based WYSIWYG with a Google-Docs feel (Tiptap → structured JSON), covered in §3. The original
migration target — feature parity with the retired raw-MDX editor for callouts, video, images and
alignment — was met and is no longer a live constraint.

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
- **Module** = an ordered section. (The old `kind` field — intro/quiz/references — was **removed**; see D-39.)
- **Sub-module (`Section`)** = an optional titled group of lessons inside a module (Coursera's "Welcome to the Course" / "[Optional] …" headers). A module may have lessons directly (no sub-modules). See **D-39**.
- **Lesson item** = one consumable unit with a `type`. Completion is tracked per item.
- Depth is now **4 levels** (Course → Module → Sub-module → Lesson); sub-modules are optional so a module can still be a flat list. This **supersedes D-02** (which fixed depth at 3) — real content needed the grouping (see D-39).

### 2.2 Storage split (evolves the current DB-metadata + R2-body pattern)

The current pattern — **Postgres holds metadata, R2/Cloudflare holds bodies** — is kept and extended:

| Data                                             | Store                                                            | Notes                                                                                                                |
| ------------------------------------------------ | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Course/Module/Lesson **metadata, order, config** | Postgres (Prisma)                                                | titles, slugs, `sortOrder`, type, password hash, availability window                                                 |
| Course **classification** (subject + level)      | Postgres (Prisma)                                                | `Category` lookup table (grouped, bilingual) via `categoryId` + `CourseLevel` enum + free-form `tags`. See **D-96**. |
| Lesson **body** (reading blocks)                 | R2 as structured **JSON** (`courses/<courseId>/<lessonId>.json`) | replaces `learning/<id>.mdx`; block document, not MDX text                                                           |
| Quiz questions                                   | Postgres                                                         | structured, queried for grading                                                                                      |
| Discussion messages                              | Postgres                                                         | needs identity + moderation                                                                                          |
| Progress / enrollment                            | Postgres (per-user)                                              | see auth.md                                                                                                          |
| Images / video uploads                           | Cloudinary (images) / R2 (files)                                 | unchanged                                                                                                            |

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

## 4. Course player (Coursera-shaped presentation)

> Reminder from §1: the player is the **learner skin**. Its Coursera look says nothing about what
> the platform can do — capability lives in the class/gradebook layer.

- **Left rail:** collapsible module tree; each lesson shows type icon + completion check; current lesson highlighted.
- **Top bar:** "X / N items" progress + progress bar (per §6).
- **Main pane:** renders the lesson by type (reading blocks / video player / quiz / discussion).
- **Footer:** "Go to next item" advances through the flattened lesson order.
- **Responsive:** rail becomes a drawer on mobile (reuse `DeviceContext`, MUI 9 `Drawer` `slotProps.paper`).
- **Design:** strictly Lumen tokens (`docs/design_philosophy.md`) — no hardcoded colors/sizes.

---

## 5. Per-module configuration (confirmed)

Each module (and optionally course/lesson) carries config:

| Config                            | Behavior                                                                                                                                                                                                                                            | Identity need                     |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| **Password gate**                 | Module locked → the player shows a locked view + unlock prompt; the body is not sent (`LockedView`, no R2 fetch). Verify against per-module hashed secret (bcrypt/argon). Unlock state stored per session/user.                                     | per-user                          |
| **Scheduled release**             | `availableFrom` / `availableUntil`. Before/after window → locked state with countdown. Server-enforced (don't trust client clock).                                                                                                                  | none                              |
| **Progress tracking**             | Per-item completion, course % complete, "resume where you left off".                                                                                                                                                                                | **per-user (auth)** — see auth.md |
| **Section / Lesson gate (D-410)** | Password + schedule also per **section** (nhóm) and per **lesson**; effective lock = module → section → lesson, outermost locking tier wins (`computeAccessLock`, `src/lib/module-gating.ts`). Own unlock tables (`SectionUnlock`, `LessonUnlock`). | per-user (unlock)                 |
| **Prerequisites (future)**        | Module N locked until Module N-1 complete.                                                                                                                                                                                                          | per-user                          |

Gating is **server-enforced**: the API never returns gated bodies to an unauthorized/locked request; the client only renders the lock UI.

> **Scope — settled 2026-08-01 (D-307, reverses Đ10).** Both gates apply to **every** learner,
> whatever class they sit in. `computeModuleLock` (`src/lib/module-gating.ts`) takes
> `passwordHash` / `availableFrom` / `availableUntil` / `isUnlocked` / `isOwnerOrAdmin` and **no
> class kind** — which is the intended behaviour, not an oversight. Đ10 of the class spec ("khoá
> module theo lịch chỉ áp dụng cho lớp MANAGED") was written but never implemented, and is now
> withdrawn: **the teacher is sovereign inside their own course.** Only owner / admin / accepted
> co-teacher bypass the lock.
>
> **Per-class schedule / password (D-432, phase 3 part 2).** A `MANAGED` class may override the
> course window, due date and password per module/section/lesson via `ClassScheduleOverride`
> (`prisma/schema.prisma`). Effective lock columns come from `applyLockOverride` →
> `lessonLockTiers(…, overrides)` (`src/lib/module-gating.ts`); staff / self-paced
> (`OPEN`) learners see the course schedule (`NO_OVERRIDES`).

---

## 6. Progress tracking

- **Now (auth being built):** per-user, server-persisted from day one (we are implementing real auth — see `auth.md`).
- **Model:** `Enrollment` (user↔course) + `LessonProgress` (user↔lesson: started/completed, timestamps, score for quizzes).
- **UI:** checkmarks in the rail, top progress bar, course-card progress, resume CTA.

> Original plan considered anonymous localStorage progress; superseded by D-04 (build real auth now).

---

## 7. Phasing & roadmap

Build in vertical, shippable slices. **Status: Phases 1–10 shipped** (course
platform, editor, auth/RBAC, player, gating, progress, quizzes/discussions,
subscriptions/billing). Phase 0 (docs & skill) is ongoing maintenance — see the
Decision Log for the latest changes, including the VietQR payment pivot (D-114)
and the 2026-07-02 audit remediation (D-116).

| Phase                               | Scope                                                                                                                                                                                                                                                                                                                                                                                                                           | Status          |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| **0. Docs & skill**                 | This doc, `auth.md`, consistency skill, decision log                                                                                                                                                                                                                                                                                                                                                                            | **in progress** |
| **1. Auth foundation**              | Better Auth + Prisma schema (User/Account/Session/Verification + roles), email adapter, sign-in/up UI, RBAC wired into `requirePermission`, role-at-signup, email verification                                                                                                                                                                                                                                                  | **done**        |
| **2. Course data model**            | Prisma: Course/Module/Lesson/Quiz/Enrollment/Progress/Discussion + ModuleUnlock; CRUD APIs (courses/modules/lessons + R2 lesson content) via shared helpers; teacher-only writes                                                                                                                                                                                                                                                | **done**        |
| **3. Course player**                | Coursera-style player at `/courses` + `/courses/[slug]`: rail, progress bar, per-type rendering; password + schedule gating (server-enforced, owner bypass); enrollment/progress/module-unlock endpoints                                                                                                                                                                                                                        | **done**        |
| **4. Block editor + migration**     | Tiptap WYSIWYG editor + shared `renderDoc`; teacher authoring UI (`/teach`); MDX→Tiptap converter; Learning module retired (table dropped, `/`→`/courses`)                                                                                                                                                                                                                                                                      | **done**        |
| **5. Quiz + discussion**            | Quiz authoring (`/teach`), server-graded taking in the player; per-lesson threaded discussion with moderation. Player placeholders replaced                                                                                                                                                                                                                                                                                     | **done**        |
| **6. QR login + devices + premium** | Cross-device scan-to-approve login (oneTimeToken + `DeviceLoginRequest`), device management (list/revoke), per-tier active-device limits (evict oldest)                                                                                                                                                                                                                                                                         | **done**        |
| **7. Completion criteria**          | Configurable per-lesson completion (manual / scroll-end / min-time / watch-to-end / pass-quiz), required-vs-optional, in-video questions (direct uploads). See **D-36**.                                                                                                                                                                                                                                                        | **done**        |
| **8. Notifications**                | In-app notification bell (transactional / marketing / system); fan-out-on-read broadcasts + per-user receipts; opt-in marketing consent; admin broadcast UI; invite→notification (incl. pre-signup backfill); Supabase Realtime delivery + polling fallback; rate-limit + idempotency. See **D-43/44/45** + `docs/notifications.md`.                                                                                            | **done**        |
| **9. Gating & Management**          | Centralized typed feature management (Plan/Feature/PlanFeature models & admin matrix UI), client hooks, and 6 concrete tier gates (autosave, docx import, enrollment cap, course cap, quiz attempts, and math rendering). See **D-97/98/99/100/101**. The enrollment cap was later removed: capacity = class seats (D-288, §7.1).                                                                                               | **done**        |
| **10. Payment & Billing**           | Payment adapters (HMAC-signed MoMo/VNPay + VietQR), immediate downgrade, upgrade time proration (bonus days), client upgrade/pricing previews, order history, and daily cron lifecycle. **Live flow = VietQR manual transfer + admin confirmation (D-114); MoMo/VNPay adapters+IPN exist but are hidden pending business registration.**                                                                                        | **done**        |
| **11. Assignments & Gradebook**     | ASSIGNMENT lesson type (text/file submissions in R2, teacher grading + rubric + feedback), per-course gradebook (teacher matrix; export `.xlsx` in the UI, CSV via the API only; no student gradebook view yet). Gates: `max_assignments_per_course` 3/40/∞, `grading_rubric` premium+, `gradebook_export` ultra. Spec: `docs/superpowers/specs/2026-07-04-phase-11-assignments-gradebook.md`. See **D-135/D-136**.                                                                 | **done**        |
| **12. Question bank & exams**       | Teacher-owned cross-course question bank (copy-on-use snapshots), quiz random pool + shuffle + time limit, attempt-start served-question snapshot, docx→bank import. Gates: `question_bank_size` 50/500/5000, `quiz_random_pool` premium+. Spec: `docs/superpowers/specs/2026-07-04-phase-12-question-bank.md`. See **D-135/D-137**.                                                                                            | **done**        |
| **13. Class & communication**       | Per-course announcements (new COURSE notification audience), co-teachers (`CourseTeacher` + team-aware `requirePermission`, owner-only allowlist), live-session schedule with `publishAt`-based reminders. Gates: `co_teachers_per_course` 0/1/5, `live_sessions` premium+, `announcement_email` ultra. Spec: `docs/superpowers/specs/2026-07-04-phase-13-class-communication.md`. See **D-135/D-139**.                         | **done**        |
| **14. AI-assisted authoring**       | Draft-only AI generation (quiz from reading lesson, lesson summary) via server-only `src/lib/ai/` + Anthropic API; monthly quota `ai_generations_per_month` 0/10/100 (`AiUsage` counter, `requireWithin`), kill-switch + rate limits. Spec: `docs/superpowers/specs/2026-07-04-phase-14-ai-authoring.md`. See **D-135**.                                                                                                        | **planned**     |
| **15. Course overview & series**    | Coursera-style overview (landing) page at `/courses/[slug]` (hero + Enroll CTA, stat card, About/Content/Courses tabs, instructor card, Q&A placeholder); player moved to `/courses/[slug]/learn`; PUBLIC-course overview + `/instructor/[id]` profile are anonymous-accessible (middleware allowlist + loader RBAC); `CourseSeries` light (owner-only shelf of related courses); `Course.outcomes`, `User.bio`. See **D-147**. | **done**        |

> **Spec paths in the tables of §7 and §7.1 are historical.** Every file under `docs/superpowers/`
> dated before 2026-11-16 was removed from the tree in D-455; read one with
> `git show 0043196f:<path>`. The Decision Log entries named in each row are the live record.

### 7.1 The LMS turn — beyond the numbered phases

The numbered phases above stop at the Coursera-shaped product. What came next is what made this an
LMS (§1), and it is **not** in the table because it was not part of the original roadmap:

| Epic                      | Scope                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Status                         |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| **Teacher hub**           | `/teach/classroom` — course grid, grading queue, attention panel, per-course roster and per-student journey. See **D-257**.                                                                                                                                                                                                                                                                                                                                                                                                 | **done**                       |
| **Owner transfer**        | Owner-only two-step invite → accept (`CourseOwnerTransfer`): recipient's account quotas hard-block the handover, per-course capacity only warns, whole handover commits in one transaction. Invite UI lives in the course **Settings** drawer, not Classroom. Spec: `docs/superpowers/specs/2026-07-26-owner-transfer-design.md`. See **D-263/D-264**.                                                                                                                                                                      | **done**                       |
| **Classes & cohorts**     | `Class`/`ClassMembership`/`ClassInvite`; one auto `OPEN` self-study class + 0..n `MANAGED` rosters per course; seats replace the time-windowed enrolment cap; class schedule anchor; reset-progress; per-class student codes (`ClassStudentCode`, owner/admin only, in the gradebook .xlsx — D-461). Spec: `docs/superpowers/specs/2026-07-29-class-cohort-management-design.md`. See **D-287 → D-294**.                                                                                                                    | **phases 1–2 done, 3 pending** |
| **Course edit history**   | `Course.contentUpdatedAt/By` + `Lesson.lastEditedAt/By` ("last edited · by X" on the `/teach/courses` card and the lesson editor header, co-teachers included) and an append-only `CourseEditLog` (who · what · which item · when · changed field NAMES, no values; 10-minute coalescing; owner + admin only; 12-month purge cron). Written by one best-effort helper `recordCourseEdit` from every course-content write route. Spec: `docs/superpowers/specs/2026-12-08-course-content-edit-log-design.md`. See **D-476**. | **done**                       |
| **Groups within a class** | Moodle-style groups (split a class into teams, assign work per team).                                                                                                                                                                                                                                                                                                                                                                                                                                                       | not started                    |

**This epic — not Phase 14 — is the platform's current centre of gravity.** Read the class spec
before designing anything that touches enrolment, capacity, scheduling, or the gradebook.

### 7.2 Platform direction — self-serve white-label (owner intent, not yet a decision)

On 2026-11-16 the owner stated the goal: standardise the codebase so it can run as one platform
**and** let a teacher or tutoring centre white-label it on their own terms, the way a Vercel team
gets its own project and domain. This would reverse two standing decisions — "brand ≠ tenant"
(D-154) and "multi-tenancy dropped" (D-230 and after) — so it needs its own Decision Log entry with
`reverses: true` before any work starts. The 2026-11-16 audit (D-455) measured the distance:

| A self-serve platform needs       | Today                                                                        |
| --------------------------------- | ---------------------------------------------------------------------------- |
| A tenant in the database          | None. `User.brandId` only — no index, no FK, no query filters on it          |
| Brand and theme set at runtime    | `BrandId` / `ThemeId` are TypeScript unions; semantic palettes hand-tuned    |
| Data scoped per tenant            | One catalog, one category tree, one RBAC model for every brand               |
| Tenant roles                      | `admin` / `teacher` / `student` + co-teacher (accepted or not)               |
| Custom domains                    | Host allowlist in code; `trustedOrigins` built once at boot                  |
| Billing per tenant                | Tier lives on `User`; one bank account hard-coded in the VietQR webhook      |
| One place to enforce tenant scope | No service layer: 126 route files and 36 `.tsx` files import Prisma directly |

Order that keeps each step shippable: (1) hardening wave 1 — close the gaps in `docs/auth.md` §9;
(2) `Organization` + membership + `organizationId` on the course tree, enforced in one place;
(3) brand registry in the database with a strict token schema and a generated, AA-checked semantic
palette; (4) wildcard subdomains, then custom domains; (5) billing per organisation and a tenant
admin area. Only step 1 is specified.

> **Phases 1–13 and 15 are complete.** Phase 14 (AI-assisted authoring, D-135) is **not built**
> (no `src/lib/ai/`, no `AiUsage` model as of 2026-11-16); its spec is in git history. The platform features: Better Auth + QR login + device/subscription gating · Course→Module→Lesson · Tiptap block editor with rich text, math, and custom nodes · Coursera-shaped player with gating & settings · quizzes & threaded discussions · assignments (text/file submissions, teacher grading + rubric) & per-course gradebook · classes/rosters & the teacher hub · notifications bell & preference management · automatic certificate generation · VietQR manual payment (MoMo/VNPay adapters dormant, D-114) & subscription billing life-cycle.

Each phase: keep `npm run lint` + `npm run build` green; update this doc's Decision Log + the affected design doc.

---

## 8. Cross-cutting conventions (must follow)

- **API contract:** every write routes through `requirePermission(req, action, resource)` (`src/lib/auth.ts`); responses use `jsonOk`/`jsonError` + `handleApiError` (`src/lib/api-helpers.ts`); inputs validated with zod (`src/lib/validation.ts`). DB routes set `runtime="nodejs"` + `dynamic="force-dynamic"`.
- **Server-only modules** import `"server-only"`.
- **Design:** **Nhà Nhỏ** tokens only (`docs/design_philosophy.md`; Lumen v1 was retired in D-125/126) — read `theme.palette.*` / `theme.typography.*`, never hardcode. The app is **light-only** (D-157): no `applyStyles("dark", …)`, no `[data-color-scheme]`. Skins are swappable per teacher (D-181) — see CLAUDE.md **Frontend conventions**.
- **MUI 9:** no system props on Box/Grid/Stack/Typography/Link — use `sx`; `Drawer` uses `slotProps.paper`; icons come from `@/components/icons` (`@mui/icons-material` removed, D-341).
- **Topic skills are mandatory:** load `database`, `rbac`, `auth` or `component-reuse` before the first edit in that layer. They hold the rules; this section is only the summary.
- **Hydration:** client components reading browser state render a default until `mounted`.
- **Prisma:** tables live in the `littlehouse` Postgres schema (`@@schema("littlehouse")`). After schema edits run `db:generate` + a migration; destructive migrations are hand-authored (see CLAUDE.md Migrations note).
- **Path alias:** `@/*` → `src/*`.
- **Page metadata (browser tab title):** root `layout.tsx` exports `rootMetadata` from `src/lib/page-metadata.ts` — template `{title} | Ngôi Nhà Nhỏ`, default `SITE_TITLE`. Server pages set `generateMetadata()`; client-only routes (auth) set it in a route `layout.tsx`. Use **`pageTitleFromKey("dotted.i18n.key")`** for static labels and **`pageTitleFromLabel(name, fallbackKey?)`** for DB-backed names (course/lesson/user). Locale comes from the cookie via `getT()` (same as the rest of the UI). Teach `LessonEditor` also syncs `document.title` on rename so the tab updates without reload.
- **Tables (data lists):** use the shared **`<ModernTable>`** component (`src/components/ModernTable/`). Column config is declarative via `ModernTableColumn<T>[]` with optional `renderFn?: (row: T) => ReactNode` for custom cell content; auto-renders `row[key]` when no `renderFn` is provided. Built-in **URL-driven pagination** (default 10 rows/page) via `ModernPagination`, loading skeletons, empty state, and `onRowClick`. For server-side pages pass `page`/`total`/`basePath` (SSR pattern); for client-side pages slice data and pass `paginatedData`/`filteredTotal`. Do **not** hand-roll `<Table>` + `<TableHead>` + `<TableBody>` + `<ModernPagination>` in page files — use `ModernTable`. See D-113.

---

## 9. Decision Log

> **Moved to [`docs/changelogs.html`](./changelogs.html).** The full append-only Decision Log
> (D-01 → D-207 and onward) is now a self-contained, searchable/filterable page — open it in a
> browser. It was lifted out of this North-Star doc so the giant decision table no longer bloats it;
> this file now carries only the vision / architecture / roadmap above.

**It is still the always-update record for decisions.** Every session that makes an
architecture / behavior / convention decision — or completes a chunk of work — must append a new
`D-<n>` entry. The data lives in the `DECISIONS[]` array near the bottom of `docs/changelogs.html`;
add one object at the **end** of the array (the page sorts newest-first by ID automatically):

```js
{ "id": "D-208", "date": "2026-07-18", "decision": "**Short bold lead.** Full details…",
  "notes": "Rationale / owner’s call.", "tags": ["Quiz"], "reverses": true }
```

- `decision` / `notes` accept inline Markdown — `**bold**`, `` `code` ``, `[links](…)`, `$LaTeX$`.
- `tags` is optional (chips are derived from whatever tags exist); `reverses: true` is optional and
  marks the entry as superseding an earlier one.
- **Reversing a past decision = add a new entry that supersedes it — never edit history.**
