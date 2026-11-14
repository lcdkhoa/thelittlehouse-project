# Đợt 5c-1 "Lề vở": Khu quản trị công cụ làm việc — Implementation Plan

> **Implementer:** OrcaRouter khi gọi được (file nhỏ), agy cho file lớn / nhiều file (D-440). Controller (Claude Opus effort high) kiểm diff, cổng,
> đột biến, trình duyệt, **rà độ khớp mockup**, review, ledger. Steps dùng `- [ ]`.

**Goal:** khu `/admin` có rail trái 5 nhóm, trang Hôm nay của admin, và 8 trang khoác bốn khuôn chung — bám sát mockup.

**Architecture:** `AdminShell` (client) dựng như `TeachShell`; số huy hiệu và dữ liệu Hôm nay đọc ở server qua `src/lib/admin-overview.ts`
(chỉ `count`/`groupBy`/`take`, không bảng mới). Mảnh khuôn chung (đầu trang, cột thời điểm, menu ⋯, chip bộ lọc, trạng thái rỗng) nằm ở
`src/app/admin/components/`; không mở rộng component dùng chung ngoài khu admin. Hành động người dùng tách thành một hook dùng chung để vừa
trang chi tiết vừa menu ⋯ của bảng gọi cùng logic.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9, Prisma 7, Vitest + Testing Library, Playwright (`test:layout`, controller).

**Spec:** `docs/superpowers/specs/2026-11-12-le-vo-phase5c1-admin-workspace-design.md` (owner duyệt, commit `d7024f10`). **Mockup chuẩn:**
`docs/superpowers/specs/assets/2026-11-11-le-vo-phase5/admin-overview.html` và `admin-templates.html` — mọi task UI dựng theo đúng mockup.

## Global Constraints

- Nhánh `feat/le-vo-phase2-teacher-desk`. Không merge, push, tag. Không schema, migration, lệnh ghi DB, API ghi mới.
- Mọi trang vẫn `AuthGuard roles={["admin"]}`; mọi API giữ nguyên quyền. Không đổi hành vi bất kỳ hành động quản trị hiện có.
- Không đổi hành vi `ModernTable`, `PageHeader`, `ModernFilter`, `SectionNav`, `TeachShell` ở nơi khác.
- Tài khoản demo (`isDemo`) không tính vào số đăng ký / danh sách đăng ký / phễu giáo viên.
- Giờ hiển thị tính ở client sau mount (container chạy UTC).
- Chữ hành động kèm icon từ `src/components/icons/`; icon `aria-hidden`. Không màu / cỡ chữ / bo góc viết thẳng (`test:style-literals`).
- i18n vi + en cho mọi chữ mới (khoá dưới `admin.*`). Mọi ô nhập có `id` + nhãn.
- **KHÔNG BỊA**: không thêm cột, trường, hành động, API, chữ nào không có trong spec hoặc code hiện có. Giá trị "giữ nguyên" lấy từ code hiện tại.
- agy/OrcaRouter: không `.env*`, không `.claude/settings.json`, không `git checkout/restore/stash/reset` toàn repo, không `git add -A`, không
  `npm test` toàn bộ, không `next dev/start/build`, không Playwright. Commit `lcdkhoa <lcdkhoa@hotmail.com>`, không `Co-Authored-By`.

## Review Focus

1. Giáo viên (hoặc khách) mở `/admin` hay `/admin/users/abc` ⇒ vẫn bị chặn như trước; số huy hiệu rail không được tính trước khi qua `AuthGuard`. Task 1.
2. Hành động từ menu ⋯ của bảng Người dùng (Đổi gói, Gửi đặt lại, Khoá/Mở khoá) gọi đúng endpoint và hộp xác nhận như trang chi tiết; admin
   không tự khoá chính mình (giữ đúng chặn hiện có của trang chi tiết). Task 5.
