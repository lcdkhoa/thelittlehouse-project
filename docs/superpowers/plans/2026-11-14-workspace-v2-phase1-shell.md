# Khung làm việc v2 — Đợt 1: Khung (rail, thanh trên, AppPage, nút Đăng nhập) — Implementation Plan

> **Implementer:** OrcaRouter khi gọi được (file nhỏ, D-440), agy cho file lớn / nhiều file (D-435). Controller (Claude Opus,
> effort high) kiểm diff, cổng, đột biến, trình duyệt, so mockup, review, ledger. Steps dùng `- [ ]`.

**Goal:** ba khu `/teach`, `/admin`, `/my-learning` dùng chung một rail thu gọn được (248/72px, nhớ bằng cookie), một thanh
trên có đường dẫn render phía server, và một khung trang `AppPage` cùng bề rộng 1440px; nút Đăng nhập cao 36px.

**Architecture:** `AppRail` (client) là rail duy nhất, ba shell chỉ truyền nhóm/mục. Trạng thái thu gọn đọc từ cookie ở
layout server rồi truyền xuống, nên HTML server đã đúng. Đường dẫn trên thanh trên đến từ **parallel route `@crumbs`** của
`teach/` và `admin/` (server component, tự kiểm quyền vì segment render song song với layout); link đường dẫn và link rail đi
qua một `ShellLeaveGuardProvider` để trang soạn chặn rời trang khi chưa lưu. `AppPage` dựng trên `PageHeader` và vẽ `<main>`.

**Tech Stack:** Next.js 16.4 App Router (parallel routes: `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/parallel-routes.md`),
React 19, MUI 9, Vitest + Testing Library, Playwright (`test:layout`, chỉ controller chạy).

**Spec:** `docs/superpowers/specs/2026-11-14-workspace-v2-design.md` (owner duyệt 2026-11-14), §4–§8 và §12–§13. **Mockup
chuẩn:** `docs/superpowers/specs/assets/2026-11-14-workspace-v2/khung-lam-viec.html` (mở bằng trình duyệt; bấm "Thu gọn",
bật "Hiện khung trang", đổi vai "Quản trị").

## Global Constraints

- Nhánh `feat/workspace-v2`. Không merge, push, tag. Không schema, migration, lệnh ghi DB, API mới.
- Quyền giữ nguyên: `AuthGuard` ở ba layout như hiện tại; mọi route `@crumbs` tự kiểm quyền trước khi đọc DB.
- Số đo (spec §4): rail 248px mở / 72px thu gọn; thanh trên 64px; ô điều khiển 36px; dòng rail 40px; trang tối đa 1440px;
  padding trang 32px ≥1200 · 24px ≥900 · 16px dưới; bo góc ô điều khiển 10px (một hằng dùng chung, không theo skin);
  chuyển rail 200ms `cubic-bezier(0.2, 0.8, 0.2, 1)`, tắt khi `prefers-reduced-motion`.
- Mốc rail: rail hiện từ 900px (`md`). Dưới 900px: giáo viên/admin dùng `Drawer`; học sinh giữ nguyên điều hướng di động
  hiện có (tab ngang 600–899px, `learn-mobile-chips` + `data-tabbar` dưới 600px).
- Không đổi trang ngoài ba khu, trừ nút Đăng nhập trên header chung. Không đụng `CourseEditor`/`LessonEditor`/`GradingDesk`
  ngoài phần đăng ký chặn rời trang (Task 3). Ba trang đó đổi giao diện ở đợt 2–3.
- Không thêm badge "chờ chấm" vào rail giáo viên. Không gán phím tắt thu gọn rail.
- Chữ hành động kèm icon từ `src/components/icons/` (`aria-hidden`). Không màu / cỡ chữ / bo góc viết thẳng
  (`npm run test:style-literals`); số đo lấy từ `src/styles/chrome.ts` (Task 1) hoặc theme.
- i18n vi + en cho mọi chữ mới (khoá mới dưới `shell.*`, trừ khi ghi khác). Không thay chữ người dùng nhập.
- **KHÔNG BỊA**: không thêm mục rail, cột, chữ, hành vi nào ngoài spec và code hiện có. Giá trị "giữ nguyên" lấy từ code hiện tại.
- agy/OrcaRouter: không đọc `.env*`, không `.claude/settings.json`, không lệnh ghi DB, không `git checkout/restore/stash/reset`
  toàn repo, không `git add -A`, không `npm run format` (chỉ `npx prettier --write <file đã sửa>`), không `next dev/start/build`,
  không chạy Playwright, không đụng `deploy/*`. Commit sau **mỗi** task, tác giả `lcdkhoa <lcdkhoa@hotmail.com>`, không
  `Co-Authored-By`.
- File chịu lực đụng tới: ba shell, `styles/theme.ts`; thêm `AppRail.tsx`, `ShellTopbar.tsx`, `AppPage/index.tsx` vào
  `LOAD_BEARING` (`scripts/check-layout-guard.ts`). Test hình dạng vỏ đỏ ⇒ ghi vào báo cáo task bề mặt nào dựa vào hình cũ,
  **không** sửa assertion cho khớp mà không nêu lý do.

## Review Focus

1. Mở `/teach` với cookie rail = thu gọn ⇒ HTML server đã có rail 72px (`data-rail="collapsed"`), không nháy; cookie giá trị
   lạ ⇒ mở. Test ở Task 2 (parse) và Task 5 (layout truyền đúng).
