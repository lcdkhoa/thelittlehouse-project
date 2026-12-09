# Storybook — style guide sống: kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> Repo này: implementer = OrcaRouter hoặc agy theo `docs/agent-handbook/CONTROLLER.md`; Claude là
> controller (D-435). Task 8 do controller làm.

**Goal:** Mọi component `src/components/Modern*` (30, sau khi đổi tên 4 primitive) có story chạy
được trong Storybook 11, mỗi story là một test vitest, CI build Storybook.

**Architecture:** Storybook 11 + `@storybook/nextjs-vite`. Một decorator `AppProviders` dựng cây
provider giống `src/app/Providers.tsx` (không font) và được dùng chung bởi Storybook và một file smoke
test gom mọi story qua `import.meta.glob` + `composeStories`. Font tách ra `src/app/fonts.ts` để
`layout.tsx` và Storybook cùng import.

**Tech Stack:** storybook / @storybook/nextjs-vite / @storybook/react / @storybook/addon-docs /
@storybook/addon-a11y / eslint-plugin-storybook **11.0.3**; react-docgen-typescript ^2.2.2;
@joshwooding/vite-plugin-react-docgen-typescript ^0.7.0; vitest 5 (project `dom`, jsdom 31).

**Spec:** `docs/superpowers/specs/2026-12-09-storybook-living-style-guide-design.md` (đọc trước).
Spike tham chiếu: `git show e27caa56:<path>` (nhánh local `spike/storybook`) — `.storybook/main.ts`,
`.storybook/preview.tsx`, 4 file `*.stories.tsx`.

## Global Constraints

- Mọi gói Storybook ở **11.0.3**, chỉ devDependencies; `npm audit` phải vẫn = 0.
- `core: { disableTelemetry: true }` trong `.storybook/main.ts`.
- Story: `src/components/<Name>/<Name>.stories.tsx`; `title` = `<Nhóm>/<Name>`, nhóm thuộc
  `Actions | Inputs | Feedback | Overlays | Data | Navigation | Layout | Icons | Patterns` (bảng ở
  spec 5.5).
- Mỗi component: story `Playground` + một story cho mỗi trạng thái/biến thể có ý nghĩa; tên story
  tiếng Anh PascalCase; mỗi story một dòng JSDoc tiếng Anh "khi nào dùng"; nội dung mẫu tiếng Việt.
- Story **không**: gọi mạng, đọc `.env`, viết hex/px trần, gọi hook trong `render` vô danh (dùng
  component có tên, ví dụ `function DialogDemo()`), dùng email thật (chỉ `@example.com`).
- **Không sửa hành vi/props/markup của component** để vừa story. Cần sửa ⇒ dừng và báo controller.
- Light-only. Không `applyStyles("dark")`.
- Sau khi sửa: `npx prettier --write <file đã đổi>` — **không** `npm run format`.
- Commit: author `lcdkhoa <lcdkhoa@hotmail.com>`, không trailer `Co-Authored-By`.

## Review Focus

1. **Smoke test xanh rỗng** — glob sai ⇒ 0 story ⇒ vẫn xanh. Test so số file glob với số file đếm
   bằng `fs` (Task 2, `stories harness › finds every story file`).
2. **Story gọi mạng** — `fetch` bị stub ném lỗi + ghi lại; mỗi story assert 0 lần gọi (Task 2).
3. **Font lệch sau khi chuyển file** — `src/app/fonts.ts` phải xuất đúng 9 biến như `layout.tsx` cũ
   (Task 2, `fonts.test.ts`); `test:layout` (Task 8).
4. **Skin không đổi trong test** — `AppProviders` với skin `hoc-vui` phải cho `theme.palette.primary.main`
   = `#2563EB`, `nha-nho` = `#1F5C43` (Task 2).
5. **Tên cũ sót trong chuỗi** — `vi.mock("@/components/AppPage")` không bị typecheck bắt; kiểm bằng
   `rg -w` (Task 1).

---

### Task 1: Đổi tên 4 primitive thành `Modern*` (spec 5.0)

**Files:**

