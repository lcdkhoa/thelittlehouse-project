# Đợt 0 "Lề vở": nền token, không đổi hình — Implementation Plan

> **For agentic workers:** implementer là agy theo D-435, đọc `docs/agent-handbook/ANTIGRAVITY.md`
> trước. Không dùng `superpowers:subagent-driven-development`. Các bước ghi **[Controller]** do
> Claude Opus effort high làm, agy không làm. Bước dùng `- [ ]` để theo dõi.

**Goal:** Skin đổi được hình khối và cỡ chữ, thuật ngữ thống nhất, tên route có cổng kiểm tra, còn skin Nhà Nhỏ không đổi một pixel.

**Architecture:** `BrandConfig` có thêm trường bắt buộc `shape`. `theme.ts` và `semanticCssVars` đọc `shape`, rồi phát `--lh-radius-*` và `--lh-text-*`. Giao diện DOM chuyển giá trị khớp thang sang biến CSS. Cổng ratchet chặn giá trị viết thẳng tăng lại. So ảnh Playwright chứng minh không đổi hình.

**Tech Stack:** Next.js 16, MUI 9 + Emotion, TypeScript, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-03-ui-revamp-le-vo-design.md`, mục 5 và 7.

## Global Constraints

- Nhánh việc `feat/le-vo-phase0-tokens`, tạo từ `master`. Không làm trên `master` hay `deploy/*`.
- Không đổi giá trị bo góc nào của Nhà Nhỏ (D-379). Cấm làm tròn sang bậc gần nhất.
- Không đổi id skin. Không thêm font, không đụng `app/layout.tsx` (font thuộc đợt 1).
- agy không đọc hoặc in `.env*`, không ghi DB, không chạy `next dev`, không chạy `test:layout`, không chạy `test:visual`.
- Không `npm run format`. Chỉ `npx prettier --write <file đã sửa>`.
- Commit: tác giả `lcdkhoa <lcdkhoa@hotmail.com>`, **không** có dòng `Co-Authored-By`.
- Mọi file mới trong `scripts/` có `.test.ts`. Mọi test mới phải thấy đỏ trước.

## Review Focus

1. Biến CSS lọt vào chỗ không phải CSS (chứng chỉ, Excel, email, `ctx.font`, thuộc tính SVG) thì chữ mất cỡ mà không báo lỗi. Task 3 giới hạn phạm vi và có bước grep.
2. Trang khoá học dùng skin của chủ khoá: `--lh-radius-*` phải có trong `skinCssVars`, nếu không cây con lấy bo góc của host. Task 2 có test.
3. Biến chèn `{module}`, `{modules}` bị dịch thì câu hiện sai và `t()` không thay được giá trị. Task 6 có test.
4. Bản tiếng Anh bị đổi theo. Task 6 có bước chứng minh `en.ts` không đổi.
5. Dialog, Menu, Tooltip render qua portal ra ngoài `data-skin`, nên đọc biến ở `:root` của host. Đợt 0 mọi skin cùng giá trị nên chưa thấy. Đây là rủi ro khi một skin đầu tiên đổi `shape`, ghi vào Decision Log.

---

### Task 0: [Controller] Chuẩn bị nhánh

- [ ] **Step 1:** `git checkout -b feat/le-vo-phase0-tokens master`, rồi commit spec, plan, `CLAUDE.md`, `AGENTS.md`, `docs/agent-handbook/*`, `docs/changelogs.html`. Commit này là `FIX_BASE`.
- [ ] **Step 2:** Chạy `agy-doctor`, phải báo `All checks passed`.
- [ ] **Step 3:** Đo mốc: `npm test`, ghi dòng `Test Files` / `Tests` vào `.superpowers/sdd/le-vo-phase0-tokens/progress.md`.
- [ ] **Step 4:** Kiểm tra `/api/auth/get-session` của `STUDENT_*` trả vai `student`. Sai vai ⇒ dừng, báo owner.

### Task 1: Bộ so ảnh

**Files:**

- Create: `playwright.visual.config.ts`, `e2e/visual/no-visual-change.spec.ts`
- Modify: `package.json` (thêm `"test:visual": "playwright test --config playwright.visual.config.ts"`)

**Interfaces:**

- Produces: lệnh `npm run test:visual`, ảnh mốc ở `.superpowers/visual-baseline/` (đã gitignore).

- [ ] **Step 1: Viết `playwright.visual.config.ts`**

Dựa theo `playwright.layout.config.ts`, khác ở các điểm sau:

- `testDir: "./e2e/visual"`, `workers: 1`, `retries: 0`.
- Không có `webServer`. `baseURL` lấy từ `PLAYWRIGHT_BASE_URL`, mặc định `http://localhost:3000`.
- `snapshotPathTemplate: ".superpowers/visual-baseline/{projectName}/{arg}{ext}"`.
- `expect.toHaveScreenshot: { maxDiffPixels: 0, animations: "disabled", caret: "hide", fullPage: true }`.
- Hai project: `desktop` (1440×900), `mobile` (390×844). Viewport khai ở tầng project, sau `devices` (xem comment trong `playwright.layout.config.ts`).
- Đầu file nạp `.env.local` bằng `dotenv`, không in giá trị nào.

- [ ] **Step 2: Viết `e2e/visual/no-visual-change.spec.ts`**

Bảng trang:

| Nhóm      | Đăng nhập                           | Trang                                                        |
| --------- | ----------------------------------- | ------------------------------------------------------------ |
| khách     | không                               | `/`, `/login`, `/pricing`                                    |
| giáo viên | `TEACHER_EMAIL`, `TEACHER_PASSWORD` | `/teach`, `/teach/classroom`, `/teach/questions`, `/account` |
| học sinh  | `STUDENT_EMAIL`, `STUDENT_PASSWORD` | `/my-learning`, `/courses`                                   |
| trình học | không, dùng `LAYOUT_PLAYER_URL`     | URL đó                                                       |

Mỗi trang: `page.clock.setFixedTime(new Date("2026-11-03T09:00:00+07:00"))` trước `goto`, chờ `networkidle` và `document.fonts.ready`, rồi `expect(page).toHaveScreenshot("<tên>.png", { mask: [page.locator("video")] })`. Đăng nhập: chờ `networkidle` thêm 1500ms để form hydrate, rồi điền qua `getByRole("textbox", { name: "Email" })` và `getByRole("textbox", { name: /mật khẩu|password/i })`. Thiếu biến môi trường ⇒ test ném lỗi, không bỏ qua.

- [ ] **Step 3: Kiểm tra danh sách test**

Run: `npx playwright test --config playwright.visual.config.ts --list`
Expected: 20 test (10 trang × 2 project).

- [ ] **Step 4: Commit** `test(visual): bộ so ảnh chứng minh đợt 0 không đổi hình`

- [ ] **Step 5: [Controller] Chụp mốc**

Chạy `npm run build`, `npm run start`, rồi `PLAYWRIGHT_BASE_URL=http://localhost:3000 npm run test:visual -- --update-snapshots`. Chạy lại lần hai không có cờ đó. Lần hai phải 20/20 xanh. Trang nào đỏ ở lần hai là trang không ổn định: thêm mask hoặc báo owner, không nới `maxDiffPixels`.

### Task 2: `shape` trong skin

**Files:**

- Create: `src/styles/default-shape.ts`
- Modify: `src/brands/types.ts`, `src/brands/nha-nho.ts`, `src/themes/types.ts`, `src/themes/registry.ts`, `src/themes/skins/{bang-xanh,hoc-vui,hop-mau,muc-tim,tia-sang}.ts`, `src/styles/brand.config.ts`, `src/styles/semantic.ts`, `src/styles/theme.ts`
- Test: `src/styles/semantic.test.ts`, `src/themes/registry.test.ts`

**Interfaces:**

- Produces:

```ts
// src/brands/types.ts
export interface SkinShape {
  radius: { xs: number; sm: number; md: number; lg: number; xl: number; pill: number };
  text: { "2xs": string; xs: string; sm: string; md: string; base: string; lg: string; xl: string };
  /** Nhân với độ đậm của bóng. 1 = như hiện tại. */
  shadowStrength: number;
}
// BrandConfig thêm: shape: SkinShape (bắt buộc)
// src/styles/default-shape.ts
export const DEFAULT_SHAPE: SkinShape;
// src/styles/theme.ts
export function buildSkinTheme(skin: ThemeSkin): Theme; // đổi từ private sang export
```

Giá trị `DEFAULT_SHAPE`:

- `radius`: `xs 8, sm 12, md 18, lg 24, xl 34, pill 9999`.
- `text`: `"2xs" "0.6875rem", xs "0.75rem", sm "0.8125rem", md "0.875rem", base "0.9375rem", lg "1rem", xl "1.125rem"`.
- `shadowStrength: 1`.

- [ ] **Step 1: Viết test đỏ**

Trong `src/themes/registry.test.ts`:

- `every skin carries a shape`: với mỗi id trong `THEME_IDS`, `getThemeSkin(id).shape` `toEqual(DEFAULT_SHAPE)`.
- `a skin can change geometry`: `buildSkinTheme({ ...getThemeSkin("nha-nho"), shape: { ...DEFAULT_SHAPE, radius: { ...DEFAULT_SHAPE.radius, md: 4 } } }).shape.borderRadius` bằng `4`.
- `default shadows stay byte-identical`: `createThemeSkin("nha-nho").shadows[1]` bằng `"0px 1px 2.2px rgba(var(--lh-shadow-rgb),0.052), 0px 1px 1px rgba(var(--lh-shadow-rgb),0.036)"`.
- `shadowStrength scales opacity`: với `shadowStrength: 2`, `shadows[1]` chứa `,0.104)`.

Trong `src/styles/semantic.test.ts`:

- `semanticCssVars(skin)["--lh-radius-md"]` bằng `"18px"`, `["--lh-radius-pill"]` bằng `"9999px"`, `["--lh-text-2xs"]` bằng `"0.6875rem"`.

Trong `src/themes/skin-css-vars.test.ts`:

- `skinCssVars("hop-mau")["--lh-radius-md"]` bằng `"18px"`.

- [ ] **Step 2: Chạy test, thấy đỏ**

Run: `npx vitest run src/themes/registry.test.ts src/styles/semantic.test.ts src/themes/skin-css-vars.test.ts`
Expected: FAIL vì `shape` và `DEFAULT_SHAPE` chưa có.

- [ ] **Step 3: Thêm `SkinShape`, `DEFAULT_SHAPE`, khai `shape: DEFAULT_SHAPE` ở nha-nho và năm skin**

`default-shape.ts` chỉ `import type` từ `@/brands/types`, để tránh vòng import với `brand.config.ts`. `brand.config.ts` đổi thành `export const radius = DEFAULT_SHAPE.radius`. Sửa `ThemeSkin` thêm `"shape"`, và `skinOf` trong `registry.ts` truyền `shape: b.shape`.

- [ ] **Step 4: Sửa `theme.ts`**

Export `buildSkinTheme`. Sáu chỗ `radius.*` đọc `skin.shape.radius.*`. `buildShadows` nhận `strength: number` và nhân hai độ đậm trước `.toFixed(3)`.

- [ ] **Step 5: Sửa `semantic.ts`**

Thêm `"shape"` vào `Pick` của `semanticCssVars`. Phát `--lh-radius-<khoá>` dạng `<số>px` và `--lh-text-<khoá>`.

- [ ] **Step 6: Chạy test, thấy xanh**

Run: `npx vitest run src/themes src/styles src/brands src/app/account/theme` và `npm run typecheck`
Expected: PASS. Fixture thiếu `shape` thì thêm `shape: DEFAULT_SHAPE`.

- [ ] **Step 7: Commit** `feat(theme): skin có hình khối, cỡ chữ và độ đậm bóng`

### Task 3: Cổng chữ viết thẳng và chuyển sang biến CSS

**Files:**

- Create: `scripts/check-style-literals.ts`, `scripts/check-style-literals.test.ts`, `scripts/style-literals-baseline.json`
- Modify: `package.json` (thêm `"test:style-literals": "tsx scripts/check-style-literals.ts"`), các file trong `src/app` và `src/components`

**Interfaces:**

- Produces:

```ts
export type LiteralCounts = { radius: number; fontSize: number; shadow: number };
export function shouldScan(relPath: string): boolean;
export function countLiterals(source: string): LiteralCounts;
export function regressions(
  current: Record<string, LiteralCounts>,
  baseline: Record<string, LiteralCounts>,
): string[];
```

Theo khuôn `scripts/check-i18n.ts`: logic quét nằm trong `main()`, import file không được gọi `process.exit`.

Định nghĩa đếm:

- `radius`: `/\bborderRadius:\s*["'`]\d[\d.]*(px|rem)/g`
- `fontSize`: `/\bfontSize:\s*(?:\d|["'`]\d)/g`
- `shadow`: `/\bboxShadow:\s*["'`]\d/g`

`shouldScan`: chỉ `.ts`, `.tsx` trong `src/`. Loại `.test.`, `src/lib/`, `src/utils/`, `src/styles/`, `src/themes/`, `src/brands/`, `src/app/api/`.

- [ ] **Step 1: Viết test đỏ** trong `scripts/check-style-literals.test.ts`

- `countLiterals('sx={{ borderRadius: "10px" }}').radius` bằng `1`.
- `countLiterals("borderRadius: 2").radius` bằng `0` (số trong `sx` theo theme).
- `countLiterals('borderRadius: "50%"').radius` bằng `0`.
- `countLiterals('borderRadius: "var(--lh-radius-sm)"').radius` bằng `0`.
- `countLiterals("fontSize: 11").fontSize` bằng `1`, `countLiterals('fontSize: "0.85rem"').fontSize` bằng `1`, `countLiterals('fontSize: "var(--lh-text-sm)"').fontSize` bằng `0`.
- `countLiterals('boxShadow: "0 1px 2px rgba(0,0,0,0.05)"').shadow` bằng `1`, `countLiterals("boxShadow: 1").shadow` bằng `0`.
- `shouldScan("src/lib/cert-generator.ts")` bằng `false`, `shouldScan("src/components/Foo/index.tsx")` bằng `true`, `shouldScan("src/components/Foo/index.test.tsx")` bằng `false`.
- `regressions({ a: { radius: 2, fontSize: 0, shadow: 0 } }, { a: { radius: 1, fontSize: 0, shadow: 0 } })` có một phần tử chứa `a`.
- `regressions({ b: { radius: 1, fontSize: 0, shadow: 0 } }, {})` có một phần tử chứa `b` (file mới phải bằng 0).
- `regressions({ a: { radius: 0, fontSize: 0, shadow: 0 } }, { a: { radius: 1, fontSize: 0, shadow: 0 } })` rỗng.

Thêm test sống: quét repo thật và so với `style-literals-baseline.json`, kết quả `regressions` phải rỗng.

- [ ] **Step 2: Chạy test, thấy đỏ**

Run: `npx vitest run scripts/check-style-literals.test.ts`
Expected: FAIL vì chưa có hàm.

- [ ] **Step 3: Implement** các hàm và `main()`. Cờ `--write-baseline` ghi mốc, mặc định chỉ so.

- [ ] **Step 4: Chuyển bo góc bằng codemod chạy một lần, không commit script**

Phạm vi: `src/app` (trừ `src/app/api`) và `src/components`, bỏ file test.

| Từ                                                                        | Thành                                 |
| ------------------------------------------------------------------------- | ------------------------------------- |
| `` `${tokens.radius.K}px` ``, `` `${radius.K}px` ``                       | `"var(--lh-radius-K)"`                |
| `` `${tokens.radius.K}px !important` ``, `` `${radius.K}px !important` `` | `"var(--lh-radius-K) !important"`     |
| `borderRadius: "8px"`                                                     | `borderRadius: "var(--lh-radius-xs)"` |
| `borderRadius: "12px"`                                                    | `borderRadius: "var(--lh-radius-sm)"` |
| `borderRadius: "18px"`                                                    | `borderRadius: "var(--lh-radius-md)"` |
| `borderRadius: "24px"`                                                    | `borderRadius: "var(--lh-radius-lg)"` |
| `borderRadius: "34px"`                                                    | `borderRadius: "var(--lh-radius-xl)"` |

`K` là `xs`, `sm`, `md`, `lg`, `xl`, `pill`. Giá trị khác (`"10px"`, `"16px"`, `999`, `"50%"`, `PLAYER_CARD_RADIUS_PX`) giữ nguyên. Xoá import `radius`, `tokens` không còn dùng.

- [ ] **Step 5: Chuyển cỡ chữ bằng codemod cùng phạm vi**

Chỉ các giá trị sau của `fontSize:`:

| Giá trị                       | Token                 |
| ----------------------------- | --------------------- |
| `11`, `"11px"`, `"0.6875rem"` | `var(--lh-text-2xs)`  |
| `12`, `"12px"`, `"0.75rem"`   | `var(--lh-text-xs)`   |
| `13`, `"13px"`, `"0.8125rem"` | `var(--lh-text-sm)`   |
| `14`, `"14px"`, `"0.875rem"`  | `var(--lh-text-md)`   |
| `15`, `"15px"`, `"0.9375rem"` | `var(--lh-text-base)` |
| `16`, `"16px"`, `"1rem"`      | `var(--lh-text-lg)`   |
| `18`, `"18px"`, `"1.125rem"`  | `var(--lh-text-xl)`   |

Giá trị khác giữ nguyên. Không có giá trị `boxShadow` nào được chuyển: mọi bậc của `theme.shadows` có hai lớp theo `--lh-shadow-rgb`, nên không literal nào khớp đúng.

- [ ] **Step 6: Soát chỗ không phải CSS**

Run: `npm run typecheck`
Lỗi kiểu `string` vào chỗ cần `number` nghĩa là chỗ đó không phải CSS: hoàn tác đúng chỗ đó về literal.

Run: `git grep -n "var(--lh-" -- "src/lib" "src/utils" "src/app/api"`
Expected: chỉ có các dòng đã có trước nhánh (so với `FIX_BASE`).

Soát thêm mọi `<svg`, `<text`, `getContext(` trong file đã sửa. Biến CSS trong thuộc tính SVG không có hiệu lực, chỉ hợp lệ trong `style` hoặc `sx`.

- [ ] **Step 7: Ghi mốc, chạy xanh**

Run: `npx tsx scripts/check-style-literals.ts --write-baseline`, rồi `npx vitest run scripts/check-style-literals.test.ts`, `npm run lint`, `npm test`
Expected: PASS. Test hình-dạng-vỏ đỏ ⇒ **không** sửa assertion, ghi vào báo cáo.

- [ ] **Step 8: Commit** `refactor(ui): bo góc và cỡ chữ khớp thang đọc từ token skin`

### Task 4: Khoá tương phản

**Files:**

- Modify: `src/themes/skins/skins.test.ts`, `docs/design_philosophy.md`

- [ ] **Step 1: Viết test**

- Thêm `{ id: "nha-nho", skin: getThemeSkin("nha-nho"), name: "nhaNho" }` vào lượt `verifySkinStructure`. Lượt D-357 đọc file trong `skins/`, nên giữ danh sách năm skin riêng cho lượt đó.
- Thêm `describe("text on a tint (D-433)")`: với mỗi id trong `THEME_IDS`, và mỗi cặp `primary/primary`, `secondary/accent`, `success/success`, `warning/premium`, `error/error`, `info/info`, `calculateContrastRatio(semantic[k].dark, ramps[r][50])` và `[100]` đều `>= 4.5`.

- [ ] **Step 2: Chạy test**

Run: `npx vitest run src/themes/skins/skins.test.ts`
Expected: PASS. Số đo ngày 2026-11-03 cho thấy cặp này đạt ở cả sáu skin.

- [ ] **Step 3: Đột biến**

Tạm đổi `success.dark` của `hop-mau` thành `success[400]`, chạy lại, phải FAIL, rồi hoàn tác. Ghi `mutation ... RED ok` vào ledger.

- [ ] **Step 4: Thêm vào `docs/design_philosophy.md`** quy tắc "chữ trên nền nhạt dùng `.dark`, không dùng `.main`", và ghi skin giờ có `shape` với giá trị mặc định không đổi (D-379 vẫn giữ).

- [ ] **Step 5: Commit** `test(theme): khoá tương phản chữ trên nền nhạt cho cả sáu skin`

### Task 5: Cổng tên route

**Files:**

- Create: `src/app/route-names.test.ts`

Vitest project `unit` đã nhận `src/app/**/*.test.ts`.

- [ ] **Step 1: Viết test**

Hàm nội bộ `invalidSegments(segments: string[]): string[]`. Bỏ qua đoạn bắt đầu bằng `[`, `(`, `@`, `_`. Đoạn còn lại phải khớp `^[a-z0-9]+(-[a-z0-9]+)*$`.

- `invalidSegments(["hoc-tap "])` trả `["hoc-tap "]`.
- `invalidSegments(["Học"])` trả `["Học"]`, `invalidSegments(["my_learning"])` trả `["my_learning"]`.
- `invalidSegments(["[slug]", "(group)", "my-learning"])` trả `[]`.
- Test sống: duyệt mọi thư mục dưới `src/app`, `invalidSegments` trả `[]`.

- [ ] **Step 2: Chạy, và nhìn số test**

Run: `npx vitest run src/app/route-names.test.ts`
Expected: PASS, 4 test. "No test files found" là sai.

- [ ] **Step 3: Đột biến**

Tạo tạm thư mục `src/app/khoa_hoc`, chạy lại, phải FAIL, rồi xoá.

- [ ] **Step 4: Commit** `test(routes): cổng tên route tiếng Anh không dấu (D-434)`

### Task 6: [Controller] So ảnh sau khi đổi token

**Điều kiện:** Task 2 tới Task 5 đã xong, chưa làm Task 7.

- [ ] **Step 1:** `npm run build`, `npm run start`, rồi `npm run test:visual`. Expected: 20/20 xanh với `maxDiffPixels: 0`. Đỏ ⇒ gửi ảnh diff và tên trang cho agy bằng `--conversation <id>`.
- [ ] **Step 2:** `npm run test:layout` với `LAYOUT_PLAYER_URL`, vì Task 3 sửa `PlayerRail.tsx`. Ghi số đo vào ledger để dán vào Decision Log.

### Task 7: Thuật ngữ

**Files:**

- Modify: `scripts/check-i18n.ts`, `scripts/check-i18n.test.ts`, `src/i18n/messages/vi.ts`, `src/app/help/content/**/*.html`, `src/components/Landing/content.ts`, `src/app/api/**/route.ts`, các test đang so chuỗi cũ

**Interfaces:**

- Produces:

```ts
// scripts/check-i18n.ts
export const BANNED_VI_TERMS: readonly RegExp[];
export function bannedTerms(text: string): string[]; // bỏ qua nội dung trong {…} trước khi so
```

Từ cấm: `khóa`, `Khóa`, `học viên`, `Học viên`, `trợ giảng`, `Trợ giảng`, `đồng giảng`, `Đồng giảng`, `module`, `Module`, `Momentum`.

- [ ] **Step 1: Viết test đỏ** trong `scripts/check-i18n.test.ts`

- `bannedTerms("Khóa học")` có `Khóa`.
- `bannedTerms("Khoá học")` rỗng.
- `bannedTerms("dừng ở {module}")` rỗng.
- `bannedTerms("{modules} module")` có `module`.
- `bannedTerms("Trợ giảng")` có `Trợ giảng`.

- [ ] **Step 2: Chạy test, thấy đỏ**

Run: `npx vitest run scripts/check-i18n.test.ts`
Expected: FAIL vì chưa có hàm.

- [ ] **Step 3: Implement `bannedTerms`, và gọi trong `main()`**

`main()` duyệt mọi chuỗi giá trị của catalog `vi`. Với `help/content`, chỉ quét phần trong `<section data-locale="vi">`. Với `Landing/content.ts` và `src/app/api/**/route.ts`, chỉ quét các từ có dấu (bỏ `module`, `Module`) và bỏ dòng comment.

- [ ] **Step 4: Đổi chữ**

Chỉ đổi **giá trị** chuỗi, không đổi khoá, biến chèn, tên biến, comment.

| Từ                        | Thành                  |
| ------------------------- | ---------------------- |
| `khóa`, `Khóa`            | `khoá`, `Khoá`         |
| `học viên`, `Học viên`    | `học sinh`, `Học sinh` |
| `trợ giảng`, `đồng giảng` | `giáo viên phụ`        |
| `Trợ giảng`, `Đồng giảng` | `Giáo viên phụ`        |
| `module`, `Module`        | `chương`, `Chương`     |

Sửa tay các dòng sau, số dòng tính tại `FIX_BASE`:

- `vi.ts:694` `title: "Momentum"` thành `"Nhịp học"`.
- `vi.ts:2783` thành `"{courses} khoá đang dạy · {students} học sinh"`.
- `vi.ts:2829` thành `"Các khoá đang dạy"`.
- `vi.ts:4080` và các câu `Module (Chương/...)`: viết lại, không để `Chương (Chương/...)`.

**Không** sửa `src/components/Legal/content.ts` (spec 7.5) và `src/i18n/messages/en.ts`.

- [ ] **Step 5: Chứng minh phạm vi**

Run: `git diff --stat FIX_BASE -- src/i18n/messages/en.ts src/components/Legal/content.ts`
Expected: rỗng.

Run: `npm run test:i18n`
Expected: exit 0, không còn từ cấm.

- [ ] **Step 6: Cập nhật test đang so chuỗi cũ**

Run: `npm test`. Với mỗi test đỏ, xác nhận nó đỏ chỉ vì chữ đổi, rồi đổi theo chữ mới. Test đỏ vì lý do khác ⇒ ghi vào báo cáo, không sửa assertion.

- [ ] **Step 7: Commit** `refactor(i18n): chuẩn thuật ngữ tiếng Việt, kèm cổng từ cấm (D-433)`

### Task 8: [Controller] Kiểm tra cuối và review

- [ ] **Step 1:** Chạy `agy-trace --audit <conversationId>` cho mọi lượt agy. Grep trace tìm `.env`, `db:`, `seed`, `next dev`, `git push`. Có dấu hiệu vi phạm ⇒ dừng, báo owner.
- [ ] **Step 2:** Tự chạy lại: `npm run lint`, `npm run typecheck`, `npm run test:i18n`, `npm run test:input-labels`, `npm run test:new-files`, `npm run test:layout-guard`, `npm run test:style-literals`, `npm test`, `npm run build`.
- [ ] **Step 3:** Chạy `npm run test:visual`, soát từng ảnh đỏ: chỉ được khác ở chữ đã đổi.
- [ ] **Step 4:** Ghi Decision Log entry mới với số đo thật, gồm rủi ro portal ở Review Focus 5, và cập nhật memory.
- [ ] **Step 5:** Gọi subagent review 4 vai, model `opus`, effort `high`, theo D-435.
- [ ] **Step 6:** Sửa finding chặn qua agy. Xong thì báo owner, owner quyết định merge.
