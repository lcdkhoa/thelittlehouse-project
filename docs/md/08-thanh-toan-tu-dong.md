# 8. Thanh toán tự động qua cổng (MoMo/VNPay)

> Adapter pattern cho 2 cổng thanh toán Việt Nam (HMAC ký + xác minh webhook độc lập với redirect), đã code và test xong nhưng đang **ẩn trong UI** chờ hoàn tất đăng ký doanh nghiệp — có thể bật lại bất cứ lúc nào.

## Vai trò trong hệ thống

Đây là "phương án B" cho việc thu tiền nâng cấp gói (Premium/Ultra) — bổ sung cho luồng đang **sống thật** là VietQR thủ công (xem `07-thanh-toan-thu-cong`). Cả hai luồng dùng chung:

- Cùng bảng `Order`/`SubscriptionEvent`, cùng route `checkout`/`downgrade`, cùng lõi tính ngày `subscription-core.ts` (xem `06-goi-cuoc-va-tinh-nang`).
- Khác nhau ở **ai xác nhận đã thanh toán**: VietQR do admin bấm tay; MoMo/VNPay do chính cổng thanh toán gọi ngược lại server qua một webhook gọi là **IPN** (Instant Payment Notification) — không cần con người can thiệp.

Toàn bộ code MoMo/VNPay (2 adapter, route IPN, checkbox chọn cổng trong `UpgradeForm`) đã hoàn thiện và có test round-trip chữ ký, nhưng **giao diện chọn cổng đang bị comment-out** — người dùng cuối chỉ thấy VietQR. Lý do và ý nghĩa nằm ở mục "Rủi ro / lưu ý" bên dưới.

Liên quan trực tiếp: **06-goi-cuoc-va-tinh-nang** (nguồn `PlanPrice`, `effectiveTier`, gate nâng cấp), **07-thanh-toan-thu-cong** (luồng VietQR đang sống, dùng chung `Order`/checkout route), **01-co-so-du-lieu** (model `Order`, `SubscriptionEvent`, `PlanPrice`).

## Model / Schema liên quan

File nguồn: `prisma/schema.prisma`. Cả 3 provider (`MOMO`/`VNPAY`/`VIETQR`) dùng chung 1 bảng `Order` — provider chỉ là 1 cột string.

| Model               | Field chính                                                                                                                                                                                                                                                                                                                                                                 | Ghi chú                                                                   |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `Order`             | `orderCode` (unique, `LH<timestamp><4 số ngẫu nhiên>`), `provider` ("MOMO"\|"VNPAY"\|"VIETQR"), `status` (PENDING→PAID\|FAILED\|EXPIRED\|CANCELED), `amount`/`currency`, `gatewayTxnRef`, `rawPayload` (Json — lưu nguyên payload IPN để đối soát), `paidAt`, `appliedAt` (chốt idempotency), `expiresAt` (nullable — 15 phút cho MoMo/VNPay, `null` cho VietQR theo D-117) | `prisma/schema.prisma` (model Order, xem `01-co-so-du-lieu.md`)           |
| `SubscriptionEvent` | `type` (GRANT\|RENEW\|UPGRADE\|DOWNGRADE\|EXPIRE\|ADMIN), `fromTier`/`toTier`, `fromExpiresAt`/`toExpiresAt`, `orderId` (null cho downgrade/expire)                                                                                                                                                                                                                         | Audit log mọi lần đổi tier                                                |
| `PlanPrice`         | `planId+interval` unique, `amount` (VND, giá tháng dùng làm "giá quy đổi ngày")                                                                                                                                                                                                                                                                                             | Nguồn giá server tính — checkout **không bao giờ tin `amount` từ client** |
| `User`              | `tierExpiresAt`, `expiryReminderFor` (chống gửi trùng thông báo 7 ngày)                                                                                                                                                                                                                                                                                                     |                                                                           |

## Luồng xử lý chính

### 8.1 Checkout — tạo Order + redirect có ký tới cổng

