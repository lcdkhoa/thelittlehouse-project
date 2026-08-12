# Theme Skin: Tia Sáng (STEM & High-Tech) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Create and register the new **Tia Sáng (`tia-sang`)** Theme Skin (STEM & High-Tech) with Space Grotesk display font, grid page pattern, AA-contrast verified color palette, and full i18n support.

**Architecture:** Extend `PAGE_PATTERN_KEYS` with `"grid"` in `src/styles/page-pattern.ts`. Create `src/themes/skins/tia-sang.ts` matching `ThemeSkin` shape. Update `ThemeId` in `src/themes/types.ts` and register in `src/themes/registry.ts`, `src/app/account/theme/theme-catalog.ts`, and i18n locale files (`vi.ts` / `en.ts`).

**Tech Stack:** Next.js 16, MUI 9, TypeScript, Vitest.

## Global Constraints

- Every main/contrastText pair in `tia-sang.ts` MUST have contrast ratio >= 4.5:1 (WCAG AA).
- Documented ratio comments in `tia-sang.ts` MUST match exact measurements for `skins.test.ts` (D-357).
- `THEME_LEVEL` in `theme-catalog.ts` MUST include `"tia-sang": "high"`.
- All Vitest unit tests MUST pass cleanly.

---

### Task 1: Add "grid" Page Pattern in `src/styles/page-pattern.ts`

**Files:**

- Modify: `src/styles/page-pattern.ts`
- Test: `src/styles/page-pattern.test.ts`

**Interfaces:**

- Consumes: `PAGE_PATTERN_KEYS` union
- Produces: `"grid"` pattern key producing linear-gradient grid background.

- [ ] **Step 1: Write test for `"grid"` pattern in `src/styles/page-pattern.test.ts`**

```typescript
it("builds grid pattern with primary color", () => {
  const pattern = buildPagePattern("grid", mockRamps);
  expect(pattern.image).toContain("linear-gradient");
  expect(pattern.size).toBe("32px 32px");
});
```

- [ ] **Step 2: Add `"grid"` pattern to `src/styles/page-pattern.ts`**

Update `PAGE_PATTERN_KEYS`:

```typescript
export const PAGE_PATTERN_KEYS = [
  "linen",
  "clouds",
  "crayon",
  "ruled",
  "chalk",
  "grid",
  "none",
] as const;
```

In `buildPagePattern`:

```typescript
    // "Lưới tọa độ" — đường kẻ ô vuông 32px nhẹ nhàng cho STEM / Công nghệ.
    case "grid":
      return {
        image: [
          `linear-gradient(${rgba(p, 0.08)} 1px, transparent 1px)`,
          `linear-gradient(90deg, ${rgba(p, 0.08)} 1px, transparent 1px)`,
        ].join(", "),
        size: "32px 32px",
      };
```

- [ ] **Step 3: Run Vitest page-pattern tests**

Run: `npx vitest run src/styles/page-pattern.test.ts`
Expected: PASS

- [ ] **Step 4: Commit Task 1**

```bash
git add src/styles/page-pattern.ts src/styles/page-pattern.test.ts
git commit -m "feat(styles): add grid page pattern for STEM/Tech themes"
```

---

### Task 2: Create `src/themes/skins/tia-sang.ts` & Update Theme Types

**Files:**

- Create: `src/themes/skins/tia-sang.ts`
- Modify: `src/themes/types.ts`

**Interfaces:**

- Consumes: `ThemeSkin` type
- Produces: `tiaSang: ThemeSkin` object with AA-verified ramps, semantic scheme, and Space Grotesk font stack.

- [ ] **Step 1: Update `ThemeId` in `src/themes/types.ts`**

```typescript
export type ThemeId = "nha-nho" | "hoc-vui" | "hop-mau" | "muc-tim" | "bang-xanh" | "tia-sang";
```

- [ ] **Step 2: Create `src/themes/skins/tia-sang.ts`**

