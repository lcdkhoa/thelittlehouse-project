# Playful-Editorial Foundation C — Component Restyles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle the shared component vocabulary (spec §6) into the approved "Playful Editorial" language — starting with the action/nav primitives (buttons, chips, tabs) — reusing/extending existing `Modern*` primitives and the new `@/components/icons` set, with **no color-ramp changes** (radius/weight/type already shipped in Foundation A).

**Architecture:** Foundation C is delivered in **4 owner-checkpointed batches**. Each batch is a cohesive slice of the §6 vocabulary, ends with a green test/lint/build gate + a commit, and pauses for the owner's visual review before the next batch is detailed and executed. This document fully specifies **Batch 1** (actions & nav); Batches 2–4 are a roadmap here and will be expanded into full TDD tasks in this same file after their preceding checkpoint. Reuse-first per CLAUDE.md: extend the existing `Modern*` primitives, never fork a near-duplicate; the new custom icons run alongside `@mui/icons-material` under the D-162 coexistence rule.

**Tech Stack:** React 19, TypeScript, MUI 9 (`Button`/`Chip`/`ToggleButtonGroup` + `sx`), Emotion, `@/components/icons` (Foundation B), Vitest + Testing Library (jsdom "dom" project, `renderWithProviders` from repo-root `test/render`).

## Global Constraints

- **Branch:** `feat/playful-editorial-ui` — do NOT create a new branch, do NOT touch `master`. Verify with `git branch --show-current`.
- **Palette fixed:** this phase changes shape/motion/composition only. Do NOT add or edit color ramps. Pull every color from `theme.palette.*` semantic tokens — never hardcode a hex.
- **Palette → token map (Nhà Nhỏ, from `src/brands/nha-nho.ts`):** pine = `primary`, **son** (celebration accent) = `secondary`, **straw** (Ultra/premium) = `warning`, **leaf** (success) = `success`, **crimson** (error) = `error`. Feedback color ≠ brand color (leaf ≠ pine, crimson ≠ son).
- **Radius/weight already shipped (Foundation A):** button radius `radius.sm` (12), chip `radius.xs` (8), card `radius.md` (18); button weight 700, heading 600. Do NOT re-tune these tokens; consume them via the theme.
- **Icon coexistence rule (D-162):** new/restyled components MUST use `@/components/icons` custom icons; `@mui/icons-material` stays only on not-yet-converted surfaces and is removed per-surface during rollout. No enforced ESLint ban this phase.
- **Light-only:** no `theme.applyStyles("dark", …)` / `[data-color-scheme]` / dark selectors. If you touch a component with a stale "dark mode" comment, drop the comment.
- **Reduced motion:** every new animation must be gated (icons already gate internally via `useReducedMotion`; button/hover motion must be wrapped in `@media (prefers-reduced-motion: reduce)` no-op or use the hook).
- **Reuse-first:** before creating any new component under `src/components/`, confirm no existing one fits; if an existing one is almost-right, extend it (add a prop). New primitives here (`ModernButton`, `ModernChip`) are justified below because they establish the canonical vocabulary that supersedes ad-hoc equivalents (`ActionButton`, inline `<Chip>`), which become legacy-to-migrate under the same per-surface coexistence rule as MUI icons.
- **Tests:** colocated `src/components/**/*.test.tsx` in the vitest **dom** project; import `renderWithProviders`/`screen` from `../../../test/render`. Run with `npm run test`.
- **Green gates before finishing each batch:** `npm run test`, `npm run lint`, `npm run build` all pass (if a stale-route type error appears, `rm -rf .next` and rebuild per CLAUDE.md).

---

## Batch roadmap (owner-checkpointed)

| Batch                                          | Slice (spec §6)                                  | Deliverables                                                                                                                                                                                                                                                                                                                                  | Checkpoint                                                         |
| ---------------------------------------------- | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| **1 — Actions & nav** (this doc)               | Buttons, Status chips, Tabs                      | `ModernButton` (5 variants + arrow-slide/lift delight), `ModernChip` (semantic tones + icon + Ultra=straw+sparkle), `ModernTabs` restyle                                                                                                                                                                                                      | Owner eyeballs the button/chip/tab language before object surfaces |
| **2 — Object identity**                        | Course card, Lesson-type identity, Quiz/question | Course card restyle (keep full layout+info), lesson-type "rooms" (4px border + tinted icon tile), quiz options as clickable cards w/ correct/incorrect reveal + self-draw check                                                                                                                                                               | Owner eyeballs the "personality" surfaces                          |
| **3 — Forms & overlays**                       | Forms, Upload, Dialog, Toast                     | `ModernTextField`/field restyle (label-on-top, pine focus ring), upload dropzone + file chip, `ModernDialog` confirm (ghost + son actions), `ModernSnackbar` toast (save/celebration)                                                                                                                                                         | Owner eyeballs input + overlay language                            |
| **4 — Status, data & momentum** ✅ **SHIPPED** | Alerts, Table, Empty state, Continue-learning    | `ModernAlert` (token radius + custom icons), `ModernTable` (uppercase eyebrow headers + tabular-nums; sans already), `ModernEmptyState` (tinted icon tile), `ResumeHero` (Continue-learning restyle). **Momentum shells (streak/XP/badge) DEFERRED by owner** — presentational-only, no data/placement → built at student-experience rollout. | Owner eyeballs data surfaces                                       |

**Gamification caveat (spec §7):** Batch 4 momentum components are **presentational shells** wired to data that already exists (course progress %, completed-lesson counts, resume). Do NOT add streak/XP/badge tables or accrual logic — that is a separate future spec.

**After each batch:** commit, run the green gates, stop and hand to the owner for visual review. Only then expand and execute the next batch.

