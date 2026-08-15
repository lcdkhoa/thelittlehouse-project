# Plan — Trang `/account/theme`

Spec: `docs/superpowers/specs/2026-08-09-account-theme-page-design.md`
Thi hành: **Inline Execution** (không subagent).

## Task 1 — i18n (`themes.page.*`)

Thêm vào `src/i18n/messages/vi.ts` và `en.ts`, **dưới `themes`** (cạnh `pattern`), giữ
nguyên `names` / `default` / `pattern` sẵn có:

```
page: {
  title, subtitle,
  skins,                       // "Bộ giao diện"
  filterLabel,                 // aria-label hàng chip
  levels:  { all, primary, middle, high, neutral },
  tags:    { primary, middle, high, neutral },   // "Gợi ý · Tiểu học" …
  patternNames: { linen, clouds, crayon, ruled, chalk, none },
  defaultAbout, defaultTag,
  about: { "nha-nho", "hoc-vui", "hop-mau", "muc-tim", "bang-xanh" },
  preview: { title, inUse, courseTitle, courseMeta, cta, secondary, correct, chosen, alert, saved },
}
```

Kiểm: `npx tsc --noEmit` không đỏ vì thiếu khoá bên `en`.

## Task 2 — `theme-catalog.ts` + test (TDD)

Viết test đỏ trước.

```ts
export type ThemeLevel = "primary" | "middle" | "high" | "neutral";
export const THEME_LEVEL: Record<ThemeId, ThemeLevel>;
export const LEVEL_FILTERS: readonly ["all", "primary", "middle", "high", "neutral"];
export type LevelFilter = (typeof LEVEL_FILTERS)[number];
export function matchesLevel(id: ThemeId | null, filter: LevelFilter): boolean;
```

Ràng buộc test:

- `matchesLevel(null, <mọi bộ lọc>) === true` — thẻ "Mặc định hệ thống" không bao giờ bị lọc mất.
- mỗi `ThemeId` khớp đúng một bộ lọc cấp học + `"all"`.
- `THEME_LEVEL` phủ **hết** `THEME_IDS` (test lặp qua `THEME_IDS`, không chép cứng danh sách —
  thêm bộ thứ 6 mà quên khai là đỏ ngay).

## Task 3 — `ThemeSkinCard.tsx` + test

Props: `{ id: ThemeId | null; selected: boolean; onSelect: () => void }`.

- Skin lấy từ `THEMES[id].skin`; `id === null` ⇒ skin của `useBrand()`.
- Ảnh thu nhỏ: nền `ramps.neutral[50]`, lớp hoa văn `buildPagePattern(skin.semantic.background.pattern, skin.ramps)`,
  thẻ giấy `neutral[0]`, nút `ramps.primary[600]`.
- `component="button"`, `aria-pressed={selected}`.

Test (đỏ trước):

- thẻ `hop-mau` vẽ `#0C7A6F` **kể cả khi** theme MUI bọc ngoài là `nha-nho` (bẫy §6.1).
- `id=null` + `themePreset=null` ⇒ `aria-pressed="true"`; `id="nha-nho"` cùng lúc đó ⇒ `"false"` (bẫy §6.4).
- bấm gọi `onSelect` đúng một lần.

## Task 4 — `ThemePatternPicker.tsx` + test

Props: `{ skin: ThemeSkin; value: PatternIntensity; onChange: (v) => void }`.

- Ba ô từ `PATTERN_INTENSITIES`, opacity từ `PATTERN_INTENSITY[key]` (**không** chép `0/.55/1`).
- Tiêu đề khối kèm tên hoa văn của bộ đang chọn.

Test: ba ô; opacity đúng theo `PATTERN_INTENSITY`; đổi `skin` ⇒ `background-image` đổi;
bấm gọi `onChange`.

## Task 5 — `ThemePreviewPanel.tsx`

Thuần trình bày, đọc `theme.palette.*` (đã là bộ đang chọn). Không nhánh ⇒ **được miễn test**
theo quy ước repo. Nếu thêm nhánh thì phải có test.

## Task 6 — `ThemeGallery.tsx` + test

State: `filter`. Đọc `useThemePreference()`, `useBrand()`, `useSnackbar()`, `useTranslation()`.

Hai hàm lưu **chép đúng ngữ nghĩa** `HeaderAuth.tsx:96-131`:

- `chooseTheme(id)` → PATCH `{ themePreset: id }` **và chỉ nó**.
- `choosePattern(v)` → PATCH `{ patternIntensity: v }` **và chỉ nó**.
- Lỗi (`!res.ok` hoặc throw) ⇒ lăn ngược giá trị **trước đó** + `snackbar.error(t("common.errors.generic"))`.

Test hành vi:

1. 6 thẻ khi bộ lọc "Tất cả".
2. Lọc "THCS" ⇒ còn "Mặc định hệ thống" + "Mực tím".
3. Bấm thẻ ⇒ `setThemePreset` gọi trước fetch; body PATCH **đúng bằng** `{themePreset:"…"}`.
4. Bấm nấc hoa văn ⇒ body **đúng bằng** `{patternIntensity:"…"}` (không kèm `themePreset`).
5. `res.ok === false` ⇒ lăn ngược + toast. Riêng một ca `fetch` reject.
6. **Bốn vai** (student / teacher / co-teacher / admin) đều thấy đủ 6 thẻ và 3 nấc —
   chốt "không có cổng" (spec §6.5).

## Task 7 — `page.tsx`

RSC. `runtime`/`dynamic` theo mẫu `account/communications/page.tsx`.
`generateMetadata` → `pageTitleFromKey("themes.page.title")`. Không test.

## Task 8 — `AccountNav.tsx` + test

Thêm item thứ 4 `{ href: "/account/theme", label: t("themes.page.title"), icon: <PaletteIcon size={16} /> }`,
**ngoài** nhánh `flags.billing`. Test: `flags.billing === false` vẫn thấy tab.

## Task 9 — `HeaderAuth.tsx` + test

Xoá: `chooseTheme`, `choosePattern`, `ListSubheader`×2, `MenuItem`×9, và import chết
(`Radio`, `ListSubheader`, `SparkleIcon`, `CheckIcon`, `PATTERN_INTENSITIES`/`PatternIntensity`,
`useSnackbar`). Giữ `THEME_IDS`/`THEMES` (ô màu) và `useThemePreference` (vòng viền).

Thêm một `MenuItem` "Giao diện" → `/account/theme`, kèm 5 ô màu
(`THEMES[id].skin.semantic.primary.main`), ô của skin **hiệu dụng**
(`resolveSkinId({themePreset, hostBrandId: useBrand().id})`) có vòng viền, và `ChevronIcon`.

Sửa test cũ: bỏ 2 `describe` đã chết ("theme-switch failure rollback",
"background-pattern control") + các ca chọn skin trong "appearance switcher".
Thêm: dòng dẫn `/account/theme`; **không còn** `role="radio"` nào trong menu;
`Divider` ngay trước đăng xuất (giữ D-357).

## Task 10 — Xác minh & đóng

1. `npx vitest run` các file liên quan → xanh.
2. `npm test` (full) → so với mốc "0 đỏ" (`known-preexisting-test-env-issues`).
3. `npx prettier --write` **chỉ file đã sửa**.
4. `npm run lint` + `npm run build`.
5. Tự phản biện: hành vi ẩn, edge case, 4 vai.
6. Decision Log `docs/changelogs.html` — một entry mới ở đuôi `DECISIONS[]`.
7. Memory ngoài repo.
