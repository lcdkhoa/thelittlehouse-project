# HANDOFF — Playful-Editorial teacher-studio surface 3 (D-165: Question bank + Gradebook)

> **Purpose:** self-contained resume point for a NEW Claude Code session on a DIFFERENT machine
> (the local `~/.claude` memory does NOT travel). Everything needed to continue D-165 is in this file.
> Written 2026-07-08. Branch: **`feat/playful-editorial-teacher-3`** (off master, already pushed).

## 0. How to resume (paste this prompt in the new session)

```
Tiếp tục epic UI rebuild "Playful Editorial" — teacher-studio SURFACE 3 = Question bank + Gradebook (D-165).
Đọc docs/superpowers/HANDOFF-D165-bank-gradebook.md TRƯỚC (nó là state đầy đủ vì memory local không theo máy),
rồi load skill learning-platform + superpowers:writing-plans.

Trạng thái: đang ở nhánh feat/playful-editorial-teacher-3 (off master). Brainstorm XONG — scope/degree/design
đã chốt với tôi (xem §3 handoff). Việc tiếp theo: viết spec (docs/superpowers/specs/2026-07-08-playful-editorial-
bank-gradebook-design.md) + plan (docs/superpowers/plans/...) + append Decision Log D-165, rồi thực thi
batch+checkpoint (TDD, commit-per-task, DỪNG cho tôi eyeball cuối mỗi batch). Bám gotchas §5.

QUY TẮC BẤT BIẾN: palette Nhà Nhỏ không đổi, light-only, không hardcode hex (pull theme.palette.*),
coexistence rule (MUI icon→@/components/icons, Button→ModernButton, Chip→ModernChip, extend đừng fork + hỏi tôi),
destructive giữ MUI color="error", i18n mọi string (vi.ts canonical + en.ts mirror), momentum shells DEFER.
KHÔNG chạy npm run build khi dev server đang chạy — dùng npx tsc --noEmit. KHÔNG pipe vitest qua | tail.
```

## 1. Epic context (Playful-Editorial UI rebuild, D-162)

Full app UI rebuild for a teen (12–18) learning platform. **Palette unchanged (Nhà Nhỏ)**; this epic changes
type, shape, motion, icons, component composition only. Approved direction "Playful Editorial".

**Foundations (all SHIPPED + merged to master):**

- **A — type + tokens:** fonts → Baloo 2 (`--font-display`) + Be Vietnam Pro (`--font-body`); radii enlarged, weights lightened (`src/styles/brand.config.ts`, `theme.ts`). Eyebrow role = body face uppercase + letter-spacing (mono retired from eyebrow).
- **B — icon system:** custom 24×24 line-icons on `IconBase` at `src/components/icons/` (per-icon React components + barrel `index.ts`), `currentColor`, reduced-motion-gated animations. **Now 49 icons** after D-164.
- **C — component restyles (4 batches):** `ModernButton`/`ModernChip`/`ModernTabs`/`ModernDialog`/`ModernSnackbar`/`ModernAlert`/`ModernTable`/`ModernEmptyState`/`ModernDropzone`/`LessonTypeIcon`.

**Teacher-studio rollout (per-surface):**