```mermaid
sequenceDiagram
  participant U as User (browser)
  participant CO as POST /api/payments/checkout
  participant DB as Postgres (Order)
  participant AD as Adapter (vnpayProvider/momoProvider)
  participant GW as Cổng MoMo/VNPay

  U->>CO: { planKey, interval, provider }
  CO->>DB: đọc PlanPrice(planKey, interval) — SERVER tính amount, không tin client
  CO->>CO: getPlanContext() → so rank hiện tại vs rank mục tiêu
  alt targetRank < currentRank
    CO-->>U: 400 INVALID_TRANSITION (phải đi qua downgrade)
  else hợp lệ
    CO->>DB: Order.create(status=PENDING, expiresAt=now+15p)
    CO->>AD: createPayment(order, {returnUrl, ipnUrl, clientIp})
    AD->>AD: build params + ký HMAC (SHA512/SHA256)
    AD-->>CO: { redirectUrl }
    CO-->>U: { orderCode, redirectUrl }
    U->>GW: window.location.href = redirectUrl (rời khỏi app)
  end
```

Các bước, theo file:dòng:

1. `POST /api/payments/checkout` — `src/app/api/payments/checkout/route.ts:17` — `requireAuth` + `enforceRateLimit(user.id, { name: "checkout", limit: 8, windowSec: 60 })` (dòng 22, D-118) chặn spam tạo đơn.
2. Body qua `checkoutSchema.parse` (`src/lib/validation.ts:310-314`): `{ planKey, interval: "MONTH"|"YEAR", provider: "MOMO"|"VNPAY"|"VIETQR" }`.
3. **Server tự tính giá** từ `prisma.planPrice.findFirst({ where: { plan: {key, isActive:true}, interval, isActive:true } })` (`checkout/route.ts:28-35`) — không đọc `amount` từ body. Thiếu giá active → `400 INVALID_PLAN`.
4. So rank: `getPlanContext()` (`src/lib/subscription.ts:11`) trả `ranks`; `effectiveTier(user.tier, user.tierExpiresAt, now)` (`src/lib/subscription-core.ts:55`) xác định tier hiệu lực (tier hết hạn tự đọc là free). `targetRank < currentRank` → `400 INVALID_TRANSITION` (`checkout/route.ts:44-50`) — hạ cấp phải đi qua `/api/payments/downgrade`, không đi qua checkout có tiền.
5. Tạo `orderCode = "LH" + Date.now() + 4 số ngẫu nhiên` (`checkout/route.ts:56`); `expiresAt = provider === "VIETQR" ? null : now+15p` (`checkout/route.ts:57`, D-117) — TTL 15 phút chỉ có ý nghĩa cho link cổng thật, VietQR không tự hết hạn vì admin xác nhận tay.
6. `getProvider(provider).createPayment(order, ctx)` (`checkout/route.ts:85-98`) — `ctx` gồm `returnUrl` (`/payment/result`), `ipnUrl` (`/api/payments/<provider>/ipn`), `clientIp` (đọc `x-forwarded-for`).
7. Trả `{ orderCode, redirectUrl }` — client (`src/app/upgrade/UpgradeForm.tsx:92`) redirect cứng `window.location.href = redirectUrl`, rời hẳn khỏi app sang trang cổng.

### 8.2 IPN webhook — nguồn sự thật, chống double-fulfillment

```mermaid
flowchart TD
    A["Cổng gọi POST/GET /api/payments/[provider]/ipn"] --> B["provider.verifyIpn(params)\n(HMAC so khớp, timing-safe)"]
    B -->|"chữ ký sai"| C["Trả lỗi cho cổng\n(VNPay RspCode=97 / MoMo 400)\nKHÔNG đụng DB"]
    B -->|"hợp lệ"| D["Tìm Order theo orderCode"]
    D -->|"không thấy"| E["RspCode=01 / 404"]
    D -->|"thấy"| F{"amount khớp Order.amount\nVÀ provider khớp?"}
    F -->|"không"| G["RspCode=04 — chống giả mạo số tiền"]
    F -->|"khớp"| H{"Order đã PAID\nhoặc đã appliedAt?"}
    H -->|"rồi"| I["Trả OK, KHÔNG cấp lại\n(idempotent — chống double-fulfillment)"]
    H -->|"chưa"| J{"ipnResult.success?"}
    J -->|"false (cổng báo fail)"| K["updateMany PENDING→FAILED"]
    J -->|"true"| L["$transaction:\n1) updateMany WHERE id,status=PENDING → PAID\n2) NẾU count===1: applySubscriptionForOrder(tx)"]
    L --> M["Trả RspCode=00 / 204"]
```

