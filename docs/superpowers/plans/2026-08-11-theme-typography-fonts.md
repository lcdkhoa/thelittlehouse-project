# Theme Typography & Font Union Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Configure Google Fonts for each theme skin (`hoc-vui`, `bang-xanh`, `muc-tim`, `hop-mau`) with 100% verified Vietnamese subset support (`Comfortaa`, `Roboto Slab`, `Literata`, `Baloo 2`, `Be Vietnam Pro`, `Nunito`, `IBM Plex Mono`).

**Architecture:** Add static `next/font/google` instances in `src/app/layout.tsx` for `Comfortaa`, `Roboto_Slab`, and `Literata` with `subsets: ["latin", "vietnamese"]`. Expose stable CSS variables (`--font-comfortaa`, `--font-roboto-slab`, `--font-literata`) attached to `<html>` via `ALL_FONT_CLASSES`. Update theme skin font stacks in `src/brands/hoc-vui.ts`, `src/themes/skins/bang-xanh.ts`, and `src/themes/skins/muc-tim.ts`.

**Tech Stack:** Next.js 16 (`next/font/google`), MUI 9, TypeScript, Vitest.

## Global Constraints

- Every font declaration MUST include `subsets: ["latin", "vietnamese"]`.
- Fonts MUST be exposed via stable `--font-*` CSS variables in `src/app/layout.tsx`.
- App remains light-only (D-157).
- All tests in `npm run test` MUST pass without regressions.

---

### Task 1: Declare Google Font Union in `src/app/layout.tsx`

**Files:**

- Modify: `src/app/layout.tsx:1-55`

**Interfaces:**

- Consumes: `next/font/google` (`Comfortaa`, `Roboto_Slab`, `Literata`, `Baloo_2`, `Be_Vietnam_Pro`, `Nunito`, `IBM_Plex_Mono`)
- Produces: CSS variables `--font-comfortaa`, `--font-roboto-slab`, `--font-literata` and updated `ALL_FONT_CLASSES` string attached to `<html>`.

- [ ] **Step 1: Update font imports and declarations in layout.tsx**

In `src/app/layout.tsx`, import `Comfortaa`, `Roboto_Slab`, and `Literata` from `"next/font/google"`.

Add declarations:

```typescript
const fontComfortaa = Comfortaa({
  subsets: ["latin", "vietnamese"],
  weight: ["600", "700"],
  variable: "--font-comfortaa",
  display: "swap",
});
const fontRobotoSlab = Roboto_Slab({
  subsets: ["latin", "vietnamese"],
  weight: ["600", "700"],
  variable: "--font-roboto-slab",
  display: "swap",
});
const fontLiterata = Literata({
  subsets: ["latin", "vietnamese"],
  weight: ["600", "700"],
  variable: "--font-literata",
  display: "swap",
});
```

Update `ALL_FONT_CLASSES`:

```typescript
const ALL_FONT_CLASSES = `${fontBaloo2.variable} ${fontBeVn.variable} ${fontNunito.variable} ${fontComfortaa.variable} ${fontRobotoSlab.variable} ${fontLiterata.variable} ${monoFont.variable}`;
```

- [ ] **Step 2: Verify application builds**

Run: `npm run build`
Expected: Successful Next.js build without font configuration errors.

- [ ] **Step 3: Commit Task 1**

```bash
git add src/app/layout.tsx
git commit -m "feat(typography): add Comfortaa, Roboto Slab, Literata font union to layout.tsx"
```

---

### Task 2: Update Theme Skin Font Stacks

**Files:**

- Modify: `src/brands/hoc-vui.ts:100-110`
- Modify: `src/themes/skins/bang-xanh.ts:169-174`
- Modify: `src/themes/skins/muc-tim.ts:169-174`

**Interfaces:**

- Consumes: CSS variables `--font-comfortaa`, `--font-roboto-slab`, `--font-literata`
- Produces: `ThemeSkin.fonts` and `BrandConfig.fonts` records pointing to custom display fonts.

- [ ] **Step 1: Update `src/brands/hoc-vui.ts` font stack**

Update `hocVui.fonts`:

```typescript
  fonts: {
    display: "var(--font-comfortaa), 'Comfortaa', var(--font-baloo2), cursive, sans-serif",
    body: "var(--font-nunito), 'Nunito', system-ui, sans-serif",
    mono: "var(--font-mono), 'IBM Plex Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace",
  },
```

- [ ] **Step 2: Update `src/themes/skins/bang-xanh.ts` font stack**

Update `bangXanh.fonts`:

```typescript
  fonts: {
    display: "var(--font-roboto-slab), 'Roboto Slab', serif",
    body: "var(--font-bevn), 'Be Vietnam Pro', -apple-system, 'Segoe UI', system-ui, sans-serif",
    mono: "var(--font-mono), 'IBM Plex Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace",
  },
```

- [ ] **Step 3: Update `src/themes/skins/muc-tim.ts` font stack**

Update `mucTim.fonts`:

```typescript
  fonts: {
    display: "var(--font-literata), 'Literata', serif",
    body: "var(--font-bevn), 'Be Vietnam Pro', -apple-system, 'Segoe UI', system-ui, sans-serif",
    mono: "var(--font-mono), 'IBM Plex Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace",
  },
```

- [ ] **Step 4: Commit Task 2**

```bash
git add src/brands/hoc-vui.ts src/themes/skins/bang-xanh.ts src/themes/skins/muc-tim.ts
git commit -m "feat(typography): update font stacks for hoc-vui, bang-xanh, and muc-tim skins"
```

---

### Task 3: Unit Tests for Theme Skin Font Stacks

**Files:**

- Modify: `src/themes/skins/skins.test.ts`

**Interfaces:**

- Consumes: Theme skins `hopMau`, `mucTim`, `bangXanh`
- Produces: Test verification of font stack CSS variable declarations.

- [ ] **Step 1: Write unit tests in `src/themes/skins/skins.test.ts`**

Add test assertions verifying font stacks:

```typescript
describe("Theme Skin Font Stacks", () => {
  it("each skin defines display, body, and mono font stacks referencing CSS variables", () => {
    for (const { skin, name } of SKINS) {
      expect(skin.fonts.display, `${name} display font missing var`).toContain("var(--font-");
      expect(skin.fonts.body, `${name} body font missing var`).toContain("var(--font-");
      expect(skin.fonts.mono, `${name} mono font missing var`).toContain("var(--font-");
    }
  });

  it("bang-xanh uses roboto-slab display font", () => {
    expect(bangXanh.fonts.display).toContain("var(--font-roboto-slab)");
  });

  it("muc-tim uses literata display font", () => {
    expect(mucTim.fonts.display).toContain("var(--font-literata)");
  });
});
```

- [ ] **Step 2: Run Vitest test suite**

Run: `npx vitest run src/themes/skins/skins.test.ts src/brands/registry.test.ts`
Expected: PASS all tests.

- [ ] **Step 3: Commit Task 3**

```bash
git add src/themes/skins/skins.test.ts
git commit -m "test(typography): add unit tests for theme skin font stacks"
```