---

## Batch 1 — Actions & nav

### File structure (Batch 1)

- Create `src/components/ModernButton/index.tsx` — canonical button. Wraps MUI `Button`; adds the 5 Playful-Editorial variants + the arrow-slide/1px-lift delight. Supersedes `ActionButton` (3 call sites, migrated in Task 1 Step 7).
- Create `src/components/ModernButton/index.test.tsx`.
- Create `src/components/ModernChip/index.tsx` — canonical status chip. Wraps MUI `Chip`; adds semantic `tone` + optional custom icon + the `ultra` preset (straw + `SparkleIcon`).
- Create `src/components/ModernChip/index.test.tsx`.
- Modify `src/components/ModernTabs/index.tsx` — swap the stale "dark mode" doc comment, confirm radius/weight tokens, add the leading-icon slot support for custom icons (already present) — light restyle only.
- Modify `docs/design_philosophy.md` — add a "Component vocabulary — actions & nav" note.
- Modify `docs/learning-platform-redesign.md` — D-162 addendum (Foundation C Batch 1 shipped).

---

### Task 1: `ModernButton` primitive (5 variants + delight)

**Files:**

- Create: `src/components/ModernButton/index.tsx`
- Test: `src/components/ModernButton/index.test.tsx`
- Modify (Step 7): the 3 files importing `ActionButton` — migrate to `ModernButton`.

**Interfaces:**

- Consumes: MUI `Button`/`ButtonProps`; `ArrowIcon` from `@/components/icons`.
- Produces:
  - `export type ModernButtonVariant = "primary" | "secondary" | "ghost" | "son" | "straw";`
  - `export interface ModernButtonProps extends Omit<ButtonProps, "variant" | "color"> { buttonVariant?: ModernButtonVariant; withArrow?: boolean; sx?: SxProps<Theme>; }`
  - `export default function ModernButton(props: ModernButtonProps): JSX.Element` — renders a themed `Button`. Default `buttonVariant="primary"`. `withArrow` appends an `ArrowIcon` that translates +3px on hover; the button lifts `translateY(-1px)` on hover (both suppressed under reduced motion). `textTransform:none`, radius `radius.sm`, weight 700 come from the theme base override — the variant only sets color/background/border.

- [ ] **Step 1: Write the failing test**

```tsx
// src/components/ModernButton/index.test.tsx
import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import ModernButton from "./index";

describe("<ModernButton />", () => {
  it("renders its children as a button", () => {
    renderWithProviders(<ModernButton>Bắt đầu</ModernButton>);
    expect(screen.getByRole("button", { name: "Bắt đầu" })).toBeInTheDocument();
  });

  it("defaults to the primary (pine) variant", () => {
    const { container } = renderWithProviders(<ModernButton>Học</ModernButton>);
    expect(container.querySelector("button")).toHaveAttribute("data-variant", "primary");
  });

  it.each(["primary", "secondary", "ghost", "son", "straw"] as const)(
    "reflects the %s variant via data-variant",
    (variant) => {
      const { container } = renderWithProviders(
        <ModernButton buttonVariant={variant}>X</ModernButton>,
      );
      expect(container.querySelector("button")).toHaveAttribute("data-variant", variant);
    },
  );

  it("renders the arrow delight icon when withArrow is set", () => {
    const { container } = renderWithProviders(<ModernButton withArrow>Tiếp</ModernButton>);
    // ArrowIcon renders an svg inside the endIcon slot.
    expect(container.querySelector(".MuiButton-endIcon svg")).not.toBeNull();
  });

  it("does not render an arrow by default", () => {
    const { container } = renderWithProviders(<ModernButton>Tiếp</ModernButton>);
    expect(container.querySelector(".MuiButton-endIcon svg")).toBeNull();
  });

  it("forwards onClick and disabled", () => {
    const { container } = renderWithProviders(<ModernButton disabled>Khóa</ModernButton>);
    expect(container.querySelector("button")).toBeDisabled();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- ModernButton`
Expected: FAIL — `./index` module not found.

- [ ] **Step 3: Write the implementation**

