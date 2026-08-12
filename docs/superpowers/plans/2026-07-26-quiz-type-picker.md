# Quiz Type Picker (Approach A) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the flat 9-item “Thể loại” `Select` in `QuizEditor` with a behavior-grouped popover picker (bottom sheet on mobile), without changing question enums, grading, or entitlements.

**Architecture:** Extract taxonomy into `questionTypeGroups.ts` next to `QUESTION_TYPE_META`. Build a controlled `QuestionTypePicker` (trigger + Popover on `sm+`, bottom `Drawer` on `xs`) that filters groups by `allowedTypes` and reports picks via `onChange` / locked via `onLocked`. Wire it in both top-level question and GROUP-child editors; keep all TRUE_FALSE / GROUP patch logic in the parent.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9 (`Popover`, `Drawer`, `useMediaQuery`), TypeScript, existing `QuestionTypeIcon` + `@/components/icons`, i18n via `useTranslation`.

**Design doc:** `docs/superpowers/specs/2026-07-26-quiz-type-picker-design.md` (owner approved Approach A, 2026-07-26).

## Global Constraints

- **Testing is PAUSED** by owner directive (CLAUDE.md, 2026-07-25). Do **not** write new
  test files and do **not** run `npm run test`, `npm run test:coverage`, or `npx vitest`.
  Quality gate for **every** task: `npm run lint` **and** `npm run build`, both green.
- `npm run typecheck` (`tsc --noEmit`) is **unreliable** — trust `npm run build` only (D-200).
- **Never run `npm run format`** (whole-repo CRLF noise). Format only files you touch if needed.
- **i18n hard rule:** every user-facing string in **both** `vi.ts` and `en.ts`.
- **Never hardcode colors/sizes** — `theme.palette.*` / `theme.typography.*` / `radius` from
  `brand.config`. No dark-mode selectors (D-157).
- **Reuse shared components** — do **not** extend `ModernFormDrawer` without asking the owner;
  compose MUI `Drawer` locally inside `QuestionTypePicker` for the bottom sheet.
- **Do not commit** unless the owner explicitly asks in this session (user rule overrides the
  default “commit each task” habit). Leave working tree ready to commit.
- **No schema / API / grading changes.** Entitlement handlers stay in `QuizEditor` parents.
- After all tasks: append Decision Log `D-###`, update spec status to implemented, run
  `graphify update .`.

---

## File Structure

**Created**

| File                                         | Responsibility                                |
| -------------------------------------------- | --------------------------------------------- |
| `src/components/quiz/questionTypeGroups.ts`  | Behavior taxonomy + `groupsForTypes(allowed)` |
| `src/components/quiz/QuestionTypePicker.tsx` | Trigger + popover / bottom drawer UI          |

**Modified**

| File                                                           | Change                                                |
| -------------------------------------------------------------- | ----------------------------------------------------- |
| `src/i18n/messages/vi.ts`                                      | `teach.quiz.typeGroups.*` labels + hints              |
| `src/i18n/messages/en.ts`                                      | Same keys in English                                  |
| `src/app/teach/components/QuizEditor.tsx`                      | Replace both type `Select`s with `QuestionTypePicker` |
| `docs/superpowers/specs/2026-07-26-quiz-type-picker-design.md` | Status → implemented                                  |
| `docs/changelogs.html`                                         | New `D-###` decision entry                            |

**Unchanged (do not touch)**

- `src/lib/validation.ts` `QUESTION_TYPES`, `src/lib/group-question.ts` `GROUP_CHILD_TYPES`
- Grading, serve/strip routes, bank picker filters, `questionTypeMeta.tsx` palette map (icons stay)

---

### Task 1: Taxonomy helper + i18n

**Files:**

- Create: `src/components/quiz/questionTypeGroups.ts`
- Modify: `src/i18n/messages/vi.ts` (inside `teach.quiz`, after `types`)
- Modify: `src/i18n/messages/en.ts` (same location)

**Interfaces:**

- Consumes: nothing from later tasks.
- Produces:
  - `QUESTION_TYPE_GROUP_DEFS` — ordered list of `{ id, typeKeys }`
  - `groupsForTypes(allowed: readonly string[]): { id: string; typeKeys: string[] }[]`
    (drops types not in `allowed`, omits empty groups)

- [ ] **Step 1: Add group copy (vi + en)**

In both message files, immediately after the `types: { … }` block under `teach.quiz`, add:

