# Đợt 5b "Lề vở": Khu tài khoản và các trang thanh toán — Implementation Plan

> **Implementer:** OrcaRouter khi gọi được (file nhỏ), agy cho file lớn hoặc nhiều file (D-440). Controller (Claude Opus
> effort high) kiểm diff, chạy cổng, đột biến, trình duyệt, review, ghi ledger. Steps dùng `- [ ]`.

**Goal:** áp "thẻ có cuống" và "dòng trên lề" lên năm tab tài khoản và bốn trang thanh toán; tách Bảo mật thành route riêng.

**Architecture:** Hai component trình bày mới (`MarginRow`, `StubCard`) là nền hình. Dữ liệu cuống thẻ (gói, ghế, kỳ thanh
toán, có mật khẩu) đọc ở server qua một lib mới rồi truyền xuống client; client không tự đoán gói. Logic thuần (chọn biến thể
cuống, che IP, ghi giờ hoạt động) tách ra file `.ts` có test riêng. Mọi API, schema, logic thanh toán giữ nguyên.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9, Prisma 7, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-11-le-vo-phase5b-account-payment-design.md` (owner duyệt, commit `a3106e0a`). Mockup
trong `docs/superpowers/specs/assets/2026-11-11-le-vo-phase5/`.

## Global Constraints

- Nhánh `feat/le-vo-phase2-teacher-desk`. Không merge, push, tag. Không schema, migration, lệnh ghi DB.
- Không đổi API server, không đổi logic checkout / giá / quy đổi / mã giảm giá / hạ gói / polling.
- Thương hiệu `flags.billing: false` không thấy chữ gói, giá, ghế, nút gói ở bất kỳ đâu.
- Học sinh và admin không thấy nút mua gói. Admin bỏ qua tier.
- Email chỉ đọc, không có nút "Đổi email" (owner chốt).
- MoMo, VNPay: hiện mờ, `aria-disabled`, nhãn "Sắp hoạt động"; `provider` gửi lên luôn là `"VIETQR"` (owner chốt).
- Chữ hành động kèm icon từ `src/components/icons/` (`docs/design_philosophy.md` §8.2). Icon `aria-hidden`. Không vẽ glyph mới.
- Không màu, cỡ chữ, bo góc viết thẳng (`npm run test:style-literals` không tăng). Màu lề `error.light`; foil từ palette của
  gói (premium = `primary`, ultra = `warning`); bo từ `var(--lh-radius-*)`.
- i18n vi + en cho mọi chữ mới. Mọi ô nhập có `id` + nhãn. Báo lỗi ba tầng (field / banner / toast).
- Giữ `autoComplete="off"` cho mọi ô hồ sơ (D-313; Chrome từng điền email vào ô SĐT).
- agy/OrcaRouter: không `.env*`, không `.claude/settings.json`, không `git checkout/restore/stash/reset` toàn repo, không
  `git add -A`, không `npm test` toàn bộ, không `next dev/start/build`, không Playwright.
- Commit `lcdkhoa <lcdkhoa@hotmail.com>`, không `Co-Authored-By`. Prettier chỉ file đã sửa.

## Review Focus

1. Đang sửa dòng A (có thay đổi chưa lưu) mà bấm "Sửa" dòng B ⇒ dòng A vẫn mở, giữ chữ đang gõ, banner tầng 2 "Lưu hoặc huỷ
   dòng đang sửa trước."; dòng B không mở. Task 6.
2. Bấm "Lưu" hai lần nhanh ⇒ đúng một `PATCH`. Task 6.
3. Thương hiệu nhãn trắng mở `/account` ⇒ cuống chỉ ghi vai trò, không chữ gói / ghế / giá, không dòng "Kỳ thanh toán". Task 4 +
   Task 5.
4. Giáo viên trả phí có `tierExpiresAt = null` (cấp vĩnh viễn kiểu cũ) ⇒ không dòng "Hết hạn", không "còn N ngày", cuống không
   ghi "Gia hạn <ngày>". Task 4 + Task 7.
5. `/order` rời trang khi đang chờ, hoặc đơn rời `PENDING` ⇒ polling dừng, không gọi status thêm lần nào. Task 10.

---

### Task 0: [Controller] Chuẩn bị

- [ ] Commit plan ⇒ `FIX_BASE`. Ledger `.superpowers/sdd/le-vo-phase5b/progress.md`.
- [ ] Thử OrcaRouter (`node .superpowers/orca/orca-call.mjs`, model `deepseek/deepseek-v4.1-flash-free`); `agy-doctor`.

### Task 1: `MarginRow` và `StubCard` (OrcaRouter)

**Files:** Create `src/components/MarginRow/index.tsx` (+ `index.test.tsx`), `src/components/StubCard/index.tsx`
(+ `index.test.tsx`).

**Produces:**

```ts
// MarginRow
export interface MarginRowProps {
  margin: ReactNode; // chữ cột lề (trái)
  children: ReactNode; // nội dung (giữa)
  action?: ReactNode; // hành động (phải), tuỳ chọn
  component?: "div" | "li"; // mặc định "div"
  marginWidth?: number; // px, mặc định 150 (sm+); xs mặc định 104
  tone?: "default" | "warning"; // warning ⇒ chữ cột lề màu warning.dark
}
// StubCard
export type StubTone = "foil" | "plain" | "stamp";
export interface StubCardProps {
  children: ReactNode; // thân
  stub: ReactNode; // cuống
  tone: StubTone;
  plan?: "premium" | "ultra"; // chỉ dùng khi tone="foil"
  stubWidth?: number; // px, mặc định 280
  stampColor?: "success" | "warning" | "error"; // chỉ dùng khi tone="stamp"
  "aria-label"?: string;
}
```

- `MarginRow`: lưới `marginWidth minmax(0,1fr) auto`; cột lề căn phải, `borderRight: 2px solid`, `borderColor: "error.light"`,
  chữ `text.secondary` cỡ `var(--lh-text-sm)`. `xs`: `action` xuống hàng dưới nội dung (cột 2). Có `data-testid` không cần.
- `StubCard`: `sm+` lưới `minmax(0,1fr) stubWidth`; `xs` cuống lên trên (CSS `order`). Đường đứt giữa thân và cuống (dọc ở
  `sm+`, ngang ở `xs`). `foil` ⇒ `linear-gradient` từ `palette[plan].light` → `palette[plan].main` (qua `theme.vars`), chữ
  `palette[plan].contrastText`; `plain` ⇒ nền `background.default`; `stamp` ⇒ nền `background.paper` + viền tròn màu
  `stampColor`. Bóng `theme.shadows[4]`, bo `var(--lh-radius-lg)`.

- [ ] **Step 1: Test** — `MarginRow`: `renders margin, content and action`; `renders as li when component="li"`; `omits the
action cell when no action`. `StubCard`: `renders body and stub`; `foil tone uses the plan palette` (assert
      `getComputedStyle(stub).backgroundImage` chứa `gradient`); `plain tone has no gradient`; `exposes aria-label`.
- [ ] **Step 2:** chạy `npx vitest run src/components/MarginRow src/components/StubCard` ⇒ FAIL.
- [ ] **Step 3:** viết hai component.
- [ ] **Step 4:** chạy lại ⇒ PASS; `npm run test:style-literals` không tăng.
- [ ] **Step 5:** commit `feat(ui): MarginRow + StubCard cho khu tài khoản (5b)`.

### Task 2: Mảnh dùng chung nhỏ (OrcaRouter)

**Files:** Modify `src/components/Buttons/ModernCopyButton.tsx` (+ test cùng thư mục, tạo nếu chưa có),
`src/components/SectionNav/index.tsx` (+ test), `src/app/account/components/AccountNav.tsx` (+ `AccountNav.test.tsx`),
`src/i18n/messages/vi.ts`, `en.ts`. Create `src/lib/device-display.ts` (+ `.test.ts`).

**Produces:**

```ts
// ModernCopyButton — prop mới, tuỳ chọn
label?: string; // có ⇒ nút có chữ + CopyIcon (ModernButton variant secondary, size small); không có ⇒ IconButton như cũ
// SectionNavItem — field mới, tuỳ chọn
shortLabel?: string; // xs hiện shortLabel, sm+ hiện label
// device-display.ts
export function maskIp(ip: string | null | undefined): string | null;
export function formatLastActive(at: Date, now: Date, locale: "vi" | "en"): string;
```

- `maskIp`: IPv4 `14.231.5.9` ⇒ `14.231.x.x`; IPv6 `2001:db8:85a3::8a2e` ⇒ `2001:db8:…`; rỗng / null ⇒ `null`; chuỗi
  không phải IP ⇒ `null` (không in rác ra màn).
- `formatLastActive`: cùng ngày lịch với `now` ⇒ `Hôm nay, 14:02` / `Today, 14:02`; ngày trước ⇒ `Hôm qua, 21:15` /
  `Yesterday, 21:15`; khác ⇒ `08/11, 07:40` (vi) / `11/08, 07:40` (en). Dùng giờ máy người xem (component client).
- `AccountNav`: thứ tự Hồ sơ (`/account`) · Gói và thanh toán (`/account/subscription`, chỉ khi `flags.billing`, `shortLabel`
  "Gói") · Giao diện (`/account/theme`) · Thông báo (`/account/communications`) · Bảo mật (`/account/security`, `LockIcon`).
- i18n: `account.tabs.payment` vi "Gói và thanh toán" / en "Plan & billing"; `account.tabs.paymentShort` "Gói" / "Plan";
  `account.tabs.communication` "Thông báo" / "Notifications"; `account.tabs.security` "Bảo mật" / "Security".

- [ ] **Step 1: Test** — `device-display.test.ts`: bốn ca `maskIp` trên; `formatLastActive` hôm nay / hôm qua / ngày khác cho
      cả vi và en; ngày hôm qua lúc 23:59 khi `now` là 00:01 ⇒ "Hôm qua". `ModernCopyButton`: `with label renders text and copies