- `git mv` `src/components/{AppPage,PageContainer,PageHeader,LoadingOverlay}` →
  `src/components/{ModernAppPage,ModernPageContainer,ModernPageHeader,ModernLoadingOverlay}`
- Modify: mọi file import (67 file trong `src`, `e2e`, `scripts`), `scripts/check-layout-guard.ts:53`,
  khoá `"src/components/LoadingOverlay/index.tsx"` trong `scripts/style-literals-baseline.json`
  (giữ nguyên số), `.claude/skills/component-reuse/SKILL.md`, `docs/design_philosophy.md`,
  `CLAUDE.md` + `AGENTS.md` (mục `/help`: `PageContainer` → `ModernPageContainer`; hai file phải giữ
  nội dung giống hệt).

**Interfaces:**

- Produces: default export `ModernAppPage`, `ModernPageContainer`, `ModernPageHeader`,
  `ModernLoadingOverlay`; type props đổi tên tương ứng (`ModernAppPageProps`…) nếu file có export type.

- [ ] **Step 1:** `git mv` 4 thư mục; đổi tên hàm `export default` và type props trong
      `index.tsx`; đổi tên trong `index.test.tsx` đi kèm (describe/import).
- [ ] **Step 2:** Sửa mọi import và mọi chuỗi `vi.mock("@/components/<Cũ>")`.
- [ ] **Step 3:** Sửa 5 nơi theo đường dẫn/tài liệu ở mục Files.
- [ ] **Step 4: Kiểm không sót**
      Run: `rg -w "AppPage|PageContainer|PageHeader|LoadingOverlay" src e2e scripts .claude CLAUDE.md AGENTS.md docs/design_philosophy.md`
      Expected: 0 dòng.
      Run: `rg "AppPageProps|PageHeaderProps|PageContainerProps|LoadingOverlayProps" src` — chỉ khớp tên có tiền tố `Modern`.
- [ ] **Step 5: Kiểm cổng**
      Run: `npm run typecheck && npm run lint && npm run test:style-literals && npx vitest run scripts/check-layout-guard.test.ts && npm test`
      Expected: tất cả xanh; số test bằng trước khi đổi tên.
- [ ] **Step 6: Commit** `refactor: đổi tên AppPage/PageContainer/PageHeader/LoadingOverlay thành Modern*`

### Task 2: Hạ tầng Storybook + font dùng chung + smoke test + 4 story từ spike + `Patterns/FormErrors`

**Files:**

- Create: `src/app/fonts.ts`, `src/app/fonts.test.ts`, `.storybook/main.ts`, `.storybook/AppProviders.tsx`,
  `.storybook/preview.tsx`, `.storybook/Introduction.mdx`, `src/components/stories.test.tsx`,
  `src/components/ModernButton/ModernButton.stories.tsx`,
  `src/components/ModernTextField/ModernTextField.stories.tsx`,
  `src/components/ModernDialog/ModernDialog.stories.tsx`,
  `src/components/ModernTable/ModernTable.stories.tsx`,
  `src/components/patterns/FormErrors.stories.tsx`
- Modify: `src/app/layout.tsx` (chỉ thay 9 khai báo font bằng import), `package.json` (devDeps +
  scripts `storybook`, `build-storybook`), `.gitignore` + `.dockerignore` (`storybook-static`;
  `.dockerignore` thêm `.storybook` và `**/*.stories.tsx`), `eslint.config.mjs` (ignore
  `storybook-static/**`; `eslint-plugin-storybook` flat `recommended` cho `**/*.stories.tsx`),
  `scripts/check-new-files-have-tests.ts` (`EXEMPT` + `/\.stories\.tsx$/`),
  `scripts/check-new-files-have-tests.test.ts`, `vitest.config.ts` (`coverage.exclude` +
  `"src/**/*.stories.tsx"`; `dom.include` + `"src/components/stories.test.tsx"` nếu glob hiện có chưa
  bắt — nó đã bắt qua `src/components/**/*.test.{ts,tsx}`, chỉ cần xác nhận).

**Interfaces:**