```tsx
// src/components/ModernButton/index.tsx
"use client";

import { Button, type ButtonProps } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import { ArrowIcon } from "@/components/icons";

export type ModernButtonVariant = "primary" | "secondary" | "ghost" | "son" | "straw";

export interface ModernButtonProps extends Omit<ButtonProps, "variant" | "color"> {
  /** Visual intent. Defaults to "primary" (pine solid). */
  buttonVariant?: ModernButtonVariant;
  /** Append an arrow icon that slides on hover (the Playful-Editorial delight). */
  withArrow?: boolean;
  sx?: SxProps<Theme>;
}

/**
 * ModernButton — the canonical Playful-Editorial button (spec §6). radius 12,
 * weight 700, textTransform:none come from the theme base override; each variant
 * only sets color/background/border, all from semantic tokens (pine=primary,
 * son=secondary, straw=warning). Delight: the whole button lifts 1px on hover and
 * (with `withArrow`) an arrow icon slides +3px — both suppressed under
 * prefers-reduced-motion. No heavy shadows. Supersedes the legacy ActionButton.
 */
const variantSx: Record<ModernButtonVariant, SxProps<Theme>> = {
  primary: (theme) => {
    const p = (theme.vars || theme).palette;
    return {
      color: p.primary.contrastText,
      backgroundColor: p.primary.main,
      "&:hover": { backgroundColor: p.primary.dark },
      "&.Mui-disabled": { opacity: 0.5, color: p.primary.contrastText },
    };
  },
  secondary: (theme) => {
    const p = (theme.vars || theme).palette;
    return {
      color: p.primary.main,
      backgroundColor: "transparent",
      border: `1.5px solid ${p.primary.main}`,
      "&:hover": { backgroundColor: p.action.hover, borderColor: p.primary.dark },
    };
  },
  ghost: (theme) => {
    const p = (theme.vars || theme).palette;
    return {
      color: p.text.primary,
      backgroundColor: "transparent",
      "&:hover": { backgroundColor: p.action.hover },
    };
  },
  son: (theme) => {
    const p = (theme.vars || theme).palette;
    return {
      color: p.secondary.contrastText,
      backgroundColor: p.secondary.main,
      "&:hover": { backgroundColor: p.secondary.dark },
      "&.Mui-disabled": { opacity: 0.5, color: p.secondary.contrastText },
    };
  },
  straw: (theme) => {
    const p = (theme.vars || theme).palette;
    return {
      color: p.warning.contrastText,
      backgroundColor: p.warning.main,
      "&:hover": { backgroundColor: p.warning.dark },
      "&.Mui-disabled": { opacity: 0.5, color: p.warning.contrastText },
    };
  },
};

const delightSx: SxProps<Theme> = {
  transition: "transform 0.15s ease, background-color 0.15s ease, border-color 0.15s ease",
  "& .lh-btn-arrow": { transition: "transform 0.15s ease" },
  "@media (hover: hover)": {
    "&:hover": { transform: "translateY(-1px)" },
    "&:hover .lh-btn-arrow": { transform: "translateX(3px)" },
  },
  "@media (prefers-reduced-motion: reduce)": {
    transition: "background-color 0.15s ease, border-color 0.15s ease",
    "&:hover": { transform: "none" },
    "& .lh-btn-arrow": { transition: "none" },
    "&:hover .lh-btn-arrow": { transform: "none" },
  },
};

export default function ModernButton({
  buttonVariant = "primary",
  withArrow = false,
  sx,
  children,
  ...props
}: ModernButtonProps) {
  return (
    <Button
      variant="text"
      disableElevation
      data-variant={buttonVariant}
      endIcon={withArrow ? <ArrowIcon size={18} className="lh-btn-arrow" /> : props.endIcon}
      sx={[delightSx, variantSx[buttonVariant], ...(Array.isArray(sx) ? sx : sx ? [sx] : [])]}
      {...props}
    >
      {children}
    </Button>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- ModernButton`
Expected: PASS (10 assertions: 1 render + 1 default + 5 variants + 2 arrow + 1 disabled).

- [ ] **Step 5: Run lint**

Run: `npm run lint`
Expected: no new errors.

- [ ] **Step 6: Commit**

```bash
git add src/components/ModernButton/index.tsx src/components/ModernButton/index.test.tsx
git commit -m "feat(ui): ModernButton primitive — 5 variants + delight (D-162)"
```

- [ ] **Step 7: Migrate the 3 ActionButton call sites**

Find them: `grep -rl "ActionButton" src --include=*.tsx`. For each, replace the import and usage:

- `import ActionButton from "…/Buttons/ActionButton"` → `import ModernButton from "@/components/ModernButton"`.
- `<ActionButton buttonVariant="primary" …>` → `<ModernButton buttonVariant="primary" …>`.
- Map the old variant `danger` → `son` (crimson error was the old destructive; son is the Playful-Editorial strong-action). If a call site was a true error/delete confirm, keep it visually strong via `buttonVariant="son"`.

Do NOT delete `ActionButton` yet (it may be referenced by not-yet-migrated snapshot/test files) — leave it as legacy; it is removed when the last consumer is gone. Verify no remaining `ActionButton` JSX usages after migration: `grep -rn "<ActionButton" src`.

- [ ] **Step 8: Run tests + lint again, commit the migration**

Run: `npm run test` then `npm run lint`
Expected: PASS / no new errors.

```bash
git add -A
git commit -m "refactor(ui): migrate ActionButton call sites to ModernButton (D-162)"
```

---

### Task 2: `ModernChip` status chip (semantic tones + icon + Ultra)

**Files:**

- Create: `src/components/ModernChip/index.tsx`
- Test: `src/components/ModernChip/index.test.tsx`

**Interfaces:**

- Consumes: MUI `Chip`/`ChipProps`; `SparkleIcon` from `@/components/icons`.
- Produces:
  - `export type ChipTone = "neutral" | "success" | "warning" | "error" | "info" | "son" | "ultra";`
  - `export interface ModernChipProps extends Omit<ChipProps, "color" | "icon" | "variant"> { tone?: ChipTone; icon?: ReactNode; }`
  - `export default function ModernChip(props: ModernChipProps): JSX.Element` — a filled chip; radius (8) + weight (600) come from the theme `MuiChip` override. `tone` maps to semantic tokens; `tone="ultra"` forces the straw (warning) look and a leading `SparkleIcon` when no explicit `icon` is passed. `tone="son"` uses the secondary (celebration) accent. An explicit `icon` overrides the tone default.

- [ ] **Step 1: Write the failing test**

```tsx
// src/components/ModernChip/index.test.tsx
import { describe, expect, it } from "vitest";
import { renderWithProviders, screen } from "../../../test/render";
import ModernChip from "./index";

describe("<ModernChip />", () => {
  it("renders its label", () => {
    renderWithProviders(<ModernChip label="Mới" />);
    expect(screen.getByText("Mới")).toBeInTheDocument();
  });

  it("defaults to the neutral tone", () => {
    const { container } = renderWithProviders(<ModernChip label="X" />);
    expect(container.querySelector(".MuiChip-root")).toHaveAttribute("data-tone", "neutral");
  });

  it.each(["neutral", "success", "warning", "error", "info", "son", "ultra"] as const)(
    "reflects the %s tone via data-tone",
    (tone) => {
      const { container } = renderWithProviders(<ModernChip tone={tone} label="X" />);
      expect(container.querySelector(".MuiChip-root")).toHaveAttribute("data-tone", tone);
    },
  );

  it("shows the sparkle icon for the ultra tone", () => {
    const { container } = renderWithProviders(<ModernChip tone="ultra" label="Ultra" />);
    expect(container.querySelector(".MuiChip-icon")).not.toBeNull();
  });

  it("renders no icon for a plain neutral chip", () => {
    const { container } = renderWithProviders(<ModernChip label="X" />);
    expect(container.querySelector(".MuiChip-icon")).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- ModernChip`