2. Đang ở `/admin/users/abc` rồi bấm rail "Đơn hàng" (điều hướng mềm) ⇒ đường dẫn đổi thành "Đơn hàng", không giữ "Người dùng
   / Tên" cũ. Phủ bằng route `[...catchAll]` ở Task 6; controller kiểm trên trình duyệt (Task 12).
3. Giáo viên A mở `/teach/classroom/<khoá của giáo viên B>` ⇒ route `@crumbs` không lộ tên khoá (dùng `requireClassroomAccess`,
   `notFound` như layout). Test ở Task 5.
4. Đang sửa soạn khoá (có thay đổi chưa lưu) rồi bấm rail "Lớp học" ⇒ hộp thoại rời trang hiện có mở; bấm "Rời trang" ⇒ đi tới
   `/teach/classroom`, không phải `/teach/courses`. Test ở Task 3.
5. Màn 390px: mở drawer bằng nút menu ⇒ chọn mục ⇒ drawer đóng và điều hướng; Esc đóng drawer, focus về nút menu. Test ở Task 5.

---

### Task 0: [Controller] Chuẩn bị

- [ ] Commit spec đã sửa + plan này trên `feat/workspace-v2` ⇒ commit đó là `FIX_BASE`.
- [ ] Ledger `.superpowers/sdd/workspace-v2-phase1/progress.md` (model, tier, conversation id, cổng từng task).
- [ ] Thử OrcaRouter (model free theo D-440); `agy-doctor` phải `All checks passed`; agy dùng `-m "Gemini 4 Hydrogen (Low)"`.

### Task 1: Hằng khung `chrome.ts`, biến CSS, dải hoa văn, nút Đăng nhập (OrcaRouter)

**Files:**

- Create: `src/styles/chrome.ts`, `src/styles/chrome.test.ts`
- Modify: `src/styles/theme.ts:269-291` (khối `:root` trong `MuiCssBaseline.styleOverrides`), `src/styles/theme.test.ts`
  (describe "token theo vai và hoa văn chừa cột nội dung (D-433)", `:107-175`)
- Modify: `src/components/Header/components/UtilityControls.tsx:52-59`, `src/components/Header/components/HeaderAuth.tsx:82-97`
  (+ test hiện có của HeaderAuth)

**Interfaces — Produces:**

```ts
// src/styles/chrome.ts
export const CHROME = {
  railWidth: 248,
  railWidthCollapsed: 72,
  topbarHeight: 64,
  controlHeight: 36,
  controlRadius: 10,
  navRow: 40,
  pageMax: 1440,
  pagePad: { xs: 16, md: 24, lg: 32 }, // MUI md = 900, lg = 1200
  railBreakpoint: "md",
} as const;
```

CSS vars mới trên `:root`: `--lh-rail-w: 248px`, `--lh-rail-w-collapsed: 72px`, `--lh-topbar-h: 64px`,
`--lh-control-h: 36px`, `--lh-nav-row: 40px`, `--lh-page-max: 1440px`, `--lh-page-pad` (16px; 24px từ 900px; 32px từ 1200px
qua media query). Mọi giá trị dựng từ `CHROME`, không gõ số lần hai.

- [ ] **Step 1: Viết test đỏ** — `chrome.test.ts`: `CHROME` khớp đúng các số trên. `theme.test.ts`: thay test
      `TEACH_RAIL_WIDTH === shift*2` (`:140`) bằng: (a) `--lh-pattern-band` = `calc(var(--lh-page-max) + 2 * var(--lh-page-pad))`;
      (b) `body:has([data-rail="expanded"])` đặt `--lh-pattern-shift: 124px`; (c) `body:has([data-rail="collapsed"])` đặt
      `36px`; (d) dưới 900px shift luôn `0px` (media query thắng hai luật trên); (e) không còn luật `body:has([data-mode="teach"])`.
      HeaderAuth test: nút "Đăng nhập" khi chưa đăng nhập có `height` = `CHROME.controlHeight`px, `borderRadius` =
      `CHROME.controlRadius`px, `fontWeight` 600, vẫn có icon và `href` = `AUTH.routes.signIn` (đọc bằng `getComputedStyle`, không
      `el.style` — memory `test-green-traps-i18n-key-and-sx-style`).
- [ ] **Step 2: Chạy** `npx vitest run src/styles src/components/Header/components` ⇒ đỏ đúng các test mới.
- [ ] **Step 3: Code** — tạo `chrome.ts`; sửa `theme.ts` theo test; `utilityControlBoxSx` đọc `CHROME.controlHeight` /
      `CHROME.controlRadius`; nút Đăng nhập: bỏ `size="small"`, `height: CHROME.controlHeight`, `px: 1.5`, gap icon–chữ 6px,
      `borderRadius` = `CHROME.controlRadius`px, `fontSize: "var(--lh-text-md)"`, `fontWeight: 600`, giữ `variant="outlined"`,
      `borderColor: "divider"`, `color: "text.primary"`, `LogInIcon size={16}`.
- [ ] **Step 4: Chạy lại** ⇒ xanh; `npm run test:style-literals` xanh.
- [ ] **Step 5: Commit** `feat(shell): hằng khung chrome.ts, biến CSS, dải hoa văn theo rail, nút Đăng nhập 36px`.

### Task 2: `AppRail` + trạng thái thu gọn + cookie (agy)

**Files:**

- Create: `src/components/AppShell/rail/types.ts`, `rail/rail-cookie.ts` (+ `.test.ts`), `rail/useRailCollapsed.ts`
  (+ `.test.ts`), `rail/AppRail.tsx` (+ `.test.tsx`)