```ts
typeGroups: {
  choose: { label: "…", hint: "…" },
  type: { label: "…", hint: "…" },
  pair: { label: "…", hint: "…" },
  drag: { label: "…", hint: "…" },
  visual: { label: "…", hint: "…" },
  structure: { label: "…", hint: "…" },
},
```

**Vietnamese (exact):**

| id        | label          | hint                                     |
| --------- | -------------- | ---------------------------------------- |
| choose    | Chọn đáp án    | Học sinh chọn / đánh dấu trong danh sách |
| type      | Gõ chữ         | Học sinh nhập văn bản / công thức        |
| pair      | Ghép nối       | Nối cặp trái ↔ phải                      |
| drag      | Kéo-thả        | Di chuyển thẻ vào chỗ đúng               |
| visual    | Tương tác hình | Chỉnh giá trị / nhãn trên biểu đồ        |
| structure | Cấu trúc đề    | Chứa nhiều câu con                       |

**English (exact):**

| id        | label              | hint                                |
| --------- | ------------------ | ----------------------------------- |
| choose    | Choose an answer   | Learner picks / marks from a list   |
| type      | Type an answer     | Learner types text / formulas       |
| pair      | Match pairs        | Connect left ↔ right                |
| drag      | Drag and drop      | Move cards into place               |
| visual    | Interactive visual | Set values / labels on a chart      |
| structure | Question structure | Container for several sub-questions |

- [ ] **Step 2: Create `questionTypeGroups.ts`**

```ts
/** Behavior-grouped quiz question types (Approach A — D-TBD). */

export type QuestionTypeGroupId = "choose" | "type" | "pair" | "drag" | "visual" | "structure";

export type QuestionTypeGroupDef = {
  id: QuestionTypeGroupId;
  typeKeys: readonly string[];
};

/** Canonical order — do not reorder without updating the design spec. */
export const QUESTION_TYPE_GROUP_DEFS: readonly QuestionTypeGroupDef[] = [
  {
    id: "choose",
    typeKeys: ["SINGLE_CHOICE", "MULTIPLE_CHOICE", "TRUE_FALSE"],
  },
  { id: "type", typeKeys: ["FILL_BLANK"] },
  { id: "pair", typeKeys: ["MATCHING"] },
  { id: "drag", typeKeys: ["CLASSIFICATION", "ORDERING"] },
  { id: "visual", typeKeys: ["CHART"] },
  { id: "structure", typeKeys: ["GROUP"] },
];

export type QuestionTypeGroupView = {
  id: QuestionTypeGroupId;
  typeKeys: string[];
};

/** Keep group order; keep only types in `allowed`; drop empty groups. */
export function groupsForTypes(allowed: readonly string[]): QuestionTypeGroupView[] {
  const allow = new Set(allowed);
  return QUESTION_TYPE_GROUP_DEFS.map((g) => ({
    id: g.id,
    typeKeys: g.typeKeys.filter((k) => allow.has(k)),
  })).filter((g) => g.typeKeys.length > 0);
}
```

- [ ] **Step 3: Sanity-check in Node (optional, no Vitest)**

From repo root:

```bash
npx tsx -e "import { groupsForTypes } from './src/components/quiz/questionTypeGroups.ts'; console.log(JSON.stringify(groupsForTypes(['SINGLE_CHOICE','FILL_BLANK','GROUP']),null,2))"
```

Expected: three groups `choose` (1 type), `type` (1), `structure` (1).

- [ ] **Step 4: Quality gate**

Run: `npm run lint` then `npm run build`  
Expected: both green (i18n keys unused yet is fine).

---

### Task 2: `QuestionTypePicker` component

**Files:**

- Create: `src/components/quiz/QuestionTypePicker.tsx`

**Interfaces:**

- Consumes: `groupsForTypes`, `QuestionTypeIcon`, `LockIcon`, `ChevronIcon`, `useTranslation`, MUI `Popover` / `Drawer` / `useMediaQuery`
- Produces: default export

```ts
export type QuestionTypePickerProps = {
  value: string;
  allowedTypes: readonly string[];
  onChange: (type: string) => void;
  /** Fired when the teacher picks a locked type — parent opens upsell; do not call onChange. */
  onLocked?: (type: string) => void;
  isLocked?: (type: string) => boolean;
  label?: string;
  disabled?: boolean;
  size?: "small" | "medium";
};
```

- [ ] **Step 1: Implement the component**

Full implementation outline (engineer should produce a complete file matching this behavior):

