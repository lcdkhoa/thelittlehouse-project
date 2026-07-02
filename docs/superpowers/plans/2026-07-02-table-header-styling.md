# ModernTable Header & Row Styling Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Color the Table Header of the generic `ModernTable` component with a custom Spark Amber Tint theme color, and set the Table Rows background to Solid Paper background, integrated into the shared MUI theme.

**Architecture:** Extend the theme colors in `src/styles/color.ts` with custom `table` properties. Augment the MUI `@mui/material/styles` module types in `src/styles/theme.ts` to register `theme.palette.table`. Apply these theme palette colors inside `src/components/ModernTable/index.tsx` for consistent, theme-aware table header and cell rendering.

**Tech Stack:** Next.js 16, React 19, MUI 9, TypeScript.

## Global Constraints

- Do not hardcode colors; pull from `theme.palette.table.*`.
- Ensure all 3 states of `ModernTable` (loading, empty, data) utilize the exact same header styles to prevent layout shifts/flicker.
- Keep the project build (`npm run build`) and lint (`npm run lint`) green.

---

### Task 1: Update Theme and Palette Configurations

**Files:**

- Modify: [color.ts](file:///d:/personal_repo/littlehouse-project/src/styles/color.ts)
- Modify: [theme.ts](file:///d:/personal_repo/littlehouse-project/src/styles/theme.ts)

**Interfaces:**

- Consumes: Existing MUI theme hooks & types.
- Produces: `theme.palette.table` with properties `headerBg`, `headerText`, and `rowBg`.

- [ ] **Step 1: Add custom colors in `src/styles/color.ts`**
      Add the custom `table` block to both `light` and `dark` configuration objects in [color.ts](file:///d:/personal_repo/littlehouse-project/src/styles/color.ts).

  Light Mode colors:

  ```typescript
  table: {
    headerBg: "#FFF5EC",      // tokens.amber[50]
    headerText: "#8A4214",    // tokens.amber[800]
    rowBg: "#FFFFFF",
  }
  ```

  Dark Mode colors:

  ```typescript
  table: {
    headerBg: "#2C2018",      // custom dark amber
    headerText: "#FFE7D2",    // tokens.amber[100]
    rowBg: "#181A2E",
  }
  ```

- [ ] **Step 2: Add module augmentation and map palette in `src/styles/theme.ts`**
      Add module augmentation for `@mui/material/styles` in [theme.ts](file:///d:/personal_repo/littlehouse-project/src/styles/theme.ts) so typescript can resolve `theme.palette.table`:

  ```typescript
  declare module "@mui/material/styles" {
    interface Palette {
      table: {
        headerBg: string;
        headerText: string;
        rowBg: string;
      };
    }
    interface PaletteOptions {
      table?: {
        headerBg?: string;
        headerText?: string;
        rowBg?: string;
      };
    }
  }
  ```

  Map the new palette property under `createCustomTheme`:

  ```typescript
  table: mode === "light" ? color.light.table : color.dark.table,
  ```

- [ ] **Step 3: Verify the theme compiles**
      Run `npm run build` or `npx tsc` on the workspace to verify there are no compilation or type errors in the modified theme files.

- [ ] **Step 4: Commit**
  ```bash
  git add src/styles/color.ts src/styles/theme.ts
  git commit -m "theme: add custom table palette properties with type augmentation"
  ```

---

### Task 2: Apply Theme Colors to ModernTable Component

**Files:**

- Modify: [index.tsx](file:///d:/personal_repo/littlehouse-project/src/components/ModernTable/index.tsx)

**Interfaces:**

- Consumes: Custom `theme.palette.table` values.
- Produces: Styled header and row cells in `ModernTable` across loading, empty, and data states.

- [ ] **Step 1: Style loading state headers in `src/components/ModernTable/index.tsx`**
      Modify the `TableCell`s in the `loading` state to use theme-based header styles:

  ```typescript
  sx={{
    fontWeight: 600,
    width: col.width,
    backgroundColor: (theme) => theme.palette.table.headerBg,
    color: (theme) => theme.palette.table.headerText,
  }}
  ```

  Also set background of the outer `Box` container to `theme.palette.table.rowBg` to establish the solid card styling.

- [ ] **Step 2: Style empty state headers in `src/components/ModernTable/index.tsx`**
      Apply the exact same styling to the empty state header `TableCell`s and outer `Box` container.

- [ ] **Step 3: Style data state headers and table container in `src/components/ModernTable/index.tsx`**
      Apply the styles to the main `TableContainer` and `TableCell`s:
  - TableContainer: `backgroundColor: (theme) => theme.palette.table.rowBg`
  - TableCell (in TableHead):
    ```typescript
    sx={{
      fontWeight: 600,
      width: col.width,
      backgroundColor: (theme) => theme.palette.table.headerBg,
      color: (theme) => theme.palette.table.headerText,
    }}
    ```

- [ ] **Step 4: Commit**
  ```bash
  git add src/components/ModernTable/index.tsx
  git commit -m "feat(ModernTable): style table header and container using custom theme colors"
  ```

---

### Task 3: Build, Format, and Verification

**Files:**

- None (verify workspace integrity)

- [ ] **Step 1: Check code formatting**
      Run: `npm run format`
      Expected: Code formatted successfully.

- [ ] **Step 2: Run ESLint**
      Run: `npm run lint`
      Expected: PASS with zero lint errors.

- [ ] **Step 3: Run production build**
      Run: `npm run build`
      Expected: Successful compilation without type or bundler errors.

- [ ] **Step 4: Commit clean up**
      Commit any formatting adjustments if Prettier modified any files.