- Modify: `scripts/check-layout-guard.ts` (thêm `src/components/AppShell/rail/AppRail.tsx`), i18n `vi.ts`/`en.ts`

**Interfaces — Produces:**

```ts
// rail/types.ts
export interface RailItem {
  href: string;
  labelKey: string;
  icon: ComponentType<{ size?: number }>;
  badge?: number; // chỉ admin; 0/undefined ⇒ không hiện
}
export interface RailGroup {
  labelKey?: string;
  items: RailItem[];
}

// rail/rail-cookie.ts
export const RAIL_COOKIE = "lh_rail";
export type RailState = "expanded" | "collapsed";
export function parseRailCookie(value: string | undefined): RailState; // chỉ "collapsed" ⇒ collapsed; còn lại expanded
export function serializeRailCookie(state: RailState): string; // `lh_rail=<state>; Path=/; Max-Age=31536000; SameSite=Lax`

// rail/useRailCollapsed.ts
export function useRailCollapsed(opts: { initial: RailState; forceCollapsed: boolean }): {
  collapsed: boolean;
  toggle: () => void;
};
// forceCollapsed=false: toggle đảo trạng thái và ghi document.cookie = serializeRailCookie(...).
// forceCollapsed=true: bắt đầu thu gọn; toggle chỉ đổi state tạm, KHÔNG ghi cookie; forceCollapsed đổi ⇒ bỏ state tạm.

// rail/AppRail.tsx
export interface AppRailProps {
  groups: RailGroup[];
  footerItems: RailItem[];
  activeHref: string | null;
  collapsed: boolean; // variant "drawer" luôn coi là false
  onToggle?: () => void; // không có ⇒ không vẽ nút Thu gọn (drawer)
  variant: "docked" | "drawer";
  onItemClick?: () => void;
  ariaLabel: string;
  testId: string; // "teach-rail" | "admin-rail" | "learn-rail" (giữ testid hiện có)
}
export default function AppRail(props: AppRailProps): JSX.Element;
```

Giải phẫu theo spec §5.2 và mockup: root `<aside data-testid data-rail="expanded|collapsed">`, sticky `100dvh`, rộng
`CHROME.railWidth`/`railWidthCollapsed`, chuyển `width` 200ms; đầu 64px logo 34px + `brand.siteName` (ẩn khi thu gọn); nhãn
nhóm chữ thường 12px đậm 600 `text.secondary` (thu gọn: vạch 20×1px); mục 40px, `px: 1.5`, gap 12px, icon 18, chữ 14px đậm 500,
bo `CHROME.controlRadius`; đang chọn: `action.selected`, `primary.dark`, đậm 600, vạch 3px `primary.main` ở mép trái rail,
`aria-current="page"`; badge: pill `secondary.main` khi mở, chấm 8px khi thu gọn; đáy: `footerItems` màu chữ phụ, rồi nút
"Thu gọn"/"Mở rộng" (`shell.rail.collapse` / `shell.rail.expand`, icon hai mũi tên xoay 180°, `aria-expanded`). Thu gọn: MUI
`Tooltip placement="right"` hiện nhãn khi rê và khi focus (`disableHoverListener`/`disableFocusListener` khi mở). Link mục dùng
`GuardedLink` (Task 3) — Task 2 dùng tạm `next/link`, Task 3 thay.

i18n mới: `shell.rail.collapse` "Thu gọn"/"Collapse", `shell.rail.expand` "Mở rộng"/"Expand", `shell.rail.openMenu`
"Mở menu điều hướng"/"Open navigation menu".

- [ ] **Step 1: Test đỏ** —
  - `rail-cookie.test.ts`: `parseRailCookie("collapsed") === "collapsed"`; `undefined`, `""`, `"COLLAPSED"`, `"x"` ⇒ `"expanded"`;
    `serializeRailCookie("collapsed")` chứa `lh_rail=collapsed`, `Path=/`, `Max-Age=31536000`, `SameSite=Lax`.
  - `useRailCollapsed.test.ts`: initial collapsed ⇒ `collapsed` true; toggle ⇒ false và `document.cookie` chứa `lh_rail=expanded`;
    `forceCollapsed` true + initial expanded ⇒ collapsed; toggle ⇒ false nhưng cookie **không** đổi; rerender với
    `forceCollapsed` false ⇒ quay về initial.
  - `AppRail.test.tsx`: nhãn nhóm và nhãn mục hiện khi mở; thu gọn ⇒ không còn chữ nhãn nhìn thấy, focus một mục ⇒ tooltip có
    đúng nhãn; mục `activeHref` có `aria-current="page"`, mục khác không; badge 3 ⇒ chữ "3" khi mở, chấm khi thu gọn; badge 0 ⇒
    không có gì; bấm nút Thu gọn gọi `onToggle`, `aria-expanded` đúng; variant drawer ⇒ không có nút Thu gọn và luôn có nhãn;
    `onItemClick` được gọi khi bấm mục; `data-rail` đúng trạng thái.
- [ ] **Step 2: Chạy** `npx vitest run src/components/AppShell/rail` ⇒ đỏ.
- [ ] **Step 3: Code** các file trên theo Interfaces.
- [ ] **Step 4: Chạy lại** ⇒ xanh; đột biến: bỏ dòng ghi cookie trong `toggle` ⇒ test cookie đỏ; bỏ nhánh `forceCollapsed` ⇒
      test "không đổi cookie" đỏ.
- [ ] **Step 5: Commit** `feat(shell): AppRail dùng chung, trạng thái thu gọn nhớ bằng cookie`.