the value`; `without label stays an icon button` (không có chữ, có `aria-label`). `SectionNav`: `shows shortLabel on xs`
      (mock `useMediaQuery` hoặc assert hai span với class ẩn theo breakpoint — chọn một, ghi trong test). `AccountNav`: `lists the
five tabs in order`; `hides billing when flags.billing is false` (giữ test cũ); `security tab links to /account/security`.
- [ ] **Step 2:** chạy các file test trên ⇒ FAIL.
- [ ] **Step 3:** sửa / tạo code.
- [ ] **Step 4:** chạy lại ⇒ PASS; `npm run test:i18n`.
- [ ] **Step 5:** commit `feat(ui): nhãn nút Sao chép, nhãn ngắn của SectionNav, tab Bảo mật (5b)`.

### Task 3: Route `/account/security` (OrcaRouter)

**Files:** Create `src/app/account/security/page.tsx`. Modify `src/app/account/page.tsx` (bỏ hai section, thêm
`security: "/account/security"` vào `TAB_REDIRECT`), `src/components/Auth/ChangePasswordSection.tsx`,
`src/components/Auth/DevicesSection.tsx` (+ hai test hiện có), i18n.

**Consumes:** `MarginRow` (Task 1), `maskIp`, `formatLastActive` (Task 2).

- `security/page.tsx` (server): `PageHeader` title `account.security.title` ("Bảo mật" / "Security"), subtitle
  `account.security.subtitle` ("Mật khẩu và các thiết bị đang đăng nhập vào tài khoản của bạn." / "Your password and the
  devices signed in to your account."). Tính `hasPassword` đúng như `account/page.tsx` hiện tại (đếm `account` có
  `providerId: "credential"`). Render `ChangePasswordSection hasPassword` + `DevicesSection`.
- `ChangePasswordSection`: ba ô thành ba `MarginRow` (lề = nhãn ô); nút "Đổi mật khẩu" kèm `KeyIcon`. Nhánh `!hasPassword`
  giữ nguyên chữ hiện có, không ô nhập. Logic, kiểm tra, báo lỗi giữ nguyên.
- `DevicesSection`: mỗi phiên một `MarginRow`, lề = `formatLastActive(updatedAt, now, locale)` (tính sau mount); nội dung =
  `shortUa(...)` + `maskIp(ipAddress)`; phiên hiện tại ⇒ chip "Thiết bị này", không nút; phiên khác ⇒ "Đăng xuất" kèm
  `LogOutIcon`. Không có `updatedAt` ⇒ lề "—".

- [ ] **Step 1: Test** — `ChangePasswordSection`: test cũ giữ (sửa selector nếu DOM đổi, không sửa kỳ vọng); thêm `without a
password renders no input`. `DevicesSection`: test cũ giữ; thêm `masks the ip`; `current session has no sign-out button`.
      Trang: `security/page.test.tsx` — `renders the password form when the user has a credential account`; `renders the