3. Mở link cũ `/admin/users?role=teacher&page=2`, `/admin/courses?q=…`, `/admin/orders`, `/admin/audits` ⇒ cùng kết quả như trước. Task 6.
4. Trang Hôm nay khi DB trống (0 người dùng mới, 0 đơn, 0 log) ⇒ mọi khối hiện trạng thái rỗng, không vỡ, "Cần xử lý" ghi "Không có việc nào đang chờ". Task 3.
5. `/admin/users/[id]?tab=devices` mở thẳng tab Thiết bị; `?tab=` lạ ⇒ tab Hồ sơ. Task 7.

---

### Task 0: [Controller] Commit plan ⇒ `FIX_BASE`; ledger `.superpowers/sdd/le-vo-phase5c/progress.md`; thử OrcaRouter, `agy-doctor`.

### Task 1: `AdminShell` + rail + ẩn header/footer chung (agy — file chịu lực)

**Files:** Create `src/components/AppShell/AdminShell.tsx` (+ `.test.tsx`), `src/components/AppShell/admin-nav-items.ts` (+ `.test.ts`).
Modify `src/app/admin/layout.tsx`, `src/components/Header/visibility.ts` (+ test), `src/components/Footer/visibility.ts` (+ test),
`scripts/check-layout-guard.ts` (thêm `src/components/AppShell/AdminShell.tsx`), i18n. Delete `src/app/admin/components/AdminNav.tsx` + test.

**Produces:**

```ts
// admin-nav-items.ts
export type AdminBadgeKey = "certificates" | "orders";
export interface AdminNavItemDef {
  href: string;
  labelKey: string;
  icon: ComponentType<{ size?: number }>;
  badgeKey?: AdminBadgeKey;
  exact?: boolean;
}
export interface AdminNavGroupDef {
  labelKey: string;
  items: AdminNavItemDef[];
}
export const ADMIN_NAV_GROUPS: AdminNavGroupDef[];
export function isAdminNavActive(item: AdminNavItemDef, pathname: string): boolean; // exact ⇒ ===, else prefix with "/" boundary
// AdminShell.tsx
export type AdminBadges = Record<AdminBadgeKey, number>;
export default function AdminShell(props: {
  children: ReactNode;
  badges: AdminBadges;
}): JSX.Element;
```

- Nhóm/mục/href đúng bảng spec §4.1: Tổng quan[Hôm nay `/admin` exact, `HomeIcon`] · Người dùng & nội dung[Người dùng `UsersIcon`, Khoá học
  `BookOpenIcon`, Chứng chỉ `MedalIcon` badge `certificates`] · Doanh thu[Đơn hàng `CreditCardIcon` badge `orders`, Gói `CrownIcon`, Mã giảm giá
  `TagIcon`] · Truyền thông[Thông báo hệ thống `MegaphoneIcon`] · Hệ thống[Nhật ký quản trị `FileIcon`]. Nhãn nhóm: `admin.nav.group.overview|people|revenue|comms|system`
  vi "Tổng quan" / "Người dùng & nội dung" / "Doanh thu" / "Truyền thông" / "Hệ thống"; en "Overview" / "People & content" / "Revenue" /
  "Communications" / "System". Nhãn "Hôm nay" `admin.nav.today` vi "Hôm nay" en "Today"; mục khác dùng lại `admin.nav.*` có sẵn (đổi
  `admin.nav.audits` chữ thành "Nhật ký quản trị" / "Admin log" nếu đang khác).
- `AdminShell` dựng theo cấu trúc `TeachShell` (đọc file đó): lưới rail | header + main, rail 240px (`TEACH_RAIL_WIDTH`), logo + tiện ích như
  TeachShell; nhãn nhóm mono viết hoa (`var(--font-mono)`, `var(--lh-text-2xs)`, letterSpacing .12em, `text.secondary`); mục đang mở nền
  `primary` nhạt chữ `primary.main` đậm; huy hiệu cam (`warning`) khi badge > 0, `aria-label` kèm số. `xs`/`sm`: nút menu mở `Drawer`.
- `layout.tsx`: `<AuthGuard roles={["admin"]}><AdminShellWithBadges>{children}</AdminShellWithBadges></AuthGuard>`, trong đó
  `AdminShellWithBadges` là async server component (cùng file hoặc `src/app/admin/components/`) gọi `getAdminBadges(new Date())` (Task 2) —
  nằm BÊN TRONG AuthGuard nên không chạy cho người không phải admin.