- Produces:
  - `src/app/fonts.ts`: `export const ALL_FONT_CLASSES: string` — chuỗi 9 class `variable` nối bằng
    dấu cách, **cùng thứ tự** với `layout.tsx` cũ; `export const FONT_VARIABLES: readonly string[]`
    = `["--font-baloo2","--font-bevn","--font-nunito","--font-comfortaa","--font-roboto-slab","--font-literata","--font-bricolage","--font-plex-mono","--font-hand"]`.
  - `.storybook/AppProviders.tsx`: `export default function AppProviders(props: { skin: string; locale: Locale; children: React.ReactNode }): JSX.Element`
    — thứ tự `BrandProvider(DEFAULT_BRAND_ID)` → `ThemePreferenceProvider key={skin} initial={{ themePreset: skin, patternIntensity: DEFAULT_PATTERN_INTENSITY }}` → `ThemeRegistry hostBrandId={DEFAULT_BRAND_ID}` → `SnackbarProvider` → `LocaleProvider key={locale} initialLocale={locale}`. **Không import font.**
  - `.storybook/preview.tsx`: decorator dùng `AppProviders` với `ctx.globals.skin`/`ctx.globals.locale`; thêm `ALL_FONT_CLASSES` lên `document.documentElement`; `globalTypes` skin (`THEME_IDS`) + locale (`vi`,`en`); `initialGlobals: { skin: "nha-nho", locale: "vi" }`; `tags: ["autodocs"]`; `parameters.nextjs.appDirectory: true`; `parameters.a11y.test: "todo"`.
  - `src/components/stories.test.tsx`: harness mà Task 3–7 dựa vào — story mới tự được test, không sửa file này.

- [ ] **Step 1: Viết `src/app/fonts.test.ts` (đỏ — file chưa có)**
      Mock `next/font/google` (mỗi hàm trả `{ variable: <options.variable> }`). Test
      `exports the 9 font variables in layout order`: `expect(ALL_FONT_CLASSES.split(" ")).toEqual(FONT_VARIABLES)`
      và `expect(FONT_VARIABLES).toHaveLength(9)`.
- [ ] **Step 2:** Tạo `src/app/fonts.ts` (chép nguyên 9 khai báo từ `layout.tsx`), `layout.tsx` import
      `ALL_FONT_CLASSES` từ `./fonts`. Chạy `npx vitest run src/app/fonts.test.ts` ⇒ PASS.
- [ ] **Step 3:** Cài devDeps (Tech Stack, gồm `@storybook/react` và `eslint-plugin-storybook`), tạo
      `.storybook/*` theo Interfaces (lấy spike làm gốc, `main.ts` gồm `reactDocgen: "react-docgen-typescript"`
  - `propFilter` bỏ prop có `parent.fileName` chứa `node_modules`), scripts, ignore files, ESLint.
    Run: `npm audit` ⇒ 0; `npm run build-storybook` ⇒ "Storybook build completed successfully".
- [ ] **Step 4: Viết `src/components/stories.test.tsx`**
  - `const modules = import.meta.glob("./**/*.stories.tsx", { eager: true })`.
  - `describe("stories harness")`:
    - `it("finds every story file")`: đếm `*.stories.tsx` dưới `src/components` bằng `fs` (đệ quy) ⇒
      `expect(Object.keys(modules).length).toBe(countFromFs)` và `> 0`.
    - `it("AppProviders applies the skin")`: render một probe `useTheme()` trong
      `<AppProviders skin="hoc-vui" locale="vi">` ⇒ `primary.main` = `#2563EB`; `nha-nho` ⇒ `#1F5C43`.
  - Với mỗi module: `composeStories(mod)` từ `@storybook/react`; với mỗi story một `it("<title> › <Story>")`:
    stub `globalThis.fetch` = `vi.fn(() => Promise.reject(new Error("network in story")))`; spy
    `console.error`; render `<AppProviders skin="nha-nho" locale="vi"><Story /></AppProviders>`;
    nếu `Story.play` có thì `await Story.run()` (hoặc bỏ và ghi lý do trong commit nếu không chạy
    được trên vitest 5); assert `fetch` 0 lần gọi, `console.error` 0 lần (in nội dung khi fail),
    `document.body.textContent.trim()` khác rỗng **hoặc** có phần tử `svg/img/input` trong body.
  - `next/navigation` đã được mock sẵn trong `test/setup.ts:38`.