Expected: FAIL — `./index` module not found.

- [ ] **Step 3: Write the implementation**

```tsx
// src/components/ModernChip/index.tsx
"use client";

import { Chip, type ChipProps } from "@mui/material";
import type { SxProps, Theme } from "@mui/material/styles";
import type { ReactNode } from "react";
import { SparkleIcon } from "@/components/icons";

export type ChipTone = "neutral" | "success" | "warning" | "error" | "info" | "son" | "ultra";

export interface ModernChipProps extends Omit<ChipProps, "color" | "icon" | "variant"> {
  /** Semantic tone. Defaults to "neutral". `ultra` = straw + sparkle. */
  tone?: ChipTone;
  /** Optional leading icon (overrides the tone default). */
  icon?: ReactNode;
}

/**
 * ModernChip — the canonical Playful-Editorial status chip (spec §6). radius 8 +
 * weight 600 come from the theme MuiChip override; `tone` sets the color from
 * semantic tokens (feedback ≠ brand: leaf/crimson for success/error). `ultra`
 * (straw + sparkle) marks the paid tier; `son` is the rare celebration accent.
 */
const toneSx: Record<ChipTone, SxProps<Theme>> = {
  neutral: (theme) => {
    const p = (theme.vars || theme).palette;
    return { backgroundColor: p.action.hover, color: p.text.secondary };
  },
  success: (theme) => {
    const p = (theme.vars || theme).palette;
    return { backgroundColor: `rgba(${p.success.mainChannel} / 0.14)`, color: p.success.dark };
  },
  warning: (theme) => {
    const p = (theme.vars || theme).palette;
    return { backgroundColor: `rgba(${p.warning.mainChannel} / 0.16)`, color: p.warning.dark };
  },
  error: (theme) => {
    const p = (theme.vars || theme).palette;
    return { backgroundColor: `rgba(${p.error.mainChannel} / 0.14)`, color: p.error.dark };
  },
  info: (theme) => {
    const p = (theme.vars || theme).palette;
    return { backgroundColor: `rgba(${p.info.mainChannel} / 0.14)`, color: p.info.dark };
  },
  son: (theme) => {
    const p = (theme.vars || theme).palette;
    return { backgroundColor: `rgba(${p.secondary.mainChannel} / 0.16)`, color: p.secondary.dark };
  },
  ultra: (theme) => {
    const p = (theme.vars || theme).palette;
    return {
      backgroundColor: p.warning.main,
      color: p.warning.contrastText,
      "& .MuiChip-icon": { color: p.warning.contrastText },
    };
  },
};

export default function ModernChip({ tone = "neutral", icon, sx, ...props }: ModernChipProps) {
  const resolvedIcon = icon ?? (tone === "ultra" ? <SparkleIcon size={15} /> : undefined);
  return (
    <Chip
      size="small"
      data-tone={tone}
      icon={resolvedIcon as ChipProps["icon"]}
      sx={[toneSx[tone], ...(Array.isArray(sx) ? sx : sx ? [sx] : [])]}
      {...props}
    />
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- ModernChip`
Expected: PASS (1 label + 1 default + 7 tones + 1 ultra-icon + 1 no-icon = 11 assertions).

- [ ] **Step 5: Run lint + commit**

Run: `npm run lint`
Expected: no new errors.

```bash
git add src/components/ModernChip/index.tsx src/components/ModernChip/index.test.tsx
git commit -m "feat(ui): ModernChip status chip — tones + Ultra (D-162)"
```

---

### Task 3: `ModernTabs` restyle (light touch)

**Files:**

- Modify: `src/components/ModernTabs/index.tsx`

**Interfaces:** unchanged public API (`ModernTabsProps<T>`). Internal restyle only.

`ModernTabs` already matches spec §6 (pill nav, radius 12/8, weight 700, active = primary contained). Two changes only:

1. Its doc comment claims it "flips cleanly in dark mode" — **stale** (dark mode removed, D-157). Remove that clause.
2. Confirm the hardcoded `"12px"` / `"8px"` / `"!important"` radii read from the radius tokens for consistency with Foundation A. Since the file already hardcodes the exact token values (12/8) the visual result is identical; replace the literals with `radius.sm` / `radius.xs` imports for token-consistency (optional but preferred).

- [ ] **Step 1: Update the doc comment**

Open `src/components/ModernTabs/index.tsx`. Replace:

```
 * ModernTabs — a segmented-pill tab control, matching the course-settings
 * "Giao diện / Màu nền" ToggleButtonGroup look. Fully theme-aware (every
 * color pulls from palette tokens, so it flips cleanly in dark mode) with
 * optional leading icons.
```

with:

```
 * ModernTabs — a segmented-pill tab control (Playful-Editorial §6), matching the
 * course-settings "Giao diện / Màu nền" ToggleButtonGroup look. Fully theme-aware
 * (every color pulls from semantic palette tokens) with optional leading icons.
```

- [ ] **Step 2: Replace the hardcoded radii with tokens**

Add the import near the top:

