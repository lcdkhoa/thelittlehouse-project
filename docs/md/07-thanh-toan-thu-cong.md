# 7. Thanh toán thủ công (VietQR + admin duyệt tay)

> Luồng thanh toán **đang live** trong sản phẩm: user quét QR VietQR tự render, chuyển khoản ngoài đời, admin xác nhận tay qua `PATCH /api/admin/orders/[orderCode]/status` — cùng chung một hàm cấp quyền (`applySubscriptionForOrder`) với luồng cổng thanh toán tự động (MoMo/VNPay, xem `08-thanh-toan-tu-dong.md`) vốn đã code xong nhưng đang ẩn.

## Vai trò trong hệ thống

Hệ thống subscription/entitlements (`06-goi-cuoc-va-tinh-nang.md`) cần một cách để user thực sự **trả tiền** và được nâng tier. Có 3 provider trong `src/lib/payments/`: `MOMO`, `VNPAY` (cổng thanh toán tự động, ký HMAC, IPN webhook) và `VIETQR` (chuyển khoản thủ công). MoMo/VNPay đã cài đặt đầy đủ (adapter, route ký/verify, IPN) nhưng **bị ẩn trên UI** vì doanh nghiệp chưa hoàn tất đăng ký kinh doanh để kích hoạt tài khoản merchant thật của hai cổng này (Decision Log D-114). Do đó **VIETQR là provider duy nhất user chọn được** trong `UpgradeForm` hiện tại (`src/app/upgrade/UpgradeForm.tsx:41`, hardcode `const provider = "VIETQR"`).

Đây là quyết định kinh doanh thực dụng, không phải hạn chế kỹ thuật: đổi lấy tốc độ ra mắt (không cần chờ giấy phép/hồ sơ merchant), đánh đổi bằng việc admin phải tự tay xác nhận từng giao dịch — chấp nhận được ở quy mô nhỏ, không scale khi số đơn tăng cao.

Liên quan trực tiếp: `06-goi-cuoc-va-tinh-nang.md` (tier/`PlanPrice` được checkout đọc), `08-thanh-toan-tu-dong.md` (MoMo/VNPay dùng chung model `Order`/`SubscriptionEvent`, chung hàm `applySubscriptionForOrder`, chỉ khác nguồn xác nhận: IPN ký số thay vì admin bấm tay), `03-phan-quyen-rbac.md` (`requireAdmin` gác route duyệt đơn).

## Model / Schema liên quan

| Model               | Field quan trọng                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Path                                                       |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `Order`             | `orderCode` (unique, dạng `LH<timestamp><rand4>`), `userId`, `planKey`, `interval`, `amount` (snapshot server-tính từ `PlanPrice`, không tin client), `provider` (`"VIETQR"`), `status` (`PENDING\|PAID\|CANCELED\|FAILED\|EXPIRED`), `paidAt`, `appliedAt` (chống double-apply), `expiresAt` (**nullable** — `null` cho VIETQR, không có TTL vì admin tự quyết định khi nào duyệt; MoMo/VNPay vẫn có TTL 15 phút), `rawPayload` (Json, lưu `activatedByAdmin`/`canceledByAdmin`) | `prisma/schema.prisma:148-171`                             |
| `SubscriptionEvent` | `type` (`GRANT\|RENEW\|UPGRADE\|DOWNGRADE\|EXPIRE\|ADMIN`), `fromTier`/`toTier`, `fromExpiresAt`/`toExpiresAt`, `orderId` (liên kết ngược `Order` đã trigger việc gia hạn)                                                                                                                                                                                                                                                                                                        | `prisma/schema.prisma:174-188`                             |
| `PlanPrice`         | `planId`, `interval` (`MONTH\|YEAR`), `amount` (VND) — nguồn giá duy nhất checkout đọc, không hardcode                                                                                                                                                                                                                                                                                                                                                                            | `prisma/schema.prisma:132-145`                             |
| `User`              | `tier`, `tierExpiresAt`, `expiryReminderFor`                                                                                                                                                                                                                                                                                                                                                                                                                                      | `prisma/schema.prisma` (xem `06-goi-cuoc-va-tinh-nang.md`) |

`Order.expiresAt` được đổi thành nullable bởi migration `20260702010000_order_expiresat_nullable` (D-117) — trước đó mọi order đều có TTL 15 phút kiểu gateway, vô nghĩa với luồng chuyển khoản thủ công.

## Luồng xử lý chính

