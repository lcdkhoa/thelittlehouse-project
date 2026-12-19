---
name: learning-platform
description: Product model and design-doc map. Load before building or changing classes and rosters, courses/modules/lessons, block authoring, the course player, module gating, progress, quizzes, discussions or the gradebook, so the work follows the North Star and the Decision Log.
---

# Learning Platform — product model & tracing

A **teacher-run LMS shaped like Moodle** (classes & rosters, gradebook, question bank,
restrict-access, proctoring, backup/restore), wearing a **Coursera-shaped learner skin** (catalog,
overview landing, `/learn` player, notes, series, certificates), sold as **SaaS to teachers**
(tiers/seats — a construct neither model has). The skin is **presentation, not capability**.
**When the two models disagree, Moodle wins.** Full reasoning: `docs/learning-platform-redesign.md`
§1. Follow the design; take an architecture question to the owner instead of improvising.

Repo-wide conventions (API contract, Prisma, MUI 9, reuse, Decision Log close-out) live in
`CLAUDE.md`/`AGENTS.md`. This skill adds the product model and where its truth is.

## Always do first

1. **Read the North Star** `docs/learning-platform-redesign.md`, and grep the Decision Log
   (`docs/changelogs.html`) for the area you touch. Grep `reverses: true` too: a later entry may
   reverse the one you found (D-465 reversed the guest mode of D-398).
2. **Read the as-is spec** of the feature: `docs/product/features/F-*.md` (grep a route, model or
   component name). It lists every role's behaviour, the endpoints and the open questions; terms are
   in `GLOSSARY.md`. A change in behaviour updates the spec in the same PR (`npm run docs:check`).
3. **Enrolment, capacity, scheduling or the gradebook** ⇒ read North Star §1.2–§1.3 and §7.1 first:
   classes are the platform's centre of gravity. Original class spec:
   `git show 0043196f:docs/superpowers/specs/2026-07-29-class-cohort-management-design.md`.
4. **Load the topic skill for the layer you touch**, before the first edit: `database` · `rbac` ·
   `auth` · `component-reuse` · `entitlements` · `icon-design` · `legal-compliance`.
5. Completing a North Star phase ⇒ update its §7 status in the same change.

## Core decisions (contradicting one needs a new Decision Log entry)

- Hierarchy: **Course → Module → Lesson item** (3 levels). "Module 1.1/1.2" = two lessons, not a 4th level.
- Authoring: **block WYSIWYG = Tiptap v3** (`src/components/BlockEditor/`), stored as **ProseMirror
  JSON in R2**, rendered by `renderDoc`. Teacher UI under `/teach`. The raw-MDX CodeMirror editor
  was deleted in Phase 4.
- Storage split: **Postgres = metadata/config**, **R2 = lesson bodies (JSON)**, Cloudinary = images,
  Bunny = video.
- Auth: **Better Auth**; roles **admin > teacher > student**, picked at sign-up; email verification
  required; email through `src/lib/email/`; Redis = Upstash.
- Module gating is **server-enforced**: password, scheduled release, progress, prerequisites. A
  teacher's restriction on their own course applies to **every** learner (D-307).
- Overview landing at `/courses/[slug]`, player at `/courses/[slug]/learn` (D-147).

## Map of truth

| Topic                                | Source                                                          |
| ------------------------------------ | --------------------------------------------------------------- |
| Vision, hierarchy, phasing           | `docs/learning-platform-redesign.md`                            |
| Decisions                            | `docs/changelogs.html`                                          |
| Behaviour per role, open questions   | `docs/product/features/F-*.md`, `GLOSSARY.md`                   |
| Handlers, guards, models (generated) | `docs/api/` (OpenAPI, permission matrix, ERD)                   |
| Auth, RBAC, email adapter            | `docs/auth.md`                                                  |
| Design tokens (Nhà Nhỏ)              | `docs/design_philosophy.md`                                     |
| Block editor (Tiptap)                | `src/components/BlockEditor/` + renderer `render/renderDoc.tsx` |
| Teacher authoring UI                 | `src/app/teach/`                                                |
| Course player                        | `src/app/courses/`                                              |
| Env setup                            | `docs/ENV_SETUP.md`                                             |

## Quiz conventions

Read before touching any quiz renderer, editor, grading or review screen.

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
