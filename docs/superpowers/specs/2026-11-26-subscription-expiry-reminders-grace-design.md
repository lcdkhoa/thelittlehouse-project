# Nhắc gia hạn nhiều mốc + 7 ngày ân hạn khi gói hết hạn (D-471)

Ngày: 2026-11-26 · Owner đã chốt hướng trong phiên (mục 1 + 2 của đề xuất "vòng đời gói hết hạn").
Implementer: Antigravity. **Đọc `docs/agent-handbook/ANTIGRAVITY.md` + `PROJECT_MEMORY.md` trước
Task 0.** Skill phải nạp trước khi sửa: `entitlements`, `database`, `rbac`, `component-reuse`,
`legal-compliance`. Nhánh làm việc: `feat/subscription-grace-reminders` từ `master`.

## 1. Bối cảnh (đo trong code ngày 2026-11-26)

- `effectiveTier(tier, expiresAt, now)` (`src/lib/subscription-core.ts:106`) trả `free` ngay khi
  `now >= expiresAt`. 40 chỗ gọi hàm này; mọi cổng tính năng đi qua nó. **Không có ân hạn.**
- Cron `GET /api/cron/subscriptions` (`src/app/api/cron/subscriptions/route.ts`, chạy 02:00 UTC theo
  `deploy/crontab.oracle`):
  1. `expireDueSubscriptions()` (`src/lib/subscription.ts:258`) đặt `tier="free"` cho user có
     `tierExpiresAt < now`, ghi `SubscriptionEvent` `EXPIRE`, refresh session cache.
  2. Gửi **một** thông báo in-app khi còn ≤ 7 ngày, chống trùng bằng `User.expiryReminderFor`.
     **Không gửi email.**
- Gia hạn khi gói đã hết hạn: `computeGrant` (`subscription-core.ts`) thấy `isActive=false` ⇒ `GRANT`
  tính từ **lúc trả tiền**. Gia hạn khi còn hạn ⇒ `RENEW` cộng dồn từ hạn cũ.
- Checkout chặn mua gói thấp hơn gói hiệu lực (`src/app/api/payments/checkout/route.ts:51`,
  `INVALID_TRANSITION`).
- `downgradeByCredit` (`src/app/api/payments/downgrade/route.ts`) đổi số ngày còn lại sang gói rẻ hơn.
- 3 route upload dùng thẳng `user.tier` từ session (chưa tính hạn): `media/audio-upload-url/route.ts:80`,
  `media/upload-image/route.ts:39`, `media/video/create/route.ts:65`. Giữa lúc hết hạn và lúc cron
  chạy, các route này vẫn cho trần của gói cũ.
- Gửi email: `sendEmail()` (`src/lib/email/index.ts`) + template trong `src/lib/email/templates.ts`
  (mẫu tham khảo: `ownerTransferInviteEmail`, brand lấy bằng `getBrand(user.brandId)`, link dùng
  `NEXT_PUBLIC_APP_URL`).
- Trang gia hạn có sẵn: `/upgrade?plan=<key>&interval=<MONTH|QUARTER|YEAR>`.

## 2. Quyết định của owner

1. **Ân hạn 7 ngày** sau `tierExpiresAt`: giữ nguyên mọi quyền lợi của gói, hiện cảnh báo.
2. Gia hạn **cùng gói** trong lúc ân hạn được tính **từ hạn cũ**, không tính từ ngày trả (không ai
   lợi dụng thành một tuần miễn phí).
3. **Nhắc nhiều mốc** qua thông báo in-app **và email**: T−7, T−3, T−1, đầu ân hạn, ngày cuối ân hạn,
   và một thông báo khi đã chuyển về free.
4. Nội dung nhắc nêu **số liệu của chính giáo viên** và có nút gia hạn một bước.

## 3. Thiết kế

### 3.1 Lõi thuần — `src/lib/subscription-core.ts`

```ts
export const GRACE_DAYS = 7;

export type SubscriptionPhase = "free" | "active" | "grace";

/** Hết ân hạn lúc nào; null nếu không có hạn. */
export function graceEndsAt(expiresAt: Date | null | undefined): Date | null;

/** free | active (now < expiresAt) | grace (expiresAt <= now < expiresAt + GRACE_DAYS). */
export function subscriptionPhase(tier, expiresAt, now): SubscriptionPhase;
```

