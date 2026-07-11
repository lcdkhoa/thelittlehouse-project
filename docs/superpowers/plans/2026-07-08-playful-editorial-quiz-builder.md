# Playful-Editorial Quiz Builder Recompose — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Apply the Playful-Editorial language to the quiz builder (`QuizEditor.tsx` + shared `questionTypeMeta.tsx`) — recompose the shell + question-card chrome, sweep the deep per-type editors to MUI-icon-free — while preserving all quiz logic, gating, and i18n.

**Architecture:** Teacher-studio rollout surface 2 (D-164). Four batches A→D, each ending at an owner eyeball checkpoint. Batch A (icons + shared primitive) is detailed fully below; B/C/D are outlined and **expanded in this doc after each checkpoint** (epic precedent — see the D-163 plan). Reuse the shipped `@/components/icons` set + `ModernButton`/`ModernChip`/`ModernDialog` primitives; no forks.

**Tech Stack:** Next.js 16 / React 19 / MUI 9 + Emotion / TypeScript / Vitest + RTL. Custom line-icons on `IconBase` (`src/components/icons/`). Tokens from `src/styles/brand.config.ts`.

## Global Constraints

- **Palette unchanged** — Nhà Nhỏ. Pull from `theme.palette.*` + brand tokens; **never hardcode hex**.
- **Tokens** — radii from `src/styles/brand.config.ts` (`radius.xs 8 / sm 12 / md 18 / lg 24 / xl 34 / pill`); display face for headings/numbers, body face for text, **eyebrow = body face uppercase + letter-spacing**.
- **Coexistence rule** — MUI icon → `@/components/icons`; MUI `Button` → `ModernButton`; MUI `Chip` → `ModernChip`. Target: `QuizEditor.tsx` ends **MUI-icon-free**.
- **Destructive convention** — delete/destructive controls keep MUI `color="error"`; only the icon inside swaps to `TrashIcon` (D-163 precedent).
- **Motion** — hover lift / arrow-slide / icon-tilt gated by `prefers-reduced-motion` (`useReducedMotion` / `@media (prefers-reduced-motion: reduce)`).
- **i18n** — every user-facing string via a key in **both** `src/i18n/messages/vi.ts` (canonical) + `en.ts` (mirror); no hardcoded literals. Data values not translated.
- **Preserve unchanged** — save/validation/autosave/Ctrl+S, docx-import + `BankPickerDialog`, feature gates (`quiz_import_docx`/`quiz_random_pool`/`quiz_media`/`interactive_chart`), KaTeX/`MathInputDialog`, `ImagePickerDialog`/`VideoEmbed`, the Foundation-C-Batch-2 option cards (`SINGLE`/`MULTIPLE`/`TRUE_FALSE`) — **don't redo**.
- **Verification** — `npx tsc --noEmit` + `npm run lint` + `npm test` green per commit. **Do NOT run `npm run build`** while the owner's dev server runs (clobbers `.next`). When running Vitest, capture the real exit code to a file (don't pipe through `| tail`, which masks it).
- **Test gotchas** — `QuizEditor` pulls `pdfjs-dist` + `EntitlementContext` + `useRouter` from `nextjs-toploader/app` + `useSnackbar`: `vi.mock` all four and wrap in `SnackbarProvider` (mirror `LessonEditor.test.tsx`).

---

## File Structure

| File                                                                                             | Responsibility                                                                     | Batch |
| ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- | ----- |
| `src/components/icons/{RadioDot,CheckSquare,TrueFalse,Blank,Match,Pie,Calculator,Video}Icon.tsx` | 8 new line-icon components (Create)                                                | A     |
| `src/components/icons/index.ts`                                                                  | Barrel — add 8 exports (Modify)                                                    | A     |
| `src/components/icons/icons.test.tsx`                                                            | Add BATCH_F block + total count → 49 (Modify)                                      | A     |
| `src/components/quiz/questionTypeMeta.tsx`                                                       | Restyle to custom icons + hover-tilt; keep API/palette (Modify)                    | A     |
| `src/components/quiz/questionTypeMeta.test.tsx`                                                  | New: `QuestionTypeIcon` renders right custom icon per type (Create)                | A     |
| `src/app/teach/components/QuizEditor.tsx`                                                        | Import toolbar, exam-settings card, question-card chrome, footer, dialogs (Modify) | B/C/D |
| `src/app/teach/components/QuizEditor.test.tsx`                                                   | New/extended chrome tests (Create/Modify)                                          | B/C/D |
| `src/app/teach/components/ChartQuestionFields.tsx`                                               | Deep-editor icon/button sweep (Modify)                                             | D     |

