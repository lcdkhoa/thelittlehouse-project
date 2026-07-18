# HANDOFF — project state & continuation prompts

> **Purpose:** single "start here" doc for picking work back up (e.g. on a **new machine**).
> Snapshot taken **2026-07-12**. Canonical sources remain authoritative — this file just
> orients you and hands you ready-to-paste prompts. Always re-verify against code before acting.
>
> **Canonical docs (authoritative, always current):**
>
> - `docs/learning-platform-redesign.md` — vision, roadmap.
> - `docs/changelogs.html` — **Decision Log** (D-01 → **D-207**), searchable page; data in `DECISIONS[]`.
> - `CLAUDE.md` — architecture summary + conventions.
> - `docs/auth.md`, `docs/superpowers/specs/**`, `docs/superpowers/plans/**` — deep dives.
> - `.claude/skills/learning-platform/` — the learning-platform skill.

---

## 1. New-machine bring-up

The full history is on the remote (`origin/master`); nothing is stranded locally.

```bash
git clone <origin>                 # everything is pushed; master == origin/master
cd thelittlehouse-project
npm install
cp .env.sample .env.local          # then fill in the real values (see below)
npm run db:generate                # regenerate Prisma client
npm run dev                        # localhost:3000
```

**`.env.local` — only these sections are still relevant** (the sample's Vietnamese docs mention
removed features): **Next.js**, **Database** (`DATABASE_URL` pooled :6543 + `DIRECT_URL` direct :5432,
Supabase), **Cloudinary**, and **Cloudflare R2** (`CLOUDFLARE_R2_*` / `CLOUDFLARE_API_TOKEN` — required
for lesson/assignment bodies). Prisma CLI loads `.env.local` via `prisma.config.ts`.

> ⚠️ **Memory is NOT in this repo.** Claude Code's project memory lives at
> `~/.claude/projects/D--local-repo-thelittlehouse-project/memory/` (outside git). If you want the
> assistant's accumulated context on the new machine, copy that `memory/` folder across manually, or
> rely on this HANDOFF + the Decision Log, which capture the same state.

---

## 2. Current state (2026-07-12)

**Working tree clean. `master` == `origin/master`. All feature branches merged. Nothing pending in git.**

### ✅ Playful Editorial epic (D-162 → D-174) — COMPLETE + MERGED

Full per-surface UI recompose onto the custom design system. Rollout order all done:
teacher studio (D-163→168) → student experience (D-169→172) → account/admin (D-173→174).
Every surface is MUI-icon-free (documented exceptions only). Custom icon set = **78** glyphs
(BATCH_A→M). Merge commits: student `b24cdd4`, account `6412092`, admin `132258a`.

### ✅ Post-epic work (all shipped, merged, pushed)

- **D-175** — Quiz UI polish: `MathText` now honors author Enter key (renders `\n`→`<br/>`, spaces
  still collapse); MC/single-choice option cards get `spacing={1.25}`.
- **D-176 / D-177** — **Two new quiz question types**: `CLASSIFICATION` (drag/tap cards into bins,
  partial credit, multi-card bins) + `GROUP` (one shared stimulus + heterogeneous sub-exercises,
  scored per-child summed). Both **premium+**, both live in `Question.data` (no new tables; enum-only
  migration `20260711000000_classification_group_question_types`). New gated features
  `interactive_classification` + `question_groups`. Pure helpers `src/lib/classification-question.ts`
  - `src/lib/group-question.ts`. D-177 refined authoring to category-centric + tap-first placement.
- **D-178** — DISCUSSION lessons get an **optional authorable body** (reuses READING body pipeline +
  BlockEditor, same R2 path, no schema change) + fixed **co-teacher preview 404** in
  `getCoursePlayerData` (was the one player loader not team-aware).
- **D-179** — CHART **PIE builder** render (student picks slice count + per-slice slider/label,
  no forced-100, grades by label). Authoring unchanged. `src/components/quiz/ChartInteractive/PieBuilder.tsx`.
- **D-180** — CHART **optional title/caption** (`ChartData.title`, public, rendered under the figure
  in all modes). No schema/grading/wire change.

---

## 3. Pending / planned work (no active branch — pick up when you want)

Ranked by how concrete they are. Each has a ready-to-paste prompt in §4.

| #   | Item                                                        | Status                             | Size              |
| --- | ----------------------------------------------------------- | ---------------------------------- | ----------------- |
| A   | **Phase 14 — AI-assisted authoring** (D-135)                | Specced, **not built**             | Large             |
| B   | **Anon Landing polish**                                     | Deferred since S1                  | Small–Med         |
| C   | **Real gamification backend** (streak/XP/badge persistence) | Shells only (D-172)                | Large             |
| D   | MoMo / VNPay checkout UI                                    | Built, hidden pending business reg | Business, not dev |

