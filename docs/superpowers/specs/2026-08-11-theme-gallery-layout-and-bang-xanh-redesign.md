# Theme Gallery Layout & Bảng Xanh Dark Redesign Specification

## Overview

Refine the `/account/theme` page layout and Bảng Xanh theme skin (`bang-xanh`) according to user approval:

1. Align the right-hand **Theme Preview Panel** (`ThemePreviewPanel`) vertically with the top of the **Skin Cards Grid** (`ThemeSkinCard` list).
2. Darken Bảng Xanh theme skin's primary color to `#123C47` (richer, deeper traditional blackboard green/teal) and set its background pattern to `"grid"`.

## Changes & Component Architecture

1. **`src/app/account/theme/ThemeGallery.tsx`**:
   - Move the group title `<GroupTitle icon={<PaletteIcon size={14} />}>{t("themes.page.skins")}</GroupTitle>` and the level filter chips `<Stack role="group">` outside and ABOVE the 2-column grid layout `<Box sx={{ display: "grid", gridTemplateColumns: ... }}>`.
   - The 2-column grid layout now starts directly at the skin cards grid on the left and `ThemePreviewPanel` on the right, ensuring their top edges align vertically.

2. **`src/themes/skins/bang-xanh.ts`**:
   - Update `primary[600]` to `#123C47` (11.46:1 on white).
   - Update primary ramp shades to match the darker tone (`50: "#E6F0F2", 100: "#C8DCDF", 200: "#98B9C1", 300: "#6896A3", 400: "#3D7382", 500: "#215563", 600: "#123C47", 700: "#0D2C34", 800: "#081B21", 900: "#040D10"`).
   - Update `background.pattern` to `"grid"` (chalkboard grid lines).
   - Update ratio comments to match exact measurements (D-357).

3. **Tests**:
   - Update `src/themes/skins/skins.test.ts` for `#123C47` contrast ratio measurement.
   - Run Vitest test suite (`npm run test`) to verify 100% green tests.