---

## Batch A — New icons + shared `QuestionTypeIcon` primitive

Two tasks. Lowest risk; unblocks the question-card header. Owner checkpoint at the end.

### Task A1: 8 new custom icons (BATCH_F)

**Files:**

- Create: `src/components/icons/RadioDotIcon.tsx`, `CheckSquareIcon.tsx`, `TrueFalseIcon.tsx`, `BlankIcon.tsx`, `MatchIcon.tsx`, `PieIcon.tsx`, `CalculatorIcon.tsx`, `VideoIcon.tsx`
- Modify: `src/components/icons/index.ts`
- Test: `src/components/icons/icons.test.tsx`

**Interfaces:**

- Consumes: `IconBase` (default export, `src/components/icons/IconBase.tsx`), `IconProps` (`src/components/icons/types.ts`).
- Produces: 8 default-exported components `(props: IconProps) => JSX.Element`, re-exported from the barrel. Consumed by Task A2 (`questionTypeMeta`) and Batches C/D.

- [ ] **Step 1: Write the failing test** — append a BATCH_F block to `icons.test.tsx` (after the BATCH_E block), and add the 8 imports at the top alongside the existing icon imports:

```tsx
// add near the other icon imports (top of file)
import RadioDotIcon from "./RadioDotIcon";
import CheckSquareIcon from "./CheckSquareIcon";
import TrueFalseIcon from "./TrueFalseIcon";
import BlankIcon from "./BlankIcon";
import MatchIcon from "./MatchIcon";
import PieIcon from "./PieIcon";
import CalculatorIcon from "./CalculatorIcon";
import VideoIcon from "./VideoIcon";
```

```tsx
// append after the BATCH_E describe block
const BATCH_F: Array<[string, IconComp, string]> = [
  ["radio-dot", RadioDotIcon, 'cx="12" cy="12" r="8.5"'],
  ["check-square", CheckSquareIcon, "m8 12 2.5 2.5 4.5-5"],
  ["true-false", TrueFalseIcon, 'x="3" y="8" width="18" height="8"'],
  ["blank", BlankIcon, "M3 16h4M10 16h4M17 16h3"],
  ["match", MatchIcon, "M6 9h11l-3-3"],
  ["pie", PieIcon, "M12 12V3.5M12 12l7.5 4"],
  ["calculator", CalculatorIcon, 'x="5" y="3" width="14" height="18"'],
  ["video", VideoIcon, "m15 10 6-3v10l-6-3"],
];

describe("icon batch F (quiz builder)", () => {
  it.each(BATCH_F)("%s renders an svg with its distinctive markup", (_name, Comp, fragment) => {
    const { container } = renderWithProviders(<Comp />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.innerHTML).toContain(fragment);
  });

  it("brings the icon set to 49 across six batches", () => {
    expect(
      BATCH_A.length +
        BATCH_B.length +
        BATCH_C.length +
        BATCH_D.length +
        BATCH_E.length +
        BATCH_F.length,
    ).toBe(49);
  });

  it("CheckSquareIcon and PieIcon mark a [data-draw] stroke for self-draw", () => {
    expect(
      renderWithProviders(<CheckSquareIcon />).container.querySelector("[data-draw]"),
    ).not.toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/icons/icons.test.tsx` (capture exit code: append `; echo $? > /tmp/exit`)
Expected: FAIL — cannot resolve `./RadioDotIcon` etc. (modules not created).

- [ ] **Step 3: Create the 8 icon components** — each mirrors the `ClipboardCheckIcon` shape (default export, `IconBase` wrapper, exact markup below):

```tsx
// RadioDotIcon.tsx — SINGLE_CHOICE (radio, selected)
import IconBase from "./IconBase";
import type { IconProps } from "./types";
export default function RadioDotIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="3" fill="currentColor" stroke="none" />
    </IconBase>
  );
}
```

```tsx
// CheckSquareIcon.tsx — MULTIPLE_CHOICE (checkbox + check)
import IconBase from "./IconBase";
import type { IconProps } from "./types";
export default function CheckSquareIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
      <path data-draw d="m8 12 2.5 2.5 4.5-5" />
    </IconBase>
  );
}
```

```tsx
// TrueFalseIcon.tsx — TRUE_FALSE (toggle switch)
import IconBase from "./IconBase";
import type { IconProps } from "./types";
export default function TrueFalseIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="3" y="8" width="18" height="8" rx="4" />
      <circle cx="16" cy="12" r="2.5" fill="currentColor" stroke="none" />
    </IconBase>
  );
}
```