Google-only line when the user has none` (mock `prisma.account.count`, `getCurrentUser`). `account/page`: `?tab=security
redirects to /account/security`; `?tab=payment still redirects to /account/subscription`.
- [ ] **Step 2:** chạy ⇒ FAIL ở test mới.
- [ ] **Step 3:** code.
- [ ] **Step 4:** chạy lại ⇒ PASS.
- [ ] **Step 5:** commit `feat(account): tách Bảo mật thành /account/security (5b)`.

### Task 4: Dữ liệu cuống thẻ (OrcaRouter)

**Files:** Create `src/lib/account-ticket.ts` (+ `.test.ts`), `src/app/account/components/ticket-variant.ts` (+ `.test.ts`).

**Produces:**

```ts
// account-ticket.ts — import "server-only"
export interface PaidPeriod {
  interval: "MONTH" | "QUARTER" | "YEAR";
  amount: number;
}
/** Đơn PAID mới nhất có planKey = planKey. Không có ⇒ null. */
export async function lastPaidPeriod(userId: string, planKey: string): Promise<PaidPeriod | null>;
export interface AccountTicketData {
  role: "student" | "teacher" | "admin";
  billing: boolean; // flags.billing của brand đang phục vụ
  planKey: string; // effectiveTier(...)
  tierStartedAt: string | null; // ISO
  tierExpiresAt: string | null; // ISO
  seats: { used: number; limit: number } | null; // chỉ teacher + billing
  period: PaidPeriod | null; // chỉ teacher + billing + planKey !== "free"
  hasPassword: boolean;
  memberSince: string | null; // user.createdAt ISO
}
export async function getAccountTicketData(
  userId: string,
  billing: boolean,
): Promise<AccountTicketData>;
// ticket-variant.ts — thuần
export type TicketVariant = "paid" | "free" | "student" | "admin" | "role-only";
export function ticketVariant(
  d: Pick<AccountTicketData, "role" | "billing" | "planKey">,
): TicketVariant;
```

- `ticketVariant`: `!billing` ⇒ `"role-only"` (mọi vai); `admin` ⇒ `"admin"`; `student` ⇒ `"student"`; teacher +
  `planKey !== "free"` ⇒ `"paid"`; còn lại ⇒ `"free"`.
- `getAccountTicketData`: đọc user (`role`, `tier`, `tierStartedAt`, `tierExpiresAt`, `createdAt`), `effectiveTier(...)` với
  `new Date()`; `seats` từ `getSeatStatus(userId)` (`accountUsed`, `accountLimit`) **chỉ** khi teacher + billing (không gọi cho
  vai khác); `hasPassword` như Task 3. Dùng `Promise.all` cho các truy vấn độc lập.

- [ ] **Step 1: Test** — `ticket-variant.test.ts`: sáu ca (billing off × teacher, billing off × student, admin, student,
      teacher premium, teacher free). `account-ticket.test.ts` (mock `prisma`, `getSeatStatus`): `expired paid tier reads as
