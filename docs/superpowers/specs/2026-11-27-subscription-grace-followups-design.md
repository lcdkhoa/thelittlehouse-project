# Vá hậu-review D-471: giờ cắt ân hạn, demo 14 ngày, đơn treo, điều khoản (D-472)

> Ngày: 2026-11-27. Nguồn: review Opus 4 vai trên `89b1a113..06d66581` (D-471 + `ff8ac3a4`), đã deploy
> ở `prod-v1.21.0-2026` / `prod-v1.21.1-2026`. Owner chốt ngày 2026-11-27: "vá hết những gì còn đang
> pending"; Q1 theo đề xuất của controller; Q2 = **14 ngày**; M1 = **làm tròn lên cuối ngày giờ VN**;
> L1 = **tự huỷ đơn treo**; demo = **cron hạ ngay, không ân hạn**.
>
> Đọc kèm: spec D-471 `docs/superpowers/specs/2026-11-26-subscription-expiry-reminders-grace-design.md`.
> Spec này chỉ ghi phần **thay đổi** so với D-471.

> ⚖️ **Cảnh báo pháp lý — vá ân hạn + điều khoản**
>
> - Thêm điều về hết hạn / ân hạn vào `src/components/Legal/content.ts` → Luật GDĐT 20/2023; Luật 91/2025
>   Đ.9 [KT] — sửa vi + en cùng lúc, tăng `LEGAL_EFFECTIVE_DATE` (cũng là `termsVersion`). Cơ chế xin
>   đồng ý lại **chưa có** (R-09 còn mở) nên tăng phiên bản **không** bắt ai đồng ý lại; chỉ người đăng
>   ký mới nhận phiên bản mới. Thay đổi này **có lợi** cho người dùng (thêm quyền) — controller cho rằng
>   không cần đồng ý lại, **chưa xác minh**, luật sư xác nhận (R-09). Ghi chú D-471 ("tăng ⇒ mọi user
>   đồng ý lại") là sai và được đính chính ở D-472.
> - Email `EXPIRED` gửi sau khi hợp đồng kết thúc → NĐ 91/2020 (thư quảng cáo) [KT] — bỏ nút "Gia hạn",
>   bỏ dòng số liệu, bỏ câu mời gia hạn; chỉ báo trạng thái + link xem gói.
> - Cần luật sư quyết: (1) email `EXPIRED` dạng chỉ-báo-trạng-thái có còn bị coi là quảng cáo không;
>   (2) có cần xin đồng ý lại khi thêm một điều có lợi cho người dùng không.

## 1. Phạm vi

| #   | Việc                                                                            | Nguồn            |
| --- | ------------------------------------------------------------------------------- | ---------------- |
| A   | Ân hạn kết thúc **23:59:59.999 giờ VN** của ngày `expiresAt + 7`                | M1, nit biên 1ms |
| B   | Giáo viên demo: đúng 14 ngày Ultra, không ân hạn                                | Q2               |
| C   | Áp một đơn ⇒ huỷ các đơn PENDING gói thấp hơn của cùng user                     | L1               |
| D   | `/pricing`, `ProfileTicket`, `/upgrade`, trang admin hiện đúng ở ân hạn         | L2, L3, 5c, 6c   |
| E   | Cron bền hơn + lọc người nhận                                                   | L4, nit          |
| F   | Email `EXPIRED` chỉ báo trạng thái; câu cuối thư theo mốc; link theo host brand | L5, nit          |
| G   | Checkout API chặn gói Free / số tiền ≤ 0                                        | nit              |
| H   | Điều khoản thêm điều ân hạn + sổ pháp lý                                        | Q1               |

Ngoài phạm vi (giữ nguyên backlog D-471): mã giảm giá mời quay lại, chứng chỉ chờ, tải bản sao lưu khi
hết Ultra, giữ giá cũ 30 ngày, cơ chế xin đồng ý lại (R-09).

## 2. A — Giờ cắt ân hạn

**Luật mới.** `graceEndsAt(expiresAt)` = 23:59:59.999 giờ VN của ngày chứa `expiresAt + GRACE_DAYS`.
Công thức: `vnDayStart(addDays(expiresAt, GRACE_DAYS + 1)) − 1ms` (`vnDayStart` có sẵn ở
`src/utils/format.ts`; VN không có giờ mùa hè).

- `subscriptionPhase`: `active` khi `now < expiresAt` (giữ nguyên); `grace` khi
  `expiresAt ≤ now ≤ graceEndsAt`; `free` khi `now > graceEndsAt`.
- Mốc DB cho truy vấn: hàm thuần mới `graceCutoff(now) = addDays(vnDayStart(now), −GRACE_DAYS)`.
  Bất biến: `subscriptionPhase(t, e, now) === "free"` ⇔ `e < graceCutoff(now)` (với `t` trả phí, `e`
  khác null). Test phải chứng minh bất biến này ở biên (23:59:59.999 và 00:00:00.000 giờ VN).
- Mọi chỗ đang dùng `addDays(now, −GRACE_DAYS)` chuyển sang `graceCutoff(now)`:
  `expireDueSubscriptions` (`lt`, cả `findMany` lẫn `updateMany`), `sendExpiryReminders` (`gte`),
  `admin-overview.ts` (`paidPastExpiry`).
- `reminderStageFor` tính `graceLeft` từ `graceEndsAt + 1ms`. Cron chạy 09:00 giờ VN nên `GRACE_LAST`
  rơi đúng ngày cuối.
- Câu chữ hiện tại ("đến hết {graceEnd}", "Từ ngày mai tài khoản chuyển về Free") **giữ nguyên** — giờ
  nó đúng.

## 3. B — Demo 14 ngày, không ân hạn

- `expireDueSubscriptions` hạ thêm nhóm `isDemo = true` có `tierExpiresAt < now` (không chờ ân hạn).
  Điều kiện `updateMany` phải lặp lại đúng nhánh đó (chống race như cũ). Hạ demo vẫn ghi event
  `EXPIRE`; **không** tạo thông báo `EXPIRED` cho demo, không email (email demo vốn đã bỏ qua).
- `sendExpiryReminders` không gửi `GRACE_START` / `GRACE_LAST` cho demo. T7/T3/T1 in-app giữ nguyên.
- Từ lúc hết hạn tới lượt cron kế (< 24h) lõi vẫn cho Ultra — chấp nhận (owner chọn phương án này).
  Trong khoảng đó demo **không** được thấy lời hứa ân hạn: `getSubscriptionStatus` và
  `getAccountTicketData` trả `graceEndsAt: null` cho demo, và `SubscriptionBanner` / `PlanTicket` khi
  `phase === "grace"` mà `graceEndsAt === null` hiện câu mới "Gói đã hết hạn ngày {date}. Tài khoản sẽ
  chuyển về Free trong vòng 24 giờ." (vi + en).
- `demoTeacherTierPatch` (D-470): đổi điều kiện từ `effectiveTier` sang `subscriptionPhase(...) ===
"active"`. Demo đã quá `tierExpiresAt` (kể cả đang trong ân hạn của lõi) ⇒ cấp lại đủ, **có**
  `tierStartedAt: now`. Vá luôn nit "thiếu `tierStartedAt`".

## 4. C — Đơn treo gói thấp hơn

Trong `applySubscriptionForOrder` (cùng transaction), sau khi ghi gói mới: chuyển mọi `Order` khác của
cùng user có `status = "PENDING"` và rank gói **thấp hơn** gói vừa áp sang `"CANCELED"`. Dùng
`ranks` sẵn có từ `getPlanContext(tx)`. Không đụng đơn cùng hạng hoặc cao hơn.

- Webhook VietQR đã trả `ORDER_NOT_PENDING` cho đơn không còn PENDING (`vietqr/webhook/route.ts:128`)
  ⇒ tiền về cho đơn đã huỷ không tự áp; admin xử lý tay như hiện nay. Không đổi webhook.
- Không thêm cột. Không email cho user về việc huỷ (đơn VietQR chưa trả tiền).

## 5. D — Bề mặt UI ở ân hạn

- **`/pricing` (`PricingTable`)** — cần biết `phase` + `graceEndsAt` (truyền từ `pricing/page.tsx`).
  Khi `phase === "grace"`:
  - Thẻ Free: nút **disabled**, nhãn "Tự chuyển về Free sau {graceEnd}".
  - Thẻ gói hiện tại: nhãn "Gia hạn · ân hạn đến hết {graceEnd}" (thay ngày hết hạn đã qua).
  - Thẻ gói trả phí thấp hơn: nhãn "Chuyển sang gói này" (thay "Hạ gói"; P1 của D-471 đã cho mua mới).
- **`ProfileTicket` (`/account`)** — ở `grace`: thay "Gia hạn {ngày đã qua}" bằng "Ân hạn đến hết
  {graceEnd}" (demo: câu §3).
- **`/upgrade` (`UpgradeForm`)** — khi gia hạn **cùng gói** trong ân hạn: dòng hiệu lực hiện
  `{hạn cũ} → {hạn mới}` và chú thích "Cộng tiếp từ hạn cũ {hạn cũ}". Preview cần cờ `renewFromExpiry`
  (`true` khi `phase === "grace"` và `planKey === curTier`) + `fromDate`.
- **Admin `UserActionsPanel`** — khi user đang `grace` và tier đang chọn = tier hiện tại: chú thích dưới
  ô chọn tháng "Đang ân hạn: số tháng được cộng tiếp từ hạn cũ {date}". Dữ liệu phase tính từ
  `tier`/`tierExpiresAt` đã có trong props bằng `subscriptionPhase` (client import lõi thuần được).

## 6. E — Cron

- `loadExpiryContext` lỗi ⇒ `reportError` (chỉ `source`, `route`) rồi trả map rỗng; vòng lặp dùng giá
  trị mặc định đang có (`renewalPath(tier, null)`, `usage: null`).
- Route `GET /api/cron/subscriptions`: chạy `expireDueSubscriptions` và `sendExpiryReminders` trong
  **hai** `try` riêng; bước 1 lỗi vẫn chạy bước 2. Có bước lỗi ⇒ `reportError` + HTTP 500 với số đếm của
  bước đã chạy được; cả hai xong ⇒ 200 như cũ.
- Lọc người nhận (chỉ thông báo + email; việc **hạ gói** trong DB vẫn làm cho mọi user):
  - `role === "admin"` ⇒ không nhắc, không thông báo `EXPIRED`, không email.
  - Brand của user có `flags.billing === false` (`getBrand(user.brandId)`) ⇒ như trên.
  - `banned` ⇒ thêm: không tạo thông báo `EXPIRED` (nhắc đã lọc ở `ff8ac3a4`).

## 7. F — Email

- Mốc `EXPIRED`: không nút "Gia hạn gói", không dòng `usage`, thân thư dùng khoá mới
  `notifications.expiry.expiredEmailBody` = "Gói {tier} của bạn đã kết thúc và tài khoản đã chuyển về
  Free. Dữ liệu, khoá học và học sinh hiện có vẫn giữ nguyên." Nút duy nhất: "Xem gói của bạn" →
  `/account/subscription`. Thông báo in-app `EXPIRED` giữ nguyên.
- Câu cuối thư theo mốc: T7/T3/T1/GRACE\_\* "Bạn nhận email này vì tài khoản của bạn đang có gói dịch vụ
  trả phí."; `EXPIRED` "Bạn nhận email này vì gói dịch vụ trả phí của tài khoản vừa kết thúc."
- Origin của link: `https://<brand.hostnames[0]>` của brand user khi brand có hostname, ngược lại
  `NEXT_PUBLIC_APP_URL` như hiện tại.

## 8. G — Checkout API

`POST /api/payments/checkout`: `planKey === "free"` hoặc số tiền phải trả ≤ 0 ⇒ 400 `INVALID_PLAN` (mã
lỗi có sẵn) **trước** khi tạo `Order`. Phòng thủ phía server cho bản vá UI `ff8ac3a4`.

## 9. H — Điều khoản

Thêm vào điều "Gói dịch vụ, ghế và thanh toán" (vi) / "Plans, seats and payment" (en), sau đoạn thanh
toán, một đoạn (dịch sát nhau):

> Khi gói hết hạn mà chưa gia hạn, bạn có thời gian ân hạn đến hết ngày thứ 7 sau ngày hết hạn (giờ Việt
> Nam). Trong thời gian này quyền lợi của gói được giữ nguyên. Gia hạn cùng gói trong thời gian ân hạn
> được tính tiếp từ ngày hết hạn cũ. Hết ân hạn, tài khoản tự chuyển về gói Free; dữ liệu của bạn được
> giữ nguyên. Chúng tôi gửi thông báo nhắc trước và sau ngày hết hạn. Tài khoản dùng thử do chúng tôi
> cấp không có thời gian ân hạn.

`LEGAL_EFFECTIVE_DATE` đổi thành ngày commit (controller chỉnh lại thành ngày deploy nếu khác). Sổ pháp
lý `docs/legal-compliance.md`: §5 (kiểm soát email giao dịch), §6 R-09 ghi thêm ca này, §7 thêm hai câu
hỏi luật sư ở đầu spec, §9 lịch sử; chạy `node .claude/skills/legal-compliance/build-html.mjs`.

## 10. Tiêu chí chấp nhận

1. Bất biến phase ↔ `graceCutoff` đúng ở biên cuối ngày VN; `GRACE_LAST` gửi đúng ngày cuối.
2. Demo: hết `tierExpiresAt` ⇒ lượt cron kế hạ về Free; không có thông báo/nhắc ân hạn; banner/thẻ không
   hứa ân hạn; đăng nhập đầu sau hạn ⇒ có `tierStartedAt`.
3. Áp một đơn Ultra ⇒ đơn PENDING Premium của cùng user thành CANCELED; đơn của user khác, đơn cùng hạng
   / cao hơn không đổi.
4. 4 vai (D-213): admin không nhận nhắc/thông báo; giáo viên chủ khoá nhận; co-teacher và học sinh không
   bị ảnh hưởng bởi nhắc của chủ khoá; tier chủ khoá trong ân hạn vẫn mở cổng tới hết 23:59 giờ VN.
5. `/pricing`, `/account`, `/upgrade`, admin hiện đúng chữ ở `grace`; không còn ngày đã qua.
6. Email `EXPIRED` không có nút gia hạn, không `usage`; câu cuối đúng theo mốc.
7. Checkout `plan=free` ⇒ 400, không tạo `Order`.
8. Không migration. Không hạ `coverage-baseline.json`.