```mermaid
sequenceDiagram
    participant U as User (browser)
    participant CO as POST /api/payments/checkout
    participant DB as Postgres (Order)
    participant Mail as Email (Resend/SMTP)
    participant OP as GET /order?id=...
    participant Admin as Admin (/admin/orders)
    participant PA as PATCH /api/admin/orders/[orderCode]/status
    participant Sub as applySubscriptionForOrder (tx)

    U->>CO: chọn gói, POST { planKey, interval, provider: "VIETQR" }
    CO->>DB: tính amount từ PlanPrice, tạo Order(status=PENDING, expiresAt=null)
    CO->>OP: vietqrProvider.createPayment trả redirectUrl = /order?id=orderCode
    CO->>Mail: gửi email admin (adminOrderNotificationEmail) - best effort
    CO-->>U: { orderCode, redirectUrl }
    U->>OP: redirect, render QR img.vietqr.io?amount&addInfo=orderCode
    Note over U: User chuyển khoản thật ngoài đời (app ngân hàng)
    OP->>OP: poll /api/payments/orders/[orderCode]/status mỗi 5s (dừng khi tab ẩn, timeout 15')
    Admin->>Admin: mở /admin/orders, thấy đơn PENDING (link từ email)
    Admin->>PA: bấm "Kích hoạt", PATCH { status: "PAID" }
    PA->>DB: updateMany({ id, status: PENDING } -> PAID) trong 1 transaction
    alt count === 1 (thắng race)
        PA->>Sub: applySubscriptionForOrder(order.id, tx) - cùng transaction
        Sub->>DB: tính tier/expiresAt mới, ghi User + SubscriptionEvent + appliedAt
    else count === 0 (đã bị xử lý/hủy trước đó)
        PA-->>Admin: 400 "Order is not pending review"
    end
    PA-->>Admin: 200 { status: "PAID" }
    OP->>OP: poll thấy status=PAID -> hiện màn hình thành công, refresh session
```

Các bước, với vị trí xử lý thật:

1. **Checkout** — `POST /api/payments/checkout` (`src/app/api/payments/checkout/route.ts:17-126`): `requireAuth` → rate-limit 8 lần/60s/user (`enforceRateLimit`, dòng 22) → zod-validate body (`checkoutSchema`, `src/lib/validation.ts:310-314`) → tính `amount` từ `PlanPrice` đang active (dòng 28-35, **không tin client**) → chặn hạ gói qua checkout (dòng 41-50, `targetRank < currentRank` → 400 `INVALID_TRANSITION`) → tạo `orderCode` + `Order(PENDING)`, `expiresAt = null` cho VIETQR (dòng 56-71) → gọi `vietqrProvider.createPayment` (`src/lib/payments/vietqr.ts:17-21`) trả `redirectUrl = /order?id=<orderCode>` (route nội bộ, **không redirect ra ngoài** như MoMo/VNPay) → gửi email admin best-effort (dòng 101-120, lỗi gửi mail không làm fail request).
2. **Render QR** — `src/app/order/page.tsx` (client, `OrderDetailInner`, dòng 26-493): lấy `orderCode` từ query, fetch trạng thái + chi tiết đơn (`GET /api/payments/orders/[orderCode]/status`, dòng 45-79; fallback `GET /api/payments/orders/by-id/[orderId]`). Khi `status === PENDING`, render ảnh QR động `https://img.vietqr.io/image/vcb-1033229653-qr_only.png?amount=<amount>&addInfo=<orderCode>` (dòng 256-262) cùng số tài khoản/ngân hàng/nội dung chuyển khoản (đều có nút copy `ModernCopyButton`).
3. **Poll trạng thái** — effect thứ hai (dòng 106-169): `setInterval` 5 giây gọi lại status endpoint, dừng khi `document.hidden` (Page Visibility API) hoặc quá 15 phút (`maxPollDuration`, chỉ là giới hạn UI phía client, **không phải TTL của `Order`** vì `expiresAt` đã là `null`). Khi thấy `status !== PENDING`, dừng poll; nếu `PAID` thì broadcast qua `BroadcastChannel("subscription-updated")` và gọi lại `authClient.getSession()` + `router.refresh()` để phiên đăng nhập thấy tier mới ngay (liên quan D-111 — cookie cache session bị tắt).
4. **Admin xác nhận** — `/admin/orders` (`src/app/admin/orders/page.tsx`): danh sách filter server-side theo `q/status/plan/from/to` qua `GET /api/admin/orders` (`src/app/api/admin/orders/route.ts:15-64`, D-120: phân trang + lọc ở Prisma, không tải hết bảng). Click dòng mở modal chi tiết (đồng bộ 2 chiều với query `?id=`), nút "Kích hoạt"/"Hủy" mở dialog xác nhận rồi gọi `PATCH /api/admin/orders/[orderCode]/status`.
5. **Cấp quyền atomically** — `src/app/api/admin/orders/[orderCode]/status/route.ts:14-98`: `requireAdmin` → load `Order` theo `orderCode` → guard `order.status !== "PENDING"` → 400 sớm. Nếu `status === "PAID"`: trong `prisma.$transaction`, `tx.order.updateMany({ where: { id, status: "PENDING" }, data: { status: "PAID", paidAt, rawPayload: {...} } })` (dòng 42-49) — **atomic claim theo điều kiện `status: PENDING`**, nếu `count === 0` (đơn đã được xử lý/hủy bởi request khác) thì `throw new Error("ORDER_NOT_PENDING")` để rollback transaction, bắt ở catch trả 400. Nếu `count === 1` (thắng race), cùng transaction gọi `applySubscriptionForOrder(order.id, tx)` (`src/lib/subscription.ts:37-77`) — **hàm này dùng chung 100% với luồng IPN của MoMo/VNPay** (`src/app/api/payments/[provider]/ipn/route.ts:117-119`): tính `curTier`/`purchasedTier` qua `computeGrant` (renew/upgrade/first-buy), ghi `User.tier`/`tierExpiresAt`, `Order.appliedAt = now` (guard double-apply lần 2), `SubscriptionEvent(type: GRANT|RENEW|UPGRADE, orderId)`, rồi `invalidateEntitlements()`. Nếu `status === "CANCELED"`: cùng pattern atomic `updateMany` (dòng 70-80) nhưng không chạm subscription. Cả hai nhánh ghi `AdminAuditLog` qua `logAdminAction` (`order.activate` / `order.cancel`, dòng 59-65 / 82-88).
6. **Lịch sử đơn hàng** — `/account/payment` (`src/app/account/payment/page.tsx:20-66`, server component): query 10 `Order` mới nhất của user (chỉ project field cần thiết, không lấy `rawPayload`), tính `userTier = effectiveTier(...)` rồi truyền cho `PaymentSection` (client) hiển thị gói hiện tại + hạn dùng + lịch sử.

