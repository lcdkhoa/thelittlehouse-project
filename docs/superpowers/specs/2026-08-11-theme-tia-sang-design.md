# Theme Skin: Tia Sáng (`tia-sang`) Design Specification

## Overview

Add a new Theme Skin: **Tia Sáng (`tia-sang`)** targeted for High School, University, STEM, Coding, and High-Tech courses ("Tia sáng / Lưới tọa độ"). This expands the theme preset collection to 6 skins (`nha-nho`, `hoc-vui`, `hop-mau`, `muc-tim`, `bang-xanh`, `tia-sang`).

## Identity & Vibe

- **Name**: Tia Sáng (`tia-sang`) / Light Ray (STEM & High-Tech)
- **Pedagogical Target**: High School / University / STEM / Coding / Tech
- **Visual Identity**: Electric Blue (`#026597` main), Circuit Orange (`#C2410C` accent), Cyber Gold (`#D9930D` warning), Grid pattern.
- **Typography Stack**:
  - `display`: `Space Grotesk` (`var(--font-space-grotesk), 'Space Grotesk', sans-serif`)
  - `body`: `Be Vietnam Pro` (`var(--font-bevn), 'Be Vietnam Pro', sans-serif`)
  - `mono`: `IBM Plex Mono` (`var(--font-mono), 'IBM Plex Mono', monospace`)
- **Page Pattern**: `"grid"` ("Lưới tọa độ — đường kẻ ô vuông 32px nhẹ nhàng cho STEM / Công nghệ").

## System Components & Files to Touch

1. **`src/styles/page-pattern.ts`**:
   - Add `"grid"` to `PAGE_PATTERN_KEYS`.
   - Implement `buildPagePattern("grid", ramps)` drawing a subtle 32px square grid pattern using primary ramp colors.

2. **`src/themes/types.ts`**:
   - Update `ThemeId` union to include `"tia-sang"`.

3. **`src/themes/skins/tia-sang.ts`**:
   - Create new `ThemeSkin` definition with full tier-1 color ramps (primary, accent, premium, neutral, success, error, info), semantic mapping, AA-contrast verified hex values, and font stack.

4. **`src/themes/registry.ts`**:
   - Import `tiaSang` and add to `THEMES` and `THEME_IDS`.

5. **`src/app/account/theme/theme-catalog.ts`**:
   - Add `"tia-sang": "high"` to `THEME_LEVEL`.

6. **`src/i18n/messages/vi.ts` & `src/i18n/messages/en.ts`**:
   - Add `"tia-sang"` name & description strings under `themes.names` and `themes.descriptions`.

7. **Tests**:
   - `src/themes/skins/skins.test.ts`: Include `tia-sang` in `SKINS` for contrast & ratio comment verification.
   - Update `src/themes/registry.test.ts`, `src/themes/server.test.ts`, `src/app/account/theme/theme-catalog.test.ts`.