- [ ] **Step 5:** Làm lại 4 story từ spike theo Global Constraints (JSDoc từng story, `DialogDemo`
      có tên thay `render` dùng hook); viết `Patterns/FormErrors`: một form `ModernTextField` có lỗi field
      (`error` + `helperText` + `id`), `ModernAlert severity="error"` ở đầu, nút mở `ModernSnackbar`
      (lỗi hệ thống) — 3 tầng D-317→D-324.
- [ ] **Step 6: Chứng minh harness đỏ được (đột biến, không commit)**
      (a) cho một story `throw new Error("x")` ⇒ test story đó đỏ; (b) cho một story gọi `fetch("/api/x")`
      ⇒ đỏ; (c) đổi pattern glob thành `./**/*.storiez.tsx` ⇒ `finds every story file` đỏ. Hoàn tác cả 3.
- [ ] **Step 7:** `scripts/check-new-files-have-tests.test.ts` thêm case `"src/components/X/X.stories.tsx"` ⇒
      `needsTest` = `false`; sửa `EXEMPT`; `vitest.config.ts` coverage exclude.
- [ ] **Step 8: Kiểm cổng**
      Run: `npm run typecheck && npm run lint && npm run test:style-literals && npm run test:new-files && npx vitest run src/components/stories.test.tsx src/app/fonts.test.ts scripts/check-new-files-have-tests.test.ts && npm run build-storybook`
      Expected: xanh; ghi thời gian chạy `stories.test.tsx` vào commit message.
- [ ] **Step 9: Commit** `feat(storybook): hạ tầng + font dùng chung + smoke test + 5 story đầu`

### Task 3: Story nhóm Actions còn lại (cần giả lập đăng nhập và mạng)

**Files:** Create `ModernFavoriteButton.stories.tsx`, `ModernShareButton.stories.tsx`,
`ModernImportButton.stories.tsx` (mỗi file trong thư mục component).

**Interfaces:** Consumes harness Task 2. Trạng thái đăng nhập: mock module `@/contexts/AuthContext`
(`sb.mock` trong `.storybook/preview.tsx` + bản mock trong `src/contexts/__mocks__/` hoặc cách tương
đương mà Storybook 11 hỗ trợ; trong vitest: `vi.mock` ở `stories.test.tsx`). Không export context
mới trong file sản phẩm.

- [ ] **Step 1:** Đọc `index.tsx` từng component, liệt kê nhánh hiển thị (khách / đã đăng nhập /
      đã thích / đang tải…).
- [ ] **Step 2:** Viết story cho từng nhánh; API thì stub trong story (`beforeEach`) sao cho harness
      ghi nhận 0 lần gọi `fetch` thật. `sb.mock` không chạy ⇒ chỉ story khách, ghi lý do trong commit.
- [ ] **Step 3:** Run `npx vitest run src/components/stories.test.tsx && npm run lint && npm run typecheck && npm run build-storybook` ⇒ xanh.
- [ ] **Step 4: Commit** `feat(storybook): story Actions (Favorite/Share/Import)`

### Task 4: Story Feedback + Layout (11 component)

**Files:** Create story cho `ModernAlert`, `ModernSnackbar`, `ModernEmptyState`, `ModernHelpTooltip`,
`ModernPremiumFeature`, `ModernLoadingOverlay` (nhóm Feedback), `ModernPanel`, `ModernText`,
`ModernAppPage`, `ModernPageContainer`, `ModernPageHeader` (nhóm Layout).

- [ ] **Step 1:** Mỗi component: đọc props + nhánh, viết `Playground` + story từng trạng thái.
      `ModernPremiumFeature`: nếu đọc entitlement context, bọc provider trong story (không sửa component).
      `ModernAppPage`/`ModernPageContainer`: `parameters.layout = "fullscreen"`.
- [ ] **Step 2:** Run như Task 3 Step 3 ⇒ xanh.
- [ ] **Step 3: Commit** `feat(storybook): story Feedback + Layout`

### Task 5: Story Inputs còn lại (6 component, nặng nhất)