## Điểm vào API / route liên quan

| Method   | Path                                      | File                                                            | Mô tả                                                                                                                                                |
| -------- | ----------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST     | `/api/payments/checkout`                  | `src/app/api/payments/checkout/route.ts:17-126`                 | Tạo `Order(PENDING)`, tính giá server-side, gọi adapter provider tương ứng, gửi email admin nếu VIETQR.                                              |
| GET      | `/order?id=<orderCode>`                   | `src/app/order/page.tsx`                                        | Trang hiển thị QR + poll trạng thái (client component, không phải API route nhưng là điểm vào chính của luồng).                                      |
| GET      | `/api/payments/orders/[orderCode]/status` | `src/app/api/payments/orders/[orderCode]/status/route.ts:11-37` | Owner-only, dùng để `/order` poll trạng thái.                                                                                                        |
| GET      | `/api/payments/orders/by-id/[orderId]`    | `src/app/api/payments/orders/by-id/[orderId]/route.ts:11-44`    | Owner **hoặc admin**, trả chi tiết đầy đủ hơn (dùng bởi `/order` fallback và admin deep-link `?id=`).                                                |
| GET      | `/api/admin/orders`                       | `src/app/api/admin/orders/route.ts:15-64`                       | `requireAdmin`; danh sách filter/paginate server-side, không project `rawPayload`.                                                                   |
| PATCH    | `/api/admin/orders/[orderCode]/status`    | `src/app/api/admin/orders/[orderCode]/status/route.ts:14-98`    | `requireAdmin`; chuyển `PENDING → PAID` (atomic + `applySubscriptionForOrder` cùng transaction) hoặc `PENDING → CANCELED`; ghi `AdminAuditLog`.      |
| GET/POST | `/api/payments/[provider]/ipn`            | `src/app/api/payments/[provider]/ipn/route.ts:23-27`            | **Từ chối `VIETQR`** ngay từ đầu (`providerKey !== "MOMO" && providerKey !== "VNPAY"` → 400) — IPN chỉ dành cho MoMo/VNPay, VietQR không có webhook. |