Các bước, theo file:dòng:

1. `src/app/api/payments/[provider]/ipn/route.ts` xử lý cả `GET` (VNPay dùng query string) và `POST` (MoMo dùng JSON body) qua cùng `processIpn()` (dòng 23-44).
2. **Xác minh chữ ký trước tiên** — `providerInstance.verifyIpn(paramsMap)` (dòng 50); sai chữ ký → trả lỗi ngay, **không** đọc/ghi DB (dòng 51-55). So sánh chữ ký dùng `safeEqualHex()` (`src/lib/payments/signature.ts:9`) — `crypto.timingSafeEqual`, không phải `===` thường, để tránh lộ side-channel thời gian có thể bị dò ra chữ ký đúng.
3. Tìm `Order` theo `orderCode` (dòng 58-66); không thấy → 404/RspCode 01.
4. **Chống giả mạo số tiền**: `ipnResult.amount !== order.amount || order.provider.toUpperCase() !== providerKey` → từ chối (dòng 68-73). Số tiền IPN phải khớp chính xác số tiền server đã chốt lúc checkout (bước 8.1.3) — cổng không thể tự khai một số tiền khác.
5. **Chặn double-fulfillment lớp 1 (idempotent theo trạng thái)**: nếu `order.status === "PAID"` hoặc `order.appliedAt !== null` → trả OK ngay, không cấp lại tier (dòng 76-80). Xử lý 2 kịch bản: (a) VNPay gửi lại IPN nhiều lần cho cùng 1 giao dịch (họ khuyến cáo phải idempotent); (b) admin lỡ tay xác nhận tay một đơn MoMo/VNPay trước khi IPN tới.
6. Nếu cổng báo thất bại (`ipnResult.success === false`) → `updateMany({ where: { id, status: "PENDING" }, data: { status: "FAILED" } })` (dòng 84-90).
7. **Chống double-fulfillment lớp 2 (atomic claim)**: bên trong 1 `$transaction` — `updateMany({ where: { id: order.id, status: "PENDING" }, data: { status: "PAID", ... } })`; **chỉ khi `updateRes.count === 1`** (tức chính request này vừa thắng cuộc đua chuyển PENDING→PAID) mới gọi `applySubscriptionForOrder(order.id, tx)` (`ipn/route.ts:101-120`). Đây là điểm mấu chốt chống race condition: nếu 2 IPN trùng lặp đến gần như đồng thời, chỉ 1 trong 2 `updateMany` khớp điều kiện `status: "PENDING"` (cái còn lại thấy `count === 0` vì trạng thái đã đổi), nên `applySubscriptionForOrder` chỉ chạy đúng 1 lần dù nhận N lần IPN.
8. `applySubscriptionForOrder(orderId, tx)` (`src/lib/subscription.ts:37`) tự vệ thêm 2 lớp: ném lỗi nếu `order.status !== "PAID"` hoặc `order.appliedAt` đã có (dòng 39-40) — phòng trường hợp có code khác gọi nhầm hàm này ngoài luồng claim ở trên.
9. Trả đúng định dạng ack mỗi cổng yêu cầu — hàm `ipnResponse()` (`ipn/route.ts:15-21`): VNPay luôn nhận JSON `{ RspCode, Message }`; MoMo/khác nhận HTTP status thuần (204/400).

### 8.3 Chi tiết ký/xác minh của từng adapter