- `effectiveTier` giữ nguyên chữ ký, đổi ngữ nghĩa: trả gói trả phí khi phase là `active` **hoặc**
  `grace`. Nhờ vậy 40 chỗ gọi tự có ân hạn, không sửa từng chỗ.
- `tier` trả phí + `expiresAt = null` vẫn là `active` (giữ nhánh phòng thủ hiện có).
- `grantTierByAdmin(..., "free")` đặt `tier="free"`, `expiresAt=null` ⇒ phase `free` **ngay**, không
  ân hạn. Đúng ý: admin hạ tay là hạ ngay.

`computeGrant` — `isActive` đổi sang grace-aware và thêm nhánh ân hạn:

| Phase hiện tại | Gói mua so với gói hiện tại | Kết quả                                      | `eventType` |
| -------------- | --------------------------- | -------------------------------------------- | ----------- |
| free           | bất kỳ                      | `now + term`                                 | `GRANT`     |
| active         | cùng gói                    | `expiresAt + term` (như cũ)                  | `RENEW`     |
| active         | cao hơn                     | như cũ (quy đổi ngày còn lại)                | `UPGRADE`   |
| **grace**      | **cùng gói**                | **`expiresAt + term`** (hạn cũ, không phải now) | `RENEW`     |
| **grace**      | cao hơn                     | `now + term` (ngày còn lại = 0, không bonus) | `UPGRADE`   |
| **grace**      | **thấp hơn**                | `now + term`                                 | `GRANT`     |

Ví dụ kiểm tra: hạn cũ 01/12, trả gói tháng ngày 04/12 ⇒ hạn mới **31/12** (01/12 + 30), không phải
03/01.

Thêm hàm chọn mốc nhắc (thuần, có test):

```ts
export type ExpiryReminderStage = "T7" | "T3" | "T1" | "GRACE_START" | "GRACE_LAST";
export function reminderStageFor(expiresAt: Date, now: Date): ExpiryReminderStage | null;
```

Với `left = expiresAt − now` và `graceLeft = graceEndsAt − now`:

| Mốc           | Điều kiện                          |
| ------------- | ---------------------------------- |
| `T7`          | `3 ngày < left ≤ 7 ngày`           |
| `T3`          | `1 ngày < left ≤ 3 ngày`           |
| `T1`          | `0 < left ≤ 1 ngày`                |
| `GRACE_START` | `left ≤ 0` và `graceLeft > 1 ngày` |
| `GRACE_LAST`  | `0 < graceLeft ≤ 1 ngày`           |
| `null`        | còn lại                            |

Cron lỡ một ngày ⇒ chỉ gửi mốc **hiện tại**, không gửi bù mốc cũ.

### 3.2 Schema — một migration cộng thêm

```prisma
enum ExpiryReminderStage {
  T7
  T3
  T1
  GRACE_START
  GRACE_LAST
  @@schema("littlehouse")
}
// trong model User, cạnh expiryReminderFor:
expiryReminderStage ExpiryReminderStage? // mốc nhắc cuối cùng đã gửi cho expiryReminderFor (D-471)
```

Migration tay `prisma/migrations/<timestamp>_expiry_reminder_stage/migration.sql` (CreateEnum +
AlterTable ADD COLUMN nullable), theo mục "Migration procedure" của skill `database`.
**Không tự chạy `db:migrate:deploy`** — owner/controller chạy.

Quy tắc chống trùng: gửi mốc `s` khi `expiryReminderFor ≠ tierExpiresAt` **hoặc**
`rank(s) > rank(expiryReminderStage)`. Dữ liệu cũ: `expiryReminderFor = tierExpiresAt` mà
`expiryReminderStage = null` ⇒ coi như **đã gửi `T7`** (code cũ chỉ gửi mốc 7 ngày).

Mọi chỗ đang đặt `expiryReminderFor: null` (`expireDueSubscriptions`, hook demo trong
`auth-server.ts`) đặt luôn `expiryReminderStage: null`.

### 3.3 Cron `subscriptions`

