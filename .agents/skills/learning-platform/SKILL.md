---
name: learning-platform
description: Load before any work on the learning platform (classes & rosters, courses/modules/lessons, block WYSIWYG authoring, auth/RBAC, course player, module gating). Use when implementing or changing any of those, or progress, quizzes, discussions, or the gradebook. Keeps work aligned with the design docs and decision log.
---

# Learning Platform — consistency & tracing

A **teacher-run LMS shaped like Moodle** (classes & rosters, gradebook, question bank,
restrict-access, proctoring, backup/restore), wearing a **Coursera-shaped learner skin** (catalog,
overview landing, `/learn` player, notes, series, certificates), sold as **SaaS to teachers**
(tiers/seats — a construct neither model has). The skin is **presentation, not capability**.
**When the two models disagree, Moodle wins.** Full reasoning: `docs/learning-platform-redesign.md`
§1. Stay consistent with the design — do not improvise architecture.

## Always do first

1. **Read the north star:** `docs/learning-platform-redesign.md` (vision, hierarchy, storage split,
   phasing, conventions). The **Decision Log** is a separate page — `docs/changelogs.html` (open in a
   browser; data in its `DECISIONS[]` array, one object per line). **Don't read the whole file**
   (~100k tokens): `grep` a specific `D-###` or `Read` the last ~20 lines for recent context.
2. **For auth/RBAC work** also read `docs/auth.md`.
3. **For UI** apply `docs/design_philosophy.md` (**Nhà Nhỏ** tokens; Lumen v1 retired in D-125/126) —
   never hardcode colors/sizes, and the app is light-only (D-157).
4. **For anything touching enrolment, capacity, scheduling or the gradebook**, read §1.2–§1.3 and
   §7.1 of the north star first — the class epic is the platform's current centre of gravity, not
   the numbered phases. The original class spec was removed from the tree on 2026-11-16; read it
   with `git show 0043196f:docs/superpowers/specs/2026-07-29-class-cohort-management-design.md`.
5. Check status in §7/§7.1 of the north star. Work the **current** epic; don't jump ahead.
6. **Load the topic skill for the layer you touch**, before the first edit: `database` (schema,
   migrations, queries) · `rbac` (routes, guards, trust boundary) · `auth` (sessions, sign-in,
   `User` fields) · `component-reuse` (any UI) · `entitlements` (tiers, billing) ·
   `icon-design` (icons). They carry the rules; this skill carries the product model.

## Core decisions (do not silently contradict — see `docs/changelogs.html` for full list)

- Hierarchy: **Course → Module → Lesson item** (3 levels). "Module 1.1/1.2" = two lessons, not a 4th level.
- Authoring: **block-based WYSIWYG = Tiptap v3** (`src/components/BlockEditor/`), content stored as
  **ProseMirror JSON in R2**. Shared renderer `renderDoc` (JSON→React). Teacher UI under `/teach`.
  The old raw-MDX CodeMirror editor + `/learning` module are **retired/deleted** (Phase 4) — gone, not legacy.
- Storage split: **Postgres = metadata/config**, **R2 = lesson bodies (JSON)**, Cloudinary = images.
- Auth: **Better Auth** + Prisma adapter; roles **admin > teacher > student**; pick role at signup;
  email verification required; **email via the `src/lib/email/` adapter** (never call a provider SDK
  directly); Redis = **Upstash**.
- Module gating (**server-enforced**): password (blur + unlock), scheduled release, progress, prerequisites.
- QR device login and per-tier device limits are **built** (`/link-device`, `DeviceLoginRequest`,
  `device_limit`) — see the `auth` skill.

## Non-negotiable conventions

- Writes route through `requirePermission(req, action, resource, opts)` (`src/lib/auth.ts`).
- API responses use `jsonOk`/`jsonError` + `handleApiError` (`src/lib/api-helpers.ts`); validate input
  with zod (`src/lib/validation.ts`). DB routes set `runtime="nodejs"` + `dynamic="force-dynamic"`.
