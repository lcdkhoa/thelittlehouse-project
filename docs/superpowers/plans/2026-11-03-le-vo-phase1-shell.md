# Đợt 1 "Lề vở": khung, font và lối vào theo vai — Implementation Plan

> **For agentic workers:** implementer là agy theo D-435, đọc `docs/agent-handbook/ANTIGRAVITY.md` trước. Không dùng
> `superpowers:subagent-driven-development`. Bước ghi **[Controller]** do Claude Opus effort high làm, agy không làm.

**Goal:** Mỗi vai về đúng trang đầu, giáo viên làm việc trong khung có rail, học sinh có thanh trên và thanh tab điện
thoại, font tiêu đề mặc định là Bricolage Grotesque, hoa văn chừa cột nội dung.

**Architecture:** `homeFor(role)` là nguồn duy nhất của "trang đầu"; `/` chuyển hướng theo nó. Hai khung
`TeachShell`/`LearnShell` render trong layout của khu, header toàn app ẩn theo tiền tố route. Token theo vai là biến
CSS dưới `[data-mode]`. Hoa văn dùng `mask-image` trên lớp `body::before` sẵn có.

**Tech Stack:** Next.js 16 App Router, MUI 9 + Emotion, `next/font/google`, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-03-le-vo-phase1-shell-design.md` (spec tổng: `2026-11-03-ui-revamp-le-vo-design.md`).

## Global Constraints

- Nhánh `feat/le-vo-phase1-shell`, tạo từ `feat/le-vo-phase0-tokens` (owner: cả epic xong mới merge).
- Mọi chữ người dùng thấy có ở cả `vi.ts` và `en.ts`; tiếng Việt theo thuật ngữ D-433 (cổng `test:i18n` chặn từ cũ).
- Không hardcode màu, bo góc, cỡ chữ: dùng `theme.palette.*`, `var(--lh-*)`. Cổng `test:style-literals` không được tăng.
- Route mới (nếu có) tiếng Anh không dấu (D-434). Đợt này không thêm route.
- File chịu lực bị đụng: `src/components/Header/visibility.ts`, `src/components/Footer/visibility.ts`, `src/app/layout.tsx`.
  Không đụng `ClientWrapper/index.tsx`, `Providers.tsx`, `PlayerShell.tsx` và họ hàng.
- agy không đọc/in `.env*`, không ghi DB, không chạy `next dev`/`npm run start`/`build`/`test:layout`/`test:visual`.
- Không `npm run format`. Commit tác giả `lcdkhoa <lcdkhoa@hotmail.com>`, không `Co-Authored-By`.

## Review Focus

1. Người có `next` an toàn hoặc link chia sẻ đăng nhập xong phải về đúng `next`, không bị `homeFor` cướp (D-391).
   Task 1 có test.
2. `/teaching` (đợt 4) và `/my-learningx` không được ẩn header theo `/teach`, `/my-learning`. Task 3, Task 4 có test.
3. Rail `sticky` chết im lặng nếu tổ tiên có `overflow: hidden`. Task 5 đo bằng trình duyệt.
4. Thanh tab đáy che mất nút cuối trang hoặc footer trên điện thoại. Task 4 có khoảng đệm và test.
5. Co-teacher ACCEPTED có role `teacher` nên vào `/teach`; admin vào `/admin`. Task 1 phủ đủ 4 vai.

---

### Task 0: [Controller] Chuẩn bị nhánh

- [ ] `git checkout -b feat/le-vo-phase1-shell feat/le-vo-phase0-tokens`; commit spec + plan (FIX_BASE).
- [ ] `agy-doctor` pass; đo mốc `npm test`; ghi ledger `.superpowers/sdd/le-vo-phase1-shell/progress.md`.

### Task 1: `homeFor` và mọi nơi gọi

**Files:**

- Create: `src/lib/home-for.ts`, `src/lib/home-for.test.ts`
- Modify: `src/app/page.tsx`, `src/components/Auth/LoginForm.tsx`, `src/app/signup/page.tsx`, `src/app/verify-email/page.tsx`,
  `src/app/onboarding/role/page.tsx`, `src/components/Auth/RoleSwitchModal.tsx`, `src/app/teach/questions/page.tsx`, và test của chúng.

**Interfaces:**

- Produces: `export function homeFor(role: string | null | undefined): string` (client-safe, không `server-only`).

- [ ] **Step 1: Test đỏ** `home-for.test.ts`: `homeFor("student")` = `"/my-learning"`, `homeFor("teacher")` = `"/teach"`,
      `homeFor("admin")` = `"/admin"`, `homeFor(null)`, `homeFor(undefined)`, `homeFor("")`, `homeFor("hacker")` = `DEFAULT_ROUTE`.
- [ ] **Step 2: Implement** bằng một bảng tra hằng, không `switch` rơi tự do.
- [ ] **Step 3: Nơi gọi.**
  - `app/page.tsx`: `if (user) redirect(homeFor(user.role))`.
  - `LoginForm.tsx` `nextTarget()`: fallback `HOME` thay `DEFAULT_ROUTE`. `signup/page.tsx`, `verify-email/page.tsx`:
    `callbackURL: HOME`. Server ở `/` chọn trang theo vai.
  - `onboarding/role/page.tsx:73`: `router.push(next ?? homeFor(role))` — giữ nguyên ưu tiên `next` của nhánh
    student; nhánh teacher hiện bỏ qua `next`, **giữ nguyên hành vi đó** và ghi comment vì sao (link `/learn?share=`
    là bề mặt người học).
  - `RoleSwitchModal.tsx:115`: `router.push(homeFor(targetRole))`.
  - `teach/questions/page.tsx:12`: người không có quyền ⇒ `redirect(user ? homeFor(user.role) : HOME)`.
- [ ] **Step 4: Test theo hành vi đủ vai** ở từng file đã có test: `/` với student / teacher / admin / khách;
      `LoginForm` có `?next=/courses/x/learn?share=...` vẫn về `next`, không có `next` thì về `/`; `RoleSwitchModal` sang
      teacher về `/teach`, sang student về `/my-learning`. Đột biến một dòng của bảng tra phải làm test đỏ.
- [ ] **Step 5:** `npx vitest run` các file liên quan, `npm run typecheck`, commit `feat(auth): trang đầu theo vai (D-433)`.

### Task 2: Token theo vai và hoa văn chừa cột nội dung

**Files:** Modify `src/styles/theme.ts`; Test `src/styles/theme.test.ts` (tạo nếu chưa có, project `unit`).

**Interfaces:**

- Produces: CSS vars `--lh-row`, `--lh-gap`, `--lh-gutter` dưới `[data-mode="teach"]` (48px / 16px / 32px) và
  `[data-mode="learn"]` (64px / 28px / 40px); `--lh-pattern-band` (mặc định `1328px`) và `--lh-pattern-shift`
  (mặc định `0px`, `120px` dưới `body:has([data-mode="teach"])`, tức nửa bề rộng rail 240px).

- [ ] **Step 1: Test đỏ:** đọc `MuiCssBaseline.styleOverrides` của `createThemeSkin("nha-nho")` và assert: hai khối
      `[data-mode=…]` có đúng giá trị trên; `body::before` có `maskImage` (và `WebkitMaskImage`) chứa
      `var(--lh-pattern-band)` và `var(--lh-pattern-shift)`; khối `prefers-contrast: more` vẫn còn.
- [ ] **Step 2: Implement.** Mask là `linear-gradient(to right, …)`: đen (hiện) từ 0 tới
      `calc(50% + shift − band/2)`, trong suốt tới `calc(50% + shift + band/2)`, đen tới hết. Comment ghi đây là quyết
      định hoa văn của đợt 1 (spec mục 9) và D-354 phần lựa chọn người dùng giữ nguyên.
- [ ] **Step 3:** chạy test, commit `feat(theme): token theo vai và hoa văn chừa cột nội dung (D-433)`.

### Task 3: Font Bricolage Grotesque

**Files:** Modify `src/app/layout.tsx` (chịu lực), `src/brands/nha-nho.ts`, `docs/design_philosophy.md`;
Test `src/themes/skins/skins.test.ts` (khối "Theme Skin Font Stacks").

- [ ] **Step 1: Test đỏ:** `getThemeSkin("nha-nho").fonts.display` chứa `var(--font-bricolage)`;
      `hopMau.fonts.display` vẫn chứa `var(--font-baloo2)`.
- [ ] **Step 2:** `layout.tsx` khai `Bricolage_Grotesque({ subsets: ["latin", "vietnamese"], weight: ["500", "700"],
display: "swap", variable: "--font-bricolage" })`, thêm vào `ALL_FONT_CLASSES`. Không đổi gì khác trong file.
      `nha-nho.ts`: `display: "var(--font-bricolage), 'Bricolage Grotesque', system-ui, sans-serif"`, sửa comment.
      `design_philosophy.md`: ghi font display mới.
- [ ] **Step 3:** test, typecheck, commit `feat(font): tiêu đề Nhà Nhỏ dùng Bricolage Grotesque (D-433)`.

### Task 4: Khung giáo viên

**Files:**

- Create: `src/components/AppShell/TeachShell.tsx`, `src/components/AppShell/TeachShell.test.tsx`,
  `src/components/AppShell/teach-nav-items.ts` (danh sách mục, chuyển từ `TeachNav.tsx`).
- Modify: `src/app/teach/layout.tsx` (thay `<TeachNav />` bằng `<TeachShell>{children}</TeachShell>`),
  `src/components/Header/visibility.ts` + test, `src/components/Footer/visibility.ts` + test, `vi.ts`, `en.ts`.
- Delete: `src/app/teach/components/TeachNav.tsx` và test của nó, nếu không còn ai import.

**Interfaces:**

- Produces: `export const TEACH_RAIL_WIDTH = 240` (px, dùng ở Task 2 là 120 = 240/2 — hai số phải khớp; thêm test so).
- Produces: `isHeaderHidden` trả `true` cho `/teach`, `/teach/...`, `/my-learning`, `/my-learning/...`;
  `isFooterHidden` trả `true` cho `/teach`, `/teach/...`. Dùng cùng kiểu so tiền tố có ranh giới đang có.

- [ ] **Step 1: Test đỏ visibility:** header ẩn với `/teach`, `/teach/classroom`, `/my-learning`, `/my-learning/notes`;
      KHÔNG ẩn với `/teaching`, `/teachers`, `/my-learningx`, `/courses`. Footer ẩn với `/teach`, `/teach/x`; không ẩn với
      `/teaching`, `/my-learning`.
- [ ] **Step 2: Test đỏ TeachShell** (mock `usePathname`, `useBrand`, `useAuth` theo khuôn test header hiện có):
  - Có `<aside>` với `aria-label` từ i18n, chứa 5 mục với href `/teach`, `/teach/classroom`, `/teach/questions`,
    `/teach/multimedia`, `/teach/usage`.
  - Ở `/teach/classroom/abc`, mục "Lớp học" có `aria-current="page"`, mục `/teach` không (longest-prefix như `SectionNav`).
  - Link Bảng giá có khi `flags.billing: true`, không có khi `false`.
  - Gốc khung có `data-mode="teach"`; có ô tìm kiếm và nút tài khoản.
- [ ] **Step 3: Implement.** Rail `position: sticky; top: 0; height: 100dvh` trong flex hàng ngang với vùng nội dung
      `flex: 1; minWidth: 0`. Dưới 900px: rail thành dải ngang `overflow-x: auto`, không sticky. Màu/bo góc/cỡ chữ từ token.
      Mục rail cao `var(--lh-row)`.
- [ ] **Step 4:** test, `npm run test:input-labels`, `npm run test:i18n`, commit `feat(teach): khung giáo viên có rail (D-433)`.

### Task 5: Khung học sinh và thanh tab điện thoại

**Files:**

- Create: `src/components/AppShell/LearnShell.tsx`, `src/components/AppShell/LearnShell.test.tsx`.
- Modify: `src/app/my-learning/layout.tsx` (thay `<MyLearningNav />` bằng `<LearnShell>{children}</LearnShell>`), `vi.ts`, `en.ts`.
- Delete: `src/app/my-learning/components/MyLearningNav.tsx` và test của nó, nếu không còn ai import.

- [ ] **Step 1: Test đỏ LearnShell:**
  - Thanh trên (`<header>`) chứa 4 mục `/my-learning`, `/my-learning/completed`, `/my-learning/notes`,
    `/my-learning/certificates`, link Thư viện `/courses`, ô tìm kiếm, nút tài khoản; mục đang ở có `aria-current="page"`.
  - Thanh tab đáy (`<nav>` với `aria-label` riêng) có đúng 4 mục `/my-learning`, `/courses`, `/my-learning/notes`, `/account`.
  - Gốc khung có `data-mode="learn"`.
  - Có một phần tử đệm đáy cao bằng thanh tab (biến `--lh-tabbar-h`), hiện cùng điều kiện với thanh tab.
- [ ] **Step 2: Implement.** Thanh tab `position: fixed; bottom: 0` chỉ hiện dưới breakpoint `sm` (600px) bằng `sx`
      `display: { xs: "grid", sm: "none" }`; các mục thanh trên ẩn ở `xs`. Mục tab cao tối thiểu 52px, có icon từ
      `@/components/icons` và nhãn.
- [ ] **Step 3:** test, `test:input-labels`, `test:i18n`, commit `feat(learn): khung học sinh và thanh tab điện thoại (D-433)`.

### Task 6: Bất biến layout cho khung giáo viên

**Files:** Create `e2e/layout/teach-shell.spec.ts` (dùng helper `e2e/layout/measure.ts`).

- [ ] Viết test: đọc `TEACHER_EMAIL`/`TEACHER_PASSWORD` từ env, thiếu thì `throw` (không skip). Đăng nhập một lần
      (chờ `waitForURL` rời `/login`). Mở `/teach/questions` (dài hơn màn hình). Assert: `scrollables()` = `["app-scroll"]`;
      `aside` `top` trước và sau khi cuộn `app-scroll` 800px bằng nhau; `aside.bottom <= viewportHeight`.
- [ ] `npx playwright test --config playwright.layout.config.ts --list` có thêm test này. Không chạy nó (controller chạy).
- [ ] Commit `test(layout): rail giáo viên đứng yên khi cuộn (D-393)`.

### Task 7: [Controller] Kiểm tra cuối, review

- [ ] `agy-trace --audit` mọi lượt; soát vi phạm.
- [ ] Cổng: lint, typecheck, `test:i18n`, `test:input-labels`, `test:new-files`, `test:style-literals`, `npm test`, build.
- [ ] Build + `next start` (kill theo CommandLine sau khi xong); `npm run test:layout` (gồm test mới) và đo số; dán vào
      Decision Log.
- [ ] `npm run test:visual`: ghi trang nào đổi; mở ảnh desktop + mobile của `/teach`, `/teach/questions`, `/my-learning`,
      `/courses`, `/`; rồi chụp mốc mới và kiểm ổn định một lượt.
- [ ] Review Opus 4 vai (subagent `opus`, effort `high`); finding chặn quay lại agy; tối đa 3 vòng.
- [ ] Decision Log D-437 + memory. Không merge (owner: cả epic xong mới merge).
