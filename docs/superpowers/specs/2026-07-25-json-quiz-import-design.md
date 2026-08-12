# JSON quiz import — design

**Date:** 2026-07-25
**Status:** approved design, not yet implemented
**Decision Log:** D-248 (to be appended at close-out)

## 1. Goal

Teachers receive banks of listening questions as a flat JSON array (one object per
question, an audio URL on most). Today the only bulk path is `.docx`, which cannot
carry media at all (`QuizEditor.tsx:2669` — _".docx import never carries media"_).

Add a **JSON import** that lands questions in **both** places the `.docx` import
already serves:

- the personal question bank (`/teach/questions`) — persisted immediately;
- a lesson's quiz (`/teach/lessons/[id]`) — loaded into the editor as an unsaved draft.

Unlike `.docx`, JSON import **does** carry one media attachment per question.

## 2. Input format

A JSON file whose root is an **array** of question objects:

```json
[
  {
    "question": "Tom is calling his friend. What time will they meet?",
    "answers": ["6:00 pm", "5:00 pm", "7:00 pm"],
    "correct": "3",
    "audioFile": "https://cdn.ngoinhanho.com.vn/audio/…/dff05b10.mp3",
    "explanation": "Hey Mike, it's Tom! …",
    "tags": ["listening", "A2"]
  }
]
```

| Field                                   | Required | Notes                                                         |
| --------------------------------------- | -------- | ------------------------------------------------------------- |
| `question`                              | yes      | prompt text                                                   |
| `answers`                               | yes      | array of answer texts                                         |
| `correct`                               | yes      | 1-based position(s) of the correct answer(s), comma-separated |
| `audioFile` / `videoFile` / `imageFile` | no       | **0 or 1** of the three; a plain text question has none       |
| `explanation`                           | no       | shown to the learner after submission                         |
| `tags`                                  | no       | applied to the bank question; lets a batch be filtered later  |

`correct` is **1-based**: `"3"` → index 2 of `answers`. `"3,2"` → indices 2 and 1,
and makes the question multiple-choice.

Reference sample: `C:\Users\lcdkhoa\Desktop\sample_json.json` — 151 questions, every
one with `audioFile`, all single-answer, one exact duplicate pair.

## 3. Validation

### 3.1 File level

Any of these aborts the whole import with no per-item report:

| Condition                                                   | Code             | HTTP |
| ----------------------------------------------------------- | ---------------- | ---- |
| No `file` field in the form                                 | `MISSING_FILE`   | 400  |
| Size 0                                                      | `EMPTY_FILE`     | 400  |
| Size > 5 MB                                                 | `FILE_TOO_LARGE` | 413  |
| Extension not `.json`, or MIME not `application/json`/empty | `BAD_FILE_TYPE`  | 415  |
| Not parseable as JSON                                       | `INVALID_JSON`   | 422  |
| Root is not an array                                        | `NOT_AN_ARRAY`   | 422  |
| Array is empty                                              | `NO_QUESTIONS`   | 422  |
| More than 500 items                                         | `TOO_MANY_ITEMS` | 422  |

5 MB matches the existing `.docx` routes (`MAX_BYTES`).

### 3.2 Item level

Items are numbered **1-based** in every message. A failing item is reported and
**skipped**; the rest still import.

| Rule                                                                      | Failure code           |
| ------------------------------------------------------------------------- | ---------------------- |
| `question` is a string, non-empty after trim                              | `MISSING_QUESTION`     |
| `answers` is an array of strings, 2–20 entries, each non-empty after trim | `INVALID_ANSWERS`      |
| `correct` present (string or number)                                      | `MISSING_CORRECT`      |
| every comma-separated part parses as an integer                           | `INVALID_CORRECT`      |
| every index is `1 ≤ n ≤ answers.length`                                   | `CORRECT_OUT_OF_RANGE` |
| no repeated index                                                         | `DUPLICATE_CORRECT`    |
| at most one of `audioFile`/`videoFile`/`imageFile` is present             | `MULTIPLE_MEDIA`       |
| a present media value is an `https:` URL ≤ 2048 chars                     | `INVALID_MEDIA_URL`    |
| `tags`, if present, is an array of ≤ 20 non-empty strings                 | `INVALID_TAGS`         |
| `explanation`, if present, is a string                                    | `INVALID_EXPLANATION`  |

A non-string `explanation` fails the item rather than being silently dropped —
this code was added during planning; the rest of the table is as approved.

`https:` only and 2048 chars mirror `mediaFields` in `src/lib/validation.ts:245`.
Links are **stored as-is** — nothing is downloaded, nothing is added to the media
library, no host allowlist.

### 3.3 Warnings (item still imports)