```tsx
"use client";

import { useId, useRef, useState } from "react";
import { Box, Drawer, Popover, Stack, Typography, useMediaQuery, type Theme } from "@mui/material";
import { ChevronIcon, LockIcon } from "@/components/icons";
import { QuestionTypeIcon } from "@/components/quiz/questionTypeMeta";
import { groupsForTypes } from "@/components/quiz/questionTypeGroups";
import { useTranslation } from "@/contexts/LocaleContext";
import { radius } from "@/styles/brand.config";

export type QuestionTypePickerProps = {
  value: string;
  allowedTypes: readonly string[];
  onChange: (type: string) => void;
  onLocked?: (type: string) => void;
  isLocked?: (type: string) => boolean;
  label?: string;
  disabled?: boolean;
  size?: "small" | "medium";
};

export default function QuestionTypePicker({
  value,
  allowedTypes,
  onChange,
  onLocked,
  isLocked,
  label,
  disabled = false,
  size = "medium",
}: QuestionTypePickerProps) {
  const { t } = useTranslation();
  const fieldLabel = label ?? t("teach.quiz.questionType");
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement | null>(null);
  const titleId = useId();
  const isMobile = useMediaQuery((theme: Theme) => theme.breakpoints.down("sm"));
  const groups = groupsForTypes(allowedTypes);

  const close = () => setOpen(false);

  const pick = (type: string) => {
    if (isLocked?.(type)) {
      onLocked?.(type);
      return;
    }
    onChange(type);
    close();
  };

  const panel = (
    <Box
      role="listbox"
      aria-labelledby={titleId}
      sx={{ p: 1.5, maxHeight: { xs: "70vh", sm: 420 }, overflowY: "auto", width: { sm: 500 } }}
    >
      <Typography id={titleId} variant="caption1" sx={{ display: "block", mb: 1.5, px: 0.5 }}>
        {fieldLabel}
      </Typography>
      <Stack spacing={2}>
        {groups.map((g) => (
          <Box key={g.id}>
            <Stack spacing={0.25} sx={{ px: 0.5, mb: 0.75 }}>
              <Typography variant="caption1" color="text.secondary">
                {t(`teach.quiz.typeGroups.${g.id}.label`)}
              </Typography>
              <Typography variant="caption" color="text.disabled">
                {t(`teach.quiz.typeGroups.${g.id}.hint`)}
              </Typography>
            </Stack>
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: {
                  xs: "1fr",
                  sm: `repeat(${Math.min(g.typeKeys.length, 3)}, minmax(0, 1fr))`,
                },
                gap: 1,
              }}
            >
              {g.typeKeys.map((type) => {
                const locked = Boolean(isLocked?.(type));
                const selected = type === value;
                return (
                  <Box
                    key={type}
                    component="button"
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => pick(type)}
                    sx={(theme) => ({
                      textAlign: "left",
                      cursor: "pointer",
                      borderRadius: `${radius.sm}px`,
                      border: 1,
                      borderColor: selected ? "primary.main" : "divider",
                      bgcolor: selected
                        ? `rgba(${(theme.vars || theme).palette.primary.mainChannel} / 0.08)`
                        : "background.paper",
                      p: 1,
                      display: "flex",
                      alignItems: "center",
                      gap: 1,
                      opacity: locked ? 0.75 : 1,
                      "&:hover": { borderColor: "primary.main" },
                    })}
                  >
                    <QuestionTypeIcon type={type} size={size === "small" ? 28 : 34} />
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography variant="body2" fontWeight={600} noWrap>
                        {t(`teach.quiz.types.${type}`)}
                      </Typography>
                    </Box>
                    {locked ? (
                      <LockIcon size={15} sx={{ color: "warning.main", flexShrink: 0 }} />
                    ) : null}
                  </Box>
                );
              })}
            </Box>
          </Box>
        ))}
      </Stack>
    </Box>
  );

  return (
    <>
      <Box sx={{ minWidth: { sm: 220 }, flex: { sm: "1 1 220px" } }}>
        <Typography
          component="label"
          variant="caption"
          color="text.secondary"
          sx={{ display: "block", mb: 0.5, ml: 0.5 }}
        >
          {fieldLabel}
        </Typography>
        <Box
          ref={anchorRef}
          component="button"
          type="button"
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => setOpen(true)}
          sx={(theme) => ({
            width: "100%",
            display: "flex",
            alignItems: "center",
            gap: 1,
            px: 1.25,
            py: size === "small" ? 0.75 : 1,
            borderRadius: `${radius.sm}px`,
            border: 1,
            borderColor: open ? "primary.main" : "divider",
            bgcolor: "background.paper",
            cursor: disabled ? "not-allowed" : "pointer",
            textAlign: "left",
            "&:hover": disabled ? undefined : { borderColor: "primary.main" },
            ...theme.typography.body2,
          })}
        >
          <QuestionTypeIcon type={value} size={size === "small" ? 26 : 30} />
          <Typography variant="body2" fontWeight={600} noWrap sx={{ flex: 1 }}>
            {t(`teach.quiz.types.${value}`)}
          </Typography>
          <ChevronIcon
            size={16}
            sx={{
              color: "text.secondary",
              transform: open ? "rotate(180deg)" : "none",
              transition: "transform 0.15s ease",
            }}
          />
        </Box>
      </Box>

      {isMobile ? (
        <Drawer
          anchor="bottom"
          open={open}
          onClose={close}
          slotProps={{
            paper: {
              sx: {
                borderTopLeftRadius: `${radius.lg}px`,
                borderTopRightRadius: `${radius.lg}px`,
                maxHeight: "85vh",
              },
            },
          }}
        >
          {panel}
        </Drawer>
      ) : (
        <Popover
          open={open}
          anchorEl={anchorRef.current}
          onClose={close}
          anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
          transformOrigin={{ vertical: "top", horizontal: "left" }}
          slotProps={{
            paper: {
              sx: {
                mt: 1,
                borderRadius: `${radius.md}px`,
                border: 1,
                borderColor: "divider",
                overflow: "hidden",
                backgroundImage: "none",
              },
            },
          }}
        >
          {panel}
        </Popover>
      )}
    </>
  );
}
```