`PaymentProvider` (`src/lib/payments/types.ts:31-36`) là interface chung 3 hàm: `createPayment` (build URL/gọi API tạo giao dịch), `verifyIpn` (xác minh webhook — nguồn sự thật), `verifyReturn` (xác minh tham số khi trình duyệt được redirect về — **chỉ để hiển thị, không bao giờ cấp tier**). `getProvider(name)` (`src/lib/payments/index.ts:14-17`) là registry tra theo tên, ném lỗi nếu tên lạ.

- **VNPay** (`src/lib/payments/vnpay.ts`) — HMAC-**SHA512**. `signVnpParams()` (dòng 13-20): loại bỏ `vnp_SecureHash`/`vnp_SecureHashType`/giá trị rỗng, sort key theo alphabet, nối `key=urlencode(value)` bằng `&`, rồi HMAC-SHA512 hex. `vnp_Amount` nhân 100 (VNPay không có số thập phân, x100 để biểu diễn cắc — Order lưu VND nguyên). `vnp_CreateDate` được tính lệch múi giờ GMT+7 thủ công (dòng 35, do server chạy trên Vercel là UTC — nếu không lệch tay, VNPay có thể từ chối vì ngày tạo "trong tương lai/lệch giờ"). `isSuccess()` (dòng 22-25) yêu cầu **cả** `vnp_ResponseCode === "00"` **và** `vnp_TransactionStatus === "00"` — cố ý fail-closed: thiếu field `vnp_TransactionStatus` (undefined) không được coi là thành công.
- **MoMo** (`src/lib/payments/momo.ts`) — HMAC-**SHA256**. `signMomo()` (dòng 13-15) chỉ là HMAC-SHA256 hex thuần. `buildIpnSignatureBase()` (dòng 18-34) dựng đúng **thứ tự field cố định** theo tài liệu MoMo AIO (không phải sort tự do như VNPay) — sai thứ tự 1 field là chữ ký không khớp. `createPayment()` gọi thật `fetch(endpoint, POST)` tới MoMo để lấy `payUrl` trả về (khác VNPay — VNPay không cần gọi API tạo giao dịch, chỉ cần build URL và redirect thẳng).
- Cả hai `verifyIpn`/`verifyReturn` đều so chữ ký qua `safeEqualHex()` chứ không phải `===` (xem mục 8.2 bước 2) — sửa trong đợt audit D-116.
- `src/lib/payments/config.ts`: `vnpayConfig()` (dòng 23-29), `momoConfig()` (dòng 31-38) đọc `process.env`, ném lỗi ngay nếu thiếu biến — cùng pattern "fail loud khi thiếu cấu hình" như `src/lib/prisma.ts`. `appBaseUrl()` (dòng 14-21) fail cứng nếu thiếu `NEXT_PUBLIC_APP_URL` **ở production** (dev thì fallback `localhost:3000`) — tránh sinh nhầm link redirect/IPN trỏ về localhost khi đã lên production.

### 8.4 Proration khi nâng cấp/gia hạn — quy tắc "quy đổi thời gian"

Công thức lõi tại `src/lib/subscription-core.ts`:

- `canonicalDailyRate(monthly) = monthly / 30` (dòng 43-45) — **giá ngày quy chiếu luôn tính theo giá THÁNG chia 30**, dù người dùng mua theo tháng hay năm. Nhờ vậy khi trộn tháng/năm, tỷ lệ hai giá ngày = tỷ lệ hai giá tháng — không cần quan tâm interval đang mua là gì.
- `computeGrant()` (dòng 75-109): nếu đang **RENEW** (mua lại đúng gói đang active) → `expiresAt = hạn cũ + số ngày kỳ hạn` (cộng dồn/stack). Nếu **UPGRADE** (đổi sang gói cao hơn) → `expiresAt = now + số ngày kỳ hạn mới + bonusDays`, với:

  ```
  bonusDays = floor(remainingDays × giá_tháng_gói_cũ / giá_tháng_gói_mới)
  ```

  (dòng 99-103 — tính trực tiếp trên số nguyên VND, **không** chia `/30` trước rồi nhân lại, để tránh sai số float — sửa trong D-116, comment "tránh IEEE float drift" ngay tại dòng 97-98).