```tsx
// BlankIcon.tsx — FILL_BLANK (underscored blanks)
import IconBase from "./IconBase";
import type { IconProps } from "./types";
export default function BlankIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 8h16M4 12h10" />
      <path d="M3 16h4M10 16h4M17 16h3" />
    </IconBase>
  );
}
```

```tsx
// MatchIcon.tsx — MATCHING (compare arrows)
import IconBase from "./IconBase";
import type { IconProps } from "./types";
export default function MatchIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M6 9h11l-3-3" />
      <path d="M18 15H7l3 3" />
    </IconBase>
  );
}
```

```tsx
// PieIcon.tsx — CHART (pie with a slice)
import IconBase from "./IconBase";
import type { IconProps } from "./types";
export default function PieIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 12V3.5M12 12l7.5 4" />
    </IconBase>
  );
}
```

```tsx
// CalculatorIcon.tsx — insert formula
import IconBase from "./IconBase";
import type { IconProps } from "./types";
export default function CalculatorIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="5" y="3" width="14" height="18" rx="2" />
      <path d="M8 7h8" />
      <path d="M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01" />
    </IconBase>
  );
}
```

```tsx
// VideoIcon.tsx — video attach / media thumb
import IconBase from "./IconBase";
import type { IconProps } from "./types";
export default function VideoIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="3" y="6" width="12" height="12" rx="2" />
      <path d="m15 10 6-3v10l-6-3v-4Z" />
    </IconBase>
  );
}
```

- [ ] **Step 4: Add barrel exports** — append to `src/components/icons/index.ts` (after `ClipboardCheckIcon`):

```ts
export { default as RadioDotIcon } from "./RadioDotIcon";
export { default as CheckSquareIcon } from "./CheckSquareIcon";
export { default as TrueFalseIcon } from "./TrueFalseIcon";
export { default as BlankIcon } from "./BlankIcon";
export { default as MatchIcon } from "./MatchIcon";
export { default as PieIcon } from "./PieIcon";
export { default as CalculatorIcon } from "./CalculatorIcon";
export { default as VideoIcon } from "./VideoIcon";
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/components/icons/icons.test.tsx`
Expected: PASS (BATCH_F 8 cases + count === 49 + data-draw case).

- [ ] **Step 6: Typecheck + lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: no errors.

- [ ] **Step 7: Commit**

```bash
git add src/components/icons
git commit -m "feat(icons): quiz-builder line icons — radio/check-square/true-false/blank/match/pie/calculator/video (D-164 BATCH_F)"
```

### Task A2: Restyle `questionTypeMeta.tsx` to custom icons + hover-tilt

**Files:**

- Modify: `src/components/quiz/questionTypeMeta.tsx`
- Test: `src/components/quiz/questionTypeMeta.test.tsx` (Create)

**Interfaces:**

- Consumes: the 8 icons from Task A1 (`RadioDotIcon`, `CheckSquareIcon`, `TrueFalseIcon`, `BlankIcon`, `MatchIcon`, `PieIcon`), `radius` from `@/styles/brand.config`, `IconProps`.
- Produces: unchanged public surface — `QUESTION_TYPE_META: Record<string, { palette; Icon: ComponentType<IconProps> }>` (field renamed `icon`→`Icon`, now a component) and `QuestionTypeIcon({ type, size })`. `palette` values are **unchanged** (LessonEditor stats consume only `.palette`).

- [ ] **Step 1: Write the failing test** — `src/components/quiz/questionTypeMeta.test.tsx`:

```tsx
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "../../../test/render";
import { QuestionTypeIcon, QUESTION_TYPE_META } from "./questionTypeMeta";

describe("QuestionTypeIcon", () => {
  it("renders the radio-dot glyph for SINGLE_CHOICE", () => {
    const { container } = renderWithProviders(<QuestionTypeIcon type="SINGLE_CHOICE" />);
    expect(container.querySelector("svg")?.innerHTML).toContain('cx="12" cy="12" r="8.5"');
  });

  it("renders the pie glyph for CHART", () => {
    const { container } = renderWithProviders(<QuestionTypeIcon type="CHART" />);
    expect(container.querySelector("svg")?.innerHTML).toContain("M12 12V3.5M12 12l7.5 4");
  });

  it("falls back to SINGLE_CHOICE for an unknown type", () => {
    const { container } = renderWithProviders(<QuestionTypeIcon type="NOPE" />);
    expect(container.querySelector("svg")?.innerHTML).toContain('cx="12" cy="12" r="8.5"');
  });

  it("keeps the palette map stable (lesson-stats consumer relies on it)", () => {
    expect(QUESTION_TYPE_META.SINGLE_CHOICE.palette).toBe("primary");
    expect(QUESTION_TYPE_META.MULTIPLE_CHOICE.palette).toBe("info");
    expect(QUESTION_TYPE_META.TRUE_FALSE.palette).toBe("secondary");
    expect(QUESTION_TYPE_META.FILL_BLANK.palette).toBe("success");
    expect(QUESTION_TYPE_META.MATCHING.palette).toBe("error");
    expect(QUESTION_TYPE_META.CHART.palette).toBe("warning");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/components/quiz/questionTypeMeta.test.tsx`
