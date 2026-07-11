# Playful-Editorial Teacher-Studio Surface 3 — Question Bank + Gradebook Design Spec

**Epic:** "Playful Editorial" UI rebuild (D-162)
**Decision Log:** D-165
**Branch:** `feat/playful-editorial-teacher-3` (off master, after D-164 merged)
**Predecessor surface:** quiz builder (D-164, shipped + merged to master)

## 1. Context

Third per-surface application of the Playful-Editorial language to `/teach`. Surfaces 1 (course authoring, D-163) and 2 (quiz builder, D-164) are both shipped + merged. This spec covers the two remaining teacher-studio surfaces that share the same branch:

- **Question bank** — `src/app/teach/components/BankManager.tsx` (623 lines) + `BankPickerDialog.tsx` (222 lines)
- **Gradebook** — `src/app/teach/components/GradebookView.tsx` (178 lines)

The owner locked two decisions (mirroring D-163/D-164):

- **Scope = CORE:** swap MUI icon→custom, `Button`→`ModernButton`, `Chip`→`ModernChip`, MUI `Pagination`→`ModernPagination`; restyle chrome; both surfaces end MUI-icon-free. The `QuestionDialog` (create/edit form) gets in-place swaps only — its deep form layout recompose is a deferred TODO.
- **Degree:**
  - **BankManager = recompose:** replace the `ModernTable` list with editorial **question cards** (`Paper radius.md`, `QuestionTypeIcon` tile from `questionTypeMeta`, prompt clamp 120, type+points, tags→`ModernChip`, hover-reveal edit/delete). Recompose the masthead (eyebrow + display title + usage chip + action buttons).
  - **GradebookView = in-place:** keep `ModernTable` (it's a score matrix); only swap MUI icons/buttons/chips to Modern\* primitives + add an eyebrow.

## 2. Files in scope

| Surface        | File                                                                | Current MUI icons                                                                     | Post-conversion                                                                     |
| -------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Bank list/CRUD | `BankManager.tsx` (623 L)                                           | `AddOutlined`, `DeleteOutlined`, `EditOutlined`, `LockOutlined`, `UploadFileOutlined` | MUI-icon-free (use `PlusIcon`, `TrashIcon`, `PencilIcon`, `LockIcon`, `UploadIcon`) |
| Bank picker    | `BankPickerDialog.tsx` (222 L)                                      | 0 (MUI `Button` ×2, `Chip` ×2, `Pagination` ×1)                                       | `ModernButton` + `ModernChip` + `ModernPagination` — MUI-icon-free                  |
| Gradebook      | `GradebookView.tsx` (178 L)                                         | `FileDownloadOutlined`, `LockOutlined`                                                | MUI-icon-free (use new `DownloadIcon`, `LockIcon`)                                  |
| Pages          | `teach/questions/page.tsx`, `teach/courses/[id]/gradebook/page.tsx` | 0                                                                                     | Trivial server wrappers — leave as-is                                               |

## 3. New icons (BATCH_G)

Only **1 new icon** needed:

- **`DownloadIcon`** — arrow-down-into-tray (24×24 line icon, `currentColor`, follows `IconBase` conventions). Used by gradebook CSV export. Brings icon count from 49 → **50**.

## 4. Eyebrow copy

Two new i18n keys for the header eyebrows:

| Key                       | vi.ts (canonical) | en.ts (mirror)    |
| ------------------------- | ----------------- | ----------------- |
| `teach.bank.eyebrow`      | `"Ngân hàng"`     | `"Question bank"` |
| `teach.gradebook.eyebrow` | `"Sổ điểm"`       | `"Gradebook"`     |

## 5. Component-level design

### 5.1 GradebookView (in-place)

- **Eyebrow:** above the `<Typography variant="h4">` title, add an inline eyebrow `<Typography>` (body face, uppercase 11px, weight 700, letter-spacing 0.1em, color `secondary.dark`). Text: `t("teach.gradebook.eyebrow")`.
- **Export button:** `<Button variant="outlined">` → `<ModernButton buttonVariant="secondary" component="a" ...>` with `<DownloadIcon size={18} />` as `startIcon`. Locked branch keeps `<LockIcon>` + `onClick→openUpgrade`.
- **Status chip (SUBMITTED/RETURNED):** `<Chip color="warning">` → `<ModernChip tone="warning">`. Props: `size="small"`, same label.
- **Keep:** `ModernTable`, `ModernBreadcrumb`, score color logic, Avatar column — all unchanged.
- **Result:** file ends with 0 `@mui/icons-material` imports.

### 5.2 BankManager masthead (recompose)

Lines 219–261 → recompose to:

- **Eyebrow** above the h4 title: same inline style as GradebookView. Text: `t("teach.bank.eyebrow")`.
- **Usage chip:** `<Chip color={...}>` → `<ModernChip tone={total>=limit ? "warning" : "neutral"}>`.
- **Import docx button:** `<Button variant="outlined">` → `<ModernButton buttonVariant="secondary">` with `startIcon={canImportDocx ? <UploadIcon size={18} /> : <LockIcon size={18} />}`. Keeps `openUpgrade(FEATURES.QUIZ_IMPORT_DOCX)`.
- **New question button:** `<Button variant="contained">` → `<ModernButton buttonVariant="primary">` with `startIcon={<PlusIcon size={18} />}`. Keeps `disabled={total>=limit}`.
- Hidden `<input type="file">` unchanged.

### 5.3 BankManager list (recompose → card list)

Lines 162–317: remove the `ModernTable` + `columns` definition + MUI `Pagination`. Replace with:

- **Card list:** `<Stack spacing={1.5}>` of `<Paper>` cards, each:
  - `elevation={0}`, `sx={{ p: 1.5, borderRadius: \`${tokens.radius.md}px\`, border: "1px solid", borderColor: "divider", "&:hover": { borderColor: "primary.light" }, "&:focus-within": { borderColor: "primary.main" } }}`
  - **Layout:** `<Stack direction="row" gap={1.5} alignItems="flex-start">`
    - Left: `<QuestionTypeIcon type={r.type} size={38} />` (from `questionTypeMeta`)
    - Center: prompt text (clamp 120 chars), type label + points on a second line, tags → `<ModernChip tone="neutral" size="small">` per tag
    - Right: edit/delete `<IconButton>` pair — `<PencilIcon>` + `<TrashIcon>` (delete keeps `color="error"`) — revealed on hover/`focus-within` (opacity 0→1 transition, like the D-163 lesson-row pattern)
- **Pagination:** `<Pagination>` → `<ModernPagination>` (client-side variant — note: `ModernPagination` is URL-driven/server-side, but the BankManager is a client component with local `page` state. **Solution:** keep using the MUI `<Pagination>` from within `ModernPagination`'s dependency, but style-match, OR keep a simple `<Pagination>` since `ModernPagination` requires `basePath` + server-driven navigation. **Decision: keep MUI `<Pagination>` with `color="primary" shape="rounded"`** — it's already styled by the theme and doesn't import `@mui/icons-material`. The handoff says "MUI Pagination → ModernPagination" but `ModernPagination` is server-side (URL-driven via `basePath`). For the client-side bank list, keep MUI's `<Pagination>` component (it is NOT an icon import — it's `@mui/material`, which is fine). Only `@mui/icons-material` needs to go.)

### 5.4 BankManager dialogs (in-place swaps)

- **QuestionDialog footer** (L456–465): `<Button>` (cancel) → `<ModernButton buttonVariant="ghost">`, `<Button variant="contained">` (save) → `<ModernButton buttonVariant="primary">`.
- **Option delete icon** (L559–565): `<DeleteOutlined>` → `<TrashIcon size={18}>`. Keep `<IconButton>`.
- **Add option button** (L568–575): `<Button startIcon={<AddOutlined>}>` → `<ModernButton buttonVariant="ghost" startIcon={<PlusIcon size={18}>}>`.
- **Tag chips** (L596–604): `<Chip>` → `<ModernChip tone="neutral" size="small">`. `onDelete` works (ModernChip passes through).
- **CHART lock icon** (L505): `<LockOutlined>` → `<LockIcon size={15}>`.
- **Delete-confirm dialog footer** (L342–351): cancel → `<ModernButton buttonVariant="ghost">`, delete → keep MUI `<Button variant="contained" color="error">` (destructive precedent from D-163/D-164).

### 5.5 BankPickerDialog (in-place swaps)

- **Footer buttons** (L121–126): cancel → `<ModernButton buttonVariant="ghost">`, add → `<ModernButton buttonVariant="primary">`.
- **Type chip** (L195–200): `<Chip>` → `<ModernChip tone="neutral">`.
- **Tag chips** (L201–203): `<Chip>` → `<ModernChip tone="neutral">`.
- **Pagination** (L210–216): same decision as §5.3 — keep MUI `<Pagination>` (client-side, no icon import).

## 6. Search/filter bar

Already using `ModernTextField` — no change needed. Keep as-is.

## 7. Invariants

- **Palette:** Nhà Nhỏ unchanged, light-only. No hardcoded hex — pull from `theme.palette.*`.
- **Coexistence:** MUI icon → `@/components/icons`, `Button` → `ModernButton`, `Chip` → `ModernChip`. Extend, don't fork. Ask owner before adding props.
- **Destructive:** delete/destructive controls keep MUI `color="error"` (D-163/D-164 precedent).
- **i18n:** every user-facing string via key in BOTH `vi.ts` (canonical) + `en.ts` (mirror).
- **Momentum shells:** DEFER (not in scope).
- **Build:** `npx tsc --noEmit` (not `npm run build` while dev server runs). No `vitest | tail`.

## 8. Batch plan

Three batches, batch+checkpoint, TDD, commit per task, owner eyeball each:

### Batch A — DownloadIcon + Gradebook (lowest risk, lightest)

1. Add `DownloadIcon` to `@/components/icons` (+ barrel + update `IconName` type). Bring count to 50.
2. `GradebookView.tsx`: export `Button` → `ModernButton secondary` + `DownloadIcon`/`LockIcon`; status `Chip` → `ModernChip tone="warning"`; add eyebrow. File → MUI-icon-free.
3. Test: `GradebookView.test.tsx` — export button `data-variant="secondary"`, locked branch renders `LockIcon` when `GRADEBOOK_EXPORT` denied.
4. i18n: add `teach.gradebook.eyebrow` to `vi.ts` + `en.ts`.

### Batch B — Bank masthead + list recompose (the weight)

1. Masthead: eyebrow + usage `ModernChip` + Import `ModernButton secondary` + New `ModernButton primary`.
2. List: remove `ModernTable` + columns; build editorial card list with `QuestionTypeIcon`, prompt clamp, type+points, tag `ModernChip`, hover-reveal actions.
3. Pagination stays MUI `<Pagination>` (client-side, no icon import).
4. Test: `BankManager.test.tsx` — card renders question prompt, New-question `data-variant="primary"`, usage chip tone flips at limit.
5. i18n: add `teach.bank.eyebrow` to `vi.ts` + `en.ts`.

### Batch C — Bank dialogs + BankPickerDialog (in-place, → MUI-icon-free)

1. `QuestionDialog` footer → `ModernButton` (cancel ghost / save primary); option delete → `TrashIcon`; add option → `ModernButton ghost` + `PlusIcon`; tag chips → `ModernChip`; CHART lock → `LockIcon`.
2. Delete-confirm dialog footer → `ModernButton ghost` + MUI `Button color="error"`.
3. `BankPickerDialog.tsx`: `Button` → `ModernButton`, `Chip` → `ModernChip`.
4. Verify: `grep @mui/icons-material` → 0 in `BankManager.tsx`, `BankPickerDialog.tsx`, `GradebookView.tsx`.
5. Full suite green, `npx tsc --noEmit` + `npm run lint` green.

## 9. Decision Log

Logged as **D-165** in `docs/learning-platform-redesign.md`. This spec is authoritative for the bank+gradebook surface.