## Best practice đã áp dụng

- **Atomic claim bằng `updateMany({ where: { id, status: "PENDING" } })` thay vì `findUnique` rồi `update`** (`src/app/api/admin/orders/[orderCode]/status/route.ts:42-49`, `70-77`) — loại bỏ hoàn toàn TOCTOU race giữa lúc đọc trạng thái và lúc ghi; nếu hai request PATCH chạy đồng thời (ví dụ admin bấm 2 lần hoặc 2 tab), chỉ một request có `count === 1`, request còn lại nhận `count === 0` và bị chặn — **chống double-fulfillment tuyệt đối**, không cần lock DB thủ công.
- **Cấp quyền và cập nhật trạng thái đơn nằm trong cùng một `$transaction`** (dòng 40-57) — nếu `applySubscriptionForOrder` throw giữa chừng, `Order.status` cũng rollback về `PENDING`, tránh trạng thái nửa vời "đơn đã PAID nhưng tier chưa lên".
- **`appliedAt` là lớp guard thứ hai** (`src/lib/subscription.ts:40`: `if (order.appliedAt) throw new Error("ORDER_ALREADY_APPLIED")`) độc lập với check `status` — phòng trường hợp code gọi `applySubscriptionForOrder` sai chỗ ngoài luồng atomic claim.
- **Dùng chung một hàm cấp tier (`applySubscriptionForOrder`) cho cả admin duyệt tay lẫn IPN tự động** — logic proration/grant chỉ viết một lần, không lệch chuẩn giữa hai luồng; khi sau này bật lại MoMo/VNPay, không cần viết lại nghiệp vụ tính tier.
- **Server luôn tự tính `amount` từ `PlanPrice`, không nhận từ client** (checkout dòng 28-35) — người dùng không thể sửa số tiền qua devtools/Postman.
- **`Order.expiresAt = null` cho VIETQR thay vì fabricate TTL giả** (D-117) — trước đó có TTL 15 phút kiểu gateway vô nghĩa với chuyển khoản thủ công, khiến UI phải bịa đồng hồ đếm ngược gây hiểu nhầm; bỏ hẳn để admin toàn quyền quyết định khi nào duyệt.
- **Audit trail kép**: `SubscriptionEvent` (ai/khi nào tier đổi, từ đâu tới đâu) + `AdminAuditLog` (`order.activate`/`order.cancel`, ghi `admin.email`) + `rawPayload.activatedByAdmin`/`canceledByAdmin` ngay trên `Order` — ba lớp truy vết độc lập, đủ để trả lời "ai duyệt đơn này, khi nào" khi có tranh chấp.
- **Rate-limit checkout (8 request/60s/user)** (`src/app/api/payments/checkout/route.ts:22`, D-118) — vì mỗi lần checkout VIETQR còn gửi email admin, không giới hạn sẽ thành vector spam hộp thư admin.
- **`escapeHtml` trên tên/email khách hàng trước khi nhúng vào email admin** (`src/lib/email/templates.ts:277-279`, D-116) — chặn HTML injection nếu user đặt tên chứa thẻ script/markup.
- **Route đọc đơn phân biệt rõ owner-only (`by orderCode`) và owner-hoặc-admin (`by-id`)** — `/order` (user) chỉ cần xem đơn của chính mình, `/admin/orders` deep-link cần admin xem đơn của người khác; tách hai route thay vì một route "thông minh" giữ logic phân quyền đơn giản, dễ audit.

## Rủi ro / lưu ý khi mở rộng hoặc tự xây lại