```tsx
import { radius } from "@/styles/brand.config";
```

Then in the `sx`:

- `borderRadius: "12px",` → `borderRadius: `${radius.sm}px`,`
- `borderRadius: "8px !important",` → `borderRadius: `${radius.xs}px !important`,`

> Verify the export name/shape first: open `src/styles/brand.config.ts` and confirm `radius.sm`/`radius.xs` are numbers. If `radius` is not exported from there (it is consumed in `theme.ts`), import from the same path `theme.ts` uses. Do not guess — read `theme.ts`'s import line for `radius`.

- [ ] **Step 3: Run the existing ModernTabs tests + build**

Run: `npm run test -- ModernTabs`
Expected: PASS (no behavior change).

Run: `npm run build`
Expected: succeeds.

- [ ] **Step 4: Commit**

```bash
git add src/components/ModernTabs/index.tsx
git commit -m "refactor(ui): ModernTabs — token radii + drop stale dark-mode note (D-162)"
```

---

### Task 4: Docs + Decision Log (Batch 1)

**Files:**

- Modify: `docs/design_philosophy.md`
- Modify: `docs/learning-platform-redesign.md`
- Modify: `C:\Users\lcdkhoa\.claude\projects\D--personal-repo-littlehouse-project\memory\ui-rebuild-playful-editorial.md` + `MEMORY.md`

- [ ] **Step 1: Read the target docs to find insertion points**

Read `docs/design_philosophy.md` (find the "Icon system (Foundation B)" subsection added last phase) and `docs/learning-platform-redesign.md` (find the D-162 entry). Do not guess line numbers — read first.

- [ ] **Step 2: Add a component-vocabulary note to `docs/design_philosophy.md`**

Insert after the "Icon system" subsection:

```markdown
## Component vocabulary — actions & nav (Foundation C, Batch 1, D-162)

- **`ModernButton`** (`src/components/ModernButton`) — the canonical button. 5
  variants via `buttonVariant`: `primary` (pine solid), `secondary` (pine
  outline), `ghost`, `son` (rare celebration/strong-action accent — ≤1 per
  screen), `straw` (Ultra only). radius 12 / weight 700 / `textTransform:none`
  come from the theme; the variant only sets color. Delight: 1px lift on hover +
  (with `withArrow`) an arrow icon that slides — both suppressed under
  reduced-motion. Supersedes the legacy `ActionButton` (migrated per-surface).
- **`ModernChip`** (`src/components/ModernChip`) — the canonical status chip.
  `tone`: neutral / success / warning / error / info / `son` / `ultra`. `ultra`
  is straw + a `SparkleIcon`; feedback tones use leaf/crimson (≠ brand pine/son).
- **`ModernTabs`** — segmented-pill nav; active = primary contained. Unchanged
  behavior, token-aligned radii.
```

- [ ] **Step 3: Append the D-162 addendum in `docs/learning-platform-redesign.md`**

Add to the D-162 entry:

```markdown
- **Foundation C, Batch 1 (actions & nav) — shipped.** `ModernButton` (5 variants
  pine/outline/ghost/son/straw + arrow-slide & 1px-lift delight, reduced-motion
  gated) supersedes the legacy `ActionButton`; `ModernChip` (semantic tones + son
  - Ultra=straw+sparkle); `ModernTabs` token-aligned restyle. Batches 2–4 (object
    identity → forms/overlays → status/data/momentum) follow, each owner-checkpointed.
```

- [ ] **Step 4: Update the memory files**

In `memory/ui-rebuild-playful-editorial.md` under "Progress", add a Foundation C line: Batch 1 (ModernButton/ModernChip/ModernTabs) DONE; note the two owner decisions (batch+checkpoint rollout; ModernButton wrapper supersedes ActionButton). Update the `MEMORY.md` one-line pointer's hook to say "Foundation C Batch 1 (buttons/chips/tabs) done; batches 2–4 next".

- [ ] **Step 5: Commit**

```bash
git add docs/design_philosophy.md docs/learning-platform-redesign.md
git commit -m "docs: Playful-Editorial Foundation C Batch 1 + D-162 addendum"
```

- [ ] **Step 6: Green gate + CHECKPOINT**

Run `npm run test`, `npm run lint`, `npm run build` — all green. Then **stop for the owner's visual review** of the button/chip/tab language before Batch 2 is expanded and executed.

---

## Self-Review (Batch 1)

**Spec §6 coverage (Batch 1 slice):**

- Buttons — 5 variants (primary/secondary/ghost/son/straw), radius 12/weight 700 (theme), arrow-slide + 1px lift, no heavy shadow → Task 1. ✓
- Status chips — semantic color + icon; Ultra = straw + sparkle; feedback ≠ brand color → Task 2. ✓
- Tabs/SectionNav — pill nav, active = primary contained, unchanged behavior → Task 3. ✓
- Reuse-first — extends theme base for radius/weight; `ActionButton`/inline `<Chip>` become legacy-to-migrate under the coexistence rule (documented) → Global Constraints + Task 1 Step 7. ✓
- Icon coexistence — `ModernButton`/`ModernChip` use `@/components/icons` (ArrowIcon/SparkleIcon) → Tasks 1–2. ✓

**Placeholder scan:** none — every step has concrete code/commands. Task 3 Step 2 asks the implementer to verify the `radius` export shape before editing (a real safety check, not a placeholder).

**Type consistency:** `ModernButtonVariant` (5 members) used identically in the `variantSx` record and the test's `it.each`; `ChipTone` (7 members) used identically in `toneSx` and its `it.each`; `data-variant`/`data-tone` attribute names match between impl and tests. `ModernButtonProps`/`ModernChipProps` both `Omit` the MUI props they override. ✓