- `computeDowngrade()` (dòng 112-120): công thức đối xứng, `days = floor(remainingDays × giá_tháng_gói_cũ / giá_tháng_gói_mới)`, gói mới rẻ hơn nên `days` luôn ≥ `remainingDays` (đổi ít ngày mắc thành nhiều ngày rẻ).
- `effectiveTier()` (dòng 55-64) là "lazy guard": một user còn `tier="premium"` trong DB nhưng `tierExpiresAt` đã qua thì mọi nơi đọc quyền lợi đều thấy họ là `"free"` — không cần đợi cron chạy mới mất quyền.

**Ví dụ số cụ thể** (giá seed: Premium 99.000đ/tháng, Ultra 199.000đ/tháng — `prisma/seed-content/plans.ts`):

| Kịch bản                                      | Input                                                                                   | Tính toán                                              | Kết quả                                                                                                  |
| --------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| Nâng cấp Premium → Ultra, còn 10 ngày Premium | `rem=10`, `currentMonthly=99000`, `purchasedMonthly=199000`, mua thêm 1 tháng (30 ngày) | `bonusDays = floor(10×99000/199000) = floor(4.97) = 4` | Hạn Ultra mới = hôm nay + 30 + 4 = **34 ngày**, tức được "lời" 4 ngày Ultra từ 10 ngày Premium còn dư    |
| Hạ cấp Ultra → Premium, còn 10 ngày Ultra     | `rem=10`, `currentMonthly=199000`, `targetMonthly=99000`                                | `days = floor(10×199000/99000) = floor(20.1) = 20`     | Hạn Premium mới = hôm nay + **20 ngày** (đổi ít ngày gói mắc thành nhiều ngày gói rẻ — value-preserving) |
| Gia hạn Premium khi còn 15 ngày               | `rem=15` (không đụng tới, chỉ cộng dồn)                                                 | `expiresAt_mới = expiresAt_cũ + 30 ngày`               | Hạn mới = hôm nay + **45 ngày**                                                                          |

Mọi phép chia đều `Math.floor` — làm tròn **xuống**, luôn có lợi cho nhà cung cấp một phần ngày lẻ chứ không làm tròn lên (tài liệu hoá rõ trong spec §6, chấp nhận được vì sai số tối đa < 1 ngày).

### 8.5 Downgrade — hạ cấp không cần thanh toán

`POST /api/payments/downgrade` (`src/app/api/payments/downgrade/route.ts:10-21`) — `requireAuth` + `downgradeSchema.parse` (chỉ `{ planKey }`) → gọi thẳng `downgradeByCredit(user.id, planKey)` (`src/lib/subscription.ts:80-122`, chạy trong 1 `$transaction`):

1. Đọc `effectiveTier` hiện tại; nếu đang free → `DomainError("DOWNGRADE_NO_ACTIVE_PLAN")` (dòng 93).
2. Nếu `targetPlanKey` không có rank thấp hơn hiện tại → `DomainError("DOWNGRADE_NOT_LOWER")` (dòng 94-95) — chặn dùng route này để "hạ cấp" lên gói cao hơn hoặc gói ngang hàng (phải đi qua checkout có tiền).
3. `computeDowngrade()` tính ngày quy đổi (mục 8.4), ghi `User.tier`/`tierExpiresAt` mới + 1 `SubscriptionEvent(type: "DOWNGRADE")`, `invalidateEntitlements()` để cache quyền lợi (TTL 60s, xem `06-goi-cuoc-va-tinh-nang`) không trả dữ liệu cũ.
4. `DomainError` được `handleApiError` (`src/lib/api-helpers.ts:70-72`) tự map thành `jsonError(400, code)` — client tự dịch code thành thông báo thân thiện (`UpgradeForm.tsx:53-71`).

### 8.6 Cron hết hạn + cảnh báo trước 7 ngày

`GET /api/cron/subscriptions` (`src/app/api/cron/subscriptions/route.ts`), lên lịch chạy **02:00 UTC hằng ngày** trong `vercel.json` (`{ "path": "/api/cron/subscriptions", "schedule": "0 2 * * *" }`):

