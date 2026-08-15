# Theme Skin Typography & Font Union Design

## Summary

Upgrade Theme Skins typography (`hoc-vui`, `bang-xanh`, `muc-tim`, `hop-mau`) in alignment with decision log D-181 (Teacher-selectable Theme Skins) and D-154 (Multi-brand White Label). Each theme skin gets a distinct **Display Font** matching its pedagogical personality and vibe, while preserving 100% Vietnamese Unicode diacritic support and high-legibility Body/Mono fonts.

## User Intent & Vibe Mapping

| Theme Skin                  | Display Font  | Body Font        | Mono Font       | Tone / Personality                                          |
| :-------------------------- | :------------ | :--------------- | :-------------- | :---------------------------------------------------------- |
| **Nhà Nhỏ** (`nha-nho`)     | `Baloo 2`     | `Be Vietnam Pro` | `IBM Plex Mono` | Warm, friendly, general EdTech.                             |
| **Học Vui** (`hoc-vui`)     | `Comfortaa`   | `Nunito`         | `IBM Plex Mono` | Playful, rounded, kids/mầm non. Verified 100% Vietnamese.   |
| **Hộp Màu** (`hop-mau`)     | `Baloo 2`     | `Nunito`         | `IBM Plex Mono` | Creative, crayon art, elementary.                           |
| **Bảng Xanh** (`bang-xanh`) | `Roboto Slab` | `Be Vietnam Pro` | `IBM Plex Mono` | Academic blackboard & chalk, high school / university.      |
| **Mực Tím** (`muc-tim`)     | `Literata`    | `Be Vietnam Pro` | `IBM Plex Mono` | Literary nostalgia, kem paper & ruled lines, middle school. |

## Technical Architecture

1. **Self-hosted Font Union in Next.js (`src/app/layout.tsx`)**:
   - Next.js `next/font/google` requires static, module-scoped declarations.
   - Import `Comfortaa`, `Roboto_Slab`, and `Literata` alongside existing `Baloo_2`, `Be_Vietnam_Pro`, `Nunito`, and `IBM_Plex_Mono`.
   - All fonts MUST specify `subsets: ["latin", "vietnamese"]` and a stable CSS variable (`--font-*`).
   - Combine all variables into `ALL_FONT_CLASSES` on `<html>` so any subtree skin can consume its required variables without runtime font downloads or layout shift.

2. **Skin Specifications**:
   - Update `src/brands/hoc-vui.ts` `fonts.display` to `var(--font-comfortaa), 'Comfortaa', var(--font-baloo2), cursive, sans-serif`.
   - Update `src/themes/skins/bang-xanh.ts` `fonts.display` to `var(--font-roboto-slab), 'Roboto Slab', serif`.
   - Update `src/themes/skins/muc-tim.ts` `fonts.display` to `var(--font-literata), 'Literata', serif`.
   - Keep `src/themes/skins/hop-mau.ts` with `Baloo 2` display and `Nunito` body.

3. **Automated Testing**:
   - `src/themes/skins/skins.test.ts`: Verify that every theme skin's `fonts` object references valid `--font-*` CSS variables.
   - `src/brands/registry.test.ts`: Verify brand font definitions.