### Task 3: Chặn rời trang dùng chung (OrcaRouter)

**Files:**

- Create: `src/components/AppShell/leave-guard.tsx` (+ `.test.tsx`)
- Modify: `rail/AppRail.tsx` (link mục dùng `GuardedLink`), `src/app/teach/components/CourseEditor.tsx` (cạnh `requestLeave`,
  `:289-301`), `src/app/teach/components/LessonEditor.tsx` (cạnh `requestLeave`, `:649-657`), + test editor tương ứng

**Interfaces — Produces:**

```ts
// leave-guard.tsx ("use client")
export type LeaveHandler = (href: string) => boolean; // true = đã chặn (trang tự mở hộp thoại)
export function ShellLeaveGuardProvider(props: { children: ReactNode }): JSX.Element;
export function useShellLeaveGuard(handler: LeaveHandler | null): void; // đăng ký khi mount, gỡ khi unmount / handler đổi
export function GuardedLink(props: ComponentProps<typeof Link>): JSX.Element;
// onClick: không có provider/handler ⇒ hành vi Link thường; handler(href) === true ⇒ preventDefault.
// Ctrl/Meta/Shift/middle-click ⇒ không gọi handler (mở tab mới như thường).
```

Editors: `useShellLeaveGuard((href) => { if (!<dirty>) return false; requestLeave(href); return true; })` — CourseEditor dùng
`metaDirty`, LessonEditor dùng `dirty` (`:644`). `requestLeave` giữ nguyên; nút "Rời trang" đi tới `leaveHref` đã nhận.

- [ ] **Step 1: Test đỏ** — `leave-guard.test.tsx`: không handler ⇒ bấm `GuardedLink` không bị `preventDefault`; handler trả
      true ⇒ bị chặn và handler nhận đúng `href`; handler trả false ⇒ không chặn; Ctrl+click ⇒ handler không được gọi; unmount
      component đăng ký ⇒ handler bị gỡ. CourseEditor test: render trong provider kèm một `GuardedLink href="/teach/classroom"`,
      sửa một trường meta ⇒ bấm link ⇒ hộp thoại `teach.confirmLeave.title` hiện, `router.push` chưa gọi; bấm "leave" ⇒
      `router.push("/teach/classroom")`. Không sửa gì ⇒ bấm link điều hướng thường. LessonEditor: cùng kịch bản với `dirty`.
- [ ] **Step 2: Chạy** các file test trên ⇒ đỏ.
- [ ] **Step 3: Code** theo Interfaces; `AppRail` dùng `GuardedLink`.
- [ ] **Step 4: Chạy lại** ⇒ xanh; đột biến: `return false` cứng trong handler editor ⇒ test editor đỏ.
- [ ] **Step 5: Commit** `feat(shell): chặn rời trang dùng chung cho link rail và đường dẫn`.

### Task 4: `ShellTopbar` + đường dẫn (OrcaRouter)

**Files:**

- Create: `src/components/AppShell/ShellTopbar.tsx` (+ test), `src/components/AppShell/ShellCrumbs.tsx` (+ test),
  `src/components/AppShell/shell-nav-context.tsx` (+ test)
- Modify: `scripts/check-layout-guard.ts` (thêm `ShellTopbar.tsx`)

**Interfaces — Produces:**

```ts
// shell-nav-context.tsx ("use client")
export function ShellNavProvider(props: {
  activeLabelKey: string | null;
  children: ReactNode;
}): JSX.Element;
export function useShellActiveLabelKey(): string | null;

// ShellCrumbs.tsx ("use client")
export function ShellCrumbs(props: { items: Crumb[] }): JSX.Element; // Crumb từ @/components/ModernBreadcrumb
export function RailCrumb(): JSX.Element; // một mục: t(useShellActiveLabelKey()) ; null key ⇒ rỗng

// ShellTopbar.tsx ("use client")
export default function ShellTopbar(props: {
  crumbs: ReactNode; // hiện từ 900px
  mobileStart?: ReactNode; // hiện dưới 900px (nút menu + logo, hoặc header cũ của học sinh)
}): JSX.Element;
```

`ShellCrumbs`: `<nav aria-label="breadcrumb">`, chữ 13.5px → dùng `--lh-text-sm`, mục trước là `GuardedLink` màu
`text.secondary`, dấu "/" màu `text.disabled`, mục cuối `aria-current="page"` đậm 600 `text.primary` cắt "…" (`minWidth: 0`
ở **cả** khung và mục — memory `flex-min-width-two-levels-gotcha`). `ShellTopbar`: `<header>` cao `CHROME.topbarHeight`,
`px` = padding trang, trái `crumbs` (`flex: 1, minWidth: 0`), phải `Suspense > HeaderSearchBar` rộng 240px + `UtilityControls
help language notifications account` (giữ đúng props hiện tại của ba shell), gap 12px.

- [ ] **Step 1: Test đỏ** — ShellCrumbs: 3 mục ⇒ 2 link + mục cuối không phải link, có `aria-current="page"`; mục có
      `onClick` gọi đúng; RailCrumb trong provider `activeLabelKey="teach.nav.today"` ⇒ chữ "Hôm nay"; provider null ⇒ không chữ.
      ShellTopbar: có `<header>`, chứa ô tìm và nút tài khoản; `crumbs` và `mobileStart` đều có trong DOM (ẩn/hiện bằng CSS
      breakpoint, kiểm `display` qua `getComputedStyle` với theme thật).
- [ ] **Step 2–4:** chạy đỏ → code → xanh.
- [ ] **Step 5: Commit** `feat(shell): thanh trên dùng chung và đường dẫn`.