free`; `student gets no seats and never calls getSeatStatus`; `billing off gets no seats and no period`; `lastPaidPeriod
picks the newest PAID order of that plan` (assert `where` có `status: "PAID"`, `planKey`; `orderBy createdAt desc`);
      `no matching order gives null period`.
- [ ] **Step 2:** FAIL. **Step 3:** code. **Step 4:** PASS. **Step 5:** commit `feat(account): dữ liệu cuống thẻ (5b)`.

### Task 5: Thẻ Hồ sơ — `ProfileTicket` (agy, cùng lượt Task 6)

**Files:** Create `src/app/account/components/ProfileTicket.tsx` (+ `.test.tsx`), i18n.

**Consumes:** `StubCard` (Task 1), `AccountTicketData`, `ticketVariant` (Task 4).
**Produces:** `export default function ProfileTicket({ data }: { data: AccountTicketData })`.

- Thân: avatar + nút "Đổi ảnh" (`ImageIcon`) mở `ImagePickerDialog`; luồng lưu ảnh **chuyển nguyên** từ `ProfileSection`
  (`handleAvatarPicked`: PATCH `{ image }`, làm mới session, lỗi có chữ riêng, mất mạng nuốt lỗi, không mở picker khi đang
  lưu). Họ tên, email, meta: nhãn vai, `account.ticket.memberSince` "Thành viên từ {date}" / "Member since {date}" (bỏ khi
  `memberSince` null), `account.ticket.google` "Đăng nhập bằng Google" / "Signs in with Google" khi `!hasPassword`.
- Cuống theo `ticketVariant`:
  - `paid` ⇒ `tone="foil" plan={planKey}`: tên gói; `account.ticket.seats` "{used} / {limit} ghế" / "{used} / {limit}
    seats"; `account.ticket.renewBy` "Gia hạn {date}" / "Renew by {date}" chỉ khi `tierExpiresAt`.
  - `free` ⇒ `plain`: "Free", `account.ticket.freeLine` "{n} học sinh, đủ cho một lớp." / "{n} students — enough for one
    class." (`n` = `seats.limit`), nút "Xem gói" (`ArrowIcon`) → `/pricing`.
  - `student` ⇒ `plain`: `account.ticket.studentFree` "Học sinh không trả phí" / "Students never pay".
  - `admin` ⇒ `plain`: `account.ticket.adminNoPlan` "Quản trị viên không áp gói" / "Admins have no plan".
  - `role-only` ⇒ `plain`: chỉ nhãn vai.
- Ngày dùng `formatDate` theo locale (như `SubscriptionStatusCard`); render sau mount để tránh lệch hydrate.

- [ ] **Step 1: Test** — một test cho mỗi biến thể (năm), mỗi test assert có / không có: tên gói, chữ "ghế", link `/pricing`.
      `role-only` không có chữ nào trong {"Free", "Premium", "Ultra", "ghế", "đ"} (Review Focus 3). `paid with no expiry shows no
renew date` (Review Focus 4). Chuyển các test ảnh đại diện từ `ProfileSection.test.tsx` /
      `ProfileSection.branches.test.tsx`: `persists a picked avatar URL…`, `banners a rejected avatar PATCH…`, `swallows a network
