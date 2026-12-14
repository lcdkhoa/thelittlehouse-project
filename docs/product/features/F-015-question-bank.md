# F-015 Question Bank

Domain: Assessment
Status: as-is (verified 2026-12-10)

## Summary

Each teacher owns a personal, cross-course question bank (`BankQuestion` and `BankQuestionOption`) accessed via `GET`/`POST /api/bank/questions`, `PATCH`/`DELETE /api/bank/questions/{id}`, `POST /api/bank/questions/import-docx`, and `POST /api/bank/questions/import-json`. `GET /api/bank/questions` is always scoped to `{ ownerId: user.id }` (including for `admin`), supports `q`, `tag`, and `type` filters (comma-separated or repeated params) plus server pagination, and returns owner-wide tag facets. Write routes gate on the **actor's** plan: `QUESTION_BANK_SIZE` (`requireWithin`), `QUIZ_MEDIA` and `INTERACTIVE_CHART` (`requireFeature`), and `QUIZ_IMPORT_DOCX` (`withFeature`) — all bypassed by `admin`. Questions enter a quiz strictly by copy-on-use into the `QuizEditor` draft via `BankPickerDialog`, so later bank edits or deletes never mutate live quizzes.

## Roles

| Role          | Access                                                                                                                                                   |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-015-5 (empty `GET` list; denied create/update/delete/import with 403)                                                                              |
| teacher-owner | see S-015-1, S-015-2, S-015-3, S-015-4, S-015-6, S-015-7, S-015-8 (personal bank, copy-on-use into quiz)                                                 |
| co-teacher    | see S-015-1, S-015-2, S-015-3, S-015-4, S-015-6, S-015-7, S-015-8 (uses their own personal bank, not owner's)                                            |
| admin         | see S-015-1, S-015-2, S-015-3, S-015-4, S-015-8 (bypasses `requirePermission` ownership and actor tier gates; `GET` still filters to `ownerId: user.id`) |
| teacher       | see S-015-1, S-015-2, S-015-3, S-015-4, S-015-6, S-015-7, S-015-8 (cannot view or edit another teacher's bank)                                           |
| anonymous     | see S-015-9                                                                                                                                              |

## Rules

- **BR-015-1:** `GET /api/bank/questions` requires authentication (`requireAuth`) and scopes all queries (`items`, `total`, and `facets.tags`) to `{ ownerId: user.id }`, so no user (including `admin` or `co-teacher`) can list another teacher's bank; `tag` and `type` accept both CSV and repeated query keys (while `page`/`pageSize`/`q` take the last value).
  Evidence:
  - code: src/app/api/bank/questions/route.ts#GET
  - test: src/app/api/bank/questions/route.test.ts › GET /api/bank/questions › returns the caller's own bank (owner-scoped)
  - test: src/app/api/bank/questions/route.test.ts › GET /api/bank/questions › bank là của riêng người tạo — người khác không thấy
  - test: src/app/api/bank/questions/route.test.ts › GET /api/bank/questions › facet thẻ tính trên TOÀN BỘ bank của chủ sở hữu, không co theo filter
- **BR-015-2:** `POST /api/bank/questions` enforces `requirePermission(req, "create", "bank_question", { ownerId: user.id })`, checks `FEATURES.QUESTION_BANK_SIZE` via `requireWithin`, gates `QUIZ_MEDIA` (`questionsUseMedia`) and `INTERACTIVE_CHART` (`questionsUseChart`) via `requireFeature` (all actor-scoped, bypassed by `admin`; `CLASSIFICATION`, `ORDERING`, and `GROUP` are not gated on bank writes, with owner-tier gating enforced later at `PUT /api/lessons/{id}/quiz`), creates `BankQuestion` + `BankQuestionOption` rows, syncs JSONB `MediaBodyRef` (`source: "BANK"`), and sets `indexedAt`.
  Evidence:
  - decision: D-137
  - decision: D-203
  - code: src/app/api/bank/questions/route.ts#POST
  - code: src/lib/entitlements.ts#requireWithin
  - test: src/app/api/bank/questions/route.test.ts › POST /api/bank/questions › creates a question within the bank-size cap
  - test: src/app/api/bank/questions/route.test.ts › POST /api/bank/questions › ghi ref BANK cho media JSONB rồi mới đóng dấu indexedAt
- **BR-015-3:** `PATCH /api/bank/questions/{id}` and `DELETE /api/bank/questions/{id}` check `existing.ownerId` (404 if missing) and `requirePermission` with `{ ownerId: existing.ownerId }` (allowing only the bank owner or `admin`). On `PATCH`, `bankQuestionUpdateSchema` is `withoutDefaults(bankQuestionShape)` + `.partial()` (D-279/D-280, D-490), so only the keys the body carries are written: an omitted `type`/`points`/`tags` keeps the stored value, and the option set is replaced only when `options` is sent. `explanation: null` clears the explanation (an empty string is rejected). When the body carries `type`, `options` or `data`, the route validates the MERGED answer shape (`assertBankAnswerShape` over body ⊕ stored `type`/`data`/options) before any gate or write, so a type change without its answer payload returns 400 and nothing is written; a metadata-only body (prompt/points/tags/explanation/media) skips that check, so a legacy row with an incomplete stored answer can still be edited. An empty body returns 400. `PATCH` also gates on the actor: `QUIZ_MEDIA` when the body introduces media, `INTERACTIVE_CHART` when the body carries `type` or `data` and the merged type is `CHART` (clearing media, CHART → choice and metadata-only edits are free) and re-indexes JSONB media refs from the saved row (`updated`).
  Evidence:
  - code: src/app/api/bank/questions/[id]/route.ts#PATCH
  - code: src/app/api/bank/questions/[id]/route.ts#DELETE
  - code: src/lib/validation.ts#bankQuestionUpdateSchema
  - code: src/lib/validation.ts#assertBankAnswerShape
  - decision: D-490
  - test: src/app/api/bank/questions/[id]/route.test.ts › PATCH /api/bank/questions/[id] › (a) prompt-only PATCH writes only prompt and does not delete/recreate options
  - test: src/app/api/bank/questions/[id]/route.test.ts › PATCH /api/bank/questions/[id] › (c) explanation: null writes null to clear explanation
  - test: src/app/api/bank/questions/[id]/route.test.ts › PATCH /api/bank/questions/[id] › (d) changing type to FILL_BLANK on a SINGLE_CHOICE row with no data returns 400 and writes nothing
  - test: src/app/api/bank/questions/[id]/route.test.ts › PATCH /api/bank/questions/[id] › (iv) { prompt: renamed } on a legacy MATCHING row whose stored data is null returns 200 (skips answer check)
  - test: src/app/api/bank/questions/[id]/route.test.ts › PATCH /api/bank/questions/[id] › (1a) CHART row + { data: { chart } } with interactive_chart locked returns 403 and writes nothing
  - test: src/app/api/bank/questions/[id]/route.test.ts › PATCH /api/bank/questions/[id] › (2) SINGLE_CHOICE row + { type: CHART } (no data) with chart gate locked returns 400 (answer check before gate)
  - test: src/app/api/bank/questions/[id]/route.test.ts › PATCH /api/bank/questions/[id] › (6) empty body {} returns 400 and writes nothing
  - test: src/lib/validation.test.ts › bankQuestion schemas › update strips defaults so partial PATCH carries only sent keys
  - code: src/lib/auth.ts#requirePermission
  - test: src/app/api/bank/questions/[id]/route.test.ts › PATCH /api/bank/questions/[id] › replaces the option set when options are provided
  - test: src/app/api/bank/questions/[id]/route.test.ts › PATCH /api/bank/questions/[id] › gates on QUIZ_MEDIA when the edit introduces media, and spreads every scalar field
  - test: src/app/api/bank/questions/[id]/route.test.ts › DELETE /api/bank/questions/[id] › deletes an owned question
- **BR-015-4:** `POST /api/bank/questions/import-docx` and `POST /api/bank/questions/import-json` are wrapped in `withFeature(FEATURES.QUIZ_IMPORT_DOCX, ...)` and enforce `requirePermission(req, "create", "bank_question", { ownerId: user.id })` and batch `QUESTION_BANK_SIZE` (`used + N - 1`): `import-docx` validates `.docx` (max 5 MB, `PK` magic) and persists immediately; `import-json` runs two-phase (`commit=false` preview, `commit=true` persist in a 30s transaction), also gating `QUIZ_MEDIA` when any parsed item carries media.
  Evidence:
  - decision: D-248
  - code: src/app/api/bank/questions/import-docx/route.ts#POST
  - code: src/app/api/bank/questions/import-json/route.ts#POST
  - test: src/app/api/bank/questions/import-docx/route.test.ts › POST /api/bank/questions/import-docx › parses and persists questions
  - test: src/app/api/bank/questions/import-json/route.test.ts › POST /api/bank/questions/import-json › returns a preview without persisting when commit=false
  - test: src/app/api/bank/questions/import-json/route.test.ts › POST /api/bank/questions/import-json › creates bank questions when commit=true

## Scenarios

### S-015-1 Teacher or admin lists and filters their own question bank

Role: teacher-owner, co-teacher, admin, teacher
Given an authenticated `teacher` or `admin`
When the user calls `GET /api/bank/questions` with optional `q`, `tag`, `type`, `page`, and `pageSize`
Then the server returns only rows where `ownerId === user.id`, paginated with `total` and owner-wide `facets.tags`
Evidence:

- test: src/app/api/bank/questions/route.test.ts › GET /api/bank/questions › returns the caller's own bank (owner-scoped)
- test: src/app/api/bank/questions/route.test.ts › GET /api/bank/questions › nhận cả key lặp lại, không chỉ CSV — đối xứng với /api/media/assets
- test: src/app/api/bank/questions/route.test.ts › GET /api/bank/questions › facet thẻ tính trên TOÀN BỘ bank của chủ sở hữu, không co theo filter

### S-015-2 Teacher or admin creates a bank question within plan limits

Role: teacher-owner, co-teacher, admin, teacher
Given an authenticated `teacher` (with remaining `question_bank_size` and any required `quiz_media`/`interactive_chart` entitlement) or `admin`
When the user posts a valid `bankQuestionCreateSchema` payload to `POST /api/bank/questions`
Then `BankQuestion` and `BankQuestionOption` rows are created, JSONB media refs are synced, `indexedAt` is stamped, and the created question is returned with 201
Evidence:

- test: src/app/api/bank/questions/route.test.ts › POST /api/bank/questions › creates a question within the bank-size cap
- test: src/app/api/bank/questions/route.test.ts › POST /api/bank/questions › ghi ref BANK cho media JSONB rồi mới đóng dấu indexedAt

### S-015-3 Owner or admin updates or deletes a bank question

Role: teacher-owner, co-teacher, admin, teacher
Given a `BankQuestion` owned by the caller (or any `BankQuestion` when the caller is `admin`)
When the user calls `PATCH /api/bank/questions/{id}` or `DELETE /api/bank/questions/{id}`
Then `PATCH` updates the question (replacing the option set, re-indexing JSONB media refs, and stamping `indexedAt`) and `DELETE` removes the row, returning 200 without affecting quizzes that previously copied it
Evidence:

- test: src/app/api/bank/questions/[id]/route.test.ts › PATCH /api/bank/questions/[id] › updates a question with a full payload
- test: src/app/api/bank/questions/[id]/route.test.ts › PATCH /api/bank/questions/[id] › gates on INTERACTIVE_CHART when the edit sets type CHART
- test: src/app/api/bank/questions/[id]/route.test.ts › DELETE /api/bank/questions/[id] › deletes an owned question

### S-015-4 Teacher or admin imports questions into their bank via .docx or .json

Role: teacher-owner, co-teacher, admin, teacher
Given an authenticated `teacher` (with `quiz_import_docx`, enough `question_bank_size` headroom, and `quiz_media` if JSON carries media) or `admin`
When the user uploads a valid `.docx` to `POST /api/bank/questions/import-docx` or `.json` to `POST /api/bank/questions/import-json` (`commit=false` for preview, `commit=true` to persist)
Then `import-docx` persists immediately and returns `{ count, warnings }`, while `import-json` returns the preview report on `commit=false` and persists with `indexedAt` stamped on `commit=true`
Evidence:

- test: src/app/api/bank/questions/import-docx/route.test.ts › POST /api/bank/questions/import-docx › index media JSONB của row vừa nhập rồi đóng dấu indexedAt
- test: src/app/api/bank/questions/import-json/route.test.ts › POST /api/bank/questions/import-json › returns a preview without persisting when commit=false
- test: src/app/api/bank/questions/import-json/route.test.ts › POST /api/bank/questions/import-json › đóng dấu indexedAt cho mọi row vừa nhập — nếu không, nhập một lô là mở cầu chì

### S-015-5 Student receives an empty bank on GET and 403 on bank writes

Role: student
Given an authenticated `student`
When the student calls `GET /api/bank/questions` or any bank write/import endpoint
Then `GET` returns an empty owner-scoped list (`items: []`, `total: 0`) and `POST`/`PATCH`/`DELETE`/import return 403 via `requirePermission` (or `withFeature`)
Evidence:

- code: src/app/api/bank/questions/route.ts#GET
- code: src/lib/auth.ts#requirePermission
- test: src/app/api/bank/questions/route.test.ts › POST /api/bank/questions › maps a 403 from requirePermission
- test: src/app/api/bank/questions/import-json/route.test.ts › POST /api/bank/questions/import-json › maps requirePermission AuthError to 403

### S-015-6 Non-owner teacher is denied PATCH/DELETE on another teacher's bank question

Role: teacher, teacher-owner, co-teacher
Given a `teacher` (including a `co-teacher` or `teacher-owner` of a shared course) who is not `existing.ownerId`
When the user calls `PATCH /api/bank/questions/{id}` or `DELETE /api/bank/questions/{id}`
Then `requirePermission` rejects the request with 403 (or 404 if the question does not exist)
Evidence:

- code: src/lib/auth.ts#requirePermission
- test: src/app/api/bank/questions/[id]/route.test.ts › PATCH /api/bank/questions/[id] › maps a 403 from requirePermission
- test: src/app/api/bank/questions/[id]/route.test.ts › DELETE /api/bank/questions/[id] › maps a 403 from requirePermission for a non-owner (catch path)

### S-015-7 Plan quota or feature lock returns 403 FEATURE_LOCKED on bank writes

Role: teacher-owner, co-teacher, teacher
Given a `teacher` whose `question_bank_size` quota is reached or whose plan lacks `quiz_import_docx`, `quiz_media`, or `interactive_chart`
When the user creates, edits, or imports a bank question requiring that quota or feature
Then `requireWithin` or `requireFeature` rejects the request with 403 `FEATURE_LOCKED` without writing rows
Evidence:

- test: src/app/api/bank/questions/import-json/route.test.ts › POST /api/bank/questions/import-json › maps requireWithin FEATURE_LOCKED to 403
- test: src/app/api/bank/questions/[id]/route.test.ts › PATCH /api/bank/questions/[id] › gates on QUIZ_MEDIA when the edit introduces media, and spreads every scalar field

### S-015-8 Invalid payloads or missing bank questions return 400/404/415/422

Role: teacher-owner, co-teacher, admin, teacher
Given an authorized `teacher` or `admin`
When they target a missing `id` (404), send an invalid question body (400), upload a missing/non-`.docx` file (400/415), upload a `.docx` with 0 questions (422), or commit `.json` with 0 valid items (422 `NO_VALID_QUESTIONS`)
Then the server returns the corresponding 4xx status without persisting rows
Evidence:

- test: src/app/api/bank/questions/route.test.ts › POST /api/bank/questions › returns 400 on an empty prompt (zod)
- test: src/app/api/bank/questions/[id]/route.test.ts › PATCH /api/bank/questions/[id] › returns 404 when the question is missing
- test: src/app/api/bank/questions/import-docx/route.test.ts › POST /api/bank/questions/import-docx › returns 415 when the bytes are not a real docx (no PK magic)
- test: src/app/api/bank/questions/import-json/route.test.ts › POST /api/bank/questions/import-json › returns 422 NO_VALID_QUESTIONS on commit when every item is invalid

### S-015-9 Anonymous visitors receive 401/404 on bank CRUD and 403 FEATURE_LOCKED on import routes

Role: anonymous
Given an unauthenticated visitor
When the visitor calls any `/api/bank/questions*` endpoint
Then `GET` and `POST /api/bank/questions` reject with 401 (`requireAuth`), `PATCH` and `DELETE /api/bank/questions/{id}` look up the row first (returning 404 if missing, or 401 from `requirePermission` if it exists), and `POST /api/bank/questions/import-docx` and `import-json` run `withFeature(FEATURES.QUIZ_IMPORT_DOCX, ...)` first (`userFrom(null)` resolves to `"free"`, where `quiz_import_docx` is disabled) and return 403 `FEATURE_LOCKED`
Evidence:

- code: src/app/api/bank/questions/[id]/route.ts#PATCH
- code: src/app/api/bank/questions/[id]/route.ts#DELETE
- code: src/lib/with-feature.ts#withFeature
- code: src/lib/entitlements.ts#requireFeature
- test: src/app/api/bank/questions/route.test.ts › GET /api/bank/questions › maps a 401 from requireAuth

## Endpoints

| Method & Path                        | Purpose                                                              |
| ------------------------------------ | -------------------------------------------------------------------- |
| GET /api/bank/questions              | List and filter the caller's own `BankQuestion` rows and facets      |
| POST /api/bank/questions             | Create a `BankQuestion` within `question_bank_size` quota            |
| PATCH /api/bank/questions/{id}       | Update an owned `BankQuestion` (always replaces the full option set) |
| DELETE /api/bank/questions/{id}      | Delete an owned `BankQuestion`                                       |
| POST /api/bank/questions/import-docx | Parse `.docx` and persist questions straight into the bank           |
| POST /api/bank/questions/import-json | Two-phase `.json` import (`commit=false` preview, `true` save)       |

## UI surfaces

- **teacher-owner, co-teacher, admin, teacher:** `/teach/questions` (`QuestionBankPage`, restricted to `user.role === "teacher" || user.role === "admin"`, otherwise redirects) renders `BankManager` for listing, tag/type/search filtering, `.docx` import, two-phase `.json` import, and `QuestionDialog` create/edit, plus a row delete with a confirm dialog (`deleteId`). `QuestionDialog`'s type picker offers only `BANK_AUTHORABLE_TYPES` (choice types and `CHART`; `FILL_BLANK`/`MATCHING` have no blanks/pairs editor yet — D-490); the list filter and `BankPickerDialog` keep every `BANK_TYPES` value, so imported `FILL_BLANK`/`MATCHING` questions stay filterable and insertable. Editing an imported `FILL_BLANK`/`MATCHING` question disables the type field, shows the `complexTypeNote` alert, and saves without `type`/`options`/`data` (prompt, points, explanation and tags only). On edit, a cleared explanation is sent as `null`. Inside `QuizEditor` on `/teach/lessons/[id]` (for `teacher-owner`, `ACCEPTED` `co-teacher`, and `admin`), `BankPickerDialog` queries `GET /api/bank/questions` and copies selected bank questions into the unsaved quiz draft.
  Evidence:
  - code: src/app/teach/questions/page.tsx#QuestionBankPage
  - code: src/app/teach/components/BankManager.tsx#BankManager
  - code: src/app/teach/components/BankManager.tsx#QuestionDialog
  - code: src/app/teach/components/bank-types.ts#BANK_TYPES
  - code: src/app/teach/components/bank-types.ts#BANK_AUTHORABLE_TYPES
  - test: src/app/teach/components/BankManager.test.tsx › BankManager editor partial PATCH + authorable types (#42) › (a) create dialog type picker excludes FILL_BLANK and MATCHING, includes SINGLE_CHOICE and CHART
  - test: src/app/teach/components/BankManager.test.tsx › BankManager editor partial PATCH + authorable types (#42) › (c) edit imported MATCHING row: type disabled, helper text shown, PATCH omits type/options/data
  - test: src/app/teach/components/BankManager.test.tsx › BankManager editor partial PATCH + authorable types (#42) › (d) edit a choice row and clear explanation sends explanation: null
  - code: src/app/teach/components/BankPickerDialog.tsx#BankPickerDialog
  - code: src/app/teach/components/QuizEditor.tsx#QuizEditor
- **student, anonymous:** None — `src/proxy.ts` guards `/teach/*`, `QuestionBankPage` redirects unauthenticated or non-teacher/non-admin users to `HOME` or `homeFor(user.role)`, and `/teach/lessons/[id]` returns `notFound()`.
  Evidence:
  - code: src/proxy.ts#proxy
  - code: src/app/teach/questions/page.tsx#QuestionBankPage

## Data

- `BankQuestion`
- `BankQuestionOption`
- `QuestionType`
- `QuizMediaKind`
- `MediaBodyRef`

## Open questions

None.