Expected: FAIL — still renders MUI icons (no `cx="12" cy="12" r="8.5"` markup).

- [ ] **Step 3: Rewrite `questionTypeMeta.tsx`** — swap MUI icons for the custom set, rename `icon`→`Icon` (component), mirror the `LessonTypeIcon` tile + hover-tilt:

```tsx
"use client";

import { Box } from "@mui/material";
import type { ComponentType } from "react";
import { radius } from "@/styles/brand.config";
import {
  RadioDotIcon,
  CheckSquareIcon,
  TrueFalseIcon,
  BlankIcon,
  MatchIcon,
  PieIcon,
  type IconProps,
} from "@/components/icons";

type QPalette = "primary" | "info" | "secondary" | "success" | "error" | "warning";

/**
 * Shared visual identity for each question type — a fixed palette + custom
 * line-icon — so the quiz editor cards and the lesson stats breakdown stay
 * colour-consistent and instantly recognisable. Palette values are stable
 * (the lesson-stats bar chart reads `.palette`); only the icon changed (D-164).
 */
export const QUESTION_TYPE_META: Record<
  string,
  { palette: QPalette; Icon: ComponentType<IconProps> }
> = {
  SINGLE_CHOICE: { palette: "primary", Icon: RadioDotIcon },
  MULTIPLE_CHOICE: { palette: "info", Icon: CheckSquareIcon },
  TRUE_FALSE: { palette: "secondary", Icon: TrueFalseIcon },
  FILL_BLANK: { palette: "success", Icon: BlankIcon },
  MATCHING: { palette: "error", Icon: MatchIcon },
  CHART: { palette: "warning", Icon: PieIcon },
};

/** Soft-tinted square holding a question type's icon; tilts on hover (reduced-motion-gated). */
export function QuestionTypeIcon({ type, size = 34 }: { type: string; size?: number }) {
  const meta = QUESTION_TYPE_META[type] ?? QUESTION_TYPE_META.SINGLE_CHOICE;
  const Icon = meta.Icon;
  return (
    <Box
      sx={(theme) => ({
        width: size,
        height: size,
        borderRadius: `${radius.sm}px`,
        display: "grid",
        placeItems: "center",
        flexShrink: 0,
        bgcolor: `rgba(${(theme.vars || theme).palette[meta.palette].mainChannel} / 0.12)`,
        color: `${meta.palette}.main`,
        "& > svg": { transition: "transform 0.15s ease" },
        "@media (hover: hover)": {
          "&:hover > svg": { transform: "rotate(-4deg) scale(1.08)" },
        },
        "@media (prefers-reduced-motion: reduce)": {
          "& > svg": { transition: "none" },
          "&:hover > svg": { transform: "none" },
        },
      })}
    >
      <Icon size={Math.round(size * 0.55)} />
    </Box>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/components/quiz/questionTypeMeta.test.tsx`
Expected: PASS (4 cases).

- [ ] **Step 5: Regression — lesson-stats consumer + full suite**

Run: `npx vitest run src/app/teach/components/LessonEditor.test.tsx src/components/icons/icons.test.tsx && npx tsc --noEmit && npm run lint`
Expected: PASS + no type/lint errors. (`LessonEditor` reads only `.palette`, unchanged.)

- [ ] **Step 6: Commit**

```bash
git add src/components/quiz/questionTypeMeta.tsx src/components/quiz/questionTypeMeta.test.tsx
git commit -m "feat(quiz): questionTypeMeta → custom icons + hover-tilt tile (D-164 Batch A)"
```

**► OWNER CHECKPOINT — Batch A.** Show the restyled question-type icons in `/teach` (open a quiz lesson) + the lesson-stats breakdown. Confirm the 6 glyphs read clearly at 20px (esp. `BlankIcon` — fall back to `TextIcon` for `FILL_BLANK` if it reads poorly). Then expand Batch B below.

---

## Batch B — Shell recompose (OUTLINE — expand after Batch A checkpoint)