**Deferred to later batches (not gaps):** course card, lesson-type identity, quiz option cards (Batch 2); forms, upload, dialog, toast (Batch 3); alerts, table, empty state, momentum shells (Batch 4). Each will be expanded here after its preceding checkpoint.

---

## Batch 2 — Object identity

> Expanded after the Batch 1 checkpoint (owner: "tiếp Batch 2 luôn"). Three surfaces get "personality." **Design decisions (defaults, documented per working-style):** (1) course card = restyle **in place** (spec §6: "keep the full existing app layout & information … restyle only"), do NOT extract a shared card across the 3 differently-shaped usages. (2) lesson-type = create ONE shared `LessonTypeIcon` component with the custom icon set + hover tilt, adopted by the duplicated local definitions (reuse-first). (3) quiz options = clickable cards that keep the native `Radio`/`Checkbox` as a **visually-hidden accessible control** (preserve keyboard/AT semantics), reveal via custom `CheckCircleIcon` (self-draw) / `XIcon`. (4) extend `ModernChip` with a `brand` (pine) tone for the category chip.

### File structure (Batch 2)

- Modify `src/components/ModernChip/index.tsx` (+test) — add `brand` tone.
- Create `src/components/LessonTypeIcon/index.tsx` (+test) — shared tinted icon tile using custom icons, with `LESSON_TYPE_META` (palette + custom icon) exported.
- Modify `src/app/courses/components/CoursesIndexClient.tsx` — `CourseCard` restyle (radius token, custom meta icons, `ModernChip`, Baloo title weight).
- Modify `src/app/teach/components/CourseEditor.tsx` + `src/app/teach/components/LessonEditor.tsx` + `src/app/courses/components/PlayerRail.tsx` — adopt shared `LessonTypeIcon`/meta.
- Modify `src/app/courses/components/QuizRunner.tsx` — SINGLE/MULTIPLE/TRUE_FALSE options → clickable cards.

---

### Task 1: `ModernChip` `brand` tone + Course card restyle

**Files:**

- Modify: `src/components/ModernChip/index.tsx`, `src/components/ModernChip/index.test.tsx`
- Modify: `src/app/courses/components/CoursesIndexClient.tsx` (`CourseCard`, ~704–1015)

**Interfaces:**

- `ChipTone` gains `"brand"` (pine solid: `primary.main` bg / `primary.contrastText`). `toneSx.brand` added; `it.each` in the test extended to 8 tones.

- [ ] **Step 1: Extend the ModernChip test** — add `"brand"` to the `it.each` tone list (now 8) and one assertion that `tone="brand"` yields a filled look (`data-tone="brand"`). Run `npm run test -- ModernChip` → FAIL (brand not in `toneSx`).
- [ ] **Step 2: Add the `brand` tone** to `ChipTone` and `toneSx`:

```tsx
brand: (theme) => {
  const p = (theme.vars || theme).palette;
  return { backgroundColor: p.primary.main, color: p.primary.contrastText };
},
```

Add `"brand"` to the `ChipTone` union. Run `npm run test -- ModernChip` → PASS. Commit: `feat(ui): ModernChip brand tone (D-162)`.

- [ ] **Step 3: Restyle `CourseCard`** in `CoursesIndexClient.tsx`:
  - Import `radius` from `@/styles/brand.config`, `ModernChip` from `@/components/ModernChip`, and `{ BookOpenIcon, BookIcon, StackIcon, ClockIcon, CheckCircleIcon }` from `@/components/icons`.
  - `Card` `borderRadius: "16px"` → `` `${radius.md}px` `` (18).
  - Cover fallback icon `<SchoolOutlined sx={{ fontSize: 44, opacity: 0.5 }} />` → `<BookOpenIcon size={44} style={{ opacity: 0.5 }} />` (color already `primary.main` on the wrapper).
  - Category chip → `<ModernChip tone="brand" label={…} />` (drop the hardcoded `borderRadius: "6px"`).
  - Level chip → `<ModernChip tone="neutral" label={levelLabel(...)} sx={{ bgcolor: "var(--lh-card-glass)", color: "text.primary", backdropFilter: "blur(4px)" }} />`.
  - Visibility chip → `<ModernChip tone={course.visibility === "DRAFT" ? "warning" : "info"} label={visChip.label} />`.
  - Meta footer icons: `MenuBookOutlined`→`<StackIcon size={16} />` (modules/chương), `BookOutlined`→`<BookIcon size={16} />` (lessons/bài), `AccessTimeOutlined`→`<ClockIcon size={16} />` (minutes), `CheckCircle`→`<CheckCircleIcon size={16} />` (completed).
  - Remove now-unused MUI icon imports **only if no other usage remains in the file** (grep each before removing).
  - Keep everything else (layout, clamps, progress bar, hover lift) unchanged.
- [ ] **Step 4:** `npm run test -- CoursesIndex` (if a test exists) + `npm run lint` + `npm run build` → green. Commit: `feat(ui): course card restyle — tokens/custom icons/ModernChip (D-162)`.

---

### Task 2: Shared `LessonTypeIcon` (four "rooms")

**Files:**

- Create: `src/components/LessonTypeIcon/index.tsx`, `src/components/LessonTypeIcon/index.test.tsx`
- Modify: `src/app/teach/components/CourseEditor.tsx`, `src/app/teach/components/LessonEditor.tsx`, `src/app/courses/components/PlayerRail.tsx`

**Interfaces:**