Notes for the implementer:

- Match Studio field density; tweak spacing if the trigger looks taller than sibling `ModernTextField` for points — prefer aligning heights visually.
- `ChevronIcon` path may draw downward already; rotate when open as above.
- Do **not** import `ModernFormDrawer`.

- [ ] **Step 2: Quality gate**

Run: `npm run lint` then `npm run build`  
Expected: both green. Fix any unused-import / `sx` typing issues.

---

### Task 3: Wire top-level question editor

**Files:**

- Modify: `src/app/teach/components/QuizEditor.tsx` (the `ModernTextField select` for `q.type` near the settings row — currently ~lines 841–904)

**Interfaces:**

- Consumes: `QuestionTypePicker`, `QUESTION_TYPES` (already imported)
- Produces: same type-change behavior as today (locks + TRUE_FALSE / GROUP patches)

- [ ] **Step 1: Import picker**

Add:

```ts
import QuestionTypePicker from "@/components/quiz/QuestionTypePicker";
```

Keep `QUESTION_TYPES` import. You may remove `MenuItem` from this block’s usage later if no longer needed elsewhere in the file (check before deleting the import).

- [ ] **Step 2: Replace the select**

Delete the `ModernTextField` with `select` + `QUESTION_TYPES.map(MenuItem)`. Put this in the same `Stack` next to points / atSeconds:

```tsx
<QuestionTypePicker
  value={q.type}
  allowedTypes={QUESTION_TYPES}
  size="small"
  isLocked={(type) =>
    (type === "CHART" && !canChart) ||
    (type === "CLASSIFICATION" && !canClassify) ||
    (type === "ORDERING" && !canClassify) ||
    (type === "GROUP" && !canGroup)
  }
  onLocked={(type) => {
    if (type === "CHART") onLockedChart();
    else if (type === "CLASSIFICATION" || type === "ORDERING") onLockedClassify();
    else if (type === "GROUP") onLockedGroup();
  }}
  onChange={(newType) => {
    const patch: Partial<Question> = { type: newType };
    if (newType === "TRUE_FALSE") {
      patch.options = [
        { text: "", isCorrect: true, media: null },
        { text: "", isCorrect: false, media: null },
      ];
    } else if (q.type === "TRUE_FALSE") {
      patch.options = [
        { text: "", isCorrect: true, media: null },
        { text: "", isCorrect: false, media: null },
      ];
    }
    if (newType === "GROUP" && q.group.children.length === 0) patch.group = emptyGroup();
    updateQuestion(qi, patch);
  }}
/>
```

Preserve comments about ORDERING sharing classification entitlement (D-254) above `isLocked` / `onLocked` if useful.

- [ ] **Step 3: Manual smoke (dev server)**

Run: `npm run dev` → open a QUIZ lesson in `/teach` → expand a question → open Thể loại.

Checklist:

