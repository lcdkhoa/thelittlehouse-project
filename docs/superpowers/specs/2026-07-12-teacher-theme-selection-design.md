# Teacher Theme Selection ("Bộ giao diện") — Design

**Date:** 2026-07-12
**Status:** Implemented (D-181), with one correction — see below.
**Related:** D-154 (multi-brand white-label), D-152 (customize_appearance owner-tier gate), D-157 (light-only)

> **Correction (2026-07-13, during live test):** §5/§7/§12 below originally scoped the skin to the
> `/teach` + course subtrees only. On testing, the owner wanted it to behave like a light/dark toggle —
> re-skinning the **whole app for the signed-in user** (header, `/courses`, page background). The
> implementation therefore applies the user's own skin at the **root `ThemeRegistry`** (client,
> reads `ThemePreferenceContext`); the `OwnSkinBoundary`/`/teach` wrapper was removed. Course pages
> still add a `SkinThemeProvider` for the **course owner's** skin so students see the author's look.
> The rest of the design (registry, gating, persistence, fonts, `skinCssVars`) is unchanged.

## 1. Goal

Let **Premium+ teachers** pick a visual **theme (skin)** from a named list — like a light/dark
switch — from the **avatar account menu**. The chosen skin re-styles the teacher's authoring studio
(`/teach/*`) and, more importantly, **their courses as seen by students** (course overview + player).
The system must be trivially extensible to more theme sets later.

## 2. Core concept: Theme (skin) ≠ Brand (identity)

Today (D-154) a **brand** is host-resolved and bundles two things:

- **Identity** — site name, logo, favicon, email name, billing/social flags, hostnames.
- **Skin** — color ramps, semantic scheme, fonts, shadow tint, shape.

This feature introduces a first-class **Theme (skin)** that is **only the skin**. Identity stays
host-resolved and unchanged: a student on a themed course still knows they are on "Ngôi Nhà Nhỏ";
the header logo/name, billing, and emails never change. Confirmed scope decisions:

- **Applies to:** the teacher's `/teach/*` studio (their own skin) **and** their course pages
  (overview + `/learn`, resolved on the **course owner's** skin, visible to everyone incl. anon).
- **Does NOT change:** identity (name/logo/favicon/billing/email/domain), the platform header,
  the catalog, `/account`, `/admin`, or the landing page — all keep the host brand skin.
- **Fonts:** a theme swaps **both color and font** (load the union of theme fonts — see §6).
- **Gate:** reuse the existing `customize_appearance` boolean feature (premium+).
- **Free teachers:** see a **locked** "Giao diện" entry (upsell). Students never see it.

## 3. Data model

Add one nullable column to `User`:

```prisma
// Chosen visual theme skin (D-181). null = follow the platform (host brand skin).
// Set server-side from a validated theme id — never trust raw client input.
themePreset String? @map("theme_preset")
```

- `null` ⇒ "Mặc định (theo nền tảng)" = the host brand's skin (current behavior, zero change for
  everyone who never picks a theme, and for all free teachers).
- Migration is **hand-authored** and applied with `npm run db:migrate:deploy` (the repo's
  non-interactive constraint). Adding a nullable column is non-destructive.

## 4. Theme registry (`src/themes/`)

New, code-owned, client-safe (pure data) — mirrors the `src/brands/` philosophy (no write API).

- `ThemeSkin` interface = the **skin subset** of today's `BrandConfig`:
  `{ ramps, semantic, shadowRgbLight, fonts, shape }`. `BrandConfig` already is a superset, so no
  data is duplicated — the two v1 themes reference the existing brand skin objects.