- **Surface 1 — course authoring (D-163):** ✅ SHIPPED + merged. Dashboard + `CourseEditor` shell + module tree + `LessonEditor` shell. Scope=core, degree=recompose.
- **Surface 2 — quiz builder (D-164):** ✅ SHIPPED + merged (PR #1). `QuizEditor.tsx` + `questionTypeMeta.tsx`. Scope=core, degree=recompose shell + in-place deep. Added 8 icons (BATCH_F). Both `QuizEditor.tsx` & `ChartQuestionFields.tsx` MUI-icon-free.
- **Surface 3 — bank + gradebook (D-165):** ⏳ THIS handoff — brainstorm done, spec/plan/exec pending.
- Remaining after D-165: none major in teacher studio. **Deferred TODO:** full-scope recompose of the deep per-type editor LAYOUTS (FillBlank/Matching/Chart) inside the quiz builder.

**Key primitives to reuse (don't fork; extend + ask):**

- `ModernButton` (`src/components/ModernButton`): prop `buttonVariant` = `primary|secondary|ghost|son|straw` (NO `outline` — bordered style = **`secondary`**). Exposes `data-variant` on root (assert in tests). `withArrow` optional. Supports `component`/`target`/`rel` for links.
- `ModernChip` (`src/components/ModernChip`): prop `tone` = `neutral|success|warning|error|info|son|ultra|brand`. Passes `onDelete` etc. through to MUI Chip.
- `ModernTable` (`src/components/ModernTable`) + `ModernTableColumn` type — already used by GradebookView & BankManager.
- `ModernPagination` (`src/components/ModernPagination`) — replaces MUI `Pagination`.
- `QuestionTypeIcon` + `QUESTION_TYPE_META` (`src/components/quiz/questionTypeMeta.tsx`) — shared question-type tile (custom icons + hover-tilt, palette map). Reuse for the bank question cards.
- Custom icons barrel: `@/components/icons` (49 icons). Relevant existing: `PlusIcon`, `TrashIcon`, `PencilIcon`, `LockIcon`, `UploadIcon`, `XIcon`, `SearchIcon`, plus the 6 question-type glyphs + `Calculator`/`Video`.
- Eyebrow inline style (copy from CourseEditor:522): `{ display:"block", fontSize:11, fontWeight:700, textTransform:"uppercase", letterSpacing:"0.1em", color:"secondary.dark" (or "text.secondary") }`.
- Radius token: `import { tokens } from "@/styles/color"` → `` `${tokens.radius.md}px` `` (md=18, sm=12, lg=24).

## 2. Recon of the D-165 surfaces (verified 2026-07-08)

| Surface                     | File                                                                        | Lines | MUI icons (all have custom equivalents)                                                                                       | Notes                                                                                                                       |
| --------------------------- | --------------------------------------------------------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Question bank list/CRUD     | `src/app/teach/components/BankManager.tsx`                                  | 623   | `AddOutlined`(→Plus), `DeleteOutlined`(→Trash), `EditOutlined`(→Pencil), `LockOutlined`(→Lock), `UploadFileOutlined`(→Upload) | masthead + search/filter + **ModernTable list** + MUI `Pagination` + `QuestionDialog` (create/edit) + delete `ModernDialog` |
| Bank picker (in QuizEditor) | `src/app/teach/components/BankPickerDialog.tsx`                             | 222   | 0                                                                                                                             | MUI `Button`(2) + `Chip`(2) only                                                                                            |
| Gradebook                   | `src/app/teach/components/GradebookView.tsx`                                | 178   | `FileDownloadOutlined`(→**new DownloadIcon**), `LockOutlined`(→Lock)                                                          | ALREADY uses `ModernTable` + `ModernBreadcrumb`; only export Button + status Chip + header need work                        |
| pages                       | `teach/questions/page.tsx`(14), `teach/courses/[id]/gradebook/page.tsx`(45) | 0     | trivial server wrappers — leave                                                                                               |

**Only ONE new icon needed:** `DownloadIcon` (gradebook CSV export) → BATCH_G.

## 3. APPROVED DESIGN (owner-confirmed 2026-07-08)

- **Bundle both surfaces in ONE rollout** (this branch), one spec/plan, Decision Log **D-165**.
- **Scope = CORE** (owner pick): swap MUI icon→custom, Button→ModernButton, Chip→ModernChip, MUI Pagination→ModernPagination; restyle chrome; both surfaces MUI-icon-free. The BankManager `QuestionDialog` (create/edit form) gets **in-place swaps only** — its deep form layout recompose is a deferred TODO.
- **Degree** (owner pick): **BankManager = recompose masthead + question rows into editorial CARDS** (replace the ModernTable list with a card list, using `QuestionTypeIcon` tile — mirrors the D-163 module-tree lesson rows). **Gradebook = in-place** (keep ModernTable; it's a matrix).
- Destructive delete IconButtons keep MUI `color="error"` (D-163/164 precedent).

### Batch plan (batch + checkpoint, TDD, commit-per-task, owner eyeball each)

- **Batch A — DownloadIcon + Gradebook (lowest risk, light):**
  - Add `DownloadIcon` to `@/components/icons` (+ barrel + `icons.test.tsx` BATCH_G, bring count to 50).
  - `GradebookView.tsx`: export `Button` → `ModernButton buttonVariant="secondary"` + `DownloadIcon` (locked branch → `LockIcon`, keeps `openUpgrade(FEATURES.GRADEBOOK_EXPORT)`); status `Chip` (SUBMITTED/RETURNED, `color="warning"`) → `ModernChip tone="warning"`; add header eyebrow above the h4 title. Keep `ModernTable`. → file MUI-icon-free.
  - Test: extend/create `GradebookView.test.tsx` — export button `data-variant="secondary"`, locked branch renders when `GRADEBOOK_EXPORT` denied (mock `useFeature` per-key like the QuizEditor test).

- **Batch B — Bank masthead + list recompose (the weight):**
  - Masthead (BankManager:219–261): eyebrow + display title; usage `Chip` → `ModernChip` (tone `warning` when `total>=limit`, else `neutral`); Import docx `Button variant="outlined"` → `ModernButton secondary` + `UploadIcon`/`LockIcon` (keep `openUpgrade(FEATURES.QUIZ_IMPORT_DOCX)`); New question `Button variant="contained"` → `ModernButton primary` + `PlusIcon` (keep `disabled={total>=limit}`).
  - List (BankManager:300–317): replace `ModernTable` + columns with an **editorial card list** — each `BankQuestion` = a `Paper radius.md` card: `QuestionTypeIcon` tile (from `questionTypeMeta`), prompt (clamp 120), type label + points, tags → `ModernChip` (small, neutral), edit/delete → `PencilIcon`/`TrashIcon` IconButtons (delete keeps error), hover/`focus-within`-reveal actions like the D-163 lesson row. Keep the search/filter bar (already `ModernTextField`). MUI `Pagination` → `ModernPagination`.
  - Test: BankManager card list renders a question (prompt text), New-question button `data-variant="primary"`, usage chip tone flips at limit. Mock `useFeature`/`useLimit`/`useEntitlements`/`useSnackbar`/router/fetch (see gotchas). Stub `ChartQuestionFields`.

- **Batch C — Bank dialogs + BankPickerDialog (in-place swap, → MUI-icon-free):**
  - `QuestionDialog` footer (BankManager:456–465) → `ModernButton` (cancel ghost / save primary); option add/delete buttons + tag chips inside → `Modern*` (Plus/Trash/X icons); the delete-confirm `ModernDialog` footer (342–351) → `ModernButton` (cancel ghost / delete `color="error"` → keep destructive: `buttonVariant` doesn't do red, so keep as MUI `Button color="error"` OR use ModernButton with error sx — FOLLOW the D-164 precedent: destructive dialogs kept MUI `Button color="error"`; match that).
  - `BankPickerDialog.tsx`: `Button`→`ModernButton`, `Chip`→`ModernChip`. Verify no `@mui/icons-material` left in `BankManager.tsx` + `BankPickerDialog.tsx`.
  - Final: full suite green, `grep @mui/icons-material` → 0 in both bank files + gradebook.

**After all batches:** update Decision Log D-165 → SHIPPED, update epic memory, run `finishing-a-development-branch` (owner will pick merge/PR — D-163/164 both used fast-forward merge into master via PR then branch delete).

## 4. Conventions (learning-platform skill + CLAUDE.md)

- Writes route through `requirePermission` (`src/lib/auth.ts`); API `jsonOk`/`jsonError`+`handleApiError`; zod in `src/lib/validation.ts`. (D-165 is UI-only — no API/schema changes expected.)
- Reuse shared components; extend (add prop) + ASK owner before extending; never fork a near-duplicate.
- i18n: every user-facing string via key in BOTH `src/i18n/messages/vi.ts` (canonical) + `en.ts` (mirror). Bank/gradebook copy already exists under `teach.bank.*` / `teach.gradebook.*` — new keys only for genuinely new copy (e.g. an eyebrow label).
- Append Decision Log (§9 of `docs/learning-platform-redesign.md`) — newest at bottom, never edit history.
- Keep `npx tsc --noEmit` + `npm run lint` + `npm test` green per commit. Don't `npm run build` while the dev server runs.

## 5. Test gotchas (confirmed across D-163/164 — REUSE these)

1. Teach components use `useRouter` from **`nextjs-toploader/app`** (NOT `next/navigation`) → `vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }) }))`.
2. `useSnackbar` throws w/o provider → wrap render in `<SnackbarProvider>`.
3. Entitlement hooks throw w/o provider → `vi.mock("@/contexts/EntitlementContext", ...)`. To toggle lock branches per-test use a mutable object via `vi.hoisted(() => ({ ... }))` and switch `useFeature(key)` on the key string (e.g. `"gradebook_export"`, `"quiz_import_docx"`). FEATURES key strings are the snake_case values (see `src/configs/features.ts`).
4. Components that pull `pdfjs-dist` (docx import) crash jsdom (DOMMatrix) → `vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {}, version: "test" }))`. BankManager imports `ChartQuestionFields` (chart deps) → stub it: `vi.mock("./ChartQuestionFields", () => ({ default: () => <div/>, chartDraftIssues: () => [], emptyChartData: () => ({}), normalizeChartData: (d)=>d, toWireChart: (d)=>d }))`.
5. Data-loading components fetch on mount via global `fetch` → `vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ success: true, data: null }) })))` in `beforeEach`, `vi.unstubAllGlobals()` in `afterEach`.
6. `ModernButton` sets `data-variant` on root → assert that for a real red→green on Button swaps.
7. A help-tooltip icon-button can share a Button's aria-label → disambiguate by `data-variant` (`getAllByRole(...).find(b => b.getAttribute("data-variant"))`). Number inputs = role `spinbutton`.
8. Test render has NO AuthProvider → `useAuth` = ANONYMOUS. Render helper: `import { renderWithProviders } from "../../../../test/render"` (4 `../` from `src/app/teach/components/`; 3 `../` from `src/components/*`). Pass `{ locale: "en" }` to assert English copy.
9. Vitest runs are SLOW for these heavy files (~150s import). Run in background (`run_in_background: true`), capture a `VITEST_EXIT` marker to a temp file, and DON'T pipe through `| tail` (masks exit code). Full suite currently **1183 tests**.

## 6. Current git state

- Branch `feat/playful-editorial-teacher-3` off `master` @ `6baceec` (D-164 merged). This handoff doc is the first commit on it. No code changes yet.
- To resume elsewhere: `git fetch && git checkout feat/playful-editorial-teacher-3`, read this file, proceed from §3.