| Condition                                                   | Code                  |
| ----------------------------------------------------------- | --------------------- |
| Unrecognised top-level key (catches typos like `audioFIle`) | `UNKNOWN_FIELD`       |
| Every answer marked correct                                 | `ALL_ANSWERS_CORRECT` |
| Item identical to an earlier item in the same file          | `DUPLICATE_ITEM`      |

Duplicates are **imported as-is** — the warning exists only so the teacher can clean
the source file. Duplicates are compared within the file only, never against the
existing bank.

## 4. Mapping to the domain model

```ts
type ParsedQuestion = {
  sourceIndex: number; // 1-based, for the report
  prompt: string;
  type: "SINGLE_CHOICE" | "MULTIPLE_CHOICE";
  points: 1;
  explanation: string | null;
  tags: string[];
  mediaUrl: string | null;
  mediaKind: "IMAGE" | "VIDEO" | "AUDIO" | null;
  options: { text: string; isCorrect: boolean }[];
};
```

- One correct index → `SINGLE_CHOICE`; two or more → `MULTIPLE_CHOICE` (the literal
  enum value in `QUESTION_TYPES` is `MULTIPLE_CHOICE`, not `MULTI_CHOICE`).
- `TRUE_FALSE` is never produced, even for a two-answer question.
- `points` is always 1; the JSON has no points field and none is added.
- `audioFile` → `AUDIO`, `videoFile` → `VIDEO`, `imageFile` → `IMAGE`, written to
  `mediaUrl`/`mediaKind` on `BankQuestion` (or `Question` after copy-on-use).
- Empty/whitespace `explanation` becomes `null`.

## 5. Architecture

A single pure parser, two thin routes, one shared dialog.

```
                    src/lib/json-quiz-import.ts        (pure, no DB, no network)
                    parseJsonQuiz(text) → report
                              │
              ┌───────────────┴────────────────┐
              ▼                                ▼
  POST /api/bank/questions/import-json   POST /api/lessons/[id]/quiz/import-json
  two-phase: commit=false | true         draft only, never persists
              │                                │
              ▼                                ▼
        BankManager.tsx                   QuizEditor.tsx
              └──────► JsonImportPreviewDialog ◄──────┘
```

The parser is the single source of truth for §3 and §4. Both routes call it; neither
duplicates a rule.

### 5.1 Bank flow (`/teach/questions`)

New **"Import JSON"** button beside "Import from Word" in the `PageHeader` action
stack (`BankManager.tsx:322`), same padlock treatment.

1. File chosen → `POST /api/bank/questions/import-json` with `commit=false`.
   The server parses, runs the gates, writes **nothing**, and returns the report.
2. The preview dialog renders the report.
3. "Import N questions" → the **same file** is posted again with `commit=true`;
   the server re-parses (authoritative) and writes the valid items in one
   `prisma.$transaction`, exactly like `import-docx/route.ts:56`.
4. Response `{ count }` → snackbar, reset to page 1, reload the table.

Re-uploading rather than posting back a normalised payload keeps the server the sole
validator; the sample file is ~150 KB, so the second upload is immaterial.

### 5.2 Lesson-quiz flow (`/teach/lessons/[id]`)

New **"Import JSON"** button beside the existing `.docx` import toolbar
(`QuizEditor.tsx:3029`).

1. File chosen → `POST /api/lessons/[id]/quiz/import-json`.
   The server parses and returns **the report _and_ the normalised draft** in one
   response. Nothing is persisted, so no second call is needed.
2. The preview dialog renders the same report.
3. On confirm the valid questions are **appended to the end** of the editor's
   current question list — nothing existing is removed. This deliberately differs
   from the `.docx` import, which replaces everything (`QuizEditor.tsx:2692`); the
   dialog states "will add N questions to the M already here".
4. The teacher saves through the existing `PUT /api/lessons/[id]/quiz`.

The draft → editor mapping must carry media: `media: { url, kind }` on the question
(`QuizEditor.tsx:72`), unlike the `.docx` path which hardcodes `media: null`.

## 6. Entitlement gates

| Gate                 | Where                          | Behaviour                                                                                                                                        |
| -------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `quiz_import_docx`   | both routes, via `withFeature` | JSON import is treated as the same capability as Word import — **no new registry key**, no seed/i18n/plan migration                              |
| `question_bank_size` | bank route, both phases        | `requireWithin(req, …, used + N - 1)` — the whole batch must fit, same as `import-docx/route.ts:54`                                              |
| `quiz_media`         | bank route, both phases        | `requireFeature(req, FEATURES.QUIZ_MEDIA)` when any valid item carries media — actor-scoped, matching `POST /api/bank/questions` (`route.ts:64`) |

Running the gates during `commit=false` is the point of the dry run: an over-quota or
media-locked import surfaces in the preview dialog instead of failing after the
teacher commits.