1. Xác thực bằng header `Authorization: Bearer <CRON_SECRET>` (dòng 13-16) — thiếu/sai → 401. Đây là cách Vercel Cron tự thêm header này khi gọi endpoint đã cấu hình `CRON_SECRET`.
2. `expireDueSubscriptions()` (`src/lib/subscription.ts:125-162`): với mỗi user có `tier != "free"` và `tierExpiresAt < now`, chạy 1 `$transaction` riêng có **conditional update** — `updateMany({ where: { id, tier: {not:"free"}, tierExpiresAt: {lt: now} }, ... })` rồi chỉ ghi `SubscriptionEvent(EXPIRE)` nếu `count > 0` (dòng 139-153). Điều kiện lọc lặp lại ngay trong `updateMany` (không chỉ trong `findMany` ban đầu) để **chống race condition với IPN**: nếu giữa lúc `findMany` liệt kê user này và lúc transaction thật sự chạy, một IPN vừa gia hạn tier cho họ, thì `updateMany` sẽ khớp 0 dòng (vì `tierExpiresAt` đã đổi) và cron **không** ghi đè tier vừa gia hạn về free — tránh bug "cron nuốt mất giao dịch vừa thanh toán". Mỗi user bọc `try/catch` riêng (dòng 132-158) để 1 bản ghi lỗi không chặn cả batch.
3. Tìm user có `tierExpiresAt` trong khoảng `(now, now+7 ngày]` và `expiryReminderFor !== tierExpiresAt` (dòng 25-45) — điều kiện dedupe: nếu đã gửi nhắc cho đúng ngày hết hạn này rồi thì không gửi lại; nhưng nếu user gia hạn (đẩy `tierExpiresAt` xa hơn) thì `expiryReminderFor` (giá trị cũ) khác `tierExpiresAt` (giá trị mới) → được nhắc lại cho hạn mới.
4. Tạo `Notification(type: "TRANSACTIONAL")` song ngữ vi/en, `ctaUrl: "/pricing"`, rồi `User.expiryReminderFor = tierExpiresAt` trong cùng transaction (dòng 72-92). Định dạng ngày hết hạn pin cứng `timeZone: "Asia/Ho_Chi_Minh"` (dòng 50-57) vì cron chạy trên host UTC — không pin sẽ hiển thị sai lệch tối đa 1 ngày cho người dùng Việt Nam.

## Điểm vào API / route liên quan

| Method   | Path                                      | File                                                         | Mô tả                                                                                         |
| -------- | ----------------------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| POST     | `/api/payments/checkout`                  | `src/app/api/payments/checkout/route.ts:17`                  | Tạo `Order(PENDING)`, trả URL redirect có ký (MoMo/VNPay) hoặc chuyển hướng `/order` (VietQR) |
| GET/POST | `/api/payments/[provider]/ipn`            | `src/app/api/payments/[provider]/ipn/route.ts:129,143,147`   | Webhook async từ cổng — nguồn sự thật, atomic claim PENDING→PAID                              |
| GET      | `/api/payments/orders/[orderCode]/status` | `src/app/api/payments/orders/[orderCode]/status/route.ts:11` | Client poll trạng thái đơn (owner-only) — dùng ở `/payment/result`                            |
| GET      | `/api/payments/orders/by-id/[orderId]`    | `src/app/api/payments/orders/by-id/[orderId]/route.ts`       | Đọc đơn theo id nội bộ (owner hoặc admin bypass), dùng ở `/order` và admin deep-link (D-115)  |
| POST     | `/api/payments/downgrade`                 | `src/app/api/payments/downgrade/route.ts:10`                 | Hạ cấp ngay, quy đổi ngày còn lại thành credit — không cần thanh toán                         |
| GET      | `/api/cron/subscriptions`                 | `src/app/api/cron/subscriptions/route.ts:10`                 | Cron ngày: hết hạn tier + nhắc trước 7 ngày, guard bằng `CRON_SECRET`                         |

## Best practice đã áp dụng