1. `expireDueSubscriptions(now)`: điều kiện đổi thành `tierExpiresAt < now − GRACE_DAYS` (cả
   `findMany` lẫn `updateMany` có điều kiện). Sau khi hạ thành công một user: tạo thông báo in-app
   "đã chuyển về gói Free" và gửi email cùng nội dung (mục 3.4). Gửi email **sau** khi transaction
   commit; lỗi email chỉ log, không làm hỏng lượt hạ.
2. Nhắc: query `tier ≠ free` và `now − GRACE_DAYS < tierExpiresAt ≤ now + 7 ngày`, select thêm
   `email`, `name`, `role`, `brandId`, `isDemo`, `emailVerified`, `expiryReminderStage`. Với mỗi user,
   `reminderStageFor` ⇒ quy tắc chống trùng ⇒ trong **một** transaction: tạo notification + ghi
   `expiryReminderFor` và `expiryReminderStage`. Email gửi **sau** commit.
3. Số liệu cho giáo viên: lấy **một lần cho cả lô** (không query trong vòng lặp — skill `database`):
   - số học viên đang chiếm ghế: `enrollment.groupBy` lớp `MANAGED`+`ACTIVE` theo chủ khoá (cùng cách
     `listOverSeatOwnerIds` trong `src/lib/class-seats.ts`);
   - trần ghế của gói free: `getLimitForTier("free", FEATURES.MAX_ACTIVE_STUDENTS)`;
   - số khoá `PRIVATE`: `course.groupBy({ by: ["ownerId"], where: { visibility: "PRIVATE", ownerId: { in } } })`.
     Kiểm tên cột/enum trong `prisma/schema.prisma` trước khi viết.
4. JSON trả về thêm `reminderEmailCount`, `expiredEmailCount`.

### 3.4 Nội dung nhắc

- Thông báo in-app: giữ dạng hiện có (`type: "TRANSACTIONAL"`, `audience: "USER"`, title/body song ngữ
  `vi / en`), `ctaUrl` = link gia hạn.
- **Link gia hạn một bước**: `/upgrade?plan=<tier hiện tại>&interval=<interval của Order PAID gần nhất,
  mặc định MONTH>`. Lấy interval cho cả lô bằng một query.
- Email: template mới `subscriptionExpiryEmail(to, input, brand)` trong `templates.ts`, theo khuôn
  `ownerTransferInviteEmail` (escape HTML mọi chuỗi người dùng nhập, `layout(...)`, có bản `text`).
  `input`: `{ stage: ExpiryReminderStage | "EXPIRED", tierName, expiresAt, graceEndsAt, url, usage?: { seatsUsed, freeSeatLimit, privateCourses } }`.
  Ngày định dạng `vi-VN` với `timeZone: "Asia/Ho_Chi_Minh"` (cron chạy giờ UTC).
- Câu chữ theo mốc (vi; en là bản dịch trong i18n cho notification):

| Mốc           | Ý chính                                                                                                                         |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `T7/T3/T1`    | Gói {tier} hết hạn ngày {date}. Gia hạn để giữ nguyên quyền lợi.                                                                 |
| `GRACE_START` | Gói đã hết hạn ngày {date}. Bạn vẫn giữ quyền lợi đến hết {graceEnd}. Sau ngày đó tài khoản chuyển về Free.                      |
| `GRACE_LAST`  | Ngày cuối giữ quyền lợi. Từ ngày mai tài khoản chuyển về Free.                                                                  |
| `EXPIRED`     | Tài khoản đã chuyển về Free. Dữ liệu, khoá học và học viên hiện có vẫn giữ nguyên. Gia hạn bất kỳ lúc nào để mở lại tính năng.    |

- Khi `role = teacher` và có `usage`, thêm dòng: "Hiện bạn có {seatsUsed} học viên trong lớp (gói Free
  cho {freeSeatLimit}) và {privateCourses} khoá riêng tư. Khi về Free, học viên hiện có vẫn ở lại
  nhưng bạn không nhận thêm được." Chỉ hiện khi `seatsUsed > freeSeatLimit` hoặc `privateCourses > 0`.
- **Không gửi email** cho `isDemo = true` (địa chỉ demo không có hộp thư thật) và cho
  `emailVerified = false`. Thông báo in-app vẫn tạo.

