# Playful-Editorial Bank + Gradebook Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Apply the Playful-Editorial design language to the question bank and gradebook teacher-studio surfaces (D-165).

**Architecture:** Three batches (A → B → C), each ending at an owner eyeball checkpoint. Batch A (icon + gradebook) is the lightest risk. Batch B (bank masthead + card list recompose) is the heaviest. Batch C (dialogs + bank picker in-place) finishes the MUI-icon purge. Each batch: TDD, commit per task, lint/typecheck/test green, owner eyeball.

**Tech Stack:** Next.js (app router), React 18, MUI v6, custom icon system (`@/components/icons`), Vitest + React Testing Library.

## Global Constraints

- **Palette:** Nhà Nhỏ unchanged, light-only. No hardcoded hex — pull from `theme.palette.*` or `tokens.*`.
- **Coexistence rule:** MUI icon → `@/components/icons`; `Button` → `ModernButton`; `Chip` → `ModernChip`. Extend (add prop) + ASK owner before extending. Never fork.
- **Destructive convention:** delete controls keep MUI `<Button color="error">` / `<IconButton color="error">` (D-163/D-164 precedent).
- **i18n:** every user-facing string via key in BOTH `src/i18n/messages/vi.ts` (canonical) + `en.ts` (mirror). Bank/gradebook copy already exists under `teach.bank.*` / `teach.gradebook.*`.
- **Build:** use `npx tsc --noEmit` (NOT `npm run build` while dev server runs). Do NOT pipe vitest through `| tail`.
- **Test mocks (reuse from D-163/D-164):**
  - `useRouter` from `nextjs-toploader/app` (not `next/navigation`)
  - `useSnackbar` — wrap in `<SnackbarProvider>`
  - Entitlement hooks — `vi.mock("@/contexts/EntitlementContext", ...)`; per-key toggle via `vi.hoisted` mutable flags
  - `pdfjs-dist` → stub (DOMMatrix crash)
  - `ChartQuestionFields` → stub all named exports
  - `fetch` → `vi.stubGlobal` in `beforeEach`, `vi.unstubAllGlobals()` in `afterEach`
  - `ModernButton` exposes `data-variant` — assert that for Button swap verification
  - `renderWithProviders` from `../../../../test/render` (4 `../` from `src/app/teach/components/`), pass `{ locale: "en" }`
  - Vitest is SLOW (~150s import) — run in background, don't pipe through `| tail`

---

## Batch A — DownloadIcon + Gradebook

### Task 1: Add DownloadIcon + i18n keys

**Files:**
- Create: `src/components/icons/DownloadIcon.tsx`
- Modify: `src/components/icons/index.ts` (barrel)
- Modify: `src/components/icons/types.ts` (add `"download"` to `IconName`)
- Modify: `src/i18n/messages/vi.ts` (add `teach.gradebook.eyebrow` + `teach.bank.eyebrow`)
- Modify: `src/i18n/messages/en.ts` (mirror)

**Interfaces:**
- Produces: `DownloadIcon` component (same API as all icons: `IconProps` → `<IconBase>` wrapper). Two new i18n keys.

- [ ] **Step 1: Create `DownloadIcon.tsx`**

```tsx
// src/components/icons/DownloadIcon.tsx
import IconBase from "./IconBase";
import type { IconProps } from "./types";

export default function DownloadIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 4v12M8 12l4 4 4-4" />
      <path d="M4 17v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
    </IconBase>
  );
}
```

- [ ] **Step 2: Add to barrel `src/components/icons/index.ts`**

Add this line after the `VideoIcon` export (at the end, before the blank line):

```ts
export { default as DownloadIcon } from "./DownloadIcon";
```

- [ ] **Step 3: Add `"download"` to `IconName` in `src/components/icons/types.ts`**

Add `| "download"` after `| "clipboard-check"` in the `IconName` union.