- **Webhook đã xác minh chữ ký là nguồn sự thật duy nhất, không phải trang return của trình duyệt.** `verifyReturn` chỉ dùng để hiển thị tạm thời trên `/payment/result`, không bao giờ gọi `applySubscriptionForOrder` — vì tham số return đi qua trình duyệt của người dùng, có thể bị sửa tay trên thanh địa chỉ trước khi tới server.
- **So sánh chữ ký bằng `crypto.timingSafeEqual` (`safeEqualHex`), không dùng `===`.** So sánh chuỗi thường rẽ nhánh sớm ở ký tự sai đầu tiên, tạo ra sai khác thời gian đo được — về lý thuyết kẻ tấn công có thể dò dần từng ký tự đúng của chữ ký qua timing attack.
- **Atomic claim `updateMany({ where: { status: "PENDING" } })` bên trong `$transaction`, chỉ cấp quyền khi `count === 1`.** Đây là cách chống double-fulfillment/race condition kinh điển: biến việc "kiểm tra rồi cập nhật" (vốn có race window) thành một câu lệnh DB nguyên tử duy nhất.
- **Không tin số tiền/gói từ client** — server luôn tự tính `amount` từ `PlanPrice` lúc checkout, và đối chiếu lại với số tiền IPN báo về trước khi cấp quyền.
- **Adapter pattern (`PaymentProvider` interface)** — thêm cổng thanh toán mới (thẻ tín dụng, ZaloPay...) chỉ cần viết 1 file implement đúng 3 hàm, đăng ký vào `PROVIDERS` map, không phải sửa route `checkout`/`ipn` đang chạy ổn định cho các cổng cũ.
- **Proration công bằng, làm tròn có lợi cho hệ thống chứ không thiệt cho user quá mức** — luôn quy đổi giá trị còn lại thành ngày (không mất tiền khi đổi gói giữa chừng), làm tròn xuống nguyên ngày để tránh sai số cộng dồn.
- **Cron xử lý hết hạn định kỳ, không dựa vào user tự báo** — kết hợp với "lazy guard" `effectiveTier()` để quyền lợi luôn đúng ngay cả khi cron trễ vài giờ, cron chỉ cần chạy đúng trước lúc có tác vụ nhạy cảm với tier stale (ví dụ liệt kê danh sách user để gửi email khuyến mãi theo tier).
- **Fail-closed khi thiếu dữ liệu trạng thái**: `isSuccess()` của VNPay yêu cầu tường minh `vnp_TransactionStatus === "00"` thay vì coi field thiếu là mặc định thành công.

## Rủi ro / lưu ý khi mở rộng hoặc tự xây lại