error during avatar persist`, `uses the avatar's own wording…`, `does not open the picker while an avatar persist is already
in flight`, `shows the 'Processing…' label…`, `derives avatar initials from the email…`, `formats the joined date using the
Vietnamese locale…`.
- [ ] **Step 2–4:** FAIL → code → PASS. **Step 5:** commit cùng Task 6.

### Task 6: Dòng thông tin cá nhân — `ProfileDetails` (agy)

**Files:** Create `src/app/account/components/ProfileDetails.tsx` (+ `.test.tsx`). Modify `src/app/account/page.tsx`. Delete
`src/components/Auth/ProfileSection.tsx`, `ProfileSection.test.tsx`, `ProfileSection.branches.test.tsx` **chỉ sau khi** mọi
test liệt kê ở Task 5 và Task 6 đã có bản tương đương xanh. i18n.

**Consumes:** `MarginRow`, `ProfileTicket`, `AccountTicketData`, `ticketVariant`.
**Produces:** `export default function ProfileDetails({ data }: { data: AccountTicketData })`.

- `account/page.tsx`: `getAccountTicketData(user.id, brand.flags.billing)` ⇒ `<ProfileTicket data />` + `<ProfileDetails data />`.
  Giữ `TAB_REDIRECT` (đã thêm `security` ở Task 3).
- Dòng (lề → nội dung → hành động): Họ tên, Ngày sinh, Số điện thoại, Giới tính ⇒ "Sửa" (`PencilIcon`); Email + chip đã / chưa
  xác minh + gợi ý `emailIdentityHint`, **không** hành động; Vai trò ⇒ "Đổi vai" (`SwapHorizontalIcon`) mở `RoleSwitchModal`,
  ẩn với admin (điều kiện hiện có); Ngôn ngữ ⇒ "Đổi ngôn ngữ" (`LanguageIcon`) gọi `useLocale().setLocale(locale === "vi" ?
"en" : "vi")`. Trống ⇒ `account.profile.notSet` "Chưa nhập" / "Not set".
- Khối "Gói và thanh toán": chỉ khi `ticketVariant(data)` là `paid` hoặc `free`. Một dòng lề `account.profile.billingRow`
  "Kỳ thanh toán" / "Billing": `period` ⇒ `pricing.interval.<interval>` + số tiền (`formatVnd`); không `period` ⇒ tên gói.
  Hành động "Quản lý gói" (`CreditCardIcon`) → `/account/subscription`.
- **Sửa từng dòng** (state `editing: keyof EditableField | null`, `draft`):
  - "Sửa" ⇒ dòng thành ô nhập (`id` riêng, `autoComplete="off"`, nằm trong `form autoComplete="off"`) + "Lưu" (`CheckIcon`,
    `loading` khi đang gửi) + "Huỷ" (`XIcon`). Ngày sinh: `ModernDateTimePicker mode="date"`. Giới tính: nhóm nút
    male/female/other như hiện tại, đúng một nhóm có tên "Giới tính".
  - Đang có dòng mở **và** `draft` khác giá trị gốc ⇒ "Sửa" dòng khác: không mở, banner `account.profile.finishOtherRow`
    "Lưu hoặc huỷ dòng đang sửa trước." / "Save or cancel the row you are editing first.", focus ô đang mở. Không có thay
    đổi ⇒ đóng dòng cũ, mở dòng mới.
  - "Lưu": kiểm phía client (tên rỗng ⇒ `account.profile.nameRequired`; > 120 ⇒ `errors.field.nameTooLong`; SĐT > 20 ⇒ lỗi
    hiện có) ⇒ lỗi dưới ô, không request. Hợp lệ ⇒ `PATCH /api/account/profile` body **chỉ** trường đó (rỗng ⇒ `null` cho
    phone / dateOfBirth / gender). Đang gửi ⇒ bỏ qua lần bấm thứ hai. OK ⇒ đóng dòng, `refetchSession()`, toast
    `account.profile.saved`. Lỗi: dùng `useFormErrors` như `ProfileSection` (field có tên ⇒ dưới ô; field lạ / không field ⇒
    banner; 5xx / mất mạng ⇒ toast); giữ nguyên câu server trả.
  - "Huỷ" hoặc `Esc` trong ô ⇒ đóng dòng, bỏ `draft`, xoá lỗi dòng đó.

- [ ] **Step 1: Test** — chuyển từ hai file `ProfileSection` cũ (giữ ý, đổi thao tác thành "Sửa" → nhập → "Lưu"): prefill,
      autofill off (từng ô + form), unverified badge, tên rỗng chặn lưu, PATCH chỉ trường đó (một test cho name, một cho phone,
      một cho gender), server tên field ⇒ dưới ô với câu của server, field lạ ⇒ banner, 400 không field ⇒ banner, 500 ⇒ toast, mất
      mạng nuốt lỗi, câu server giữ nguyên, ô đỏ chỉ xoá khi giá trị mới hợp lệ, SĐT dài bắt ở client, ngày sinh chọn và xoá qua
      picker, đúng một nhóm "Gender", Đổi vai cho student / teacher, admin không có. Mới: `editing another row with unsaved