### Task 5: `TeachShell` mới + layout + `@crumbs` giáo viên (agy — file chịu lực)

**Files:**

- Modify: `src/components/AppShell/TeachShell.tsx` (viết lại phần rail/topbar), `teach-nav-items.ts`, `TeachShell.test.tsx`,
  `src/app/teach/layout.tsx`, i18n
- Create: `src/app/teach/default.tsx`, `src/app/teach/@crumbs/default.tsx`, `src/app/teach/@crumbs/page.tsx` (cho chính
  `/teach`: `[...catchAll]` cần ít nhất một đoạn, thiếu file này thì điều hướng mềm về `/teach` giữ đường dẫn cũ),
  `src/app/teach/@crumbs/[...catchAll]/page.tsx`,
  `src/app/teach/@crumbs/classroom/[courseId]/[[...rest]]/page.tsx` (+ test cho route này)
- Modify: `src/app/teach/classroom/[courseId]/access.ts` (bọc `requireClassroomAccess` bằng `cache` của React nếu chưa bọc)

**Interfaces:**

- Consumes: Task 2 (`AppRail`, `useRailCollapsed`, `parseRailCookie`, `RAIL_COOKIE`), Task 3 (`ShellLeaveGuardProvider`),
  Task 4 (`ShellTopbar`, `ShellCrumbs`, `RailCrumb`, `ShellNavProvider`).
- Produces:

```ts
// teach-nav-items.ts
export const TEACH_NAV_GROUPS: RailGroup[]; // 3 nhóm, spec §5.3
export const TEACH_NAV_ITEMS: RailItem[]; // phẳng, giữ export cho chỗ đang dùng
export function teachActiveHref(pathname: string): string | null; // tách từ TeachShell.tsx:32-46, giữ nguyên quy tắc
// TeachShell.tsx
export default function TeachShell(props: {
  children: ReactNode;
  crumbs: ReactNode;
  initialRail: RailState;
}): JSX.Element;
```

Nhóm (i18n mới): `teach.nav.group.teaching` "Dạy học"/"Teaching" (Hôm nay, Khoá học, Lớp học) · `teach.nav.group.materials`
"Học liệu"/"Materials" (Ngân hàng câu hỏi, Thư viện media) · `teach.nav.group.plan` "Gói của tôi"/"My plan" (Mức sử dụng).
Đáy: "Thư viện khoá học" `/courses` (`teach.nav.library`), "Bảng giá" `/pricing` theo đúng điều kiện `TeachShell.tsx:48`.
`forceCollapsed = pathname.startsWith("/teach/lessons/")`. Root giữ `data-mode="teach"`, **không** `<main>` (test F1 giữ). Bỏ
`TEACH_RAIL_WIDTH` (cập nhật mọi chỗ import: `AdminShell.tsx:20`, `TeachShell.test.tsx:4`, `theme.test.ts:4`). Dưới 900px:
`mobileStart` = nút menu (`shell.rail.openMenu`) + logo; `Drawer anchor="left"` (`slotProps.paper`, rộng
`CHROME.railWidth`) chứa `AppRail variant="drawer"`, `onItemClick` đóng drawer; Esc đóng, focus trả nút menu. Bỏ hàng rail
cuộn ngang ở xs.

