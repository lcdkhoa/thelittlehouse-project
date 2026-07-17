# Teacher Theme Selection ("Bộ giao diện") Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let Premium+ teachers pick a visual **theme skin** from the avatar menu, re-skinning their `/teach` studio and their courses (overview + player) — without touching brand identity.

**Architecture:** Introduce a skin-only `Theme` concept (`src/themes/`) reusing the existing brand skin data. Skins are applied to a subtree by overriding MUI CSS variables on a `SkinThemeProvider` wrapper. The choice persists on `User.themePreset` (a Better Auth additional field) and is resolved server-side, fail-closed on the owner's tier.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9 (Emotion, cssVariables mode), Prisma 7, Better Auth, Vitest + RTL.

## Global Constraints

- **Skin ≠ identity.** A theme swaps only color + font + shadow + shape. Site name, logo, favicon, billing, email, and the platform header/catalog/account/admin/landing keep the **host brand** (D-154). Never change identity here.
- **Authoritative gate is at RENDER time**, on the course **owner's** effective tier (`/teach` uses the current teacher's tier). The set-time gate is best-effort UX only. Feature key: `FEATURES.CUSTOMIZE_APPEARANCE` (premium+). `effectiveTier(tier, tierExpiresAt, new Date())` from `src/lib/subscription-core.ts`; `hasFeatureForTier(tier, key)` from `src/lib/entitlements.ts`.
- **Switcher visibility:** teachers + admins only; **never students**.
- **Theme display names (i18n, short):** `nha-nho` → "Nhà nhỏ", `hoc-vui` → "Học vui". Plus a "Mặc định (theo nền tảng)" option mapping to `null`.
- **i18n hard rule:** every user-facing string goes through i18n in **both** `src/i18n/messages/vi.ts` and `en.ts`. Never hardcode copy.
- **Fonts:** load the **union** of theme fonts at root; each font gets a stable per-font CSS variable.
- **Write-route contract:** `jsonOk`/`jsonError` + `handleApiError`, zod validation in `src/lib/validation.ts`, `runtime="nodejs"` + `dynamic="force-dynamic"`, auth via `requireAuth`/`requirePermission`.
- **MUI 9:** style via `sx` (no system props). Reuse shared `Modern*` components; do not fork near-duplicates.
- Keep `npm run lint` and `npm run build` green. Run tests with `npx vitest run <path>`.

---

### Task 1: Theme skin registry (`src/themes/`)

**Files:**

- Create: `src/themes/types.ts`
- Create: `src/themes/registry.ts`
- Test: `src/themes/registry.test.ts`

**Interfaces:**

- Consumes: `BrandConfig` (`src/brands/types.ts`), `nhaNho` (`src/brands/nha-nho.ts`), `hocVui` (`src/brands/hoc-vui.ts`), `DEFAULT_BRAND_ID` (`src/brands/registry.ts`).
- Produces:
  - `type ThemeId = "nha-nho" | "hoc-vui"`
  - `type ThemeSkin = Pick<BrandConfig, "ramps" | "semantic" | "shadowRgbLight" | "fonts">`
  - `interface ThemeMeta { id: ThemeId; nameKey: string; skin: ThemeSkin }`
  - `const THEMES: Record<ThemeId, ThemeMeta>`, `const THEME_IDS: ThemeId[]`
  - `function isThemeId(v: unknown): v is ThemeId`
  - `function getThemeSkin(id?: string | null): ThemeSkin` (unknown/null → default brand skin)
  - `function resolveSkinId(args: { themePreset: string | null | undefined; canUse: boolean; hostBrandId: string }): string` — returns `themePreset` when `isThemeId(themePreset) && canUse`, else `hostBrandId`.

- [ ] **Step 1: Write the failing test**

```ts
// src/themes/registry.test.ts
import { describe, expect, it } from "vitest";
import { getThemeSkin, isThemeId, resolveSkinId, THEME_IDS, THEMES } from "./registry";

describe("theme registry", () => {
  it("exposes both v1 themes with skin data", () => {
    expect(THEME_IDS).toEqual(["nha-nho", "hoc-vui"]);
    expect(THEMES["hoc-vui"].skin.semantic.primary.main).toBe("#2563EB");
    expect(THEMES["nha-nho"].skin.semantic.primary.main).toBe("#1F5C43");
  });

  it("isThemeId narrows only known ids", () => {
    expect(isThemeId("hoc-vui")).toBe(true);
    expect(isThemeId("nope")).toBe(false);
    expect(isThemeId(null)).toBe(false);
  });

  it("getThemeSkin falls back to the default brand skin", () => {
    expect(getThemeSkin("hoc-vui").semantic.primary.main).toBe("#2563EB");
    expect(getThemeSkin(undefined).semantic.primary.main).toBe("#1F5C43"); // nha-nho default
  });

  it("resolveSkinId is fail-closed on entitlement", () => {
    expect(resolveSkinId({ themePreset: "hoc-vui", canUse: true, hostBrandId: "nha-nho" })).toBe(
      "hoc-vui",
    );
    expect(resolveSkinId({ themePreset: "hoc-vui", canUse: false, hostBrandId: "nha-nho" })).toBe(
      "nha-nho",
    );
    expect(resolveSkinId({ themePreset: null, canUse: true, hostBrandId: "hoc-vui" })).toBe(
      "hoc-vui",
    );
    expect(resolveSkinId({ themePreset: "garbage", canUse: true, hostBrandId: "nha-nho" })).toBe(
      "nha-nho",
    );
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/themes/registry.test.ts`
Expected: FAIL — cannot find module `./registry`.

- [ ] **Step 3: Write `src/themes/types.ts`**

```ts
// ─── Theme skin — the visual-only subset of a brand (D-181) ───────────────────
// A "theme" is a swappable SKIN (color + font + shadow + shape), decoupled from
// host-resolved brand IDENTITY (name/logo/billing — src/brands). Client-safe.
import type { BrandConfig } from "@/brands/types";

export type ThemeId = "nha-nho" | "hoc-vui";

/** Only the fields the MUI theme + CSS-var layer read — never identity fields. */
export type ThemeSkin = Pick<BrandConfig, "ramps" | "semantic" | "shadowRgbLight" | "fonts">;

export interface ThemeMeta {
  id: ThemeId;
  /** i18n key for the SHORT display name (e.g. "Nhà nhỏ"), distinct from siteName. */
  nameKey: string;
  skin: ThemeSkin;
}
```