changes keeps the first row and banners` (Review Focus 1); `double click on save sends one PATCH` (Review Focus 2); `Escape
cancels the row`; `language row toggles the locale`; `billing row hidden for student, admin and billing off`; `billing row
shows the interval and amount when there is a paid period`.
- [ ] **Step 2–4:** FAIL → code → PASS; xoá ba file cũ; `grep -rn "ProfileSection" src` ⇒ 0.
- [ ] **Step 5:** commit `feat(account): trang Hồ sơ dạng thẻ có cuống + dòng trên lề (5b)`.

### Task 7: Trang Gói và thanh toán (OrcaRouter, agy nếu diff hỏng)

**Files:** Modify `src/app/account/subscription/page.tsx`, `src/components/Auth/PaymentSection.tsx`,
`src/components/Auth/PlanBenefits.tsx` (+ test), Create `src/app/account/components/PlanTicket.tsx` (+ `.test.tsx`),
`src/app/account/components/PlanSummaryStrip.tsx` (+ `.test.tsx`). Delete `SubscriptionStatusCard.tsx` + test sau khi chuyển
test. i18n.

**Consumes:** `StubCard`, `MarginRow`, `getAccountTicketData`, `ticketVariant`.
**Produces:**

```ts
export default function PlanTicket({ data }: { data: AccountTicketData }); // dùng ở trang Gói
export interface PlanSummary {
  key: string;
  name: string;
  seatCap: number | null;
  monthly: number | null;
}
export default function PlanSummaryStrip({
  plans,
  currentKey,
}: {
  plans: PlanSummary[];
  currentKey: string;
});
```

- `page.tsx`: giữ redirect billing off và nhánh học sinh (đổi sang `StubCard tone="plain"` + nút "Xem khoá học"
  `BookOpenIcon` → `/courses`). Teacher / admin: `getAccountTicketData`; `plans` từ `prisma.plan.findMany({ where: { isActive:
true }, orderBy: { order: "asc" }, select: { key, name, prices: { where: { isActive: true, interval: "MONTH" } } } })` +
  `seatCap = resolveValue(catalog, "max_active_students", { planKey: key, isAdmin: false })` (số dương ⇒ số, còn lại ⇒ null).
- `PlanTicket` thân (`MarginRow`): "Kỳ thanh toán" (khi `period`), "Bắt đầu" (khi `tierStartedAt`), "Ghế đang dùng" `{used} /
{limit}` (khi `seats`), "Hết hạn" ngày + "còn {n} ngày" (khi `tierExpiresAt`; `n ≤ 7` ⇒ `tone="warning"`; tính sau mount).
  Cuống: `paid` ⇒ foil, giá kỳ (khi `period`), "Gia hạn" (`RotateRightIcon`, nút chính) → `/upgrade?plan=<planKey>` + "Đổi gói"
  (`SwapHorizontalIcon`) → `/pricing`; `free` ⇒ plain, câu `account.payment.freeNudge` "Cần thêm học sinh, giao diện riêng
  hay buổi học trực tuyến?" / "Need more students, your own look or live sessions?" + "Đăng ký gói" (`ArrowIcon`, nút chính) →
  `/pricing`; `admin` ⇒ plain, không nút.
- `PlanBenefits`: mỗi quyền lợi một `MarginRow` (lề = giá trị đã định dạng như hiện tại, nội dung = tên). Dòng
  `max_active_students` thêm "đang dùng {n}" khi có `seats` (prop mới tuỳ chọn `seatsUsed?: number`). Nhóm theo category giữ.
- `PlanSummaryStrip`: ba ô (xs xếp dọc), ô `currentKey` có nhãn `account.payment.inUse` "đang dùng" / "current"; mỗi ô
  `{seatCap} học sinh` (bỏ khi null) + `{monthly}/tháng` (Free ⇒ "0 đ"). Link "So sánh đầy đủ ở Bảng giá" / "Full comparison on
  Pricing" (`ArrowIcon`) → `/pricing`.
- `PaymentSection`: bỏ phần thẻ trạng thái (đã chuyển sang `PlanTicket`), giữ bảng lịch sử.

- [ ] **Step 1: Test** — chuyển 5 test của `SubscriptionStatusCard` sang `PlanTicket` (active, expiring ≤ 7, free, thiếu start,
      không expiry — Review Focus 4). Mới: `paid renew links to /upgrade?plan=premium`; `free shows Đăng ký gói to /pricing`;
      `admin has no plan buttons`; `no period hides the billing row`; `PlanSummaryStrip marks the current plan and links to
/pricing`; `null seat cap shows no student count`; `PlanBenefits shows in-use count on the student row`. Trang:
      `student sees the student stub and no plan buttons`.
- [ ] **Step 2–4:** FAIL → code → PASS. **Step 5:** commit `feat(account): trang Gói dạng thẻ có cuống (5b)`.

### Task 8: Giao diện và Thông báo (OrcaRouter)

**Files:** Modify `src/app/account/theme/ThemeSkinCard.tsx`, `ThemeGallery.tsx` (+ test),
`src/components/Auth/NotificationPreferencesSection.tsx`, `CourseCommunicationsSection.tsx` (+ test), i18n.

- `ThemeSkinCard`: thêm mẫu "Aa" vẽ bằng `skin.fonts.display` + tên phông (lấy tên từ chuỗi `fonts.display`: phần trong
  nháy đơn đầu tiên, ví dụ `'Space Grotesk'` ⇒ "Space Grotesk"; hàm thuần `displayFontName(stack: string): string` đặt trong
  `theme-catalog.ts`). Không mẫu hình khối, không nhãn gói.
- `ThemeGallery`: nút "Áp dụng giao diện" kèm `CheckIcon`.
- Hai section thông báo: công tắc nằm trong `MarginRow` (lề "Khuyến mãi" / "Khoá học"); câu "Đang bật {on} / {total} khoá"
  (`account.communication.enabledCount`, vi "Đang bật {on} / {total} khoá", en "{on} of {total} courses on"). Lưu ngay khi
  bấm như cũ.

- [ ] **Step 1: Test** — `displayFontName`: sáu skin ra đúng tên (`Bricolage Grotesque`, `Literata`, `Roboto Slab`, `Baloo 2`,
      `Space Grotesk`, `Comfortaa`); chuỗi không nháy ⇒ phần trước dấu phẩy đầu. `ThemeSkinCard`: `shows the display font