Layout: `const rail = parseRailCookie((await cookies()).get(RAIL_COOKIE)?.value)`; nhận prop `crumbs` (slot) và truyền vào
`TeachShell` bên trong `AuthGuard` hiện có. `teach/default.tsx` gọi `notFound()` (để `/teach/<không tồn tại>` vẫn 404 khi
slot catch-all khớp). `@crumbs/default.tsx`, `@crumbs/page.tsx` và `[...catchAll]/page.tsx` trả `<RailCrumb />`. Lý do cần
catch-all: điều hướng mềm giữ nội dung slot cũ khi slot không khớp URL mới (tài liệu parallel routes của Next, mục "Soft
Navigation"). Route classroom: gọi
`requireClassroomAccess(courseId)` rồi trả `<ShellCrumbs items={[{ label: t("teach.hub.navLabel"), href: "/teach/classroom" },
{ label: course.title }]} />` — đúng hai mục đang có ở `classroom/[courseId]/layout.tsx:66-93`.

- [ ] **Step 1: Test đỏ** — TeachShell: (giữ nguyên nghĩa các test active-state `:82-151`, pricing `:169`, F1 `:201`, F2 `:210`,
      F12 `:242`, F14 `:264`, chỉ đổi selector nếu DOM đổi và ghi lý do); thêm: 3 nhãn nhóm đúng thứ tự; `initialRail="collapsed"`
      ⇒ `data-rail="collapsed"`; pathname `/teach/lessons/x` + `initialRail="expanded"` ⇒ collapsed; bấm nút menu ⇒ drawer có 6
      mục + Thư viện (+ Bảng giá khi đủ điều kiện) đúng thứ tự; chọn mục ⇒ drawer đóng; Esc ⇒ đóng và focus về nút menu; crumbs
      prop hiện trong `<header>`. Route classroom `@crumbs`: giáo viên của khoá ⇒ có "Lớp học" (link) + tên khoá; người không có
      quyền ⇒ `notFound` được gọi và tên khoá không xuất hiện; admin ⇒ có tên khoá. Layout: cookie `lh_rail=collapsed` ⇒
      `TeachShell` nhận `initialRail="collapsed"`; không cookie ⇒ `"expanded"`.
- [ ] **Step 2: Chạy** `npx vitest run src/components/AppShell src/app/teach/@crumbs src/app/teach/layout` ⇒ đỏ.
- [ ] **Step 3: Code.** `classroom/[courseId]/layout.tsx` **bỏ** `breadcrumbs` khỏi `PageHeader` ở task này (đường dẫn đã lên
      thanh trên); phần còn lại của layout đổi ở Task 9.
- [ ] **Step 4: Chạy lại** ⇒ xanh; `npm run test:layout-guard`; đột biến: bỏ `requireClassroomAccess` trong route crumbs ⇒ test
      quyền đỏ.
- [ ] **Step 5: Commit** `feat(shell): TeachShell dùng AppRail, đường dẫn qua @crumbs`.

### Task 6: `AdminShell` mới + layout + `@crumbs` quản trị (agy — file chịu lực)

**Files:**

- Modify: `src/components/AppShell/AdminShell.tsx`, `AdminShell.test.tsx`, `admin-nav-items.ts` (+ test), `src/app/admin/layout.tsx`
  (+ `layout.test.tsx`)
- Create: `src/app/admin/default.tsx` (`notFound()`), `src/app/admin/@crumbs/default.tsx`, `@crumbs/page.tsx`,
  `@crumbs/[...catchAll]/page.tsx` (ba file trả `<RailCrumb />`, lý do như Task 5),
  `@crumbs/users/[id]/page.tsx`, `@crumbs/courses/[id]/page.tsx`, `@crumbs/health/page.tsx`,
  `@crumbs/health/errors/[fp]/page.tsx` (+ test cho các route có dữ liệu)

**Interfaces:**

- Consumes: như Task 5.
- Produces: `AdminShell(props: { children: ReactNode; badges: AdminBadges; crumbs: ReactNode; initialRail: RailState })`;
  `adminRailGroups(badges: AdminBadges): RailGroup[]` (từ `ADMIN_NAV_GROUPS`, gắn `badge` theo `badgeKey`).

Giữ nhóm/mục/nhãn i18n `admin.nav.*` và `isAdminNavActive`. Nhãn nhóm giờ theo kiểu chung của `AppRail` (chữ thường). **Bỏ**
`<Box component="main">` ở `AdminShell.tsx:397-406` (thay `Box` thường). Không có mục đáy. Drawer giữ (dùng `AppRail
variant="drawer"`). Layout: đọc cookie như Task 5; giữ `getAdminBadges` + fallback 0.

Route `@crumbs` (segment render song song với layout ⇒ **tự kiểm quyền**): mỗi route có dữ liệu gọi `getCurrentUser()` và trả
`<RailCrumb />` nếu `user?.role !== "admin"`. Nội dung = đúng đường dẫn hiện có:
`users/[id]` = `[{admin.nav.users → /admin/users}, {user.name}]` (như `UserActionsPanel.tsx:465`, đọc `prisma.user.findUnique`
chỉ `select: { name: true }`); `courses/[id]` = `[{admin.nav.courses → /admin/courses}, {course.title}]` (như
`courses/[id]/page.tsx:121-128`); `health` = `[{admin.health.crumbSystem → /admin/audits}, {admin.health.title}]` (như
`HealthView.tsx:158-165`); `health/errors/[fp]` = ba mục như `ErrorDetailView.tsx:191` + mục cuối `admin.health.errorDetail`.
Không tìm thấy bản ghi ⇒ `<RailCrumb />`.

- [ ] **Step 1: Test đỏ** — AdminShell: giữ nghĩa 4 test hiện có (nhóm/mục, badge, aria-current, drawer); thêm: không có phần
      tử `main` nào trong shell; nhãn nhóm không có `textTransform: uppercase` (computed style); `initialRail` ⇒ `data-rail`.
      `adminRailGroups({ certificates: 2, orders: 0, health: 1 })` ⇒ badge đúng mục. Route crumbs: admin ⇒ có tên; teacher ⇒ không
      có tên, không gọi `prisma` (mock để khẳng định); id không tồn tại ⇒ chỉ nhãn rail. Layout test: 5 test hiện có giữ nghĩa +
      cookie truyền đúng.
- [ ] **Step 2–4:** đỏ → code → xanh; đột biến: bỏ kiểm `role` ⇒ test teacher đỏ.
- [ ] **Step 5: Commit** `feat(shell): AdminShell dùng AppRail, bỏ main lồng, đường dẫn qua @crumbs`.

### Task 7: `LearnShell` mới + layout (agy — file chịu lực)

**Files:**

- Modify: `src/components/AppShell/LearnShell.tsx`, `LearnShell.test.tsx`, `src/app/my-learning/layout.tsx`, i18n

**Interfaces:**

- Consumes: Task 2–4.
- Produces: `LearnShell(props: { children: ReactNode; initialRail: RailState })`; `LEARN_RAIL_GROUPS: RailGroup[]`.

Từ 900px: `AppRail` nhóm `myLearning.navGroup` "Học tập"/"Learning" (mục: `/my-learning`, `/my-learning/schedule`,
`/my-learning/notes`, `/my-learning/certificates`, nhãn `myLearning.tabs.*` đang dùng ở `LEARN_HEADER_ITEMS`), đáy "Thư viện
khoá học" `/courses` (`teach.nav.library`); `ShellTopbar` với `crumbs={<RailCrumb />}` (không có slot). Dưới 900px:
`mobileStart` = phần header hiện tại (logo + `<nav aria-label={t("myLearning.navAria")}>` hiện ở 600–899px); giữ nguyên
`learn-mobile-chips` và `data-tabbar` dưới 600px, giữ `getActiveHref` và quy tắc "Hôm nay" khớp chính xác. Root giữ
`data-mode="learn"`, không `<main>`. Không drawer.

- [ ] **Step 1: Test đỏ** — giữ nghĩa các test hiện có (`:30-153`); thêm: có `[data-testid="learn-rail"]` với 4 mục + Thư viện;
      tab ngang đầu trang chỉ hiện dưới 900px (computed `display` ở theme thật); `initialRail` ⇒ `data-rail`.
- [ ] **Step 2–4:** đỏ → code → xanh.
- [ ] **Step 5: Commit** `feat(shell): LearnShell có rail từ 900px, giữ điều hướng di động`.

### Task 8: `AppPage` + mở rộng `PageHeader` (OrcaRouter)

**Files:**

- Create: `src/components/AppPage/index.tsx` (+ `index.test.tsx`)
- Modify: `src/components/PageHeader/index.tsx` (+ test), `scripts/check-layout-guard.ts` (thêm `src/components/AppPage/index.tsx`)

**Interfaces — Produces:**

```ts
export interface AppPageProps {
  variant?: "list" | "form" | "workbench"; // mặc định "list"
  title?: string; // không có ⇒ không vẽ đầu trang (trang tự có h1, ví dụ TeacherToday)
  description?: string;
  count?: number | string; // số nhỏ cạnh tiêu đề (như AdminPageHeader)
  actions?: ReactNode;
  toolbar?: ReactNode; // hàng công cụ, cách đầu trang 20px
  children: ReactNode;
}
export default function AppPage(props: AppPageProps): JSX.Element; // root <Box component="main">
// PageHeader: thêm prop `count?: number | string`; mọi prop cũ giữ hành vi cũ.
```

`list`: `maxWidth: CHROME.pageMax`, `mx: auto`, `px` = `CHROME.pagePad` theo breakpoint, `pt` 28px, `pb` 48px (lấy từ spacing
theme, không gõ px nếu theme có bậc tương ứng; nếu không, khai trong `CHROME`). `form`: khung như `list`, thân `maxWidth:
tokens.layout.reading` (720) canh trái. `workbench`: `width: 100%`, `height: calc(100dvh - var(--lh-topbar-h))`, không padding,
không đầu trang. Đầu trang dùng `PageHeader` (`title`, `subtitle=description`, `count`, `action=actions`), **không** truyền
`breadcrumbs`/`eyebrow`, `minHeight: 64px`, nút hành động căn đỉnh. Giữ hành vi responsive `.lh-admin-btn-label` của
`AdminPageHeader.tsx` (đọc file đó) bằng cách chuyển luật đó vào `AppPage`.

- [ ] **Step 1: Test đỏ** — `list`: đúng một `main`; `maxWidth` computed 1440px; có `h1` = title, mô tả, count, nút hành động;
      không có `nav[aria-label="breadcrumb"]` dù trang cũ từng truyền. Không title ⇒ không `h1`. `form`: tiêu đề cùng vị trí DOM
      như `list` (cùng khung 1440), thân 720px. `workbench`: không `h1`, cao theo `--lh-topbar-h`. PageHeader: `count` hiện cạnh
      tiêu đề; không `count` ⇒ DOM như cũ (snapshot cấu trúc đơn giản hoặc query).
- [ ] **Step 2–4:** đỏ → code → xanh.
- [ ] **Step 5: Commit** `feat(shell): AppPage khung trang chung, PageHeader nhận count`.

### Task 9: Chuyển trang giáo viên sang `AppPage` (agy)

**Files (Modify + test kèm theo nếu có):** `src/app/teach/page.tsx:55` (AppPage không title, giữ `TeacherToday`),
`teach/courses/page.tsx:91-95`, `teach/classroom/page.tsx:172-178`, `teach/classroom/[courseId]/layout.tsx:66-93`,
`teach/components/BankManager.tsx:396`, `teach/multimedia/MediaManager.tsx:813`, `teach/usage/UsagePanel.tsx:110`,
`teach/components/classroom/OwnerTransferAcceptView.tsx:109` (variant `form`), `teach/components/classroom/InviteAcceptanceView.tsx`
(variant `form`).

- Thay `PageContainer tier="wide"` + `PageHeader` bằng `AppPage` với cùng `title`, `subtitle`→`description`, `action`→`actions`.
  Bỏ `eyebrow` (spec §7). Classroom layout: `title={course.title}`, `description={t("teach.hub.courseMeta", …)}`,
  `actions={<HubLinkButton …/>}`, `toolbar` = `ClassBar` + `ClassroomTabs` (giữ hai `Suspense`). Subpage classroom không đổi.
- [ ] **Step 1:** cập nhật/viết test: mỗi trang có đúng một `main`, `h1` đúng chữ, không còn eyebrow; classroom layout có
      toolbar chứa tab. Test cũ assert `PageContainer`/eyebrow: đổi theo, ghi lý do trong commit.
- [ ] **Step 2–4:** đỏ → code → xanh (`npx vitest run src/app/teach`).
- [ ] **Step 5: Commit** `refactor(teach): trang giáo viên dùng AppPage`.

### Task 10: Chuyển trang quản trị sang `AppPage`, gỡ `AdminPageHeader` (agy)

**Files:** 13 file đang import `AdminPageHeader` (danh sách: `admin/{audits/page, certificates/page, components/AdminOverviewView,
courses/page, courses/[id]/page, discounts/DiscountsManager, health/HealthView, health/errors/[fp]/ErrorDetailView,
notifications/page, orders/page, plans/PlansManager, users/page, users/[id]/UserActionsPanel}`) và các `page.tsx` bọc
`PageContainer wide` tương ứng (gồm cả fallback `Suspense` của `orders/page.tsx:272`). Delete
`src/app/admin/components/AdminPageHeader.tsx` (+ test) sau khi không còn chỗ import.

- `AdminPageHeader(title, count, description, actions)` ⇒ `AppPage(title, count, description, actions)`. Bỏ `breadcrumbs`
  (đã ở `@crumbs`, Task 6). `AdminOverviewView.tsx:336` bỏ `Box p` riêng; `HealthView.tsx:158`, `ErrorDetailView.tsx:137,191`
  bỏ `Box p` riêng. Mọi trang admin đúng một `main`.
- Khi `AppPage` nằm trong component client con (PlansManager, DiscountsManager, UserActionsPanel) mà page cha còn bọc
  `PageContainer`: gỡ `PageContainer` ở page cha, `AppPage` đặt ở đúng một chỗ.
- [ ] **Step 1:** test: mỗi trang/view có một `main`, `h1` đúng, count hiện ở Người dùng; không còn breadcrumb trong thân trang;
      mọi nút hành động cũ vẫn có (query theo nhãn).
- [ ] **Step 2–4:** đỏ → code → xanh (`npx vitest run src/app/admin`); `grep -r AdminPageHeader src` rỗng.
- [ ] **Step 5: Commit** `refactor(admin): trang quản trị dùng AppPage, gỡ AdminPageHeader`.

### Task 11: Chuyển trang học sinh sang `AppPage` (OrcaRouter)

**Files:** `src/app/my-learning/page.tsx:74` (AppPage không title, giữ `StudentTodayHeader`), `my-learning/{certificates,
completed, notes, schedule}/page.tsx` (+ test).

- [ ] **Step 1:** test: một `main`, `h1` đúng, `maxWidth` 1440.
- [ ] **Step 2–4:** đỏ → code → xanh.
- [ ] **Step 5: Commit** `refactor(my-learning): trang học sinh dùng AppPage`.

### Task 12: Cổng layout Playwright (agy viết, controller chạy)

**Files:** Modify `e2e/layout/teach-shell.spec.ts` (`:121` "dải rail ở 768/390…": giờ mở drawer bằng nút `shell.rail.openMenu`
rồi kiểm thứ tự href trong drawer), `e2e/layout/learn-shell.spec.ts` (giữ nguyên ở 390; thêm 1440: có `learn-rail`).
Create `e2e/layout/workspace-frame.spec.ts`.

`workspace-frame.spec.ts` (dùng `measure.ts`; tài khoản `TEACHER_*`, `STUDENT_*`; admin chỉ chạy nếu có `ADMIN_EMAIL` và
`ADMIN_PASSWORD`, không thì `test.skip` có lý do):

- 1440: rail mở rộng 248px ±1; bấm "Thu gọn" ⇒ 72px ±1; reload ⇒ vẫn 72px, và HTML trả về từ `request.get` có
  `data-rail="collapsed"` (chứng minh server vẽ đúng).
- 1440: x mép trái và y của `h1` bằng nhau (±1px) giữa `/teach/courses`, `/teach/classroom`, `/teach/questions`; giữa
  `/my-learning/schedule`, `/my-learning/notes`, `/my-learning/certificates`; (admin) `/admin/users`, `/admin/orders`, `/admin/audits`.
- 1440: bề rộng `main` ≤ 1440 và căn giữa cột nội dung trên các trang trên.
- 390: không cuộn ngang ở `/teach`, `/teach/courses`, `/my-learning`, (admin) `/admin/users`.
- Nút Đăng nhập (trang `/courses` khi chưa đăng nhập): đỉnh/đáy trùng ô VI/EN ±1px.

- [ ] agy viết spec; **controller** chạy `npm run test:layout` (Task 13).
- [ ] Commit `test(layout): đo khung làm việc v2`.

### Task 13: [Controller] Cổng, trình duyệt, review, ghi chép

- [ ] `agy-trace --audit`, `git diff FIX_BASE`, hoàn tác thay đổi chỉ khoảng trắng ngoài phạm vi; khối `nextjs-agent-rules`
      trong `AGENTS.md` không được commit.
- [ ] `npm run lint`, `npx tsc --noEmit` (xoá `.next/dev/types` cũ trước — D-200), `npm run test:i18n`,
      `npm run test:style-literals`, `npm run test:new-files`, `npm run test:layout-guard`, `npx vitest run` các thư mục đã đụng,
      rồi toàn bộ vitest; đột biến cho test mới mỗi task.
- [ ] `npm run build` (giết `next start` cũ theo CommandLine trước), `curl` `/teach/khong-ton-tai` và `/admin/khong-ton-tai` ⇒ 404.
- [ ] `npm run test:layout` (export `TEACHER_*`, `STUDENT_*`, `LAYOUT_PLAYER_URL`) ⇒ xanh; trình phát không bị ảnh hưởng.
- [ ] Trình duyệt 1440 + 390: so `khung-lam-viec.html` từng khối (rail mở/thu gọn, thanh trên, trang Người dùng admin); kiểm
      Review Focus 2 (điều hướng mềm) và 4 (chặn rời trang từ rail).
- [ ] Reviewer độc lập (Opus, high, 4 vai) trên `git diff FIX_BASE..HEAD`; tối đa 3 vòng.
- [ ] Decision Log `D-450` (số đo `test:layout`, quyết định `AppPage` vẽ `main`, `@crumbs`), memory.