- [ ] **Step 4: Write `src/themes/registry.ts`**

```ts
// ─── Theme registry + skin resolution (D-181) ────────────────────────────────
// v1 themes reuse the two brands' skin data (no duplication). Adding a theme
// later = one entry here (+ its i18n name + fonts in the union at layout.tsx).
import { hocVui } from "@/brands/hoc-vui";
import { nhaNho } from "@/brands/nha-nho";
import { DEFAULT_BRAND_ID } from "@/brands/registry";
import type { ThemeId, ThemeMeta, ThemeSkin } from "./types";

const skinOf = (b: typeof nhaNho): ThemeSkin => ({
  ramps: b.ramps,
  semantic: b.semantic,
  shadowRgbLight: b.shadowRgbLight,
  fonts: b.fonts,
});

export const THEMES: Record<ThemeId, ThemeMeta> = {
  "nha-nho": { id: "nha-nho", nameKey: "themes.names.nha-nho", skin: skinOf(nhaNho) },
  "hoc-vui": { id: "hoc-vui", nameKey: "themes.names.hoc-vui", skin: skinOf(hocVui) },
};

export const THEME_IDS: ThemeId[] = ["nha-nho", "hoc-vui"];

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === "string" && value in THEMES;
}

/** Skin by id; unknown/null → the default brand's skin. */
export function getThemeSkin(id?: string | null): ThemeSkin {
  return isThemeId(id) ? THEMES[id].skin : THEMES[DEFAULT_BRAND_ID as ThemeId].skin;
}

/** Authoritative resolver: the chosen theme only wins when the tier may use it. */
export function resolveSkinId(args: {
  themePreset: string | null | undefined;
  canUse: boolean;
  hostBrandId: string;
}): string {
  const { themePreset, canUse, hostBrandId } = args;
  return isThemeId(themePreset) && canUse ? themePreset : hostBrandId;
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/themes/registry.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 6: Commit**

```bash
git add src/themes/types.ts src/themes/registry.ts src/themes/registry.test.ts
git commit -m "feat(theme): skin-only theme registry + fail-closed resolver"
```

---

### Task 2: Refactor `theme.ts` to build from a skin

**Files:**

- Modify: `src/styles/theme.ts` (extract `buildSkinTheme`, add `createThemeSkin`, keep `createBrandTheme` as a wrapper)
- Modify: `src/styles/semantic.ts:22` (accept a skin, not a full brand)
- Test: `src/styles/theme.test.ts`

**Interfaces:**

- Consumes: `ThemeSkin`, `getThemeSkin`, `THEMES`, `getBrand` (`src/brands/registry.ts`).
- Produces:
  - `function buildSkinTheme(skin: ThemeSkin): Theme`
  - `function createThemeSkin(themeId?: string | null): Theme` (memoized per id)
  - `function createBrandTheme(brandId?: string | null): Theme` (unchanged signature; now delegates)
  - `semanticCssVars(skin: Pick<BrandConfig,"semantic"|"ramps"|"shadowRgbLight">): Record<string,string>` (widened param — brands still pass, since `BrandConfig` satisfies it)

- [ ] **Step 1: Write the failing test**

```ts
// src/styles/theme.test.ts
import { describe, expect, it } from "vitest";
import { createBrandTheme, createThemeSkin } from "./theme";

