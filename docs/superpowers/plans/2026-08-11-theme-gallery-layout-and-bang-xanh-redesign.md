# Theme Gallery Layout & Bảng Xanh Dark Redesign Implementation Plan

Refine the `/account/theme` page layout and Bảng Xanh theme skin (`bang-xanh`) according to approved spec [`docs/superpowers/specs/2026-08-11-theme-gallery-layout-and-bang-xanh-redesign.md`](file:///d:/personal_repo/littlehouse-project/docs/superpowers/specs/2026-08-11-theme-gallery-layout-and-bang-xanh-redesign.md).

## Proposed Changes

### Theme Gallery Component

#### [MODIFY] [ThemeGallery.tsx](file:///d:/personal_repo/littlehouse-project/src/app/account/theme/ThemeGallery.tsx)

- Reorganize header controls (`<GroupTitle>` and filter chips) to sit above the 2-column grid container.
- Place skin cards grid in left column and `ThemePreviewPanel` in right column starting at the same top baseline.

### Theme Skin Bảng Xanh

#### [MODIFY] [bang-xanh.ts](file:///d:/personal_repo/littlehouse-project/src/themes/skins/bang-xanh.ts)

- Update `primary` ramp with darker chalkboard green `#123C47` (main - 11.46:1 on white).
- Change `background.pattern` to `"grid"`.
- Update ratio comments to match exact measurements (D-357).

### Unit Tests

#### [MODIFY] [skins.test.ts](file:///d:/personal_repo/littlehouse-project/src/themes/skins/skins.test.ts)

- Update ratio comments for `bang-xanh` skin test assertions.

## Verification Plan

### Automated Tests

- Run `npx vitest run src/themes/ src/styles/ src/app/account/theme/` to verify all 89 tests pass.
- Run `npm run typecheck` to verify TypeScript compile checks.