> ⚖️ **Cảnh báo pháp lý — nhắc gia hạn**
>
> - Email nhắc hết hạn là **thư giao dịch** về tài khoản đã mua ⇒ gửi cho mọi người, không cần
>   `marketingOptIn`. Thư **không được** kèm mã giảm giá hay chào gói khác: thêm vào là thành thư
>   quảng cáo ⇒ NĐ 91/2020/NĐ-CP [KT] buộc chỉ gửi cho `marketingOptIn = true` và có link huỷ. Ưu
>   đãi mời quay lại là đợt sau, không thuộc spec này.
> - Log gửi email đi qua `logEvent` hiện có; không thêm log nào chứa email thô.
> - Điều khoản (`src/components/Legal/content.ts`, mục "Gói dịch vụ, ghế và thanh toán") chưa nói gì
>   về hết hạn. Thêm câu ân hạn — **xem Q1**.

### 3.5 Checkout, hạ gói, upload

- `checkout/route.ts`: phase `grace` ⇒ **bỏ** kiểm rank, cho mua gói thấp hơn (giáo viên Ultra vừa hết
  hạn muốn xuống Premium không phải chờ 7 ngày). `applySubscriptionForOrder` đi theo bảng 3.1.
- `downgradeByCredit`: phase `grace` ⇒ từ chối bằng
  `DomainError("errors.subscription.downgradeInGrace", 409)`. Lý do: ngày còn lại = 0, nếu cho đi tiếp
  thì gói mới có `expiresAt = now` và lại được 7 ngày ân hạn — một vòng lặp lấy ân hạn miễn phí.
- 3 route upload ở mục 1: thay `user.tier` bằng `effectiveTier(user.tier, user.tierExpiresAt, new Date())`.
  Viết test tái hiện **đỏ trước** (session `tier="ultra"`, `tierExpiresAt` = 8 ngày trước ⇒ phải dùng
  trần free).

### 3.6 Các chỗ so `tierExpiresAt` trực tiếp trong SQL

Phải dời mốc theo `GRACE_DAYS`:

- `expireDueSubscriptions` (mục 3.3).
- `src/lib/admin-overview.ts:169` — tín hiệu "trả phí quá hạn" (dấu hiệu cron hỏng): cutoff =
  `now − (paidPastExpiryDays + GRACE_DAYS) ngày`.
- Implementer **grep `tierExpiresAt` toàn `src/`** và liệt kê trong báo cáo mọi chỗ so với thời gian
  hiện tại không qua `effectiveTier`/`subscriptionPhase`, kèm cách đã xử lý.

### 3.7 Giao diện

- `src/lib/account-ticket.ts` trả thêm `phase` và `graceEndsAt`. `PlanTicket` ở phase `grace` hiện
  `ModernAlert severity="warning"`: "Gói đã hết hạn ngày {date}. Bạn vẫn giữ quyền lợi đến hết
  {graceEnd}." + nút "Gia hạn" (link 3.4).
- Trang `/teach` (`src/app/teach/page.tsx`): khi phase `grace`, hoặc `active` và còn ≤ 7 ngày, hiện
  banner `ModernAlert` (grace ⇒ `error`, sắp hết ⇒ `warning`) với nút gia hạn. Đọc trạng thái từ DB
  qua helper mới `getSubscriptionStatus(userId)` trong `src/lib/subscription.ts` (session có thể cũ).
- **Không** sửa `TeachShell` / `ShellTopbar`: đây là file layout load-bearing
  (`scripts/check-layout-guard.ts`), sửa ⇒ phải chạy `npm run test:layout`. Banner toàn khu `/teach`
  là việc sau nếu owner muốn.
- Mọi chữ mới vào `src/i18n/messages/vi.ts` **và** `en.ts`.

## 4. Ngoài phạm vi (cố ý không làm)

- Mã giảm giá mời quay lại, chứng chỉ đang chờ, mở tải bản sao lưu, giữ giá cũ (đợt sau).
- Banner trong shell toàn khu `/teach`.
- Đổi gì trong cách gói free hạn chế (ghế, khoá riêng tư…): giữ nguyên "không đuổi, chỉ chặn thêm".
- Ân hạn cho `grantTierByAdmin(free)`: admin hạ tay là hạ ngay.