- **MoMo/VNPay đang bị comment-out trong UI, không phải bị xoá.** `src/app/upgrade/UpgradeForm.tsx:41` hardcode `const provider = "VIETQR"`; khối JSX chọn cổng MoMo/VNPay (radio button, logo) nằm nguyên trong comment `{/* ... */}` (dòng 240-307) kèm TODO "Re-enable MoMo & VNPay radio selections when business registration is completed". Muốn bật lại: bỏ comment khối đó, đổi `provider` thành state (`useState`) như code cũ, và điền `VNPAY_TMN_CODE`/`VNPAY_HASH_SECRET`/`MOMO_PARTNER_CODE`/... thật vào env (hiện `.env.sample:144-154` chỉ có placeholder rỗng) — **không cần sửa bất kỳ route hay logic backend nào**, vì `checkoutSchema` (`src/lib/validation.ts:310-314`) đã chấp nhận cả 3 provider và route `ipn`/`checkout` đã xử lý đủ nhánh MOMO/VNPAY từ đầu.
- **Đừng nhầm `verifyReturn` với `verifyIpn`.** Nếu ai đó (kể cả tương lai) lỡ gọi `applySubscriptionForOrder` từ trang return thay vì từ route IPN, hệ thống sẽ cấp tier dựa trên tham số URL mà người dùng hoàn toàn kiểm soát được — có thể tự chế URL "thành công giả" nếu không được ký/verify đúng cách ở tầng route.
- **Không test round-trip với sandbox thật gần đây** — các test (`scripts/test-vnpay-signing.ts`, `scripts/test-momo-signing.ts`) chỉ chứng minh "ký rồi tự xác minh lại khớp", tức đúng logic nội bộ, chưa chắc khớp 100% format field thật của MoMo/VNPay sandbox (thứ tự field, tên field có thể đổi theo version API). Khi bật lại tính năng, **bắt buộc** phải chạy thử checkout thật với tài khoản sandbox trước khi mở cho user thật.
- **`vnp_CreateDate` lệch múi giờ là lỗi dễ tái phát khi deploy lên host khác** — nếu tương lai đổi host (không phải Vercel/UTC) hoặc host đó lại chạy giờ địa phương Việt Nam sẵn, đoạn cộng cứng `+7 giờ` (`vnpay.ts:35`) sẽ làm lệch ngược lại. Cần kiểm tra lại giả định "server luôn chạy UTC" nếu đổi hạ tầng.
- **`rawPayload` lưu nguyên JSON của IPN** — hữu ích để đối soát nhưng có thể chứa dữ liệu nhạy cảm tuỳ cổng; đã có best-practice không log riêng payload này ra console, chỉ lưu trong DB (không phải log file public).
- **Idempotency dựa vào `orderCode` unique + trạng thái `PENDING`** — nếu tự xây tương tự, đừng bao giờ tạo lại `Order` với cùng `orderCode` cho 1 lần bấm "Thanh toán" thử lại; luôn tạo `Order` mới (orderCode mới) cho mỗi lần checkout, nếu không hai đơn PENDING trùng orderCode sẽ vi phạm unique constraint hoặc (tệ hơn) đè lẫn dữ liệu nhau.
- **Adapter đọc biến môi trường lười (lazy, trong hàm) chứ không ở module scope** — nghĩa là build/production sẽ không crash ngay cả khi thiếu `MOMO_*`/`VNPAY_*` (chỉ crash khi thật sự có request gọi tới `createPayment`/`verifyIpn`). Đây là điểm khác với nhận định "throw ngay lúc module init" ghi trong spec gốc §4 — code thật (`config.ts`) throw trong hàm `req()` được gọi từ bên trong `vnpayConfig()`/`momoConfig()`, tức là **lazy theo lần gọi**, không phải eager theo lúc import module. Cần nhớ điều này khi debug "tại sao build không báo thiếu env nhưng runtime lại lỗi 500".

## Tham chiếu chéo

- `01-co-so-du-lieu.md` — model `Order`/`SubscriptionEvent`/`PlanPrice` đầy đủ.
- `06-goi-cuoc-va-tinh-nang.md` — `PlanPrice`, `effectiveTier`, `invalidateEntitlements`, gate nâng cấp `/upgrade`.
- `07-thanh-toan-thu-cong.md` — luồng VietQR đang sống thật, cùng dùng `checkout`/`Order` với chương này, khác nhau ở bước xác nhận.
- `docs/superpowers/specs/2026-06-30-payment-integration-design.md` — spec thiết kế gốc (Google Play time-proration, adapter interface, security checklist §8).
- `docs/superpowers/plans/2026-06-30-payment-integration-phase1-foundation.md`, `docs/superpowers/plans/2026-06-30-payment-integration-phase2-flow.md` — kế hoạch triển khai backend (mô hình ban đầu; một số chi tiết đã đổi khi audit D-116, xem so sánh ở mục 8.3/8.4).
- `docs/superpowers/specs/2026-07-01-payment-integration-fe-design.md`, `docs/superpowers/plans/2026-07-01-payment-integration-fe.md` — spec/plan Front-End gốc (giao diện `UpgradeForm` lúc còn hiện MoMo/VNPay, trước khi bị comment-out theo D-114).
- `docs/learning-platform-redesign.md` — Decision Log **D-114** (VietQR pivot, MoMo/VNPay ẩn chờ đăng ký doanh nghiệp), **D-116** (audit: `safeEqualHex`, VNPay fail-closed, GMT+7, conditional expire, integer proration), **D-117** (`Order.expiresAt` nullable), **D-118** (rate-limit checkout).