name`; `has no tier label`. `CourseCommunicationsSection`: `shows enabled count`. Test cũ giữ.
- [ ] **Step 2–4:** FAIL → code → PASS. **Step 5:** commit `feat(account): Giao diện + Thông báo dạng dòng trên lề (5b)`.

### Task 9: `/upgrade` — biên lai có cuống (agy)

**Files:** Modify `src/app/upgrade/UpgradeForm.tsx`, `UpgradeForm.test.tsx`, i18n.

**Consumes:** `StubCard`, `MarginRow`.

- Thân: `MarginRow` "Giá gói"; "Quy đổi {currentPlanName}" số âm + "{n} ngày còn lại" (khi `prorationPreview` và
  `!isDowngrade` và số quy đổi > 0); "Mã giảm giá" số âm + mã (khi `effectiveDiscount`); "Hiệu lực" `{từ} → {đến}` (từ
  `prorationPreview` khi có; không có thì bỏ dòng — không tự tính ngày).
- Cuống (`tone="foil" plan={planKey}` khi premium / ultra): `upgrade.amountDue` "Cần thanh toán" / "Amount due", giá gốc gạch
  ngang khi có giảm, số cuối; nút chính `upgrade.payWithVietqr` "Thanh toán bằng VietQR" / "Pay with VietQR" (`CreditCardIcon`,
  `loading` khi `submitting`) gọi `handleCheckout` như cũ.
- Khối mã giảm giá: giữ logic; "Áp dụng" (`CheckIcon`), "Bỏ" (`XIcon`).
- Khối phương thức: ô VietQR đang chọn; ô MoMo và ô VNPay `aria-disabled="true"`, mờ (`opacity` từ token / `action.disabled`),
  chip `upgrade.providerComingSoon` "Sắp hoạt động" / "Coming soon"; bấm không đổi gì. Bỏ khối code comment cũ
  (`UpgradeForm.tsx` ~434–500).
- Nhánh hạ gói: cùng `StubCard`, cuống `plain`, nút "Xác nhận hạ gói" (`ArrowIcon` xoay xuống hoặc glyph có sẵn), logic giữ.

- [ ] **Step 1: Test** — test cũ giữ (selector đổi được, kỳ vọng không). Mới: `momo and vnpay are shown disabled with coming
soon`; `clicking momo then paying still posts provider VIETQR`; `proration row shows only when there is a credit`;
      `discount row shows the code`.
- [ ] **Step 2–4:** FAIL → code → PASS. **Step 5:** commit `feat(payment): /upgrade dạng biên lai (5b)`.

### Task 10: Khối kết quả dùng chung + `/payment/result` + `/order` (agy)

**Files:** Create `src/components/PaymentOutcome/index.tsx` (+ `index.test.tsx`), `src/app/order/OrderView.tsx` (+
`OrderView.test.tsx`), `src/app/payment/result/ResultView.tsx` (+ `ResultView.test.tsx`). Modify `src/app/order/page.tsx`,
`src/app/payment/result/page.tsx` (thành vỏ mỏng gọi View), i18n.

**Consumes:** `StubCard tone="stamp"`, `MarginRow`, `ModernCopyButton label` (Task 2).
**Produces:**

```ts
export type OutcomeStatus =
  "PAID" | "PENDING" | "FAILED" | "EXPIRED" | "CANCELED" | "verifying" | "unknown";