- `Header/visibility.ts`: thêm `"/admin"` vào `DEDICATED_SHELL_ROUTES`. `Footer/visibility.ts`: áp cùng quy tắc với `/teach` cho `/admin`.

- [ ] **Step 1: Test** — `admin-nav-items.test.ts`: `five groups in order with the spec hrefs`; `today is active only on /admin`;
      `users is active on /admin/users/abc but not on /admin/usersx`. `AdminShell.test.tsx`: `renders group labels and items`; `shows the badge
only when count > 0`; `marks the active item with aria-current`. Visibility tests: `header hidden on /admin and /admin/users`, `footer follows
the teach rule on /admin`. `src/app/admin/layout` test (mới hoặc mở rộng): `non-admin is redirected and getAdminBadges is never called`.
- [ ] **Step 2:** FAIL. **Step 3:** code (Task 2's `getAdminBadges` có thể mock trong test; nếu Task 2 chưa có, tạo stub export cùng chữ ký).
      **Step 4:** PASS + `npm run test:layout-guard`. **Step 5:** commit `feat(admin): AdminShell rail trái 5 nhóm (5c-1)`.

### Task 2: Dữ liệu Hôm nay — `admin-overview` (OrcaRouter)

**Files:** Create `src/lib/admin-overview-core.ts` (+ `.test.ts`), `src/lib/admin-overview.ts` (+ `.test.ts`).

**Produces:**

```ts
// admin-overview-core.ts (thuần)
export const ADMIN_SIGNAL_THRESHOLDS = {
  pendingOrderHours: 24,
  uploadStuckHours: 1,
  transcriptRunningMinutes: 30,
  transcriptFailedDays: 30,
  unverifiedDays: 3,
  paidPastExpiryDays: 1,
  impersonationHours: 24,
} as const;
export type SignalKey =
  | "paidPastExpiry"
  | "stalePendingOrders"
  | "uploadStuck"
  | "transcriptIssues"
  | "impersonation24h"
  | "unverified"
  | "roleNotChosen"
  | "banned";
export const SIGNAL_ORDER: SignalKey[]; // đúng thứ tự trên
export type SignalTone = "ok" | "warn" | "info";
export function signalTone(key: SignalKey, count: number): SignalTone; // banned ⇒ "info"; else count > 0 ⇒ "warn"; 0 ⇒ "ok"
// admin-overview.ts ("server-only")
export interface RoleSplit {
  total: number;
  student: number;
  teacher: number;
}
export interface RecentSignup {
  id: string;
  name: string | null;
  email: string;
  role: "student" | "teacher" | "admin";
  createdAt: string;
  emailVerified: boolean;
  roleChosen: boolean;
  courseCount: number | null;
  hasPaid: boolean | null;
} // null khi không phải teacher
export interface AdminOverview {
  generatedAt: string;
  kpis: {
    signups7d: RoleSplit;
    signups30d: RoleSplit;
    demo30d: number;
    paid30d: number;
    canceled30d: number;
    pendingOrders: number;
    users: number;
    courses: number;
  };
  recentSignups: RecentSignup[]; // 8 mới nhất, isDemo false
  teacherFunnel30d: { signedUp: number; withCourse: number; paid: number };
  recentAdminActions: {
    id: string;
    action: string;
    actorEmail: string;
    targetLabel: string | null;
    createdAt: string;
  }[]; // 5
  todo: { stalePendingOrders: number; certRevocationsPending: number };
  signals: { key: SignalKey; count: number; tone: SignalTone }[];
}
export async function getAdminOverview(now: Date): Promise<AdminOverview>;
export async function getAdminBadges(now: Date): Promise<{ certificates: number; orders: number }>; // = todo counts
```

- Điều kiện từng số (chỉ `count`/`groupBy`/`findMany` có `take`):
  - signups: `user.groupBy({ by: ["role"], where: { createdAt: { gte }, isDemo: false } })`; `demo30d`: `isDemo: true` 30 ngày.
  - `paid30d`/`canceled30d`: `order.count` theo `status` `"PAID"` / `"CANCELED"` và `createdAt` 30 ngày; `pendingOrders`: `status "PENDING"`.
  - recentSignups: `user.findMany({ where: { isDemo: false }, orderBy: { createdAt: "desc" }, take: 8 })`; với giáo viên: `course.groupBy`
    theo `ownerId` trong danh sách id + `order.groupBy` `status "PAID"` theo `userId`.
  - funnel: giáo viên `isDemo: false` tạo trong 30 ngày ⇒ số có ≥1 khoá ⇒ số có đơn PAID.
  - recentAdminActions: `adminAuditLog.findMany({ orderBy: { createdAt: "desc" }, take: 5 })`.
  - todo.stalePendingOrders: `order.count({ status "PENDING", createdAt < now − 24h })`; certRevocationsPending: `certRevocationRequest.count({ status "pending" })`.
  - signals: paidPastExpiry `user.count({ tier ≠ "free", tierExpiresAt < now − 1 ngày })`; stalePendingOrders (như trên); uploadStuck
    `mediaAsset.count({ status "UPLOADING", createdAt < now − 1h })`; transcriptIssues = `transcriptStatus "FAILED"` & `updatedAt ≥ now − 30 ngày`
    - `transcriptStatus "RUNNING"` & `transcriptRequestedAt < now − 30 phút`; impersonation24h
      `adminAuditLog.count({ action "impersonate.start", createdAt ≥ now − 24h })`; unverified `user.count({ emailVerified false, createdAt < now − 3 ngày })`;
      roleNotChosen `user.count({ roleChosenAt null })`; banned `user.count({ banned true })`.
- Chạy song song `Promise.all`.

- [ ] **Step 1: Test** — core: `signalTone` 3 ca + `SIGNAL_ORDER` đúng 8 khoá. overview (mock prisma như `src/lib/account-ticket.test.ts`):
      `signups exclude demo accounts` (where có `isDemo: false`); `stale pending orders use a 24h cutoff` (assert mốc `createdAt.lt`);
      `impersonation counts audit log entries in 24h`; `teacher rows carry courseCount and hasPaid, student rows null`; `empty database yields
zeros and empty lists` (Review Focus 4); `getAdminBadges returns the two todo counts`.
- [ ] **Step 2–4:** FAIL → code → PASS. **Step 5:** commit `feat(admin): dữ liệu trang Hôm nay (5c-1)`.

### Task 3: Trang Hôm nay — `/admin` (agy)

**Files:** Modify `src/app/admin/page.tsx` (bỏ redirect). Create `src/app/admin/components/AdminOverviewView.tsx` (+ `.test.tsx`), i18n.

**Consumes:** `getAdminOverview`, `AdminOverview`, `SignalKey` (Task 2); `AdminPageHeader`, `TimeMargin` (Task 4 — nếu chưa có, Task 3 chạy sau Task 4).

- Dựng **đúng** `admin-overview.html`: đầu trang "Hôm nay" + ngày + "cập nhật lúc HH:mm" (client) + nút "Làm mới" (`RotateRightIcon`,
  `router.refresh()`); dải 4 ô; lưới `1.35fr | 1fr` (`lg+`); cột trái: Đăng ký gần đây (lề = `formatLastActive` client; chip vai trò; chip "✓ email"
  / "Chưa xác minh · N ngày"; chip "Chưa chọn vai trò"; giáo viên thêm "Đã tạo N khoá"/"Chưa có khoá" + "Đã mua gói"/"Chưa mua gói"; dòng là
  link `/admin/users/[id]`; "Xem tất cả" → `/admin/users`), phễu 3 ô, Hoạt động quản trị (nhãn `admin.audits.actionLabels.${actionLabelKey(action)}`
  từ `src/configs/admin-audit-actions.ts`; "Nhật ký" → `/admin/audits`); cột phải: Cần xử lý (mỗi việc > 0: số + nút đi tới; rỗng ⇒ "Không có
  việc nào đang chờ" màu `success`), Dấu hiệu bất thường (chấm `success`/`warning`/`info` theo `tone`, nhãn + dòng phụ theo spec), khung "Lỗi
  hệ thống — chưa có dữ liệu" viền gạch nền `warning` nhạt.
- `xs`: thứ tự Cần xử lý → Dấu hiệu bất thường → Đăng ký gần đây → còn lại.
- i18n mới dưới `admin.overview.*` (vi + en) — đúng chữ trong mockup.

- [ ] **Step 1: Test** — `todo empty shows the all-clear line`; `todo with counts links to orders and certificates`; `teacher signup shows course
and plan chips, student does not`; `unverified shows days`; `signals render in SIGNAL_ORDER with tone`; `empty overview renders without
crashing` (Review Focus 4); `refresh button calls router.refresh`.
- [ ] **Step 2–4.** **Step 5:** commit `feat(admin): trang Hôm nay của admin (5c-1)`.

### Task 4: Mảnh khuôn chung (OrcaRouter)

**Files:** Create in `src/app/admin/components/`: `AdminPageHeader.tsx`, `TimeMargin.tsx`, `RowActionsMenu.tsx`, `ActiveFilterChips.tsx`,
`AdminEmptyState.tsx` (+ test mỗi file có logic).

**Produces:**

```ts
export default function AdminPageHeader(p: {
  title: string;
  count?: number | string;
  description?: string;
  breadcrumbs?: { label: string; href?: string }[];
  actions?: ReactNode;
}): JSX.Element;
export default function TimeMargin(p: { at: string | Date | null }): JSX.Element; // client; formatLastActive sau mount, "—" khi null; style lề đỏ (error.light, 2px phải)
export interface RowAction {
  key: string;
  label: string;
  icon: ReactNode;
  onSelect: () => void;
  danger?: boolean;
}
export default function RowActionsMenu(p: {
  actions: RowAction[];
  viewHref?: string;
  viewLabel: string;
  rowLabel: string;
}): JSX.Element; // nút mắt + nút ⋯ (MoreVertIcon) mở Menu; danger tách cuối, màu error, Divider; stopPropagation để không kích onRowClick
export default function ActiveFilterChips(p: {
  config: FilterConfig;
  value: FilterValues;
  onApply: (v: FilterValues) => void;
}): JSX.Element; // mỗi nhóm đang áp dụng một chip "Nhóm: giá trị ✕"; ✕ ⇒ onApply(value không có nhóm đó)
export default function AdminEmptyState(p: {
  message: string;
  onClearFilters?: () => void;
}): JSX.Element; // dùng ModernEmptyState; có onClearFilters ⇒ nút "Gỡ bộ lọc" (XIcon)
```

(`FilterConfig`/`FilterValues` là kiểu của `ModernFilter` hiện có — import từ đó.)

- [ ] **Step 1: Test** — `AdminPageHeader renders count and actions`; `TimeMargin shows dash for null`; `RowActionsMenu: view link, menu items with
icons, danger last, click does not bubble`; `ActiveFilterChips removes only that group`; `AdminEmptyState shows clear button only with handler`.
- [ ] **Step 2–4.** **Step 5:** commit `feat(admin): mảnh khuôn chung cho trang quản trị (5c-1)`.

### Task 5: Người dùng — khuôn A + menu ⋯ ba hành động (agy)

**Files:** Modify `src/app/admin/users/page.tsx`, `UsersTable.tsx`, `UsersToolbar.tsx` (+ tests). Create
`src/app/admin/users/useAdminUserActions.ts` (+ `.test.tsx`). Modify `src/app/admin/users/[id]/UserActionsPanel.tsx` để dùng hook (test hiện có
giữ xanh).

**Produces:** `useAdminUserActions(user: { id: string; banned: boolean; isSelf: boolean }) => { changeTier(tier, months?), sendReset(), ban(reason), unban(), busy, error }`
— chuyển nguyên lời gọi hiện có của `UserActionsPanel` (`PATCH /api/admin/users/${id}/tier`, `POST …/reset-password`, `POST|DELETE …/ban`) và
cách báo lỗi; hộp xác nhận ban giữ nguyên chữ hiện có.

- Bảng theo khuôn A: cột đầu `TimeMargin` (`createdAt`, thứ tự hiện có), tên + email dòng phụ, chip vai trò / gói / trạng thái (Hoạt động · Chưa
  xác minh · Đã khoá · Demo), cuối dòng `RowActionsMenu` với Đổi gói (mở dialog chứa form đổi gói hiện có), Gửi đặt lại mật khẩu, Khoá / Mở khoá
  (danger). Admin tự thân ⇒ không có mục Khoá (giữ chặn hiện có). Đầu trang `AdminPageHeader` (count = tổng sau lọc, actions = nút "Tạo tài khoản
  demo" hiện có của `UsersToolbar`). `ActiveFilterChips` cạnh `ModernFilter`. Rỗng ⇒ `AdminEmptyState`.

- [ ] **Step 1: Test** — `menu change tier calls the tier endpoint`; `menu send reset calls reset-password`; `menu ban asks for confirmation then
posts ban`; `menu has no ban item for the current admin` (Review Focus 2); `UserActionsPanel tests stay green`; `filter chip removes role filter`.
- [ ] **Step 2–4.** **Step 5:** commit `feat(admin): Người dùng theo khuôn A, menu hành động (5c-1)`.

### Task 6: Khoá học, Đơn hàng, Nhật ký, Mã giảm giá — khuôn A (agy)

**Files:** `src/app/admin/courses/{page,CoursesTable,CoursesToolbar}.tsx`, `src/app/admin/orders/page.tsx`, `src/app/admin/audits/{page,AuditLogsTable}.tsx`,
`src/app/admin/discounts/{page,DiscountsManager}.tsx` (+ tests).

- Mỗi trang: `AdminPageHeader` (count, nút chính hiện có lên phải: "Tạo mã giảm giá"…), toolbar 5a + `ActiveFilterChips`, bảng khuôn A với
  `TimeMargin` là **cột đang sắp** (Khoá học `updatedAt` nhãn "Cập nhật"; Đơn hàng/Nhật ký/Mã giảm giá `createdAt`), chip trạng thái, cuối dòng
  `RowActionsMenu` gom **đúng** hành động dòng hiện có của trang (Đơn hàng: kích hoạt/huỷ; Mã giảm giá: sửa/xoá; Nhật ký: xem chi tiết; Khoá học:
  xem), `AdminEmptyState`. Không đổi truy vấn, bộ lọc, URL.

- [ ] **Step 1: Test** — test hiện có giữ xanh (sửa selector khi DOM đổi, không sửa kỳ vọng hành vi); mỗi trang thêm `row menu runs the existing
<action>` cho hành động chính; `old URL params still filter` cho courses (Review Focus 3).
- [ ] **Step 2–4.** **Step 5:** commit theo từng trang `feat(admin): <trang> theo khuôn A (5c-1)`.

### Task 7: Chi tiết người dùng — khuôn B (agy)

**Files:** `src/app/admin/users/[id]/page.tsx`, `UserActionsPanel.tsx` (+ tests), i18n.

- Breadcrumb "Người dùng › tên"; dải nhận diện (avatar, email, chip vai trò / xác minh / gói / trạng thái, "Tham gia MM/yyyy", nút "Đăng nhập thay"
  - "Đổi gói" — "Đổi gói" đặt `?tab=plan` và focus form gói); tab `profile|plan|devices|audit` nhãn Hồ sơ · Gói & ghế · Thiết bị (N) · Nhật ký (N),
    giữ ở `?tab=` (lạ ⇒ `profile`); Hồ sơ = một form (tên, email) trình bày ô trên lề đỏ + nút "Lưu"; các hành động khác (đổi vai, gửi đặt lại) là dòng
    trên lề có nút; **Vùng nguy hiểm** cuối trang: Khoá/Mở khoá, Xoá vĩnh viễn (hộp xác nhận hiện có).

- [ ] **Step 1: Test** — `tab param opens devices` / `unknown tab falls back to profile` (Review Focus 5); `change plan button switches to plan tab`;
      `danger zone holds ban and delete`; test hiện có giữ xanh.
- [ ] **Step 2–4.** **Step 5:** commit `feat(admin): chi tiết người dùng theo khuôn B (5c-1)`.

### Task 8: Chi tiết khoá học, Chứng chỉ, Thông báo (OrcaRouter, mỗi trang một lượt)

**Files:** `src/app/admin/courses/[id]/page.tsx`; `src/app/admin/certificates/{page,RevocationQueue}.tsx`; `src/app/admin/notifications/{page,BroadcastForm,BroadcastList}.tsx` (+ tests), i18n.

- Khoá học: breadcrumb + dải nhận diện chỉ-đọc (tiêu đề, ảnh bìa, chủ khoá tên/email, trạng thái hiển thị — đọc thêm từ `Course` cùng truy vấn
  trang) + `CourseProgressPanel` giữ nguyên. Không tab.
- Chứng chỉ (khuôn C): `AdminPageHeader` count = số đang chờ; mỗi yêu cầu một thẻ: `TimeMargin`, tên chứng chỉ + học viên, người yêu cầu (một
  `user.findMany({ where: { id: { in } } })` gom theo `requestedById`), lý do trong khối nền xám, "Từ chối" (`XIcon`) + "Duyệt thu hồi" (`CheckIcon`)
  gọi đúng handler hiện có; rỗng ⇒ "✓ Không còn yêu cầu nào".
- Thông báo (khuôn D): hai cột; form giữ đủ trường hiện có, **Loại** thành nút chọn đoạn (MARKETING/SYSTEM, `role="radiogroup"`), CTA URL giữ;
  bảng đã gửi: `TimeMargin`, tiêu đề, cột Loại.

- [ ] **Step 1: Test** — courses: `identity strip shows owner and status`; certificates: `shows requester name`, `approve/reject call existing
handlers`, `empty state`; notifications: `type segmented control submits the chosen type`, test form hiện có giữ xanh.
- [ ] **Step 2–4.** **Step 5:** ba commit `feat(admin): <trang> theo khuôn <B|C|D> (5c-1)`.

### Task 9: Gói (agy)

**Files:** `src/app/admin/plans/{page,PlansManager,PlanFormDialog}.tsx` (+ tests).

- `AdminPageHeader` + "Tạo gói" (`PlusIcon`) lên phải; bảng gói khuôn A **không** cột thời điểm (sắp theo `rank`), chip trạng thái, `RowActionsMenu`
  (Sửa, Xoá danger) gọi handler hiện có; ma trận quyền lợi giữ lưới, đổi đầu cột/ô theo màu và chữ khuôn A.

- [ ] **Step 1: Test** — test hiện có giữ xanh; `row menu edit opens the plan dialog`; `delete asks confirmation`.
- [ ] **Step 2–4.** **Step 5:** commit `feat(admin): Gói theo khuôn A (5c-1)`.

### Task 10: [Controller] Cổng, layout, trình duyệt, rà mockup, ghi nhận

- [ ] lint, typecheck, `test:i18n`, `test:new-files`, `test:style-literals`, `test:input-labels`, `test:layout-guard`, toàn bộ vitest, build;
      **`npm run test:layout`** (file chịu lực) — dán số đo vào Decision Log. Đột biến mỗi test mới (Review Focus 1–5 bắt buộc).
- [ ] Trình duyệt admin 1440 + 390: `/admin` + 8 trang + 2 trang chi tiết; 0 tràn, 0 request ≥ 400. Giáo viên mở `/admin` ⇒ bị chặn.
- [ ] **Rà độ khớp mockup (spec §8):** chụp từng trang, mở cạnh `admin-overview.html` / `admin-templates.html`, đi checklist; lệch ⇒ trả implementer.
      Ghi kết quả + đường dẫn ảnh vào ledger.
- [ ] Review Opus 4 vai (tối đa 3 vòng), Decision Log D-447, memory.