**Details:**

- **A — AI-assisted authoring (D-135).** Approved direction, full spec at
  `docs/superpowers/specs/2026-07-04-phase-14-ai-authoring.md`. v1 = two draft-only generators
  (quiz-from-reading-lesson + lesson-summary) via Anthropic API with structured output. Gated by a
  new numeric feature **`ai_generations_per_month`** (free 0 / premium 10 / ultra 100) — **not yet in
  `src/configs/features.ts`**. Needs a new `AiUsage` Prisma model, `src/lib/ai/` (server-only),
  routes `POST /api/ai/generate-quiz` + `POST /api/ai/summarize-lesson` + `GET /api/ai/usage`, and
  editor UI hooks. Cost control is a first-class requirement (quota + rate limit + kill-switch env).

- **B — Anon Landing polish.** The per-brand marketing `Landing` for anonymous visitors at `/` was
  deferred out of the Playful Editorial student phase. No spec/mockup yet — would need its own
  scoping + mockup (owner wants a mockup before any recompose).

- **C — Real gamification backend.** Momentum panel (streak/XP/level/badges) on `/my-learning` is
  currently **read-time shells** — derived from existing `LessonProgress`/certificate rows with
  **zero persistence** (D-172). A real backend = new Prisma models (streak / XP events / badges) +
  award logic + cron/hooks. Separate future phase; needs its own spec.

---

## 4. Ready-to-paste continuation prompts

> All large UI/feature work follows the **owner working style**: batch + checkpoint, **mockup before
> any recompose**, and after every batch STOP → update Decision Log + memory → hand over the next
> prompt. Communicate in Vietnamese is fine. Lead with a recommendation; only ask when genuinely
> ambiguous. Never `npm run build` while `npm run dev` runs (use `npx tsc --noEmit`).

### Prompt A — Phase 14 AI-assisted authoring

```
Load the learning-platform skill and read docs/superpowers/specs/2026-07-04-phase-14-ai-authoring.md
(D-135). Implement Phase 14 v1: draft-only AI quiz generation + lesson summary. Before coding, use the
brainstorming skill to confirm scope with me, then write a plan (writing-plans skill) split into
batches. Add the `ai_generations_per_month` gated feature to src/configs/features.ts + seed + i18n
(keep test:features in sync), add the AiUsage Prisma model + migration, build the server-only
src/lib/ai/ module (Anthropic API structured output — consult the claude-api skill for the current
model id, do NOT hardcode), the three /api/ai/* routes with requirePermission + requireWithin +
rate-limit, and the quiz/lesson editor UI hooks. Cost control (quota, rate limit, AI_DISABLED
kill-switch) is first-class. Ship one batch at a time; after each, update the Decision Log + memory
and give me the next prompt.
```

### Prompt B — Anon Landing polish

```
Load the learning-platform skill. I want to polish the anonymous marketing Landing at / (deferred from
the Playful Editorial student phase). Start with the brainstorming skill to nail down goals and scope,
then produce an Artifact mockup for my approval BEFORE writing any code (recompose = mockup-first).
Preserve the per-brand theming, light-only, and the signed-in redirect to /courses. After approval,
write a spec + plan and ship in batches with a Decision Log + memory update after each.
```

### Prompt C — Real gamification backend

```
Load the learning-platform skill. Design and build the REAL gamification backend behind the Momentum
shells on /my-learning (currently read-time only, zero persistence — see D-172). Start with the
brainstorming skill: decide the streak/XP/badge data model, award triggers (lesson-complete,
quiz-pass, etc.), day-boundary/timezone rules, and whether awards run in-request vs cron. Then write a
spec + plan (new Prisma models + migration + award logic + how the existing MomentumPanel switches
from computed to persisted). Ship in batches; Decision Log + memory update after each. This is a new
phase, not a recompose — no mockup needed unless the UI changes.
```

---

## 5. Repo quick-reference (verify against CLAUDE.md)

- **Stack:** Next.js 16 App Router, React 19, MUI 9 + Emotion, TypeScript, Prisma 7 / Postgres (Supabase).
- **Content model:** DB metadata (Prisma, `littlehouse` schema) + Tiptap/ProseMirror JSON bodies in R2.
- **No test runner** configured; verify with `npx tsc --noEmit`, `npm run lint`, `npm run build`, and by driving the app.
- **Commands:** `npm run dev|build|lint|format`, `npm run db:migrate|db:generate|db:seed|db:studio`.
- **Deploy:** Vercel auto-deploys on merge to `master`. New domains must be added to Vercel + Better Auth `trustedOrigins`.