Also add the quiz-type icon names that were added in D-164 but not reflected in the `IconName` union (they exist as exports but aren't in the type — this is a cleanup, add them too):

```ts
  | "radio-dot"
  | "check-square"
  | "true-false"
  | "blank"
  | "match"
  | "pie"
  | "calculator"
  | "video"
  | "download";
```

- [ ] **Step 4: Add i18n keys to `vi.ts`**

In the `teach.gradebook` object (around line 1647), add after the existing `empty` key:

```ts
      eyebrow: "Sổ điểm",
```

In the `teach.bank` object (around line 1575), add after `subtitle`:

```ts
      eyebrow: "Ngân hàng",
```

- [ ] **Step 5: Add mirror i18n keys to `en.ts`**

In the `teach.gradebook` object (around line 1668), add after the existing `empty` key:

```ts
      eyebrow: "Gradebook",
```

In the `teach.bank` object (around line 1595), add after `subtitle`:

```ts
      eyebrow: "Question bank",
```

- [ ] **Step 6: Run typecheck**

Run: `npx tsc --noEmit`
Expected: PASS (no errors)

- [ ] **Step 7: Commit**

```bash
git add src/components/icons/DownloadIcon.tsx src/components/icons/index.ts src/components/icons/types.ts src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(icons): DownloadIcon + bank/gradebook eyebrow i18n keys (D-165 Batch A)"
```

---

### Task 2: Restyle GradebookView + write test

**Files:**
- Modify: `src/app/teach/components/GradebookView.tsx`
- Create: `src/app/teach/components/GradebookView.test.tsx`

**Interfaces:**
- Consumes: `DownloadIcon`, `LockIcon` from `@/components/icons`; `ModernButton` from `@/components/ModernButton`; `ModernChip` from `@/components/ModernChip`; i18n key `teach.gradebook.eyebrow`.
- Produces: Restyled `GradebookView` — MUI-icon-free, uses ModernButton/ModernChip.

- [ ] **Step 1: Write the failing test**

Create `src/app/teach/components/GradebookView.test.tsx`:

```tsx
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import GradebookView from "./GradebookView";

// Feature gates — mutable flags for per-test toggle.
const flags = vi.hoisted(() => ({ gradebookExport: true }));
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade: vi.fn() }),
  useFeature: (key: string) => ({
    allowed: key === "gradebook_export" ? flags.gradebookExport : true,
    requiredPlan: null,
  }),
}));

function renderGradebook(overrides: Partial<Parameters<typeof GradebookView>[0]> = {}) {
  const defaults = {
    courseId: "c1",
    courseTitle: "Test Course",
    items: [],
    students: [],
    page: 1,
    pageSize: 20,
    total: 0,
  };
  return renderWithProviders(
    <SnackbarProvider>
      <GradebookView {...defaults} {...overrides} />
    </SnackbarProvider>,
    { locale: "en" },
  );
}

beforeEach(() => {
  flags.gradebookExport = true;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("GradebookView eyebrow (Batch A)", () => {
  it("renders the eyebrow label above the title", () => {
    renderGradebook();
    expect(screen.getByText("Gradebook", { selector: "span" }) || screen.getByText("Gradebook")).toBeInTheDocument();
  });
});

describe("GradebookView export button (Batch A)", () => {
  it("renders Export CSV as a secondary ModernButton when allowed", () => {
    flags.gradebookExport = true;
    renderGradebook();
    const exportBtn = screen.getByRole("link", { name: /export csv/i });
    expect(exportBtn).toHaveAttribute("data-variant", "secondary");
  });

  it("renders a locked secondary button when gradebook_export is denied", () => {
    flags.gradebookExport = false;
    renderGradebook();
    const lockedBtn = screen.getByRole("button", { name: /export csv/i });
    expect(lockedBtn).toHaveAttribute("data-variant", "secondary");
  });
});

describe("GradebookView status chip (Batch A)", () => {
  it("renders SUBMITTED status as a ModernChip with tone warning", () => {
    renderGradebook({
      items: [{ lessonId: "l1", title: "Quiz 1", max: 10 }],
      students: [
        {
          user: { id: "u1", name: "Alice", email: "a@b.com", image: null },
          cells: { l1: { score: null, status: "SUBMITTED" } },
        },
      ],
      total: 1,
    });
    const chip = screen.getByText("Submitted");
    expect(chip.closest("[data-tone]")).toHaveAttribute("data-tone", "warning");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/app/teach/components/GradebookView.test.tsx --reporter=verbose`
Expected: FAIL (GradebookView still uses MUI components, tests expect `data-variant`/`data-tone`)

- [ ] **Step 3: Implement GradebookView changes**

Modify `src/app/teach/components/GradebookView.tsx`:

**Import changes** — replace:
```tsx
import { FileDownloadOutlined, LockOutlined } from "@mui/icons-material";
import { Avatar, Box, Button, Chip, Stack, Typography } from "@mui/material";
```
with:
```tsx
import { Avatar, Box, Stack, Typography } from "@mui/material";
import { DownloadIcon, LockIcon } from "@/components/icons";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
```

**Status chip** — in the `renderFn` for each grade column (around line 66–72), replace `<Chip ... color="warning">` with `<ModernChip tone="warning">`:
```tsx
            return (
              <ModernChip
                tone="warning"
                label={t(`teach.submissions.status${cell.status}`)}
              />
            );
```

**Header section** — add eyebrow above the h4 title (around line 135–139):
```tsx
        <Box>
          <Typography
            component="span"
            sx={{
              display: "block",
              fontSize: 11,
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "0.1em",
              color: "secondary.dark",
            }}
          >
            {t("teach.gradebook.eyebrow")}
          </Typography>
          <Typography variant="h4">{t("teach.gradebook.title")}</Typography>
          <Typography variant="body2" color="text.secondary">
            {t("teach.gradebook.subtitle")}
          </Typography>
        </Box>
```

**Export button** — replace the two-branch `canExport ? ... : ...` (lines 141–159) with:
```tsx
        <ModernButton
          buttonVariant="secondary"
          {...(canExport
            ? {
                component: "a",
                href: `/api/courses/${courseId}/gradebook/export`,
                startIcon: <DownloadIcon size={18} />,
              }
            : {
                startIcon: <LockIcon size={18} />,
                onClick: () => openUpgrade(FEATURES.GRADEBOOK_EXPORT),
              })}
        >
          {t("teach.gradebook.export")}
        </ModernButton>
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/app/teach/components/GradebookView.test.tsx --reporter=verbose`
Expected: PASS

- [ ] **Step 5: Verify no MUI icon imports remain**

Run: `Select-String -Pattern "@mui/icons-material" src/app/teach/components/GradebookView.tsx`
Expected: no matches

- [ ] **Step 6: Run typecheck + lint**

Run: `npx tsc --noEmit`
Run: `npm run lint`
Expected: both PASS

- [ ] **Step 7: Commit**

```bash
git add src/app/teach/components/GradebookView.tsx src/app/teach/components/GradebookView.test.tsx
git commit -m "feat(gradebook): ModernButton + ModernChip + DownloadIcon + eyebrow — MUI-icon-free (D-165 Batch A)"
```

**► OWNER CHECKPOINT — Batch A complete. Gradebook restyled, 1 new icon (DownloadIcon, count→50). Eyeball in the dev server, then greenlight Batch B.**

---

## Batch B — Bank masthead + list recompose

### Task 3: Write BankManager test + restyle masthead + build card list

**Files:**
- Modify: `src/app/teach/components/BankManager.tsx`
- Create: `src/app/teach/components/BankManager.test.tsx`

**Interfaces:**
- Consumes: `PlusIcon`, `UploadIcon`, `LockIcon`, `PencilIcon`, `TrashIcon` from `@/components/icons`; `QuestionTypeIcon` from `@/components/quiz/questionTypeMeta`; `ModernButton` from `@/components/ModernButton`; `ModernChip` from `@/components/ModernChip`; `tokens` from `@/styles/color`; i18n key `teach.bank.eyebrow`.
- Produces: Recomposed BankManager — editorial card list replaces ModernTable, masthead uses ModernButton/ModernChip, still keeps MUI icons in the QuestionDialog (Batch C).

- [ ] **Step 1: Write the failing test**

Create `src/app/teach/components/BankManager.test.tsx`:

```tsx
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { screen, waitFor } from "@testing-library/react";
import { renderWithProviders } from "../../../../test/render";
import { SnackbarProvider } from "@/contexts/SnackbarContext";
import BankManager from "./BankManager";

// useRouter — nextjs-toploader/app
vi.mock("nextjs-toploader/app", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
}));

// Feature gates
const flags = vi.hoisted(() => ({ importDocx: true }));
const limitVal = vi.hoisted(() => ({ value: 100 }));
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ openUpgrade: vi.fn() }),
  useFeature: (key: string) => ({
    allowed: key === "quiz_import_docx" ? flags.importDocx : true,
    requiredPlan: null,
  }),
  useLimit: () => limitVal.value,
}));

// Stub pdfjs-dist (DOMMatrix crash)
vi.mock("pdfjs-dist", () => ({ getDocument: vi.fn(), GlobalWorkerOptions: {}, version: "test" }));

// Stub heavy child
vi.mock("./ChartQuestionFields", () => ({
  default: () => <div />,
  chartDraftIssues: () => [],
  emptyChartData: () => ({}),
  normalizeChartData: (d: unknown) => d,
  toWireChart: (d: unknown) => d,
}));

const withSnackbar = (node: ReactNode) => <SnackbarProvider>{node}</SnackbarProvider>;

const sampleQuestion = {
  id: "q1",
  prompt: "What is 2+2?",
  type: "SINGLE_CHOICE",
  points: 1,
  explanation: null,
  tags: ["math"],
  options: [
    { text: "3", isCorrect: false },
    { text: "4", isCorrect: true },
  ],
};

beforeEach(() => {
  flags.importDocx = true;
  limitVal.value = 100;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      json: async () => ({
        success: true,
        data: { items: [sampleQuestion], total: 1 },
      }),
    })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("BankManager masthead (Batch B)", () => {
  it("renders New-question as a primary ModernButton", async () => {
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    const btn = await screen.findByRole("button", { name: /new question/i });
    expect(btn).toHaveAttribute("data-variant", "primary");
  });

  it("renders Import-docx as a secondary ModernButton", async () => {
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    const btn = await screen.findByRole("button", { name: /import from word/i });
    expect(btn).toHaveAttribute("data-variant", "secondary");
  });

  it("shows usage chip with warning tone when at limit", async () => {
    limitVal.value = 1; // total=1, limit=1 → at limit
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    const chip = await screen.findByText(/1\/1/);
    expect(chip.closest("[data-tone]")).toHaveAttribute("data-tone", "warning");
  });

  it("shows usage chip with neutral tone when below limit", async () => {
    limitVal.value = 100; // total=1, limit=100 → below
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    const chip = await screen.findByText(/1\/100/);
    expect(chip.closest("[data-tone]")).toHaveAttribute("data-tone", "neutral");
  });
});

describe("BankManager card list (Batch B)", () => {
  it("renders a question card with prompt text", async () => {
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    expect(await screen.findByText("What is 2+2?")).toBeInTheDocument();
  });

  it("renders tags as ModernChip", async () => {
    renderWithProviders(withSnackbar(<BankManager />), { locale: "en" });
    const tagChip = await screen.findByText("math");
    expect(tagChip.closest("[data-tone]")).toHaveAttribute("data-tone", "neutral");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/app/teach/components/BankManager.test.tsx --reporter=verbose`
Expected: FAIL

- [ ] **Step 3: Implement BankManager masthead + card list**

Modify `src/app/teach/components/BankManager.tsx`:

**Import changes** — replace `@mui/icons-material` imports and MUI components:

Remove:
```tsx
import {
  AddOutlined,
  DeleteOutlined,
  EditOutlined,
  LockOutlined,
  UploadFileOutlined,
} from "@mui/icons-material";
```

Remove `Button`, `Chip`, `Pagination` from the MUI import. Add:
```tsx
import { Paper } from "@mui/material";
import { LockIcon, PencilIcon, PlusIcon, TrashIcon, UploadIcon } from "@/components/icons";
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
import { QuestionTypeIcon } from "@/components/quiz/questionTypeMeta";
```

Keep: `Box`, `Checkbox`, `FormControlLabel`, `IconButton`, `MenuItem`, `Pagination`, `Stack`, `Typography` from `@mui/material`.

**Remove** the `columns` definition (lines 162–211) and the `ModernTable` import + `ModernTableColumn` type import.

**Masthead** (lines 219–261) — rewrite to:
```tsx
      <Stack
        direction={{ xs: "column", sm: "row" }}
        sx={{ alignItems: { sm: "center" }, justifyContent: "space-between", gap: 1.5, mb: 1 }}
      >
        <Box>
          <Typography
            component="span"
            sx={{
              display: "block",
              fontSize: 11,
              fontWeight: 700,
              textTransform: "uppercase",
              letterSpacing: "0.1em",
              color: "secondary.dark",
            }}
          >
            {t("teach.bank.eyebrow")}
          </Typography>
          <Typography variant="h4">{t("teach.bank.title")}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 640 }}>
            {t("teach.bank.subtitle")}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
          <ModernChip
            tone={total >= limit ? "warning" : "neutral"}
            label={t("teach.bank.usage", { used: total, limit })}
          />
          <ModernButton
            buttonVariant="secondary"
            startIcon={canImportDocx ? <UploadIcon size={18} /> : <LockIcon size={18} />}
            disabled={importing}
            onClick={() =>
              canImportDocx ? fileInputRef.current?.click() : openUpgrade(FEATURES.QUIZ_IMPORT_DOCX)
            }
          >
            {t("teach.bank.importDocx")}
          </ModernButton>
          <input
            ref={fileInputRef}
            type="file"
            accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            hidden
            onChange={(e) => importDocx(e.target.files?.[0] ?? null)}
          />
          <ModernButton
            buttonVariant="primary"
            startIcon={<PlusIcon size={18} />}
            onClick={openCreate}
            disabled={total >= limit}
          >
            {t("teach.bank.newQuestion")}
          </ModernButton>
        </Stack>
      </Stack>
```

**Card list** — replace the `<ModernTable>` + `<Pagination>` block (lines 300–317) with:
```tsx
      {loading ? (
        <LoadingOverlay open />
      ) : rows.length === 0 ? (
        <Typography variant="body2" color="text.secondary" sx={{ py: 4, textAlign: "center" }}>
          {t("teach.bank.empty")}
        </Typography>
      ) : (
        <Stack spacing={1.5}>
          {rows.map((r) => (
            <Paper
              key={r.id}
              elevation={0}
              sx={{
                p: 1.5,
                borderRadius: `${tokens.radius.md}px`,
                border: "1px solid",
                borderColor: "divider",
                transition: "border-color 0.15s ease",
                "&:hover": { borderColor: "primary.light" },
                "&:focus-within": { borderColor: "primary.main" },
                "& .bank-card-actions": { opacity: 0, transition: "opacity 0.15s ease" },
                "&:hover .bank-card-actions, &:focus-within .bank-card-actions": { opacity: 1 },
                "@media (hover: none)": { "& .bank-card-actions": { opacity: 1 } },
              }}
            >
              <Stack direction="row" sx={{ gap: 1.5, alignItems: "flex-start" }}>
                <QuestionTypeIcon type={r.type} size={38} />
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="body2" sx={{ fontWeight: 500 }}>
                    {r.prompt.length > 120 ? `${r.prompt.slice(0, 120)}…` : r.prompt}
                  </Typography>
                  <Stack direction="row" sx={{ gap: 0.5, mt: 0.5, flexWrap: "wrap", alignItems: "center" }}>
                    <Typography variant="caption" color="text.secondary">
                      {t(`teach.quiz.types.${r.type}`)} · {r.points} {t("teach.bank.points")}
                    </Typography>
                    {r.tags.map((tag) => (
                      <ModernChip key={tag} tone="neutral" label={tag} sx={{ height: 20 }} />
                    ))}
                  </Stack>
                </Box>
                <Stack direction="row" className="bank-card-actions" sx={{ flexShrink: 0 }}>
                  <IconButton size="small" onClick={() => setEditing(r)} aria-label="edit">
                    <PencilIcon size={18} />
                  </IconButton>
                  <IconButton
                    size="small"
                    color="error"
                    onClick={() => setDeleteId(r.id)}
                    aria-label="delete"
                  >
                    <TrashIcon size={18} />
                  </IconButton>
                </Stack>
              </Stack>
            </Paper>
          ))}
        </Stack>
      )}
      {pageCount > 1 ? (
        <Stack sx={{ alignItems: "center", mt: 2 }}>
          <Pagination
            count={pageCount}
            page={page}
            onChange={(_, p) => setPage(p)}
            color="primary"
            shape="rounded"
          />
        </Stack>
      ) : null}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/app/teach/components/BankManager.test.tsx --reporter=verbose`
Expected: PASS

- [ ] **Step 5: Run typecheck + lint**

Run: `npx tsc --noEmit`
Run: `npm run lint`
Expected: both PASS

- [ ] **Step 6: Commit**

```bash
git add src/app/teach/components/BankManager.tsx src/app/teach/components/BankManager.test.tsx
git commit -m "feat(bank): editorial card list + ModernButton/Chip masthead + eyebrow (D-165 Batch B)"
```

**► OWNER CHECKPOINT — Batch B complete. Bank masthead recomposed + card list. Eyeball, then greenlight Batch C.**

---

## Batch C — Bank dialogs + BankPickerDialog (MUI-icon purge)

### Task 4: BankManager dialog in-place swaps

**Files:**
- Modify: `src/app/teach/components/BankManager.tsx`

**Interfaces:**
- Consumes: same icons + `ModernButton` from Task 3.
- Produces: `QuestionDialog` and delete-confirm dialog both use Modern* primitives. Only the MUI `Button color="error"` remains (destructive precedent).

- [ ] **Step 1: Modify QuestionDialog footer (around line 456–465)**

Replace the two `<Button>` elements:
```tsx
      footer={
        <>
          <ModernButton buttonVariant="ghost" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </ModernButton>
          <ModernButton buttonVariant="primary" onClick={save} disabled={busy}>
            {t("teach.bank.save")}
          </ModernButton>
        </>
      }
```

- [ ] **Step 2: Replace option delete icon (around line 559–565)**

Replace `<DeleteOutlined fontSize="small" />` with `<TrashIcon size={18} />`. The `<IconButton>` stays.

- [ ] **Step 3: Replace add-option button (around line 568–575)**

Replace:
```tsx
              <Button
                size="small"
                startIcon={<AddOutlined />}
                onClick={() => setOptions((os) => [...os, { text: "", isCorrect: false }])}
                sx={{ alignSelf: "flex-start" }}
              >
                {t("teach.bank.addOption")}
              </Button>
```
with:
```tsx
              <ModernButton
                buttonVariant="ghost"
                size="small"
                startIcon={<PlusIcon size={18} />}
                onClick={() => setOptions((os) => [...os, { text: "", isCorrect: false }])}
                sx={{ alignSelf: "flex-start" }}
              >
                {t("teach.bank.addOption")}
              </ModernButton>
```

- [ ] **Step 4: Replace tag chips (around line 596–604)**

Replace `<Chip>` with `<ModernChip tone="neutral">`:
```tsx
              <ModernChip
                key={tag}
                tone="neutral"
                label={tag}
                onDelete={() => setTags(tags.filter((x) => x !== tag))}
              />
```

- [ ] **Step 5: Replace CHART lock icon (around line 505)**

Replace `<LockOutlined sx={{ fontSize: 15, color: "warning.main" }} />` with `<LockIcon size={15} sx={{ color: "warning.main" }} />`.

- [ ] **Step 6: Modify delete-confirm dialog footer (around line 342–351)**

Replace cancel button only (destructive stays as MUI):
```tsx
        footer={
          <>
            <ModernButton buttonVariant="ghost" onClick={() => setDeleteId(null)} disabled={busy}>
              {t("common.cancel")}
            </ModernButton>
            <Button variant="contained" color="error" onClick={remove} disabled={busy}>
              {t("common.delete")}
            </Button>
          </>
        }
```

Note: `Button` is still imported from `@mui/material` (NOT `@mui/icons-material`), so we keep that single `Button` import for the destructive case. The `@mui/icons-material` import line must be fully removed.

- [ ] **Step 7: Clean up imports**

Ensure the `@mui/icons-material` import block is fully removed. Keep `Button` in the `@mui/material` import ONLY for the destructive delete button. Remove `Chip` from MUI imports (now using `ModernChip`). Ensure `AddOutlined`, `DeleteOutlined`, `EditOutlined`, `LockOutlined`, `UploadFileOutlined` are all gone.

- [ ] **Step 8: Run typecheck + lint**

Run: `npx tsc --noEmit`
Run: `npm run lint`
Expected: both PASS

- [ ] **Step 9: Commit**

```bash
git add src/app/teach/components/BankManager.tsx
git commit -m "feat(bank): QuestionDialog + delete dialog → ModernButton/Chip/icons (D-165 Batch C)"
```

---

### Task 5: BankPickerDialog in-place swaps

**Files:**
- Modify: `src/app/teach/components/BankPickerDialog.tsx`

**Interfaces:**
- Consumes: `ModernButton` from `@/components/ModernButton`; `ModernChip` from `@/components/ModernChip`.
- Produces: `BankPickerDialog` uses Modern* primitives. No MUI icon imports.

- [ ] **Step 1: Replace footer buttons (around line 121–126)**

```tsx
      footer={
        <>
          <ModernButton buttonVariant="ghost" onClick={onClose}>{t("common.cancel")}</ModernButton>
          <ModernButton buttonVariant="primary" onClick={confirm} disabled={count === 0}>
            {t("teach.quiz.fromBank.add", { count })}
          </ModernButton>
        </>
      }
```

- [ ] **Step 2: Replace type chip (around line 195–200)**

Replace `<Chip size="small" variant="outlined" label={...}>` with:
```tsx
                    <ModernChip tone="neutral" label={t(`teach.quiz.types.${row.type}`)} sx={{ height: 20 }} />
```

- [ ] **Step 3: Replace tag chips (around line 201–203)**

Replace `<Chip>` with:
```tsx
                    <ModernChip key={tag} tone="neutral" label={tag} sx={{ height: 20 }} />
```

- [ ] **Step 4: Clean up imports**

Remove `Chip` from `@mui/material` imports (keep `Checkbox`, `CircularProgress`, `MenuItem`, `Pagination`, `Stack`, `Typography`, `Box`). Remove the separate `import { Button } from "@mui/material"` line. Add:
```tsx
import ModernButton from "@/components/ModernButton";
import ModernChip from "@/components/ModernChip";
```

- [ ] **Step 5: Run typecheck + lint**

Run: `npx tsc --noEmit`
Run: `npm run lint`
Expected: both PASS

- [ ] **Step 6: Commit**

```bash
git add src/app/teach/components/BankPickerDialog.tsx
git commit -m "feat(bank-picker): Button→ModernButton, Chip→ModernChip (D-165 Batch C)"
```

---

### Task 6: Verify MUI-icon purge + full suite + Decision Log

**Files:**
- Modify: `docs/learning-platform-redesign.md` (append D-165 entry to Decision Log)

- [ ] **Step 1: Verify no `@mui/icons-material` in the three files**

Run:
```powershell
Select-String -Pattern "@mui/icons-material" src/app/teach/components/GradebookView.tsx, src/app/teach/components/BankManager.tsx, src/app/teach/components/BankPickerDialog.tsx
```
Expected: no matches

- [ ] **Step 2: Run full test suite**

Run: `npx vitest run --reporter=verbose` (in background, do NOT pipe through `| tail`)
Expected: all tests PASS, count ≥ 1183

- [ ] **Step 3: Run typecheck + lint**

Run: `npx tsc --noEmit`
Run: `npm run lint`
Expected: both PASS

- [ ] **Step 4: Append D-165 to Decision Log**

Read `docs/learning-platform-redesign.md` — find the last `D-164` row in the Decision Log table. Append a new row:

```
| D-165 | 2026-07-09 | **Teacher-studio rollout, surface 3 — bank + gradebook (D-162 rollout, ✅ SHIPPED).** Third per-surface application of the Playful-Editorial language to `/teach`, on branch `feat/playful-editorial-teacher-3` (off master, after D-164 merged). Owner picks: surface = **question bank + gradebook** (bundled, last teacher-studio surfaces); scope = **core** (swap MUI icon→custom, Button→ModernButton, Chip→ModernChip; restyle chrome; both surfaces MUI-icon-free; QuestionDialog deep form layout recompose is a deferred TODO); degree = **bank = recompose** (masthead + editorial card list with `QuestionTypeIcon` tiles replacing `ModernTable`, hover-reveal actions), **gradebook = in-place** (keep `ModernTable` matrix, swap export button/status chips only). **Batch A** added **1 new icon** (BATCH_G: `DownloadIcon`, count→50) and restyled `GradebookView` (export→`ModernButton secondary`+`DownloadIcon`/`LockIcon`, status→`ModernChip tone="warning"`, header eyebrow). **Batch B** recomposed `BankManager` masthead (eyebrow + `ModernChip` usage + `ModernButton` primary/secondary) and replaced the `ModernTable` list with editorial `Paper` question cards (`QuestionTypeIcon` tile, prompt clamp 120, type+points, tag chips, hover-reveal edit/delete). **Batch C** swept `QuestionDialog` footer→`ModernButton` (ghost/primary), option adds→`PlusIcon`, deletes→`TrashIcon`, tag chips→`ModernChip`, CHART lock→`LockIcon`; delete-confirm kept MUI `Button color="error"` (destructive precedent); `BankPickerDialog` buttons→`ModernButton`, chips→`ModernChip`. Destructive delete controls kept MUI `color="error"` (D-163/D-164 precedent). Pagination kept as MUI `<Pagination>` (client-side component, not `@mui/icons-material`). All three files MUI-icon-free. Full suite green, tsc/lint green. Spec: `docs/superpowers/specs/2026-07-08-playful-editorial-bank-gradebook-design.md`; plan: `docs/superpowers/plans/2026-07-09-playful-editorial-bank-gradebook.md`. **No remaining major teacher-studio surfaces.** Deferred TODO: full-scope recompose of deep per-type editor layouts (FillBlank/Matching/Chart) inside the quiz builder. | Owner (2026-07-08/09): picked **bank + gradebook** as teacher-studio surface 3; scope = **core**; degree = **bank recompose + gradebook in-place**; eyeballed each batch A→C. |
```

- [ ] **Step 5: Commit**

```bash
git add docs/learning-platform-redesign.md
git commit -m "docs: Decision Log D-165 — bank + gradebook SHIPPED"
```

**► OWNER CHECKPOINT — Batch C complete. All 3 files MUI-icon-free, full suite green, D-165 logged. Ready for `finishing-a-development-branch`.**

---

## Self-Review

**1. Spec coverage:**
- §3 BATCH_G (DownloadIcon) → Task 1 ✓
- §5.1 GradebookView in-place → Task 2 ✓
- §5.2 BankManager masthead → Task 3 ✓
- §5.3 BankManager card list → Task 3 ✓
- §5.4 BankManager dialogs → Task 4 ✓
- §5.5 BankPickerDialog → Task 5 ✓
- §4 i18n eyebrow keys → Task 1 ✓
- §9 Decision Log D-165 → Task 6 ✓
- MUI-icon-free verification → Task 6 ✓

**2. Placeholder scan:** No TBD/TODO/placeholders found. All code blocks are complete.

**3. Type consistency:** `DownloadIcon` name used consistently across Tasks 1 and 2. `ModernButton` variant names match the component API (`primary`/`secondary`/`ghost`). `ModernChip` tone names match the component API (`warning`/`neutral`). i18n keys match between spec and implementation.