- **Đây là điểm yếu bảo mật/vận hành lớn nhất của luồng thủ công: admin có thể bấm "Kích hoạt" cho một đơn mà tiền chưa thực sự về tài khoản** (gõ nhầm, tin tưởng ảnh chụp màn hình giả, hoặc bị lừa). Không có xác minh giao dịch ngân hàng tự động — hệ thống hoàn toàn tin vào phán đoán con người. Nếu scale lên, cân nhắc tích hợp API đối soát sao kê ngân hàng (nhiều NHTM VN có open banking/webhook) thay vì tin mắt admin.
- **Nếu admin quên xác nhận đơn**: đơn nằm `PENDING` vô thời hạn (không có cron dọn dẹp/expire cho VIETQR vì `expiresAt = null`). User sẽ thấy `/order` poll mãi tới khi client tự dừng sau 15 phút (chỉ là giới hạn UI, đơn ở DB vẫn `PENDING`) rồi hiện "EXPIRED" dù thực ra đơn còn sống — **user có thể tưởng nhầm giao dịch thất bại và chuyển khoản lại lần hai**, tạo ra 2 `Order` cho cùng một lần chuyển tiền thật. Không có cơ chế gộp/hoàn tiền tự động cho tình huống này; xử lý thủ công qua support.
- **Không có xác minh nội dung chuyển khoản khớp `orderCode`** ở phía hệ thống — `addInfo=<orderCode>` trong QR chỉ là gợi ý cho ngân hàng autofill, người dùng vẫn có thể xóa/sửa nội dung khi chuyển khoản thật. Admin phải tự đối chiếu sao kê ngân hàng với `orderCode` bằng mắt trước khi bấm Kích hoạt — sai sót ở đây gây sai lệch giữa tiền thực nhận và tier cấp.
- **Rủi ro gian lận: nhiều user có thể dùng chung một `orderCode` cũ đã hết PENDING** nếu để lộ link `/order?id=...` — tuy nhiên vì route status là owner-only (`order.userId !== user.id` → 403) và trạng thái cuối cùng do admin quyết định qua `updateMany` atomic, việc lộ link không tự cấp quyền được; rủi ro thực chỉ là social engineering nhắm vào admin, không phải lỗ hổng kỹ thuật.
- **`ORDER_NOT_PENDING` được throw như `Error` thường (không phải `DomainError`) rồi bắt riêng ở catch** (`src/app/api/admin/orders/[orderCode]/status/route.ts:92-95`) — nếu sau này refactor sang dùng `DomainError` cho nhất quán với `downgradeByCredit` (`src/lib/subscription.ts:93,95` dùng `DomainError`), nhớ giữ nguyên hành vi rollback transaction khi update thất bại.
- **Khi nào chuyển từ duyệt tay sang cổng tự động**: ngay khi hồ sơ doanh nghiệp hoàn tất, bật lại MoMo/VNPay chỉ cần bỏ comment khối UI trong `UpgradeForm.tsx:244-307` và đổi `provider` từ hardcode `"VIETQR"` (dòng 41) sang state chọn được — không cần đổi backend vì adapter/IPN cho MoMo/VNPay vẫn còn nguyên (`src/lib/payments/momo.ts`, `vnpay.ts`, IPN route đã handle sẵn). Cân nhắc chuyển hẳn khi số đơn/ngày vượt quá khả năng admin duyệt tay kịp thời (SLA duyệt càng lâu, trải nghiệm user càng tệ vì tier không lên ngay).
- **Email gửi admin là best-effort, lỗi bị nuốt** (`src/app/api/payments/checkout/route.ts:117-119`, chỉ `console.error`) — nếu service email down đúng lúc đó, admin sẽ không biết có đơn mới trừ khi chủ động vào `/admin/orders` kiểm tra định kỳ. Không có cơ chế retry gửi email.

## Tham chiếu chéo

- `docs/html/08-thanh-toan-tu-dong.html` / `.md` — luồng MoMo/VNPay (đang ẩn), cùng dùng `Order`/`SubscriptionEvent`/`applySubscriptionForOrder`; phần proration/upgrade/downgrade chi tiết nằm ở đó.
- `docs/html/06-goi-cuoc-va-tinh-nang.html` / `.md` — `PlanPrice`, tier/entitlements, `effectiveTier`.
- `docs/html/03-phan-quyen-rbac.html` / `.md` — `requireAdmin` gác route duyệt đơn, `AdminAuditLog`.
- `docs/superpowers/specs/2026-06-30-payment-integration-design.md` — spec gốc cho kiến trúc adapter + IPN + proration (trước khi VietQR pivot).
- `docs/superpowers/specs/2026-07-01-vietqr-payment-integration-design.md` — spec VietQR + admin console.
- `docs/superpowers/plans/2026-07-01-vietqr-payment-integration-plan.md`, `2026-07-01-vietqr-payment-fixes.md`, `2026-07-01-admin-orders-enhancement.md` — kế hoạch triển khai chi tiết (một số phần đã được thay bằng D-120 server-side pagination, khác với plan gốc client-side filter).
- `docs/learning-platform-redesign.md` — Decision Log D-107/D-108 (thiết kế gốc gateway-hosted), D-114 (pivot sang VietQR), D-115 (admin console + email), D-116 (audit remediation liên quan payments), D-117 (bỏ TTL), D-118 (rate-limit checkout), D-120 (phân trang server-side admin orders).