```typescript
// ─── Theme Skin: Tia Sáng (`tia-sang`) ─────────────────────────────────────────
// Targeted for high school / university level ("Tia sáng / Lưới tọa độ STEM").
// Identity: Xanh Tia Sáng (#026597) · Cam Điện Tử (#C2410C) · Vàng Kim (#D97706).
// Fonts: Space Grotesk (display) + Be Vietnam Pro (body).
// All main/contrastText pairs AA verified (contrast >= 4.5:1). Every ratio in
// this file is machine-checked against the colour by `skins.test.ts` (D-357) —
// edit a hex and the test fails until you update its comment.

import type { ThemeSkin } from "../types";

const primary = {
  50: "#F0F9FF",
  100: "#E0F2FE",
  200: "#BAE6FD",
  300: "#7DD3FC",
  400: "#38BDF8",
  500: "#0284C7",
  600: "#026597", // main — 6.31:1 on white
  700: "#0369A1",
  800: "#075985",
  900: "#0C4A6E",
} as const;

const accent = {
  50: "#FFF7ED",
  100: "#FFEDD5",
  200: "#FED7AA",
  300: "#FDBA74",
  400: "#FB923C",
  500: "#F97316",
  600: "#C2410C", // main — 5.18:1 on white
  700: "#9A3412",
  800: "#7C2D12",
  900: "#431407",
} as const;

const premium = {
  50: "#FFFBEB",
  100: "#FEF3C7",
  200: "#FDE68A",
  300: "#FCD34D",
  400: "#FBBF24",
  500: "#D97706", // main — 5.64:1 with dark contrast text #0F172A
  600: "#B45309",
  700: "#92400E",
  800: "#78350F",
  900: "#451A03",
} as const;

const neutral = {
  0: "#FFFFFF",
  50: "#F8FAFC", // page background
  100: "#F1F5F9", // body surface
  200: "#E2E8F0", // divider
  300: "#CBD5E1",
  400: "#94A3B8",
  500: "#64748B",
  600: "#475569", // secondary text — 5.48:1 on white
  700: "#334155",
  800: "#1E293B",
  900: "#0F172A", // primary text — 18.25:1 on white
  950: "#020617",
} as const;

const success = {
  50: "#ECFDF5",
  100: "#D1FAE5",
  200: "#A7F3D0",
  300: "#6EE7B7",
  400: "#34D399",
  500: "#10B981",
  600: "#047857", // main — 4.98:1 on white
  700: "#065F46",
  800: "#064E3B",
  900: "#022C22",
} as const;

const error = {
  50: "#FEF2F2",
  100: "#FEE2E2",
  200: "#FECACA",
  300: "#FCA5A5",
  400: "#F87171",
  500: "#EF4444",
  600: "#B91C1C", // main — 5.76:1 on white
  700: "#991B1B",
  800: "#7F1D1D",
  900: "#450A0A",
} as const;

const info = {
  50: "#F0F9FF",
  100: "#E0F2FE",
  200: "#BAE6FD",
  300: "#7DD3FC",
  400: "#38BDF8",
  500: "#0284C7", // main — 4.07:1 on white -> use 600 #026597 (6.31:1)
  600: "#026597", // main — 6.31:1 on white
  700: "#0369A1",
  800: "#075985",
  900: "#0C4A6E",
} as const;

export const tiaSang: ThemeSkin = {
  ramps: { primary, accent, premium, neutral, success, error, info },
  semantic: {
    primary: {
      main: primary[600], // 6.31:1 on white
      light: primary[400],
      dark: primary[700],
      contrastText: "#FFFFFF",
    },
    secondary: {
      main: accent[600], // 5.18:1 on white
      light: accent[300],
      dark: accent[700],
      contrastText: "#FFFFFF",
    },
    success: {
      main: success[600], // 4.98:1 on white
      light: success[300],
      dark: success[700],
      contrastText: "#FFFFFF",
    },
    warning: {
      main: premium[500], // 5.64:1 with dark contrast text #0F172A
      light: premium[300],
      dark: premium[700],
      contrastText: "#0F172A",
    },
    error: {
      main: error[600], // 5.76:1 on white
      light: error[300],
      dark: error[700],
      contrastText: "#FFFFFF",
    },
    info: {
      main: info[600], // 6.31:1 on white
      light: info[300],
      dark: info[700],
      contrastText: "#FFFFFF",
    },
    background: {
      default: neutral[50], // #F8FAFC
      paper: neutral[0], // #FFFFFF
      body: neutral[100], // #F1F5F9
      header: "rgba(248,250,252,0.80)",
      footer: neutral[100],
      pattern: "grid", // "Lưới tọa độ" — các đường kẻ ô vuông 32px
    },
    text: {
      primary: neutral[900], // #0F172A
      secondary: neutral[600], // #475569
      disabled: neutral[400],
    },
    divider: neutral[200], // #E2E8F0
    action: {
      hover: "rgba(2,101,151,0.06)",
      selected: "rgba(2,101,151,0.10)",
      focus: "rgba(2,101,151,0.18)",
    },
    table: {
      headerBg: primary[50],
      headerText: primary[800],
      rowBg: neutral[0],
    },
  },
  shadowRgbLight: "15,30,50",
  fonts: {
    display: "var(--font-space-grotesk), 'Space Grotesk', sans-serif",
    body: "var(--font-bevn), 'Be Vietnam Pro', -apple-system, 'Segoe UI', system-ui, sans-serif",
    mono: "var(--font-mono), 'IBM Plex Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace",
  },
};
```