export interface OutcomeOrder {
  orderCode: string;
  planKey: string;
  interval: string | null;
  amount: number;
  provider: string;
  expiresAt: string | null;
}
export default function PaymentOutcome(props: {
  status: OutcomeStatus;
  order: OutcomeOrder | null;
  pollCount?: number;
  role: "student" | "teacher" | "admin" | null;
});
```

- `PaymentOutcome`: nhóm `PAID` (dấu `success`), `PENDING|verifying|unknown` (dấu `warning`; `verifying` hiện
  `{pollCount}/30`), `FAILED|EXPIRED|CANCELED` (dấu `error`, "Thử lại" `RotateRightIcon` → `/pricing`). Dùng chữ i18n hiện có
  của `payment.result.*`; chữ mới: `payment.result.goToday` "Về trang Hôm nay" / "Back to Today", `payment.result.viewMyPlan`
  "Xem gói của bạn" / "View your plan", `payment.result.noCharge` "Không có khoản nào bị trừ." / "You were not charged.".
  Nút sau `PAID`: `role === "teacher"` ⇒ chính "Về trang Hôm nay" (`HomeIcon`) → `/teach` + phụ "Xem gói của bạn"
  (`CreditCardIcon`) → `/account/subscription`; vai khác ⇒ chỉ "Xem gói của bạn". Biên lai: Mã đơn, Gói + kỳ, Phương thức, Hiệu
  lực đến (khi có), Đã thanh toán.
- `ResultView`: chuyển nguyên logic polling của `payment/result/page.tsx` (đọc `orderCode | vnp_TxnRef | orderId`, 30 lần), render
  `PaymentOutcome`. `role` từ `useAuth().user?.role ?? null`.
- `OrderView`: chuyển nguyên logic `order/page.tsx` (tải đơn theo code rồi theo id, polling 5s, bỏ qua khi `document.hidden`,
  `BroadcastChannel("subscription-updated")`, làm mới session khi `PAID`, dọn `setInterval` khi unmount). `PENDING` ⇒
  `StubCard tone="foil"`: thân = năm `MarginRow` (Ngân hàng nhận, Số tài khoản, Số tiền, Nội dung chuyển khoản, Gói); ba dòng
  giữa có `ModernCopyButton label={t("common.copy")}` **luôn hiện**; dòng chờ có chấm trạng thái + `payment.order.waiting`; cuống
  = ảnh QR (URL giữ nguyên) + số tiền. Rời `PENDING` ⇒ `PaymentOutcome`. Lỗi tải đơn ⇒ giữ khối lỗi hiện có.
- Ngân hàng và số tài khoản giữ nguyên giá trị đang viết (nợ đã ghi trong spec §10, không sửa).

- [ ] **Step 1: Test** — `PaymentOutcome`: một test mỗi nhóm trạng thái; `teacher gets Today and plan buttons`; `student gets only
the plan button`; `failed shows retry to /pricing and the no-charge line`. `OrderView` (fake timers, mock `fetch`): `copy
buttons are visible without hover` (có chữ "Sao chép"); `polls every 5s while pending`; `stops polling once the order is
paid and shows the outcome`; `stops polling on unmount` (Review Focus 5); `skips a tick while the tab is hidden`. `ResultView`:
      `reads vnp_TxnRef`; `shows failure for EXPIRED`.
- [ ] **Step 2–4:** FAIL → code → PASS. **Step 5:** commit `feat(payment): khối kết quả dùng chung, /order và /payment/result (5b)`.

### Task 11: `/pricing` (OrcaRouter)

**Files:** Modify `src/app/pricing/PricingTable.tsx` (+ test), `src/app/pricing/page.tsx`, i18n.

- Thẻ gói hiện tại: nhãn `pricing.yourPlan` "Gói của bạn" / "Your plan". CTA giữ logic ~451–481, thêm icon: gia hạn
  `RotateRightIcon`, nâng `TrendingUpIcon`, hạ `ArrowIcon` (xoay xuống), bắt đầu Free `ArrowIcon`.
- CTA gia hạn ghi `pricing.renewUntil` "Gia hạn · hết hạn {date}" / "Renew · ends {date}" khi có hạn: `page.tsx` truyền thêm prop
  tuỳ chọn `currentExpiresAt: string | null` (ISO, từ `user.tierExpiresAt`).

- [ ] **Step 1: Test** — test cũ giữ. Mới: `current plan card shows Your plan`; `renew CTA shows the end date`; `renew CTA without
an end date shows the plain label`; `every CTA has an icon` (mỗi nút CTA chứa `svg`).
- [ ] **Step 2–4:** FAIL → code → PASS. **Step 5:** commit `feat(payment): /pricing nhãn gói của bạn + icon CTA (5b)`.

### Task 12: [Controller] Cổng, trình duyệt, ghi nhận

- [ ] lint, typecheck, `test:i18n`, `test:new-files`, `test:style-literals`, `test:input-labels`, `test:layout-guard`, toàn bộ
      vitest, build. Đột biến mỗi test mới (Review Focus 1–5 bắt buộc).
- [ ] Trình duyệt 1440 và 390 (spec §9): năm tab tài khoản với giáo viên trả phí, giáo viên Free, học sinh, admin; sửa một
      dòng Hồ sơ + tải lại; `/pricing`, `/upgrade?plan=ultra` (không bấm thanh toán — không tạo đơn trên DB dùng chung); không tràn
      ngang; 0 request ≥ 400. `/order`, `/payment/result` kiểm bằng test; ảnh trình duyệt chỉ khi owner đưa mã đơn có sẵn.
- [ ] Review Opus 4 vai (tối đa 3 vòng), Decision Log D-446, memory.