- `ThemeId = "nha-nho" | "hoc-vui"` (v1). `THEMES: Record<ThemeId, { id, nameKey, skin }>` where
  `nameKey` is an i18n key for the **short** display name — **"Nhà nhỏ"** / **"Học vui"** (distinct
  from and shorter than the brand's `siteName`).
- Helpers: `isThemeId(v)`, `getThemeSkin(id?)` (unknown/null → host default, see §5),
  `THEME_IDS` for iterating the switcher list.
- **Extensibility:** a new theme later = one new `THEMES` entry (+ its i18n name + fonts in the
  union). No schema or gating change. (A future Ultra-only "custom theme" tier is out of scope — YAGNI.)

## 5. Skin resolution (who sees which skin, where)

Two nested-subtree application points; everything else keeps the root host-brand theme.

| Surface                                        | Skin resolved from               | Gate                                             | Audience              |
| ---------------------------------------------- | -------------------------------- | ------------------------------------------------ | --------------------- |
| `/teach/*`                                     | current teacher's `themePreset`  | actor tier has `customize_appearance`            | the teacher           |
| `/courses/[slug]` overview + `/learn`          | **course owner's** `themePreset` | owner `effectiveTier` has `customize_appearance` | everyone (incl. anon) |
| header, catalog, `/account`, `/admin`, landing | host brand                       | —                                                | everyone              |

Resolution rules (a pure helper, e.g. `resolveSkinId({ themePreset, tierOk, hostBrandId })`):

- If `themePreset` is null → host brand id.
- If `themePreset` is set **but** the tier does **not** have `customize_appearance` (free / expired) →
  host brand id (fail-closed; a downgraded owner's course quietly reverts to default, mirroring the
  player-bg behavior in D-152).
- Else → `themePreset`.

Owner-tier check reuses `effectiveTier(owner.tier, owner.tierExpiresAt, now)` + `hasFeatureForTier`
(same as `cert-service.ts` / `course-backup-access.ts`). Admin requester bypasses per existing convention.

## 6. Fonts

Today `layout.tsx` attaches only the host brand's `next/font` classes so inactive fonts never
download. Because a skin can now be chosen at runtime, the root layout instead loads the **union of
all theme fonts**, each behind a **stable per-font CSS variable**:

- Declare every theme font (Baloo 2, Be Vietnam Pro, Nunito, IBM Plex Mono) with its own variable
  (e.g. `--font-baloo2`, `--font-bevn`, `--font-nunito`, `--font-mono`) and attach **all** classes to
  `<html>` always.
- Each `ThemeSkin.fonts.{display,body,mono}` stack references the specific variable it needs. The
  host default skin references the same variables → **zero visual diff** for anyone who never switches.
- **Tradeoff (accepted):** one extra font family (Nunito) downloads for all visitors. Documented here
  and in the Decision Log as a deliberate reversal, scoped to theme fonts, of the D-154 "inactive
  brand fonts never download" optimization.

## 7. Subtree skin application — `SkinThemeProvider`

The app runs MUI **cssVariables** mode: every color is `var(--mui-palette-*)` / `var(--lh-*)` emitted
at `:root` by the root theme. To re-skin a subtree we **override those CSS variables on a wrapper**,
exactly as `theme.ts` anticipates ("scoped runtime overrides swap variables, not React trees").

`SkinThemeProvider({ skinId, children })` (client):

- Renders a wrapper `<Box data-skin={skinId} sx={skinCssVars(skinId)}>` that redefines the full
  variable set for the subtree: `--mui-palette-*`, `--lh-*` (via the existing `semanticCssVars`),
  `--mui-shape-borderRadius`, and the `--font-display/--font-body/--font-mono` aliases → the skin's
  font vars.
- Wraps in a nested `<ThemeProvider theme={createThemeSkin(skinId)}>` so components reading
  `useTheme().vars` (e.g. tier-ring math in `HeaderAuth`, though that lives in the header and stays
  host-themed) stay consistent within the subtree.

**⚠️ Primary technical risk.** Nested MUI cssVariables themes have edge cases (variable scoping,
`CssBaseline` re-emission). The implementation plan's **first step is a spike** to validate that a
wrapper-scoped variable override cleanly re-skins a subtree (colors, shadows, fonts, focus ring)
without leaking to or from the host header. If the wrapper approach proves insufficient, fall back to
MUI's documented nested-provider scoping.

`skinCssVars(skinId)` is generated from the skin the same way `theme.ts` builds the palette
(`buildPalette` → flatten to `--mui-palette-*`), plus `semanticCssVars(skin)`. Memoized per skin id.

## 8. Theme refactor (`src/styles/theme.ts`)

`buildBrandTheme(brand)` uses only skin fields today. Refactor:

- Extract `buildSkinTheme(skin: ThemeSkin): Theme` (the current body, reading `skin.*`).
- `createBrandTheme(brandId)` → thin wrapper: look up brand → its skin → `buildSkinTheme` (memoized).
  **Zero visual diff** for the host path.
- New `createThemeSkin(themeId)` → look up `THEMES[id].skin` → `buildSkinTheme` (memoized per id).

## 9. Persistence API — `PATCH /api/account/theme`

- Body: `{ themePreset: ThemeId | null }`, validated with a zod schema in `validation.ts`.
- `requirePermission(req, "update", "user", { ownerId })` (self only) + `requireFeature(req,
customize_appearance)` on the **actor** (skipped when clearing to `null` — reverting is never gated,
  matching the `module_access_lock` "clearing is never gated" convention).
- Writes `User.themePreset`; returns the updated value via `jsonOk`. `runtime="nodejs"`,
  `dynamic="force-dynamic"`. Errors via `handleApiError`.
- (Verify during planning whether an existing `/api/account/*` route should be extended instead of a
  new file — reuse over duplication.)

## 10. Client state — `ThemePreferenceProvider`

- Seeded server-side (root layout already reads the session + entitlements) with
  `{ themePreset, canSelect }` where `canSelect` = actor is a teacher with `customize_appearance`.
- Holds the live selection so the switcher gives **instant feedback** on the `/teach` subtree the
  teacher is currently viewing (the nested `SkinThemeProvider` for the teacher's own subtree reads
  this context; the server value is the SSR seed so there is no flash).
- `PATCH` on change; on failure, roll back the context value + show a snackbar.

## 11. Switcher UI (`HeaderAuth` account menu)

- A new **"Giao diện"** section inside the existing account `<Menu>`, shown **only to teachers**
  (and admins — staff who bypass tier); **never to students**. A small caption label + a radio list:
  `Mặc định (theo nền tảng)` + each `THEMES` entry name ("Nhà nhỏ" / "Học vui").
- **Premium+:** selectable; current selection checked; choosing calls the context setter.
- **Free teacher:** the section renders **locked** via the shared `ModernPremiumFeature` +
  `useFeature(customize_appearance)`, linking to upgrade (upsell). Students: section not rendered.
- **i18n:** every string ("Giao diện", the "Mặc định" label, each theme name, the locked tooltip)
  goes through i18n (vi + en) — no hardcoded copy. Theme display names live under a `themes.names.*`
  namespace.

## 12. Component/units (each independently testable)

1. `src/themes/` — registry + `ThemeSkin` + resolver (`resolveSkinId`) + `getThemeSkin`. **Pure, unit-tested.**
2. `src/styles/theme.ts` — `buildSkinTheme` / `createThemeSkin` (+ `createBrandTheme` wrapper).
3. `layout.tsx` fonts + per-font CSS variables.
4. `SkinThemeProvider` (client, CSS-var scoping) + `skinCssVars(id)` generator.
5. `ThemePreferenceProvider` (client) seeded in root layout / Providers.
6. `PATCH /api/account/theme` + zod schema.
7. Prisma `User.themePreset` + hand-authored migration.
8. Nested-provider wiring: `/teach/layout.tsx`; course overview page + `/learn` layout (owner skin).
9. `HeaderAuth` "Giao diện" section + i18n (vi/en) + `ModernPremiumFeature` locked state.

## 13. Testing

- **Unit (pure):** `resolveSkinId` matrix (null / set+entitled / set+free / unknown id), `getThemeSkin`
  fallback, `createThemeSkin` returns a theme whose palette matches the skin.
- **Component (RTL):** switcher renders for premium teacher (selectable), locked for free teacher,
  absent for student; selecting calls the setter + PATCH; PATCH failure rolls back.
- **Spike/manual:** subtree re-skin renders correctly (colors + shadow tint + fonts + focus ring),
  header stays host skin, no flash on SSR, owner-downgrade reverts a course to default.

## 14. Out of scope (YAGNI)

- Per-plan theme **counts** or Ultra-only custom/branded themes (the registry is extensible; add later).
- Uploading custom colors/fonts (themes are code-owned, like brands — security parity with D-154).
- Theming the platform header/catalog per teacher, or changing identity (name/logo/billing).
- A dedicated header button (decided against — lives in the avatar menu; header stays minimal per D-157).

## 15. Decision Log entry (to append on implementation)

> **D-181 (2026-07-12):** Teacher-selectable **theme skins** ("Bộ giao diện"). Introduced a
> skin-only Theme concept (`src/themes/`) decoupled from host-resolved brand **identity**. Premium+
> teachers pick a theme from the avatar menu (gated on `customize_appearance`); it re-skins their
> `/teach` studio and their courses (overview + player, resolved on the **owner's** effective tier,
> visible to students). Stored on `User.themePreset` (null = host default). Subtree re-skinning via
> CSS-variable override on a `SkinThemeProvider` wrapper (MUI cssVariables). Root layout now loads the
> **union** of theme fonts (deliberate, scoped reversal of the D-154 inactive-font optimization).
> Identity (name/logo/billing/email/domain) is unchanged. Header/catalog/account/admin keep host skin.