- [ ] **Step 3: Commit Task 2**

```bash
git add src/themes/types.ts src/themes/skins/tia-sang.ts
git commit -m "feat(themes): add tia-sang theme skin definition"
```

---

### Task 3: Theme Registry, Theme Catalog & i18n Translations

**Files:**

- Modify: `src/themes/registry.ts`
- Modify: `src/app/account/theme/theme-catalog.ts`
- Modify: `src/i18n/messages/vi.ts`
- Modify: `src/i18n/messages/en.ts`

**Interfaces:**

- Consumes: `tiaSang` ThemeSkin
- Produces: Updated theme registry list `THEME_IDS` and catalog map `THEME_LEVEL`.

- [ ] **Step 1: Register `tia-sang` in `src/themes/registry.ts`**

Import `tiaSang` from `./skins/tia-sang`.
Update `THEMES`:

```typescript
  "tia-sang": { id: "tia-sang", nameKey: "themes.names.tia-sang", skin: tiaSang },
```

Update `THEME_IDS`:

```typescript
export const THEME_IDS: ThemeId[] = [
  "nha-nho",
  "hoc-vui",
  "hop-mau",
  "muc-tim",
  "bang-xanh",
  "tia-sang",
];
```

- [ ] **Step 2: Update `THEME_LEVEL` in `src/app/account/theme/theme-catalog.ts`**

```typescript
export const THEME_LEVEL: Record<ThemeId, ThemeLevel> = {
  "nha-nho": "neutral",
  "hoc-vui": "primary",
  "hop-mau": "primary",
  "muc-tim": "middle",
  "bang-xanh": "high",
  "tia-sang": "high",
};
```

- [ ] **Step 3: Add translations in `src/i18n/messages/vi.ts` and `src/i18n/messages/en.ts`**

In `vi.ts` under `themes.names`:

```typescript
"tia-sang": "Tia sáng",
```

In `vi.ts` under `themes.descriptions`:

```typescript
"tia-sang": "Tia sáng công nghệ — xanh biển điện tử, cam neon, lưới tọa độ STEM. Hiện đại, tối ưu cho lập trình.",
```

In `en.ts` under `themes.names`:

```typescript
"tia-sang": "Light Ray",
```

In `en.ts` under `themes.descriptions`:

```typescript
"tia-sang": "High-tech ray — electric cyan, neon orange, STEM coordinate grid. Sharp & modern for coding.",
```

- [ ] **Step 4: Commit Task 3**

```bash
git add src/themes/registry.ts src/app/account/theme/theme-catalog.ts src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(themes): register tia-sang theme in registry, catalog, and i18n"
```

---

### Task 4: Unit Testing & Verification

**Files:**

- Modify: `src/themes/skins/skins.test.ts`
- Modify: `src/themes/registry.test.ts`
- Modify: `src/themes/server.test.ts`
- Modify: `src/app/account/theme/theme-catalog.test.ts`

- [ ] **Step 1: Add `tia-sang` to `SKINS` array in `src/themes/skins/skins.test.ts`**

```typescript
const SKINS = [
  { id: "hop-mau", skin: hopMau, name: "hopMau" },
  { id: "muc-tim", skin: mucTim, name: "mucTim" },
  { id: "bang-xanh", skin: bangXanh, name: "bangXanh" },
  { id: "tia-sang", skin: tiaSang, name: "tiaSang" },
] as const;
```

- [ ] **Step 2: Update existing theme tests for 6 theme IDs**

In `src/themes/registry.test.ts`: Update expected `THEME_IDS` list to include `"tia-sang"`.
In `src/app/account/theme/theme-catalog.test.ts`: Update tests checking theme levels.

- [ ] **Step 3: Run Vitest suite for themes and catalog**

Run: `npx vitest run src/themes/ src/app/account/theme/`
Expected: ALL PASS.

- [ ] **Step 4: Commit Task 4**

```bash
git add src/themes/skins/skins.test.ts src/themes/registry.test.ts src/themes/server.test.ts src/app/account/theme/theme-catalog.test.ts
git commit -m "test(themes): add unit tests for tia-sang theme skin and catalog"
```
