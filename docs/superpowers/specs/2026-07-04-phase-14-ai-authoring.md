# Phase 14 — AI-assisted authoring (Ultra flagship) — design spec

**Date:** 2026-07-04 · **Decision Log:** D-135 · **Status:** approved direction, not yet implemented
**Sell-to:** teachers. Owner approved AI on the roadmap knowing it adds per-use API cost — cost
control is therefore a first-class requirement, not an afterthought.

## Scope (v1 — two generators, both draft-only)

1. **Quiz generation from a reading lesson**: teacher picks one of their READING lessons + options
   (số câu, loại câu hỏi, độ khó, ngôn ngữ vi/en) → model returns draft questions → questions land
   in the quiz editor (or question bank, Phase 12) as **unsaved drafts the teacher reviews/edits**.
   Never auto-published, never auto-graded against students without teacher save.
2. **Lesson summary**: generate a "Tóm tắt bài học" block the teacher can insert at the top of a
   reading lesson.

Out of scope v1: student-facing AI (tutor/chat), grading assistance, image generation.

## Why this is cheap to build here

Reading lesson bodies are **structured Tiptap/ProseMirror JSON in R2**
(`courses/<courseId>/lessons/<lessonId>.json`, `src/utils/lesson-content.ts`) — trivially
convertible to clean text/markdown for the prompt. Quiz output maps 1:1 onto the existing
`Question`/`QuestionOption` shapes (`QuestionType` enum: SINGLE_CHOICE/MULTIPLE_CHOICE/TRUE_FALSE/
FILL_BLANK — skip MATCHING v1), so the "insert drafts" step reuses the quiz editor's existing state.

## Architecture

- **Server-only module `src/lib/ai/`** (`import "server-only"`): provider client + prompt builders
  - zod-validated output parsing. Use the **Anthropic API with structured output via a tool/JSON
    schema** so responses parse deterministically; pick the exact model id + budget at build time via
    the `claude-api` skill (don't hardcode assumptions from this spec). Env: `ANTHROPIC_API_KEY`
    (+ `AI_MODEL_ID` so ops can swap models without a deploy). Document in `docs/ENV_SETUP.md` +
    `.env.sample`.
- **Routes** (`runtime="nodejs"`, `dynamic="force-dynamic"`, `requirePermission` on the source
  lesson's course = owner/co-teacher):
  - `POST /api/ai/generate-quiz` — `{ lessonId, count (≤20), types[], difficulty, locale }` →
    `{ questions: [...] }` (sanitized draft shape, no ids).
  - `POST /api/ai/summarize-lesson` — `{ lessonId, locale }` → `{ doc }` (Tiptap JSON fragment).
- **Input guards:** lesson body capped (e.g. ~30k chars, truncate with notice); reject non-READING
  lessons; `enforceRateLimit` per user (e.g. 5/min) on top of the monthly quota.
- **Output guards:** zod-validate the model JSON (retry once on invalid); strip/ignore anything
  outside the schema; every generated `prompt`/`option.text` rendered as plain text (no HTML).

## Quota & cost control (the gate)

- **`AiUsage`** model: `id, userId (FK cascade), period String // "YYYY-MM" GMT+7, kind String //
quiz|summary, count Int @default(0), updatedAt, @@unique([userId, period, kind])` — or collapse
  kinds into one counter (`@@unique([userId, period])`); pick at build time (one counter is
  simpler and matches a single quota).
- **Gate:** `ai_generations_per_month` — number, unit "lượt", **default (free) 0**, premium **10**,
  ultra **100**, category **Authoring**. Enforce with `requireWithin(req, key, currentMonthCount)`
  **before** calling the provider; increment atomically in the same transaction pattern as other
  counters **after a successful generation** (failed provider calls don't consume quota).
- Client: usage meter "x/100 lượt trong tháng" via `useLimit` + current count endpoint
  (`GET /api/ai/usage`); locked state uses `ModernPremiumFeature` → UpgradeModal (free tier sees
  the buttons as the upsell surface).
- Ops tripwire: log every call (userId, kind, input/output tokens if available) — an
  `AdminAuditLog`-style row or structured server log — so runaway cost is visible; optional global
  kill-switch env `AI_DISABLED=1` → routes return 503.

## UI

- **Quiz editor:** "✨ Tạo câu hỏi bằng AI" button → dialog (source lesson picker limited to the
  same course's READING lessons, count/type/difficulty/locale) → progress → drafts appended to the
  editor marked "AI draft — chưa lưu"; teacher edits/deletes then saves normally through the
  existing quiz PATCH route (server never trusts AI output directly into the DB).
- **Lesson editor:** "✨ Tóm tắt bài" in the BlockEditor toolbar → inserts the returned fragment at
  the cursor for review.
- All strings i18n (vi+en); prompts instruct the model to answer in the requested locale
  (Vietnamese-first content).

## Suggested build order

1. `src/lib/ai/` client + generate-quiz route + zod schemas + AiUsage + gate/seed/check-feature-sync.
2. Quiz editor dialog + drafts flow + usage meter.
3. Summarize route + BlockEditor button.
4. Decision Log; blueprint doc 06 (subscription/entitlements) gets the new gate row only at phase
   end (it's a new gated capability class, so one md+html pass is justified per the update policy).

## Open questions for the owner (decide at build kickoff)

1. Chi phí: chấp nhận model tier nào (chất lượng vs giá) — quyết khi build cùng skill `claude-api`.
2. Quota premium 10 / ultra 100 lượt/tháng — chốt hay chỉnh? (giá trị DB, admin sửa được sau).
3. Có cho generate thẳng vào Question Bank (Phase 12) thay vì chỉ vào quiz editor không?