- Produces:
  - `export const LESSON_TYPE_META: Record<LessonType, { palette: PaletteKey; Icon: (p: IconProps) => JSX.Element }>` — READING=primary/`BookOpenIcon`, VIDEO=error/`PlayIcon`, QUIZ=secondary/`HelpIcon`, DISCUSSION=success/`ChatIcon`, ASSIGNMENT=info/`FileIcon`.
  - `export default function LessonTypeIcon({ type, size?, tile? }: { type: LessonType; size?: number; tile?: boolean }): JSX.Element` — when `tile` (default true): soft-tinted square (`rgba(mainChannel/0.12)` bg, `radius.sm`, `<meta.Icon>` at `size*0.55`, color `{palette}.main`) with a hover tilt/scale on the icon (`@media (hover:hover)` → `transform: rotate(-4deg) scale(1.08)`, suppressed under reduced-motion). When `tile=false`: just the icon at `size`.

- [ ] **Step 1:** Write `index.test.tsx` — assert (a) renders an svg for each of the 5 types; (b) tile mode wraps it in a box with the type's palette color; (c) `tile={false}` renders only the icon. Run → FAIL.
- [ ] **Step 2:** Implement `LessonTypeIcon` per the interface above (mirror the existing `LessonTypeIcon` in `CourseEditor.tsx:148` but with custom icons + hover tilt). Run test → PASS. Commit.
- [ ] **Step 3:** Replace the local `LESSON_TYPE_META` + `LessonTypeIcon` in `CourseEditor.tsx` with imports from `@/components/LessonTypeIcon`; keep `.palette` reads (`LESSON_TYPE_META[l.type].palette`) working (same shape). Replace `PlayerRail.tsx`'s `TYPE_ICON` map usage (line ~298/339) with `<LessonTypeIcon type={lesson.type} tile={false} size={13} />`. Update `LessonEditor.tsx` similarly if it renders the icon. Remove now-unused MUI icon imports where fully replaced.
- [ ] **Step 4:** `npm run test` + `npm run lint` + `npm run build` → green. Commit: `refactor(ui): shared LessonTypeIcon with custom icons + hover tilt (D-162)`.

---

### Task 3: Quiz options as clickable cards

**Files:**

- Modify: `src/app/courses/components/QuizRunner.tsx` (SINGLE/MULTIPLE block ~1007–1060; TRUE_FALSE block ~909–1005)

**Interfaces:** no public API change. Internal render restyle preserving `select(q, o.id)` behavior and `pickState` grading semantics.

- [ ] **Step 1:** Restyle each SINGLE/MULTIPLE option: wrap in a clickable `Box`/`ButtonBase` card — `border: 1.5px solid`, `borderRadius: radius.sm`, padding, `cursor: pointer`, hover tint (`action.hover`). Selected (unGraded) → pine border + `rgba(primary/0.06)` tint. After grading, `pickState==="correct"` → leaf border + tint + trailing `<CheckCircleIcon size={18} animate="draw" sx={{ color: "success.main" }} />`; `pickState==="wrong"` → crimson border + tint + `<XIcon size={18} sx={{ color: "error.main" }} />`. Keep the native `Radio`/`Checkbox` but visually hidden (`sx={{ position:"absolute", opacity:0, width:0, height:0 }}` or MUI `visuallyHidden`) wired to the same `checked`/`onChange` so keyboard + AT still work; the card's `onClick` calls `select(q, o.id)`. Preserve `MathText` + `QuizFieldMedia` label content.
- [ ] **Step 2:** Apply the same card treatment to the TRUE_FALSE options block (two cards).
- [ ] **Step 3:** Manually verify (dev server) all three types: pick/deselect toggles, keyboard focus works, grading reveal shows the right colors + self-draw check. `npm run test` (QuizRunner has tests — keep them green; update selectors if they assert on Radio/Cancel that changed). `npm run lint` + `npm run build`.
- [ ] **Step 4:** Commit: `feat(ui): quiz options as clickable cards + self-draw reveal (D-162)`.

---

### Task 4: Docs + Decision Log + memory (Batch 2)

- [ ] Update `docs/design_philosophy.md` §8.2/§10 (lesson-type "rooms" now custom icons; note `LessonTypeIcon`), append a D-162 "Foundation C Batch 2 — shipped" addendum, update the memory files. Green gate. **CHECKPOINT** for owner visual review before Batch 3.

---

## Self-Review (Batch 2)

**Spec §6 coverage:** course card (keep layout+info, restyle) → Task 1 ✓; lesson-type four rooms (border+tile+label, hover tilt, custom SVG) → Task 2 ✓; quiz options as clickable cards + reveal + self-draw check → Task 3 ✓. **Reuse-first:** `LessonTypeIcon` centralizes 3 duplicate definitions; `ModernChip` extended (not forked). **A11y:** quiz cards keep native controls hidden. **Deferred (not gaps):** Batches 3–4.

---

## Batch 3 — Forms & overlays

> Expanded after the Batch 2 checkpoint (owner: "tiếp Batch 3"). Four surfaces: input fields, upload, dialog, toast. **Design decisions:** (1) input rounding = a **global theme** `MuiOutlinedInput` radius override (`radius.sm`) — no per-field edits, matches the button/card radii. (2) create ONE shared `ModernDropzone` (dashed droppable + click-to-browse + file-chip list) — reuse-first (none exists), adopted by `AssignmentSubmit`. (3) `ModernDialog`/`ModernSnackbar` restyle = token radii + custom icons + drop stale dark-mode comments (shells already compliant); confirm-dialog ghost+son actions are per-call-site (`ModernButton`), not shell changes.

### File structure (Batch 3)

- Modify `src/styles/theme.ts` — add `MuiOutlinedInput` (root `borderRadius: radius.sm`) override.
- Modify `src/components/ModernDialog/index.tsx` — paper `radius.lg`, `XIcon`, fix comment.
- Modify `src/components/ModernSnackbar/index.tsx` — token radius, custom severity icons.
- Create `src/components/ModernDropzone/index.tsx` (+test) — dashed dropzone + file chips.
- Modify `src/app/courses/components/AssignmentSubmit.tsx` — adopt `ModernDropzone`.