## 5. Câu hỏi cho owner (implementer làm phần còn lại với mặc định)

- **Q1 — Điều khoản.** Thêm câu "Khi gói hết hạn, bạn giữ quyền lợi thêm 7 ngày; sau đó tài khoản
  chuyển về gói Free, dữ liệu và học viên hiện có được giữ nguyên." vào terms (vi + en). Quy tắc
  `legal-compliance`: sửa chữ terms ⇒ tăng `LEGAL_EFFECTIVE_DATE` ⇒ **mọi user phải đồng ý lại**
  (R-09). **Mặc định: implementer KHÔNG sửa terms**; task này chờ owner quyết.
- **Q2 — Giáo viên demo.** Ân hạn áp lên mọi gói nên giáo viên demo có 14 + 7 = 21 ngày Ultra (D-470
  nói 14). **Mặc định: chấp nhận 21 ngày**, không thêm nhánh riêng cho demo. Owner muốn đúng 14 thì
  `demoTeacherTierPatch` đặt hạn `14 − GRACE_DAYS` ngày.

## 6. Tiêu chí chấp nhận

1. `subscription-core.test.ts`: `subscriptionPhase`/`effectiveTier` tại các biên `expiresAt − 1ms`,
   `expiresAt`, `expiresAt + 7 ngày − 1ms`, `expiresAt + 7 ngày`; mọi dòng bảng `computeGrant` 3.1
   (gồm ví dụ 01/12 → 31/12); mọi dòng bảng `reminderStageFor` tại cả hai biên.
2. Cron (test route): user hết hạn 3 ngày **không** bị hạ; hết hạn 7 ngày + 1 phút **bị** hạ, có event
   `EXPIRE`, có notification + email `EXPIRED`; chạy cron hai lần cùng ngày ⇒ không gửi trùng; đổi
   `tierExpiresAt` (gia hạn) ⇒ chu kỳ mốc bắt đầu lại; dữ liệu cũ `stage=null` + `for` khớp ⇒ không gửi
   lại `T7`; `isDemo` ⇒ có notification, **không** email; email ném lỗi ⇒ notification vẫn có, cron vẫn
   `success`.
3. Vai (D-213), owner đang ở **grace**: (a) owner dùng được cổng trả phí (vd. `requireFeatureForTier`
   `QUIZ_MEDIA`); (b) co-teacher ACCEPTED của khoá đó cũng dùng được (cổng theo tier chủ khoá); (c) học
   sinh vào lớp MANAGED của owner vẫn tính trần ghế theo gói trả phí; (d) admin không đổi. Một test so
   sánh (a) và (b) cùng kết quả. Cùng bộ test lặp lại ở phase **free** (sau grace) ⇒ cả (a)(b)(c) bị
   chặn.
4. Checkout ở grace: mua gói thấp hơn được; `applySubscriptionForOrder` cho đúng `expiresAt` +
   `eventType` theo bảng. Downgrade-by-credit ở grace ⇒ 409 với key i18n.
5. 3 route upload: test đỏ trước khi sửa, xanh sau.
6. `PlanTicket` và banner `/teach`: render đúng ở `active` (> 7 ngày: không banner), `active` ≤ 7
   ngày, `grace`, `free`.
7. `npm run lint`, `npm run build`, `npx vitest run` xanh; coverage nhánh của code mới ≥ 70%;
   `npm run test:features` xanh.

## 7. Deploy (owner/controller)

1. `npm run db:migrate:deploy` **trước** khi tag. Cột mới nullable nên code cũ vẫn chạy; ngược lại,
   code mới chạy khi chưa có cột thì mọi `prisma.user.find*` không có `select` sẽ lỗi.
2. Merge, tag `*-v*`.
3. Ngay sau deploy, user nào hết hạn trong 7 ngày qua mà cron **chưa** hạ sẽ quay lại có quyền lợi
   tới hết ân hạn. User đã bị hạ (tier đã `free`) **không** được khôi phục. Đây là hệ quả chấp nhận.
4. Kiểm `EMAIL_PROVIDER=resend` trên server trước tag.