The **lesson** route does not gate `quiz_media`, because it persists nothing — the
save path already enforces it on the **course owner's** tier
(`quiz/route.ts:229`, `requireFeatureForTier`). To avoid a surprise at save time, the
response carries `usesMedia: boolean` and the dialog shows a lock warning using
`useOwnerFeature(FEATURES.QUIZ_MEDIA)` (owner-scoped per D-219, as `QuizEditor`
already does for `quiz_media`).

Permissions unchanged: `requirePermission(req, "create", "bank_question", { ownerId })`
for the bank route, `requirePermission(req, "update", "quiz", { courseId })` for the
lesson route.

## 7. Response shapes

Standard `{ success, data }` envelope via `jsonOk`/`jsonError`; errors funnel through
`handleApiError`. Both routes set `runtime = "nodejs"` and `dynamic = "force-dynamic"`.

Dry run / lesson import:

```json
{
  "total": 151,
  "validCount": 149,
  "usesMedia": true,
  "errors": [{ "index": 47, "code": "MULTIPLE_MEDIA", "fields": ["audioFile", "imageFile"] }],
  "warnings": [{ "index": 22, "code": "DUPLICATE_ITEM", "otherIndex": 21 }],
  "bankUsed": 12,
  "bankLimit": 5000,
  "questions": []
}
```

`bankUsed`/`bankLimit` are bank-route only; `questions` (the normalised draft) is
lesson-route only. Bank commit returns `{ "count": 149 }`.

## 8. Preview dialog

`src/components/quiz/JsonImportPreviewDialog.tsx`, shared by both callers (sits
beside the existing `src/components/quiz/questionTypeMeta.tsx`). Built from
`ModernDialog` + `ModernAlert` + `ModernButton`; no new shared primitive.

```
Read 151 questions from sample_json.json
✅ 149 valid            ⚠️ 1 warning
❌ 2 skipped
   • Question 47 — two media fields (audioFile, imageFile); only one is allowed
   • Question 103 — "correct": "5" exceeds the 3 answers
⚠️ Question 22 is identical to question 21 — it will still be imported
Bank will use 149 of 5000 slots.
                                        [ Cancel ]  [ Import 149 questions ]
```

The confirm button is disabled when `validCount === 0`. On the lesson path the usage
line is replaced by "will add 149 questions to the 3 already here".

Long error lists scroll inside the dialog body rather than growing the dialog.

## 9. i18n

Every string is added to **both** `src/i18n/messages/vi.ts` and `en.ts` — no
hardcoded copy. The server never returns human text: it returns a `code` plus
parameters, and the client maps `code` → message. New key groups:

- `teach.bank.importJson`, `teach.bank.importJsonLocked` (mirroring `importDocx*`)
- `teach.quiz.importJson.*` — dialog title, counts, confirm/cancel, bank usage,
  append note, empty state
- `teach.quiz.importJson.err.<CODE>` — one per §3.1/§3.2 code
- `teach.quiz.importJson.warn.<CODE>` — one per §3.3 code

## 10. Testing

Per D-245 (test-writing paused for new feature code), this change ships with tests
for the parser only:

`src/lib/json-quiz-import.test.ts` — the pure parser, covering: happy single-choice;
multi-choice from `"3,2"`; each media kind; no media; two media → `MULTIPLE_MEDIA`;
non-https URL; `correct` out of range, non-numeric, duplicated, missing; fewer than
two answers; blank answer entry; missing prompt; bad `tags`; unknown-field warning;
duplicate-item warning; all-answers-correct warning; non-array root; over-500 items.

Routes and UI are **explicit test debt**, tracked with the rest of the D-245 backlog.

## 11. Out of scope

- Downloading media into R2/Bunny, or registering imported URLs as `MediaAsset` rows.
- A host allowlist for media URLs.
- Automatic de-duplication (duplicates import as-is, warning only).
- Question types beyond single/multiple choice — no `FILL_BLANK`, `MATCHING`,
  `CHART`, `CLASSIFICATION`, or `GROUP` from JSON.
- Per-question `points` in the JSON.
- Export to JSON.
- Any Prisma schema change or migration — `BankQuestion.mediaUrl`/`mediaKind` and
  `tags` already exist.

## 12. Files

**New**

- `src/lib/json-quiz-import.ts`
- `src/lib/json-quiz-import.test.ts`
- `src/app/api/bank/questions/import-json/route.ts`
- `src/app/api/lessons/[id]/quiz/import-json/route.ts`
- `src/components/quiz/JsonImportPreviewDialog.tsx`

**Modified**

- `src/app/teach/components/BankManager.tsx` — button, two-phase call, dialog state
- `src/app/teach/components/QuizEditor.tsx` — button, draft → editor mapping **with
  media**, append instead of replace
- `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`