---

### Task 1: Global input radius (forms)

**Files:** Modify `src/styles/theme.ts`.

- [ ] **Step 1:** In `buildBrandTheme`'s `components`, add after `MuiButton`:

```ts
MuiOutlinedInput: {
  styleOverrides: {
    root: { borderRadius: radius.sm }, // 12 — match buttons/inputs
  },
},
```

`radius` is already imported in `theme.ts`. This rounds every outlined input/select/textarea globally (`ModernTextField`, drawers, filters) with zero per-field edits.

- [ ] **Step 2:** `npm run build` (high blast radius — verify it compiles) + `npm run test`. Green. Commit: `feat(ui): global 12px input radius (D-162)`. **Owner eyeball flag:** every input changes shape — note in the checkpoint.

---

### Task 2: `ModernDialog` restyle

**Files:** Modify `src/components/ModernDialog/index.tsx`.

- [ ] **Step 1:** Fix the stale doc comment ("indigo palette and dark-mode treatment") → "pine palette (light-only): rounded corners, soft border + glow". Replace `import CloseIcon from "@mui/icons-material/Close"` usage: import `{ XIcon }` from `@/components/icons` and render `<XIcon size={18} />` in the close `IconButton` (remove the MUI `CloseIcon`). Add `import { radius } from "@/styles/brand.config"` and set the paper `sx` `borderRadius: `${radius.lg}px`` (24, modal token).
- [ ] **Step 2:** `npm run build` + `npm run test`. Green. Commit: `refactor(ui): ModernDialog — radius.lg + custom close icon (D-162)`.

---

### Task 3: `ModernSnackbar` (toast) restyle

**Files:** Modify `src/components/ModernSnackbar/index.tsx`.

- [ ] **Step 1:** Replace the MUI severity icons in `SEVERITY_ICON` with custom ones from `@/components/icons`: success=`CheckCircleIcon`, error=`XIcon`, warning=`AlertIcon`, info=`HelpIcon` (adjust `SEVERITY_ICON` value type to `ComponentType<IconProps>`; render `<Icon size={18} />` instead of `fontSize="small"`). Swap the header close `CloseIcon`→`XIcon`. Replace the hardcoded `borderRadius: "16px"` with `` `${radius.md}px` `` (import `radius`). Fix the stale comment ("dark-mode"/"pill radius").
- [ ] **Step 2:** `npm run build` + `npm run test`. Green. Commit: `refactor(ui): ModernSnackbar — token radius + custom icons (D-162)`.

---

### Task 4: `ModernDropzone` + adopt in AssignmentSubmit

**Files:** Create `src/components/ModernDropzone/index.tsx` (+ `index.test.tsx`); Modify `src/app/courses/components/AssignmentSubmit.tsx`.

**Interfaces:**

- `export interface ModernDropzoneProps { onFiles: (files: FileList | null) => void; disabled?: boolean; multiple?: boolean; accept?: string; hint?: ReactNode; busy?: boolean; }`
- Renders a dashed rounded droppable area (`UploadIcon` + label + hint) that is click-to-browse (hidden `<input type="file">`) AND drag-and-drop (`onDragOver`/`onDrop` → `onFiles(e.dataTransfer.files)`), highlighting the border on drag-over. Does not own the file list (parent renders file chips) — keeps it reusable. `busy` shows a spinner + disables.

- [ ] **Step 1:** Write `index.test.tsx` — assert (a) renders a file input + the hint; (b) clicking the zone triggers the input (mock click); (c) `onDrop` with `dataTransfer.files` calls `onFiles`; (d) `disabled` prevents `onFiles` on drop. Run → FAIL.
- [ ] **Step 2:** Implement `ModernDropzone` per the interface (dashed `1.5px` border `radius.md`, `UploadIcon`, pine border + tint on drag-over, reduced-motion irrelevant). Run test → PASS. Commit: `feat(ui): ModernDropzone primitive (D-162)`.
- [ ] **Step 3:** In `AssignmentSubmit.tsx`, replace the "Add files" `Button` + hidden input (the `allowsFile` block ~264–290) with `<ModernDropzone onFiles={handleFiles} busy={uploading} disabled={uploading || files.length >= assignment.maxFiles} hint={t("courses.assignment.fileHint", …)} />`. Keep the existing file-chip list + `handleFiles` as-is. Remove now-unused `CloudUploadOutlined` import if fully replaced.
- [ ] **Step 4:** `npm run build` + `npm run test` + `npm run lint`. Green. Commit: `feat(ui): assignment upload uses ModernDropzone (D-162)`.

---

### Task 5: Docs + Decision Log + memory (Batch 3)

- [ ] Update `docs/design_philosophy.md` (§8.4 forms/overlays note), append the D-162 "Foundation C Batch 3 — shipped" addendum, update the memory files. Green gate. **CHECKPOINT** for owner visual review (esp. the global input radius) before Batch 4.

---

## Self-Review (Batch 3)

**Spec §6 coverage:** forms (label-on-top via existing `FieldLabel`; rounded inputs; pine focus ring already global) → Task 1 ✓; upload (dashed dropzone + file chip) → Task 4 ✓; dialog (icon/title/body/ghost+son) → Task 2 (shell) + per-call-site buttons ✓; toast → Task 3 ✓. **Reuse-first:** `ModernDropzone` new (none existed); dialog/snackbar/textfield extended, not forked. **Deferred (not gaps):** Batch 4.

```

```