**Files:** Create story cho `ModernSearchBar`, `ModernDateTimePicker` (mỗi `mode`: `datetime`, `date`,
`time`, `range`), `ModernToggle` (`label`, `size="small"`), `ModernField`, `ModernDropzone`,
`ModernFilter`.

- [ ] **Step 1:** Viết story; với mỗi input có thể báo lỗi, có story lỗi (`error` + `helperText` + `id`).
- [ ] **Step 2:** Run như Task 3 Step 3 ⇒ xanh. Đo thời gian `stories.test.tsx`; > 30 s ⇒ ghi số vào
      commit message và báo controller (không tự tắt story).
- [ ] **Step 3: Commit** `feat(storybook): story Inputs`

### Task 6: Story Overlays + Data + Navigation + `Icons/Gallery`; bỏ icon-showcase

**Files:**

- Create story cho `ModernFormDrawer`, `ModernChip`, `ModernInformationCard`, `ModernBreadcrumb`,
  `ModernPagination`, `ModernTabs`; `src/components/icons/Gallery.stories.tsx` (`title: "Icons/Gallery"`).
- Delete: `src/components/icons/icon-showcase.html`, `icons-data.js`, `generate-icon-data.js`; bỏ 2
  dòng ignore tương ứng trong `eslint.config.mjs`.

**Interfaces:** Gallery đọc `import * as Icons from "@/components/icons"`, lọc export có tên kết thúc
`Icon`; args `query: string`, `size: number` (mặc định 24), `color` chọn từ khoá palette của theme
(`primary.main`, `text.primary`, `error.main`…); mỗi ô hiện icon + tên import.

- [ ] **Step 1:** Viết các story; `ModernPagination` dùng `parameters.nextjs.navigation` trong Storybook.
- [ ] **Step 2:** Xoá 3 file showcase; `rg "icon-showcase|icons-data|generate-icon-data" --hidden -g '!docs/changelogs.html'` ⇒ 0 dòng.
- [ ] **Step 3:** Run như Task 3 Step 3 ⇒ xanh.
- [ ] **Step 4: Commit** `feat(storybook): story Overlays/Data/Navigation + Icons/Gallery; bỏ icon-showcase`

### Task 7: Cổng đầy đủ + bước CI

**Files:** Modify `src/components/stories.test.tsx`, `.github/workflows/ci.yml` (job `checks`).

- [ ] **Step 1: Test đỏ trước** — `it("every Modern* component has a story")`: liệt kê thư mục
      `src/components/Modern*/`; với mỗi `<Name>` kỳ vọng có key `./<Name>/<Name>.stories.tsx` trong
      `modules`; fail in danh sách thiếu. Đột biến: đổi tên tạm một file story ⇒ đỏ, in đúng tên; hoàn tác.
- [ ] **Step 2:** `ci.yml` job `checks`: thêm `- run: npm run build-storybook` ngay sau
      `- run: npm run typecheck`, kèm comment một dòng (lý do: bắt lỗi import/config mà vitest không thấy;
      không upload artifact vì quota 500 MB).
- [ ] **Step 3:** Run `npm test && npm run lint && npm run typecheck && npm run build-storybook` ⇒ xanh.
- [ ] **Step 4: Commit** `ci(storybook): cổng đủ story cho Modern* + build-storybook trong checks`

### Task 8 (controller): tài liệu, đo layout, Decision Log, PR

- [ ] **Step 1:** Quy ước (spec 5.6): CLAUDE.md + AGENTS.md (giống hệt), skill `component-reuse`,
      `docs/agent-handbook/CONTROLLER.md` §3, `ANTIGRAVITY.md`/`PROJECT_MEMORY.md`,
      `docs/design_philosophy.md`.
- [ ] **Step 2:** `set -a; . ./.env.local; set +a; npm run test:layout` ⇒ xanh; so `className` của
      `<html>` trên trang thật trước/sau: 9 biến font giống hệt.
- [ ] **Step 3:** Review độc lập (Opus, 4 vai) trên cả nhánh; sửa qua implementer.
- [ ] **Step 4:** D-480 trong `docs/changelogs.html` (số đo spike, thời gian `stories.test.tsx`, thời
      gian `build-storybook` trên CI, `test:layout`); memory; push + `gh pr create --base master`.