- Prisma tables use `@@schema("littlehouse")`. After schema edits: `npm run db:generate` + a migration.
  **Every** migration is hand-authored and applied with `npm run db:migrate:deploy` — see the
  `database` skill.
- Server-only modules import `"server-only"`. Path alias `@/*` → `src/*`.
- **Reuse shared components — don't duplicate.** Before adding a new component under `src/components/`,
  search it for one with the same/similar role (e.g. the `Modern*` primitives). Use it if it fits; if it's
  almost-right, **extend it (add a prop) and ask the user first** — never fork a near-duplicate.
- MUI 9: use `sx` (no system props), `Drawer` → `slotProps.paper`. Icons come from
  `@/components/icons`; `@mui/icons-material` is gone (D-341).
- Keep `npm run lint` and `npm run build` green before finishing.

## When you make or change a decision

**Append to the Decision Log (`docs/changelogs.html`)** — add a `D-<n>` object at the end of the
`DECISIONS[]` array by `Edit`ing the `];` tail (no full read needed; the page sorts newest-first by ID);
never edit history; to reverse a decision add a superseding entry (`"reverses": true`). Update the relevant design doc (`auth.md` for auth, the north star
otherwise) in the same change so docs never drift from code. If you complete a phase, update §7's status.

## Map of truth

| Topic                                  | Source                                                          |
| -------------------------------------- | --------------------------------------------------------------- |
| Vision, hierarchy, phasing             | `docs/learning-platform-redesign.md`                            |
| Decision Log                           | `docs/changelogs.html`                                          |
| Auth, RBAC, schema, email adapter, env | `docs/auth.md`                                                  |
| Design tokens (Nhà Nhỏ)                | `docs/design_philosophy.md`                                     |
| Block editor (Tiptap)                  | `src/components/BlockEditor/` + renderer `render/renderDoc.tsx` |
| Teacher authoring UI                   | `src/app/teach/`                                                |
| Course player                          | `src/app/courses/`                                              |
| Env setup                              | `docs/ENV_SETUP.md`                                             |
| DB / RBAC / auth / UI rules            | skills `database` · `rbac` · `auth` · `component-reuse`         |

## Quiz conventions

Moved from `CLAUDE.md` (doctor, 2026-12-08). Read before touching any quiz renderer, editor,
grading or review screen.

- **One quiz renderer.** `src/app/courses/components/QuizQuestionItem.tsx` renders **every**
  question type for both `QuizRunner` and the video checkpoint dialog (D-183) — extend it (and
  `GroupField`/`MatchingField`/`ClassificationField`). A **GROUP child** reuses the same per-type
  components and editor blocks as a top-level question (D-187): `FillBlankField` (`FillBlankPrompt`
  renders `<n>` markers inline), `ChoiceOptionCard`, `MatchingField`, `ClassificationField`, and
  `FillBlankFields`/`MatchingFields`/`ClassificationFields`/`ChoiceOptionsFields` in `QuizEditor`.
- **Answer comparison** — server grading and client colouring — goes through
  `src/lib/quiz-grade-core.ts` (wrapping `answerMatches` from `src/lib/math-answer.ts`), never a
  hand-rolled `trim().toLowerCase()`.
- **Review reveals the answer key for every type (D-216):** FILL_BLANK via `FillBlankAnswerKey`,
  choice/TF by marking the correct option, MATCHING/CLASSIFICATION via a "correct →" caption. A VIDEO
  lesson shows it only **after the quiz is finalized** (`VideoLessonPlayer`, guard
  `result.results?.length`); the mid-video checkpoint reveals nothing.
- **Math in quizzes (D-186).** Text fields carry inline LaTeX `$…$` / `$$…$$`; every answer field in
  `QuizEditor` offers the formula insert, and every learner-facing render goes through `MathText`
  (`src/components/BlockEditor/render/MathText.tsx`). FILL_BLANK blanks whose key has math are
  flagged via public `mathBlanks` (never the answer) and render `MathAnswerField` (MathLive). CHART
  labels are SVG `<text>` and carry no math.