Target: `QuizEditor.tsx` container top (`:1654`–1848) + footer. Steps written TDD, commit per task.

- **B1 — Import toolbar** (`:1678`–1714): `Import docx` MUI `Button variant="outlined"` → `ModernButton buttonVariant="outline"` + `UploadIcon`/`LockIcon` (keep `openUpgrade(FEATURES.QUIZ_IMPORT_DOCX)` branch); `From bank` `Button variant="text"` → `ModernButton` ghost + `PlusIcon`. Keep hidden file input + `BankPickerDialog`. Test: import + from-bank buttons expose `data-variant`; lock branch when `!canImportDocx`.
- **B2 — Exam-settings card** (`:1735`–1818): `Paper borderRadius:3` → token `radius.md`; `subtitle2` title → eyebrow; keep time-limit/pool `ModernTextField` + shuffle `Switch`; locked-CTA `Button` → `ModernButton` ghost + `LockIcon` (keep `openUpgrade(FEATURES.QUIZ_RANDOM_POOL)`).
- **B3 — Footer save-bar** (`:1881`–1913): Save `Button variant="contained"` → `ModernButton` primary; keep `Tooltip`, disabled logic, `SaveStatus`/`fixBlanks`/`fixChart` states.

**► OWNER CHECKPOINT — Batch B.**

## Batch C — Question-card chrome (OUTLINE — expand after Batch B checkpoint)

Target: `QuestionEditorItem`/`QuestionCard` (`:340`–711), `InsertMenu` (`:164`), `MediaThumb` (`:228`), add-question (`:1871`).

- **C1 — Card frame + header**: hardcoded `borderRadius:"14px"` → `radius.md`; question-number caption → eyebrow; delete `IconButton color="error"` keeps colour, `DeleteOutlined` → `TrashIcon`.
- **C2 — `InsertMenu`**: `AddCircleOutlined` trigger → `PlusIcon`; `CalculateOutlined` → `CalculatorIcon`, `ImageOutlined` → `ImageIcon`, `VideocamOutlined` → `VideoIcon`, `LockOutlined` → `LockIcon`. Behaviour/gating unchanged.
- **C3 — `MediaThumb`**: `VideocamOutlined` → `VideoIcon`; `Close` → `XIcon`.
- **C4 — Type-selector + add-question**: CHART-locked `MenuItem` `LockOutlined` → `LockIcon`; add-question `Button` + `Add` → `ModernButton` ghost + `PlusIcon`.

**► OWNER CHECKPOINT — Batch C.**

## Batch D — Footer dialogs + deep-editor sweep (OUTLINE — expand after Batch C checkpoint)

Target: dialogs (`:1916`, `:1962`, `MathInputDialog`), `FillBlankFields`/`MatchingFields`, `ChartQuestionFields.tsx`.

- **D1 — Dialogs**: import-confirm/video/math footer `Button`s → `ModernButton` (confirm keeps colour — import-confirm `color="warning"` → `ModernButton` warning; cancel → ghost); video dialog `icon={<VideocamOutlined />}` → `VideoIcon`.
- **D2 — Deep-editor coexistence sweep (in-place, layout preserved)**: `ChartQuestionFields.tsx` `Add` → `PlusIcon`, `DeleteOutlined` → `TrashIcon`, `Button`s → `ModernButton`, `Chip` → `ModernChip`; sweep any stray MUI in `FillBlankFields`/`MatchingFields`. Verify `QuizEditor.tsx` has **zero** `@mui/icons-material` imports.
- **D3 — Final verify**: full suite green; `grep -c "@mui/icons-material" QuizEditor.tsx` → 0.

**► OWNER CHECKPOINT — Batch D. Surface complete → update D-164 in the Decision Log to SHIPPED + epic memory.**

---

## Self-Review

- **Spec coverage:** §4.0 icons → Task A1; §4.1 primitive → Task A2; §4.2 shell → Batch B; §4.3 question-card → Batch C; §4.4 dialogs + deep sweep → Batch D. All spec sections mapped.
- **Placeholder scan:** Batch A has full code + commands; B/C/D are intentionally outlined per the epic's checkpoint-expand practice (each expands to full TDD steps before execution, like the D-163 plan) — not placeholders in the executable batch.
- **Type consistency:** `QUESTION_TYPE_META[*].Icon` (component) is defined in A2 and consumed by `QuestionTypeIcon`; `palette` values kept verbatim from the current file; the 8 icon names match between A1 barrel, A2 imports, and the BATCH_F test.
- **Deferred:** full recompose of `FillBlank`/`Matching`/`Chart` layouts is out of scope (TODO in memory + Decision Log).