- [ ] Popover shows 6 groups; CHART/CLASSIFICATION/ORDERING/GROUP show lock when on free owner tier
- [ ] Click locked → upgrade modal, type unchanged
- [ ] Click FILL_BLANK → editor swaps; popover closes
- [ ] Resize to narrow / phone → bottom drawer instead of popover

- [ ] **Step 4: Quality gate**

Run: `npm run lint` then `npm run build`

---

### Task 4: Wire GROUP child type picker

**Files:**

- Modify: `src/app/teach/components/QuizEditor.tsx` (child type `ModernTextField select` ~lines 2732–2760)

**Interfaces:**

- Consumes: `QuestionTypePicker`, `GROUP_CHILD_TYPES` (already imported)
- Produces: child type changes with CLASSIFICATION/ORDERING lock only (same as today — no CHART/GROUP in list)

- [ ] **Step 1: Replace child select**

```tsx
<QuestionTypePicker
  value={child.type}
  allowedTypes={GROUP_CHILD_TYPES}
  size="small"
  isLocked={(type) => (type === "CLASSIFICATION" || type === "ORDERING") && !canClassify}
  onLocked={() => onLockedClassify()}
  onChange={(newType) => {
    updateChild(ci, { type: newType });
  }}
/>
```

Confirm after render: groups visible are only choose (without TRUE_FALSE), type, pair, drag — **no** visual / structure.

- [ ] **Step 2: Manual smoke**

- [ ] Add/edit a GROUP question → open a child’s Thể loại
- [ ] No CHART / GROUP / TRUE_FALSE tiles
- [ ] Locked classification still upsells

- [ ] **Step 3: Quality gate**

Run: `npm run lint` then `npm run build`

---

### Task 5: Decision Log + spec close-out

**Files:**

- Modify: `docs/changelogs.html` — append one object before the closing `];` of `DECISIONS[]` (do **not** read the whole file; grep the highest `D-###` first)
- Modify: `docs/superpowers/specs/2026-07-26-quiz-type-picker-design.md` — set Status to implemented + cite the new D-id

- [ ] **Step 1: Find next decision id**

```bash
rg -o "D-[0-9]+" docs/changelogs.html | Sort-Object { [int]($_ -replace '\D','') } | Select-Object -Last 5
```

(or equivalent) → next id = max + 1.

- [ ] **Step 2: Append Decision Log entry**

Edit only the tail `];`. One-line object style matching neighbours:

```js
{ "id":"D-NNN", "date":"2026-07-26", "decision":"**Quiz type picker: behavior-grouped popover (Approach A).** Replaced the flat 9-item `Select` for question type in `QuizEditor` with `QuestionTypePicker` — taxonomy in `questionTypeGroups.ts` (choose / type / pair / drag / visual / structure), desktop `Popover` + mobile bottom `Drawer`, tiles reuse `QuestionTypeIcon` + existing Premium locks/upsells. Same control for GROUP children filtered to `GROUP_CHILD_TYPES`. No enum/grading/API change.", "notes":"Owner approved design artifact Approach A; spec `docs/superpowers/specs/2026-07-26-quiz-type-picker-design.md`.", "tags":["Quiz","Teach","UX"] },
```

- [ ] **Step 3: Update spec status header** to `implemented 2026-07-26 (D-NNN)`.

- [ ] **Step 4: Refresh graph**

```bash
graphify update .
```

- [ ] **Step 5: Final quality gate**

Run: `npm run lint` then `npm run build`  
Expected: both green.

---

## Spec coverage (self-review)

| Spec requirement                | Task                    |
| ------------------------------- | ----------------------- |
| Behavior taxonomy 6 groups      | Task 1                  |
| i18n vi+en group labels/hints   | Task 1                  |
| Popover desktop                 | Task 2                  |
| Bottom sheet mobile             | Task 2                  |
| Tiles + QuestionTypeIcon + lock | Task 2                  |
| Locked → upsell, no type change | Tasks 2–3               |
| Top-level QUESTION_TYPES        | Task 3                  |
| GROUP child filter              | Task 4                  |
| No schema/grading change        | Global + File Structure |
| Decision Log + graphify         | Task 5                  |
| Tests paused / lint+build gate  | Global Constraints      |

## Placeholder scan

No TBD steps. Commit steps intentionally omitted (owner must request commits).

---

## Execution handoff

Plan complete and saved to `docs/superpowers/plans/2026-07-26-quiz-type-picker.md`.

**Two execution options:**

1. **Subagent-Driven (recommended)** — fresh subagent per task, review between tasks
2. **Inline Execution** — implement in this session with executing-plans checkpoints

Which approach?