describe("skin themes", () => {
  it("createThemeSkin resolves a skin's primary into the palette", () => {
    const t = createThemeSkin("hoc-vui");
    expect(t.colorSchemes.light.palette.primary.main).toBe("#2563EB");
  });

  it("createBrandTheme still matches its brand skin (zero visual diff)", () => {
    const brand = createBrandTheme("nha-nho");
    const skin = createThemeSkin("nha-nho");
    expect(brand.colorSchemes.light.palette.primary.main).toBe(
      skin.colorSchemes.light.palette.primary.main,
    );
  });

  it("memoizes per id", () => {
    expect(createThemeSkin("hoc-vui")).toBe(createThemeSkin("hoc-vui"));
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/styles/theme.test.ts`
Expected: FAIL — `createThemeSkin` is not exported.

- [ ] **Step 3: Widen `semanticCssVars` param in `src/styles/semantic.ts`**

Change the signature at line 22 (behavior identical — it already reads only `semantic`/`ramps`/`shadowRgbLight`):

```ts
import type { BrandConfig } from "@/brands/types";
// ...
export function semanticCssVars(
  brand: Pick<BrandConfig, "semantic" | "ramps" | "shadowRgbLight">,
): Record<string, string> {
```

- [ ] **Step 4: Refactor `src/styles/theme.ts`**

Replace `buildBrandTheme(brand: BrandConfig)` with a skin-based builder and thin wrappers. In `buildPalette`/`buildTypography`/`buildShadows`, read from a `ThemeSkin` (they already only touch `semantic`/`ramps`/`fonts`/`shadowRgbLight`). Concretely:

```ts
import { getThemeSkin } from "@/themes/registry";
import type { ThemeId, ThemeSkin } from "@/themes/types";
import { getBrand } from "@/brands/registry";
// ...
// rename param brand -> skin in buildTypography(skin: ThemeSkin), buildPalette(skin: ThemeSkin)
// and change the CssBaseline :root line to use the skin:
//   ":root": { ...richColorVars(), ...semanticCssVars(skin) },

function buildSkinTheme(skin: ThemeSkin): Theme {
  return createTheme({
    cssVariables: true,
    colorSchemes: { light: { palette: buildPalette(skin) } },
    typography: buildTypography(skin),
    shape: { borderRadius: radius.md },
    shadows: buildShadows(),
    components: {
      /* unchanged component block, but the MuiCssBaseline :root uses
         ...semanticCssVars(skin) instead of (brand) */
    },
  });
}

const skinThemeCache = new Map<string, Theme>();

/** MUI theme for a THEME id (unknown → default brand skin). Memoized. */
export function createThemeSkin(themeId?: string | null): Theme {
  const key = String(themeId ?? "default");
  let theme = skinThemeCache.get(key);
  if (!theme) {
    theme = buildSkinTheme(getThemeSkin(themeId));
    skinThemeCache.set(key, theme);
  }
  return theme;
}

/** MUI theme for a BRAND id — now delegates to the brand's skin. */
export function createBrandTheme(brandId?: string | null): Theme {
  const brand = getBrand(brandId);
  return createThemeSkin(brand.id); // brand id === theme id for the two v1 brands
}
```

> Note: brand ids and theme ids coincide for the two v1 brands, so `createBrandTheme` reuses the same cache. `appTheme` / `DISPLAY_FONT_FAMILY` exports stay as-is.

- [ ] **Step 5: Run tests + typecheck**

Run: `npx vitest run src/styles/theme.test.ts && npx tsc --noEmit`
Expected: PASS; no type errors.

- [ ] **Step 6: Commit**

```bash
git add src/styles/theme.ts src/styles/semantic.ts src/styles/theme.test.ts
git commit -m "refactor(theme): build MUI theme from a skin; createThemeSkin + brand wrapper"
```

---

### Task 3: Load the union of theme fonts

**Files:**

- Modify: `src/app/layout.tsx:1-63,88` (declare all fonts with per-font variables; attach all classes)
- Modify: `src/brands/nha-nho.ts:192-196` and `src/brands/hoc-vui.ts:196-200` (font stacks reference per-font vars)
- Modify (grep + fix any references): `src/styles/css/*` if `--font-display/--font-body/--font-mono` are consumed there.

**Interfaces:**

- Produces: global CSS vars `--font-baloo2`, `--font-bevn`, `--font-nunito`, `--font-mono` present on `<html>` for every request.

- [ ] **Step 1: Grep for existing font-var consumers**

Run: `git grep -n -- "--font-display\|--font-body\|--font-mono" src/`
Expected: note every hit (theme.ts reads `brand.fonts`; CSS files may reference the aliases). Keep the three aliases working by having each skin's stacks set them via `skinCssVars` (Task 4) and the host set them at `:root` (below).

- [ ] **Step 2: Rewrite the font declarations in `src/app/layout.tsx`**

```tsx
import { Baloo_2, Be_Vietnam_Pro, IBM_Plex_Mono, Nunito } from "next/font/google";

// Union of all theme fonts — each behind a STABLE per-font variable so any skin
// can reference the exact family it needs at runtime (D-181). All classes are
// attached to <html> for every request (a deliberate, scoped reversal of the
// D-154 "inactive brand fonts never download" optimization — the set is small).
const fontBaloo2 = Baloo_2({
  subsets: ["latin", "vietnamese"],
  weight: ["600", "700", "800"],
  variable: "--font-baloo2",
  display: "swap",
});
const fontBeVn = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-bevn",
  display: "swap",
});
const fontNunito = Nunito({
  subsets: ["latin", "vietnamese"],
  variable: "--font-nunito",
  display: "swap",
});
const monoFont = IBM_Plex_Mono({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

const ALL_FONT_CLASSES = `${fontBaloo2.variable} ${fontBeVn.variable} ${fontNunito.variable} ${monoFont.variable}`;
```

Delete the old `nhaNhoDisplay/nhaNhoBody/hocVuiDisplay/hocVuiBody` declarations and the `FONT_CLASSES` map.

- [ ] **Step 3: Attach all classes on `<html>` (line 88)**

```tsx
<html lang={locale} className={ALL_FONT_CLASSES} data-brand={brand.id}>
```

- [ ] **Step 4: Point each brand's font stacks at the per-font vars**

`src/brands/nha-nho.ts` (`fonts`):

```ts
fonts: {
  display: "var(--font-baloo2), 'Baloo 2', system-ui, sans-serif",
  body: "var(--font-bevn), 'Be Vietnam Pro', -apple-system, 'Segoe UI', system-ui, sans-serif",
  mono: "var(--font-mono), 'IBM Plex Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace",
},
```

`src/brands/hoc-vui.ts` (`fonts`):

```ts
fonts: {
  display: "var(--font-baloo2), 'Baloo 2', 'Nunito', system-ui, sans-serif",
  body: "var(--font-nunito), 'Nunito', -apple-system, 'Segoe UI', system-ui, sans-serif",
  mono: "var(--font-mono), 'IBM Plex Mono', ui-monospace, 'SFMono-Regular', Menlo, monospace",
},
```

- [ ] **Step 5: Fix any `--font-display/body/mono` CSS consumers found in Step 1**

For each CSS file that referenced `--font-body`/`--font-display`/`--font-mono`, leave them — they are still emitted at `:root` by the host theme (`buildTypography` sets `fontFamily` from the skin, and `skinCssVars` in Task 4 re-emits `--font-display/body/mono` per subtree). No change needed unless a hit references a now-removed variable name; if so, repoint it to the appropriate per-font var.

- [ ] **Step 6: Verify build + visual smoke**

Run: `npm run build`
Expected: build succeeds. Then `npm run dev`, open `/` (default brand) — display font = Baloo 2, body = Be Vietnam Pro, unchanged from before.

- [ ] **Step 7: Commit**

```bash
git add src/app/layout.tsx src/brands/nha-nho.ts src/brands/hoc-vui.ts
git commit -m "feat(theme): load union of theme fonts behind stable per-font vars"
```

---

### Task 4: `skinCssVars` generator + `SkinThemeProvider` (subtree re-skin)

**Files:**

- Create: `src/themes/skin-css-vars.ts`
- Create: `src/themes/SkinThemeProvider.tsx`
- Test: `src/themes/skin-css-vars.test.ts`

**Interfaces:**

- Consumes: `createThemeSkin` (Task 2), `getThemeSkin`, `semanticCssVars`.
- Produces:
  - `function skinCssVars(themeId?: string | null): Record<string, string>` — the full CSS-variable override map for a subtree: MUI palette vars (from the skin's theme) + `--lh-*` (semantic) + `--font-display/--font-body/--font-mono` aliases.
  - `SkinThemeProvider({ skinId, children }: { skinId: string; children: ReactNode })` — client component.

**⚠️ Spike first (Step 0).** Verify how MUI emits palette CSS variables for a `cssVariables` theme so `skinCssVars` produces parity names. Two candidate sources; pick whichever the spike confirms:

- (A) `createThemeSkin(id).generateStyleSheets()` → inspect the returned objects for `--mui-palette-*` entries (preferred — guarantees name/channel parity).
- (B) Walk `theme.colorSchemes.light.palette` and emit `--mui-palette-<color>-<key>` yourself (fallback).

- [ ] **Step 0 (spike): Confirm the MUI variable source**

Add a temporary script `scratch-skin.mjs` (or a throwaway test) that logs `createThemeSkin("hoc-vui").generateStyleSheets()` and assert it contains a `--mui-palette-primary-main` = `#2563EB`. Record the exact object shape (array of `{ selector: { cssVar: value } }`) in a comment at the top of `skin-css-vars.ts`. Delete the scratch file. If (A) yields the vars, implement with it; else implement (B).

- [ ] **Step 1: Write the failing test**

```ts
// src/themes/skin-css-vars.test.ts
import { describe, expect, it } from "vitest";
import { skinCssVars } from "./skin-css-vars";

describe("skinCssVars", () => {
  it("emits MUI palette + --lh + font vars for a skin", () => {
    const v = skinCssVars("hoc-vui");
    expect(v["--mui-palette-primary-main"]).toBe("#2563EB");
    expect(v["--lh-action-primary"]).toBe("#2563EB");
    expect(v["--font-body"]).toContain("--font-nunito");
  });

  it("default skin matches the host brand action color", () => {
    expect(skinCssVars("nha-nho")["--lh-action-primary"]).toBe("#1F5C43");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/themes/skin-css-vars.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `src/themes/skin-css-vars.ts` (approach A shown)**

```ts
// ─── Per-subtree CSS-variable override for a theme skin (D-181) ───────────────
// The app runs MUI cssVariables mode (vars at :root). To re-skin a SUBTREE we
// redefine those vars on a wrapper (see SkinThemeProvider) — exactly the
// "scoped runtime override" hook theme.ts anticipates. generateStyleSheets()
// shape confirmed by spike: Array<Record<selector, Record<cssVar, value>>>.
import { semanticCssVars } from "@/styles/semantic";
import { createThemeSkin } from "@/styles/theme";
import { getThemeSkin } from "./registry";

function muiPaletteVars(themeId?: string | null): Record<string, string> {
  const sheets = createThemeSkin(themeId).generateStyleSheets();
  const out: Record<string, string> = {};
  for (const sheet of sheets) {
    for (const selector of Object.keys(sheet)) {
      const block = (sheet as Record<string, Record<string, string>>)[selector];
      for (const [k, val] of Object.entries(block)) {
        if (k.startsWith("--mui-")) out[k] = val;
      }
    }
  }
  return out;
}

const cache = new Map<string, Record<string, string>>();

export function skinCssVars(themeId?: string | null): Record<string, string> {
  const key = String(themeId ?? "default");
  let vars = cache.get(key);
  if (!vars) {
    const skin = getThemeSkin(themeId);
    vars = {
      ...muiPaletteVars(themeId),
      ...semanticCssVars(skin),
      // Re-point the active-skin font aliases at this skin's stacks.
      "--font-display": skin.fonts.display,
      "--font-body": skin.fonts.body,
      "--font-mono": skin.fonts.mono,
    };
    cache.set(key, vars);
  }
  return vars;
}
```

> If the spike selected (B), replace `muiPaletteVars` with a deterministic walk of `createThemeSkin(themeId).colorSchemes.light.palette` emitting `--mui-palette-<color>-<key>` (+ `*Channel` via a `hexToRgbTriple` helper). Keep the same public `skinCssVars` contract and the same test.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/themes/skin-css-vars.test.ts`
Expected: PASS.

- [ ] **Step 5: Implement `src/themes/SkinThemeProvider.tsx`**

```tsx
"use client";

// ─── Re-skin a subtree (D-181) ───────────────────────────────────────────────
// Overrides the MUI/--lh CSS variables for its subtree via a wrapper Box, plus a
// nested ThemeProvider so useTheme() consumers (e.g. theme.vars math) agree.
// Identity/header live OUTSIDE this provider and keep the host skin.
import { Box } from "@mui/material";
import { ThemeProvider } from "@mui/material/styles";
import { useMemo } from "react";
import { createThemeSkin } from "@/styles/theme";
import { skinCssVars } from "./skin-css-vars";

export default function SkinThemeProvider({
  skinId,
  children,
}: {
  skinId: string;
  children: React.ReactNode;
}) {
  const theme = useMemo(() => createThemeSkin(skinId), [skinId]);
  const vars = useMemo(() => skinCssVars(skinId), [skinId]);
  return (
    <ThemeProvider theme={theme}>
      <Box data-skin={skinId} sx={{ ...vars, display: "contents" }}>
        {children}
      </Box>
    </ThemeProvider>
  );
}
```

> `display: contents` keeps the wrapper from affecting layout while still scoping the CSS variables to descendants.

- [ ] **Step 6: Manual spike verification (visual)**

Temporarily wrap any page's content in `<SkinThemeProvider skinId="hoc-vui">` and confirm in the browser: primary buttons turn blue, shadows cool-tinted, body font = Nunito, focus ring blue — and the header above stays pine/green (host). Revert the temporary wrap.

- [ ] **Step 7: Commit**

```bash
git add src/themes/skin-css-vars.ts src/themes/skin-css-vars.test.ts src/themes/SkinThemeProvider.tsx
git commit -m "feat(theme): skinCssVars generator + SkinThemeProvider subtree re-skin"
```

---

### Task 5: Persist `User.themePreset`

**Files:**

- Modify: `prisma/schema.prisma` (User model, ~line 51)
- Create: `prisma/migrations/<timestamp>_add_user_theme_preset/migration.sql`
- Modify: `src/lib/auth-server.ts:122-135` (Better Auth additional field)
- Modify: `src/lib/auth.ts:239-250` (getCurrentUser returns `themePreset`) + the `AuthUser` type

**Interfaces:**

- Produces: `AuthUser.themePreset: string | null`; DB column `users.theme_preset`.

- [ ] **Step 1: Add the column to `prisma/schema.prisma`**

In `model User`, after `brandId`:

```prisma
  // Chosen visual theme skin (D-181); null = follow the platform (host brand).
  themePreset   String?   @map("theme_preset")
```

- [ ] **Step 2: Regenerate the Prisma client**

Run: `npm run db:generate`
Expected: client regenerates without error.

- [ ] **Step 3: Hand-author the migration**

Create `prisma/migrations/<timestamp>_add_user_theme_preset/migration.sql` (use a timestamp later than the newest existing migration):

```sql
ALTER TABLE "littlehouse"."users" ADD COLUMN "theme_preset" TEXT;
```

- [ ] **Step 4: Apply the migration**

Run: `npm run db:migrate:deploy`
Expected: migration applied (adding a nullable column is non-destructive).

- [ ] **Step 5: Expose it via Better Auth + getCurrentUser**

`src/lib/auth-server.ts` `additionalFields` (after `brandId`):

```ts
      // User-selectable theme skin (D-181). input:true — the SET is gated only
      // for UX; the authoritative gate is render-time on the owner's tier.
      themePreset: { type: "string", required: false, defaultValue: null, input: true },
```

`src/lib/auth.ts` — extend the `AuthUser` type with `themePreset: string | null` and return it from `getCurrentUser`:

```ts
return {
  id: session.user.id,
  email: session.user.email,
  role: normalizeRole((session.user as { role?: string }).role),
  tier: (session.user as { tier?: string }).tier ?? "free",
  tierExpiresAt: rawExpires ? new Date(rawExpires) : null,
  themePreset: (session.user as { themePreset?: string | null }).themePreset ?? null,
};
```

- [ ] **Step 6: Verify typecheck**

Run: `npx tsc --noEmit`
Expected: no errors (all `AuthUser` consumers still compile).

- [ ] **Step 7: Commit**

```bash
git add prisma/schema.prisma prisma/migrations src/lib/auth-server.ts src/lib/auth.ts
git commit -m "feat(theme): persist User.themePreset (Better Auth field + getCurrentUser)"
```

---

### Task 6: `PATCH /api/account/theme`

**Files:**

- Modify: `src/lib/validation.ts` (add `updateThemeSchema`)
- Create: `src/app/api/account/theme/route.ts`
- Test: `src/app/api/account/theme/route.test.ts`

**Interfaces:**

- Consumes: `requireAuth`, `requireFeature`, `auth.api.updateUser`, `FEATURES.CUSTOMIZE_APPEARANCE`, `isThemeId`.
- Produces: `PATCH` handler; body `{ themePreset: ThemeId | null }`.

- [ ] **Step 1: Add the zod schema to `src/lib/validation.ts`**

```ts
import { THEME_IDS } from "@/themes/registry";
// ...
export const updateThemeSchema = z.object({
  // null clears the preference (revert to host default) and is never gated.
  themePreset: z.union([z.enum(THEME_IDS as [string, ...string[]]), z.null()]),
});
```

- [ ] **Step 2: Write the failing test**

```ts
// src/app/api/account/theme/route.test.ts
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requireAuth = vi.fn();
const requireFeature = vi.fn();
const updateUser = vi.fn();

vi.mock("@/lib/auth", () => ({ requireAuth }));
vi.mock("@/lib/entitlements", () => ({ requireFeature }));
vi.mock("@/lib/auth-server", () => ({ auth: { api: { updateUser } } }));

import { PATCH } from "./route";

const req = (body: unknown) =>
  new NextRequest("http://x/api/account/theme", {
    method: "PATCH",
    body: JSON.stringify(body),
  });

describe("PATCH /api/account/theme", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireAuth.mockResolvedValue({ id: "u1" });
  });

  it("sets a valid theme after the feature gate", async () => {
    const res = await PATCH(req({ themePreset: "hoc-vui" }));
    expect(requireFeature).toHaveBeenCalledWith(expect.anything(), "customize_appearance");
    expect(updateUser).toHaveBeenCalledWith(
      expect.objectContaining({ body: { themePreset: "hoc-vui" } }),
    );
    expect(res.status).toBe(200);
  });

  it("clears the theme WITHOUT the feature gate", async () => {
    const res = await PATCH(req({ themePreset: null }));
    expect(requireFeature).not.toHaveBeenCalled();
    expect(res.status).toBe(200);
  });

  it("rejects an unknown theme id", async () => {
    const res = await PATCH(req({ themePreset: "rainbow" }));
    expect(res.status).toBe(400);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run src/app/api/account/theme/route.test.ts`
Expected: FAIL — `./route` not found.

- [ ] **Step 4: Implement `src/app/api/account/theme/route.ts`**

```ts
import type { NextRequest } from "next/server";
import { FEATURES } from "@/configs/features";
import { handleApiError, jsonOk } from "@/lib/api-helpers";
import { requireAuth } from "@/lib/auth";
import { auth } from "@/lib/auth-server";
import { requireFeature } from "@/lib/entitlements";
import { updateThemeSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── PATCH /api/account/theme ────────────────────────────────────────────────
// Self-service theme-skin preference. Setting a theme requires the
// customize_appearance feature (premium+); CLEARING (null) is never gated
// (revert-is-free, matching module_access_lock). The authoritative gate is at
// render time on the course owner's tier — this is best-effort UX.
export async function PATCH(req: NextRequest) {
  try {
    await requireAuth(req);
    const { themePreset } = updateThemeSchema.parse(await req.json());

    if (themePreset !== null) {
      await requireFeature(req, FEATURES.CUSTOMIZE_APPEARANCE);
    }

    await auth.api.updateUser({ body: { themePreset }, headers: req.headers });
    return jsonOk({ themePreset });
  } catch (error) {
    return handleApiError(error, "PATCH /api/account/theme");
  }
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/app/api/account/theme/route.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 6: Commit**

```bash
git add src/lib/validation.ts src/app/api/account/theme/route.ts src/app/api/account/theme/route.test.ts
git commit -m "feat(theme): PATCH /api/account/theme (gated set, free clear)"
```

---

### Task 7: `ThemePreferenceProvider` + server seed helper

**Files:**

- Create: `src/themes/server.ts` (`getThemePreference`)
- Create: `src/themes/ThemePreferenceContext.tsx`
- Modify: `src/app/layout.tsx` (call `getThemePreference`, pass to `Providers`)
- Modify: `src/app/Providers.tsx` (accept `themePreference`, mount provider)
- Test: `src/themes/server.test.ts`

**Interfaces:**

- Consumes: `getCurrentUser` (now returns `themePreset`), `effectiveTier`, `hasFeatureForTier`, `FEATURES.CUSTOMIZE_APPEARANCE`.
- Produces:
  - `type ThemePreference = { themePreset: string | null; canSelect: boolean }`
  - `getThemePreference(user): Promise<ThemePreference>` (server-only)
  - `ThemePreferenceProvider`, `useThemePreference()` → `{ themePreset, canSelect, setThemePreset(id) }`

- [ ] **Step 1: Write the failing test for the server helper**

```ts
// src/themes/server.test.ts
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/entitlements", () => ({
  hasFeatureForTier: vi.fn(async (tier: string) => tier === "premium" || tier === "ultra"),
}));

import { getThemePreference } from "./server";

describe("getThemePreference", () => {
  it("null user → not selectable", async () => {
    expect(await getThemePreference(null)).toEqual({ themePreset: null, canSelect: false });
  });

  it("premium teacher → selectable", async () => {
    const pref = await getThemePreference({
      role: "teacher",
      tier: "premium",
      tierExpiresAt: null,
      themePreset: "hoc-vui",
    });
    expect(pref).toEqual({ themePreset: "hoc-vui", canSelect: true });
  });

  it("free teacher → carries preset but not selectable", async () => {
    const pref = await getThemePreference({
      role: "teacher",
      tier: "free",
      tierExpiresAt: null,
      themePreset: "hoc-vui",
    });
    expect(pref).toEqual({ themePreset: "hoc-vui", canSelect: false });
  });

  it("student → never selectable", async () => {
    const pref = await getThemePreference({
      role: "student",
      tier: "premium",
      tierExpiresAt: null,
      themePreset: null,
    });
    expect(pref.canSelect).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/themes/server.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `src/themes/server.ts`**

```ts
import "server-only";
import { FEATURES } from "@/configs/features";
import { hasFeatureForTier } from "@/lib/entitlements";
import { effectiveTier } from "@/lib/subscription-core";

export type ThemePreference = { themePreset: string | null; canSelect: boolean };

type MinimalUser = {
  role?: string | null;
  tier?: string | null;
  tierExpiresAt?: Date | null;
  themePreset?: string | null;
} | null;

/** Seed for the client provider: the user's stored preset + whether they may pick one. */
export async function getThemePreference(user: MinimalUser): Promise<ThemePreference> {
  if (!user) return { themePreset: null, canSelect: false };
  const isStaff = user.role === "teacher" || user.role === "admin";
  const tier = effectiveTier(user.tier, user.tierExpiresAt ?? null, new Date());
  const canSelect = isStaff && (await hasFeatureForTier(tier, FEATURES.CUSTOMIZE_APPEARANCE));
  return { themePreset: user.themePreset ?? null, canSelect };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/themes/server.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Implement `src/themes/ThemePreferenceContext.tsx`**

```tsx
"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import type { ThemePreference } from "./server";

type Ctx = ThemePreference & { setThemePreset: (id: string | null) => void };
const ThemePreferenceContext = createContext<Ctx>({
  themePreset: null,
  canSelect: false,
  setThemePreset: () => {},
});

export function ThemePreferenceProvider({
  initial,
  children,
}: {
  initial: ThemePreference;
  children: React.ReactNode;
}) {
  const [themePreset, setThemePreset] = useState<string | null>(initial.themePreset);
  const value = useMemo<Ctx>(
    () => ({ themePreset, canSelect: initial.canSelect, setThemePreset }),
    [themePreset, initial.canSelect],
  );
  return (
    <ThemePreferenceContext.Provider value={value}>{children}</ThemePreferenceContext.Provider>
  );
}

export function useThemePreference() {
  return useContext(ThemePreferenceContext);
}
```

> Fix the import: `useCallback` is not needed — use `import { createContext, useContext, useMemo, useState } from "react";`.

- [ ] **Step 6: Seed it from the root layout**

`src/app/layout.tsx` — after `const user = await getCurrentUser();`:

```tsx
import { getThemePreference } from "@/themes/server";
// ...
const themePreference = await getThemePreference(user);
// ...
<Providers
  initialLocale={locale}
  entitlements={entitlements}
  brandId={brand.id}
  themePreference={themePreference}
>
```

`src/app/Providers.tsx` — accept the prop and mount the provider just inside `EntitlementProvider`:

```tsx
import { ThemePreferenceProvider } from "@/themes/ThemePreferenceContext";
import type { ThemePreference } from "@/themes/server";
// add to props: themePreference: ThemePreference
// wrap the <Grid> ... </Grid> block:
<ThemePreferenceProvider initial={themePreference}>
  {/* existing <Grid> ... */}
</ThemePreferenceProvider>;
```

- [ ] **Step 7: Verify build**

Run: `npm run build`
Expected: succeeds.

- [ ] **Step 8: Commit**

```bash
git add src/themes/server.ts src/themes/server.test.ts src/themes/ThemePreferenceContext.tsx src/app/layout.tsx src/app/Providers.tsx
git commit -m "feat(theme): server seed + ThemePreferenceProvider"
```

---

### Task 8: Apply the owner/teacher skin to the two subtrees

**Files:**

- Modify: `src/app/teach/layout.tsx` (wrap in `SkinThemeProvider` using the current teacher's skin)
- Create: `src/themes/OwnSkinBoundary.tsx` (client — reads `useThemePreference()` for the teacher's own live skin)
- Modify: `src/utils/get-course-overview.ts:119` (owner select → add `tier, tierExpiresAt, themePreset`)
- Modify: `src/app/courses/[slug]/page.tsx` (wrap overview render in owner `SkinThemeProvider`)
- Modify: `src/app/courses/[slug]/learn/page.tsx` (wrap the player in owner `SkinThemeProvider`; load owner tier/preset)

**Interfaces:**

- Consumes: `SkinThemeProvider`, `resolveSkinId`, `useThemePreference`, `getRequestBrand`, `effectiveTier`, `hasFeatureForTier`.
- Produces: `OwnSkinBoundary` (client wrapper resolving the logged-in teacher's own skin live).

- [ ] **Step 1: Implement `src/themes/OwnSkinBoundary.tsx`**

```tsx
"use client";

// Applies the CURRENT teacher's own theme skin to its subtree (their /teach
// studio), reading the live preference so the avatar switcher updates instantly.
import { resolveSkinId } from "./registry";
import SkinThemeProvider from "./SkinThemeProvider";
import { useThemePreference } from "./ThemePreferenceContext";

export default function OwnSkinBoundary({
  hostBrandId,
  children,
}: {
  hostBrandId: string;
  children: React.ReactNode;
}) {
  const { themePreset, canSelect } = useThemePreference();
  const skinId = resolveSkinId({ themePreset, canUse: canSelect, hostBrandId });
  return <SkinThemeProvider skinId={skinId}>{children}</SkinThemeProvider>;
}
```

- [ ] **Step 2: Wrap `/teach` in the teacher's own skin**

`src/app/teach/layout.tsx`:

```tsx
import AuthGuard from "@/components/AuthGuard";
import { getRequestBrand } from "@/brands/server";
import OwnSkinBoundary from "@/themes/OwnSkinBoundary";
import TeachNav from "./components/TeachNav";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function TeachLayout({ children }: { children: React.ReactNode }) {
  const brand = await getRequestBrand();
  return (
    <AuthGuard roles={["teacher", "admin"]}>
      <OwnSkinBoundary hostBrandId={brand.id}>
        <TeachNav />
        {children}
      </OwnSkinBoundary>
    </AuthGuard>
  );
}
```

- [ ] **Step 3: Extend the course-overview loader's owner select**

`src/utils/get-course-overview.ts` (line ~119):

```ts
      owner: {
        select: {
          id: true,
          name: true,
          image: true,
          bio: true,
          tier: true,
          tierExpiresAt: true,
          themePreset: true,
        },
      },
```

- [ ] **Step 4: Wrap the overview page in the OWNER's skin**

In `src/app/courses/[slug]/page.tsx`, add a server-side skin resolution and wrap the `<CourseOverview .../>` render:

```tsx
import { getRequestBrand } from "@/brands/server";
import { FEATURES } from "@/configs/features";
import { hasFeatureForTier } from "@/lib/entitlements";
import { effectiveTier } from "@/lib/subscription-core";
import { resolveSkinId } from "@/themes/registry";
import SkinThemeProvider from "@/themes/SkinThemeProvider";
// ... after `const data = await getCourseOverviewData(slug, user);` and the null guard:
const brand = await getRequestBrand();
const owner = data.course.owner;
const ownerCanUse = await hasFeatureForTier(
  effectiveTier(owner.tier, owner.tierExpiresAt, new Date()),
  FEATURES.CUSTOMIZE_APPEARANCE,
);
const skinId = resolveSkinId({
  themePreset: owner.themePreset,
  canUse: ownerCanUse,
  hostBrandId: brand.id,
});
// wrap the returned JSX:
return (
  <SkinThemeProvider skinId={skinId}>
    <CourseOverview {/* existing props */} />
  </SkinThemeProvider>
);
```

> Verify `data.course.owner` carries the new fields from Step 3; adjust the property path if the loader reshapes `owner` (e.g. `data.instructor`). The tier fields must reach this resolver regardless of the public-facing shape — read them from the raw `course.owner` select, not the sanitized `instructor`.

- [ ] **Step 5: Wrap the player in the OWNER's skin**

In `src/app/courses/[slug]/learn/page.tsx`, resolve the same way from the player's course loader (find the query that loads the course; add `owner: { select: { tier: true, tierExpiresAt: true, themePreset: true } }` to it) and wrap the player component in `<SkinThemeProvider skinId={skinId}>`. Use the identical resolver block from Step 4.

- [ ] **Step 6: Manual verification (visual)**

Run `npm run dev`. As a premium teacher whose `themePreset="hoc-vui"`: `/teach` renders blue/Nunito; open one of their PUBLIC courses `/courses/<slug>` and `/learn` in a logged-out window → both render the blue "Học vui" skin while the header stays host. Set the owner's tier to `free` in the DB → the course reverts to the host skin (fail-closed).

- [ ] **Step 7: Commit**

```bash
git add src/themes/OwnSkinBoundary.tsx src/app/teach/layout.tsx src/utils/get-course-overview.ts "src/app/courses/[slug]/page.tsx" "src/app/courses/[slug]/learn/page.tsx"
git commit -m "feat(theme): apply owner/teacher skin to /teach + course subtrees"
```

---

### Task 9: Avatar-menu switcher UI + i18n

**Files:**

- Modify: `src/components/Header/components/HeaderAuth.tsx` (add the "Giao diện" section)
- Modify: `src/i18n/messages/vi.ts` and `src/i18n/messages/en.ts` (add `themes` namespace + menu labels)
- Test: `src/components/Header/components/HeaderAuth.test.tsx`

**Interfaces:**

- Consumes: `useThemePreference`, `THEME_IDS`, `THEMES`, `useFeature(FEATURES.CUSTOMIZE_APPEARANCE)`, `ModernPremiumFeature`, `useTranslation`, `useAuth`.
- Produces: the account-menu "Giao diện" radio group; `PATCH /api/account/theme` call on change.

- [ ] **Step 1: Add i18n keys (both locales)**

`src/i18n/messages/en.ts` (add a top-level `themes` block + a `header.appearance` label):

```ts
  themes: {
    label: "Appearance",
    default: "Platform default",
    upsellTooltip: "Upgrade to Premium to switch your theme.",
    names: { "nha-nho": "Nhà nhỏ", "hoc-vui": "Học vui" },
  },
```

`src/i18n/messages/vi.ts`:

```ts
  themes: {
    label: "Giao diện",
    default: "Mặc định (theo nền tảng)",
    upsellTooltip: "Nâng cấp Premium để đổi giao diện.",
    names: { "nha-nho": "Nhà nhỏ", "hoc-vui": "Học vui" },
  },
```

- [ ] **Step 2: Write the failing test**

```tsx
// src/components/Header/components/HeaderAuth.test.tsx  (add cases)
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const useThemePreference = vi.fn();
const useFeature = vi.fn();
vi.mock("@/themes/ThemePreferenceContext", () => ({ useThemePreference }));
vi.mock("@/contexts/EntitlementContext", () => ({
  useEntitlements: () => ({ planKey: "premium" }),
  useFeature,
}));
// ...mock useAuth to a signed-in teacher, useTranslation to identity t, etc.

describe("HeaderAuth appearance switcher", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows the theme radio group for a premium teacher", () => {
    useThemePreference.mockReturnValue({
      themePreset: "nha-nho",
      canSelect: true,
      setThemePreset: vi.fn(),
    });
    useFeature.mockReturnValue({ enabled: true });
    // render, open menu
    expect(screen.getByText("themes.label")).toBeInTheDocument();
    expect(screen.getByText("themes.names.hoc-vui")).toBeInTheDocument();
  });

  it("hides the switcher entirely for students", () => {
    // useAuth → role student
    expect(screen.queryByText("themes.label")).not.toBeInTheDocument();
  });

  it("PATCHes and optimistically updates on select", async () => {
    const setThemePreset = vi.fn();
    useThemePreference.mockReturnValue({ themePreset: "nha-nho", canSelect: true, setThemePreset });
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValue({ ok: true } as Response);
    // click "Học vui"
    fireEvent.click(screen.getByText("themes.names.hoc-vui"));
    expect(setThemePreset).toHaveBeenCalledWith("hoc-vui");
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/account/theme",
      expect.objectContaining({ method: "PATCH" }),
    );
  });
});
```

> Fill in the existing `HeaderAuth` render harness (mock `useAuth`, `useRouter`, `useTranslation`, MUI theme) following the repo's other Header tests.

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run src/components/Header/components/HeaderAuth.test.tsx`
Expected: FAIL — no "Giao diện" section rendered.

- [ ] **Step 4: Add the switcher section to `HeaderAuth.tsx`**

Inside the `<Menu>`, gated to teacher/admin, above "Đăng xuất". Use `Divider`, a caption `ListSubheader`, and a `MenuItem` per option with a `Radio`/check icon. For a free teacher, render the section header wrapped in `ModernPremiumFeature` (lock + upsell tooltip) and disable the items.

```tsx
import { Check, Lock } from "@mui/icons-material";
import { Divider, ListItemText, ListSubheader, Radio } from "@mui/material";
import { useThemePreference } from "@/themes/ThemePreferenceContext";
import { THEME_IDS, THEMES } from "@/themes/registry";
// ...
const { themePreset, canSelect, setThemePreset } = useThemePreference();
const isStaff = user.role === "teacher" || user.role === "admin";

async function chooseTheme(id: string | null) {
  const prev = themePreset;
  setThemePreset(id); // optimistic
  close();
  try {
    const res = await fetch("/api/account/theme", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ themePreset: id }),
    });
    if (!res.ok) throw new Error();
  } catch {
    setThemePreset(prev); // rollback
    // show snackbar via SnackbarContext (follow existing usage in the file/menu)
  }
}
// ...inside <Menu>, before the sign-out item:
{
  isStaff && [
    <Divider key="th-div" />,
    <ListSubheader key="th-head" disableSticky sx={{ bgcolor: "transparent", lineHeight: 2 }}>
      {t("themes.label")}
      {!canSelect && <Lock sx={{ fontSize: 12, ml: 0.5, verticalAlign: "middle" }} />}
    </ListSubheader>,
    <MenuItem
      key="th-default"
      disabled={!canSelect}
      selected={!themePreset}
      onClick={() => chooseTheme(null)}
    >
      <ListItemIcon>
        {!themePreset ? <Check fontSize="small" /> : <Radio size="small" checked={false} />}
      </ListItemIcon>
      <ListItemText>{t("themes.default")}</ListItemText>
    </MenuItem>,
    ...THEME_IDS.map((id) => (
      <MenuItem
        key={id}
        disabled={!canSelect}
        selected={themePreset === id}
        onClick={() => chooseTheme(id)}
      >
        <ListItemIcon>
          {themePreset === id ? <Check fontSize="small" /> : <Radio size="small" checked={false} />}
        </ListItemIcon>
        <ListItemText>{t(THEMES[id].nameKey)}</ListItemText>
      </MenuItem>
    )),
  ];
}
```

> If `t(THEMES[id].nameKey)` needs a nested key, ensure `useTranslation` resolves dotted keys (it does for existing nested namespaces). For the locked state, prefer the shared `ModernPremiumFeature` around the subheader if it renders inline cleanly; otherwise the `Lock` glyph + `disabled` items + tooltip is acceptable and lighter.

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/components/Header/components/HeaderAuth.test.tsx`
Expected: PASS.

- [ ] **Step 6: Full check + manual smoke**

Run: `npm run lint && npm run build && npx vitest run`
Expected: all green. Manual: premium teacher sees "Giao diện" with a live radio that repaints `/teach` instantly on change; free teacher sees it locked; student sees nothing.

- [ ] **Step 7: Commit**

```bash
git add src/components/Header/components/HeaderAuth.tsx src/components/Header/components/HeaderAuth.test.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(theme): avatar-menu appearance switcher + i18n (vi/en)"
```

---

### Task 10: Docs — Decision Log + reconcile

**Files:**

- Modify: `docs/learning-platform-redesign.md` (append the next D-number entry from the spec §15)
- Modify: `CLAUDE.md` (one line under the design-system paragraph noting teacher-selectable skins)

- [ ] **Step 1: Append the Decision Log entry** (spec §15 text, with the real next D-number).
- [ ] **Step 2: Add a one-line note to `CLAUDE.md`** near the "Nhà Nhỏ" design-system paragraph: teacher-selectable theme skins applied to `/teach` + owner courses, gated on `customize_appearance`; skin ≠ identity.
- [ ] **Step 3: Commit**

```bash
git add docs/learning-platform-redesign.md CLAUDE.md
git commit -m "docs(theme): decision log + CLAUDE.md note for teacher theme skins"
```

---

## Self-Review

**Spec coverage:**

- §2 skin≠identity → Tasks 1,4,8 (header/identity untouched). ✅
- §3 data model → Task 5. ✅
- §4 registry → Task 1. ✅
- §5 resolution (fail-closed, owner tier) → `resolveSkinId` (Task 1) used in Tasks 7 (teacher) + 8 (owner). ✅
- §6 fonts union → Task 3. ✅
- §7 SkinThemeProvider (CSS-var scoping + spike) → Task 4. ✅
- §8 theme refactor → Task 2. ✅
- §9 PATCH route → Task 6. ✅
- §10 client provider → Task 7. ✅
- §11 switcher UI (teachers only, locked free) → Task 9. ✅
- §13 testing → unit (Tasks 1,2,4,7), route (6), RTL (9), manual spikes (4,8). ✅
- §15 decision log → Task 10. ✅

**Placeholder scan:** No "TBD"/"handle edge cases" left. The two spike/manual steps (Task 4 Step 0/6, Task 8 Step 6) are concrete verification actions with pass criteria, not deferred work. The one flagged uncertainty (MUI variable source) has an explicit A/B decision with both implementations described.

**Type consistency:** `ThemeSkin`/`ThemeId`/`resolveSkinId({themePreset,canUse,hostBrandId})`/`ThemePreference{themePreset,canSelect}`/`skinCssVars(themeId)`/`createThemeSkin(themeId)` used identically across Tasks 1,2,4,7,8. `themePreset` column/field/prop name consistent across Tasks 5–9. `customize_appearance` gate consistent (Tasks 6,7,8).

**Known verification points (call out during execution):**

- Task 4: MUI `generateStyleSheets()` output shape — spike Step 0 decides A vs B before coding.
- Task 8 Step 4: exact `owner` property path on the overview loader's return (raw `course.owner` vs sanitized `instructor`) — read tier fields from the raw select.
