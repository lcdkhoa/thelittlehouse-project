# Lề vở — đợt 5c-2: Sức khoẻ hệ thống, log ra file, đăng nhập vượt giới hạn thiết bị

- **Ngày:** 2026-11-13 · **Epic:** Lề vở (D-433) · **Nhánh:** `feat/le-vo-phase2-teacher-desk` (chồng tiếp, chỉ merge khi xong epic)
- **Đi sau:** 5c-1 (D-447), spec `2026-11-12-le-vo-phase5c1-admin-workspace-design.md`.
- **Mockup đã duyệt (owner 2026-11-13):** `docs/superpowers/specs/assets/2026-11-11-le-vo-phase5/admin-health.html`
  (khung A–E). CSS đầu file là số đo chốt, dùng chung token với `admin-templates.html`/`admin-overview.html`.
  Luật "UI bám sát mock" của owner áp dụng như 5c-1.

## 0. Quyết định của owner (nguyên văn ý, 2026-11-13)

| #   | Quyết định                                                                                                                                                                                                                                                                                                                      |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Mục đích: xem hệ thống chạy thế nào, và **dev xem được log** để kiểm khi có lỗi — không phải SSH vào máy Oracle.                                                                                                                                                                                                                |
| 2   | **Không ghi log thường vào DB** ("sao chịu nổi").                                                                                                                                                                                                                                                                               |
| 3   | **Không ghi lỗi vào DB.** Lý do: ai biết lỗi được ghi vào DB thì spam lỗi để đánh DB. Lỗi và log thường ghi ra **file**, tách `error.log` / `app.log`; admin đọc qua API.                                                                                                                                                       |
| 4   | Log nằm trên **ổ Block Volume riêng** của Oracle (giống mount disk của Azure), mount vào container.                                                                                                                                                                                                                             |
| 4b  | **Cập nhật 4 (2026-11-13):** máy đo thật có boot volume 150 GB, còn trống 106 GB ⇒ **không** tạo Block Volume (thêm 50 GB là chạm trần miễn phí 200 GB); log vào `/var/log/littlehouse` trên boot volume, bind vào container.                                                                                                   |
| 8b  | **Cập nhật 8 (2026-11-13):** tín hiệu đếm **số thiết bị khác nhau**, không đếm IP ("limit theo session là theo thiết bị"). Thiết bị nhận ra bằng **mã thiết bị ngẫu nhiên** cấp qua cookie (owner chọn cách 2 thay vì fingerprint trình duyệt, vì hai máy cùng cấu hình — nhất là iPhone — cho cùng một fingerprint). Xem §5.4. |
| 5   | Ba thứ nhỏ kẻ tấn công không tự sinh được **được để trong DB**: trạng thái Đã sửa/Bỏ qua, lượt chạy cron, sự kiện đăng nhập.                                                                                                                                                                                                    |
| 6   | **Email** cho lỗi quan trọng (500) và cho sự cố sức khoẻ hệ thống. Còn lại mở admin xem.                                                                                                                                                                                                                                        |
| 7   | Có đánh dấu **Đã sửa**; lỗi đã sửa mà xuất hiện lại ⇒ **Tái phát**, báo email lại.                                                                                                                                                                                                                                              |
| 8   | "≥3 IP" phục vụ cả hai: bắt **dùng chung tài khoản** (chính) và tài khoản bị chiếm. **Ngưỡng = `device_limit` của gói**: trong giới hạn thì không sao.                                                                                                                                                                          |
| 9   | Admin có quyền **đăng xuất mọi thiết bị** và **gửi cảnh báo** cho chủ tài khoản.                                                                                                                                                                                                                                                |
| 10  | UI: **một** mục rail "Sức khoẻ hệ thống" với **3 tab** Tổng quan · Lỗi · Log (không tách mục rail riêng). Mock v2 "ok rồi".                                                                                                                                                                                                     |
| 11  | Sentry dùng sau: chuyển được bằng **một chỗ** (seam `reportError`) — kế thừa quyết định 5c-1 #5.                                                                                                                                                                                                                                |

## 1. Mục tiêu · không làm · phản mục tiêu

**Mục tiêu**

1. Một seam `reportError` + `logEvent` duy nhất; mọi lỗi phía server đi qua nó, ghi ra file JSON-lines.
2. Trang `/admin/health` (3 tab) đọc file log qua API admin: lỗi gộp theo dấu vân tay, log thường lọc được, chi tiết một lỗi đủ để sửa không cần SSH.
3. Cron `health-check` 15 phút: kiểm DB, ổ log, cron hỏng/quá giờ; gửi email sự cố + email bản tin lỗi 500 mới/tái phát.
4. Ghi sự kiện đăng nhập; tín hiệu "Đăng nhập vượt giới hạn thiết bị (24 giờ)"; hai hành động admin.
5. Thay khung chừa chỗ "Lỗi hệ thống" trên trang Hôm nay (5c-1) bằng số thật.

**Không làm (đợt này)**

- Lỗi phía trình duyệt (client JS). Để Sentry sau.
- Ghi mỗi request thành công. Log thường chỉ ghi **sự kiện có nghĩa** (§3.3).
- Tự khoá / tự đăng xuất tài khoản vượt giới hạn. App chỉ báo; admin quyết.
- Chạy nhiều container / gom log nhiều máy (lúc đó chuyển Sentry).
- Đọc log của Docker hay của host. App chỉ đọc file **nó tự ghi**.

**Phản mục tiêu — làm thế này là hỏng dù chạy được**

- Đường xử lý lỗi (hot path) chạm DB hoặc gửi email. Một request lỗi chỉ được phép **ghi nối một dòng vào file**.
- Spam lỗi làm đầy ổ hệ điều hành, làm ngập hộp thư, hoặc làm chậm DB dùng chung.
- Ghi log làm sập/treo request (ổ đầy, thư mục không tồn tại, mất quyền ghi).
- Log chứa bí mật: body request, cookie, header `authorization`, token/mã trong query.
- Email báo trùng liên tục cho cùng một sự cố.

## 2. Kiến trúc log

### 2.1 Seam

Một module server-only (gợi ý `src/lib/observability/`; tên file do người lập plan đặt) export:

- `reportError(error: unknown, ctx: ErrorContext): void` — mức `error` (hoặc `warn` qua `ctx.level`).
  `ErrorContext` tối thiểu: `source` (`"api" | "render" | "cron" | "email" | "auth" | "payment" | "admin"`), `route?`, `method?`,
  `status?`, `userId?`, `requestId?`, `level?: "error" | "warn"`.
- `logEvent(level: "info" | "warn", source, message, fields?)` — log thường.
- **Không bao giờ ném, không bao giờ `await` từ phía gọi**, không chạm DB, không gửi email. Ghi file thất bại ⇒ nuốt lỗi,
  rơi về `console.*` (stdout). Ngoài file, mọi dòng **vẫn in ra stdout** như hiện nay (log Docker không mất).
- Sentry sau này: chỉ đổi phần thân của `reportError`. Không chỗ nào khác import thư viện log trực tiếp.

### 2.2 Chỗ cắm (bắt buộc đợt này)

| Nơi                                                                                   | Ghi gì                                                                                                                                                                                                         |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `handleApiError` (`src/lib/api-helpers.ts:141`, nhánh rơi xuống 500)                  | `reportError(..., { source, status:500, route: context })` thay `console.error`; `source` = `"cron"` khi `context` là route `/api/cron/…`, còn lại `"api"`. 4xx **không** ghi lỗi. Ngữ cảnh request: xem §2.6. |
| `onRequestError` trong `src/instrumentation.ts` (hook Next.js, file đã có `register`) | Lỗi render RSC/route ngoài `handleApiError`, `source:"render"`. Người lập plan **đọc `node_modules/next`** để xác nhận chữ ký hook ở Next 16 trước khi viết.                                                   |
| Wrapper cron (§4.1) cho 5 cron hiện có + `health-check`                               | `info` bắt đầu/kết thúc + kết quả; lỗi ⇒ `reportError(source:"cron")`.                                                                                                                                         |
| `sendEmail` (`src/lib/email/index.ts:35`)                                             | `info` đã gửi (template, người nhận che `k***@…`); thất bại ⇒ `reportError(source:"email")`, **giữ nguyên** hành vi ném/không ném hiện có.                                                                     |
| Hook `session.create.after` (`src/lib/auth-server.ts:272`)                            | `info` đăng nhập thành công (§5.1).                                                                                                                                                                            |
| Webhook/IPN thanh toán (`src/app/api/payments/**`)                                    | `info` nhận + kết quả; sai chữ ký/lỗi ⇒ `warn`/`error`.                                                                                                                                                        |
| `logAdminAction` (`src/lib/admin-audit.ts:17`)                                        | `info` thao tác admin (DB audit giữ nguyên).                                                                                                                                                                   |

Các `console.error` server-side khác (~37 file có `console.error`, gồm cả client) **không** bắt buộc chuyển ở đợt này; người lập plan
liệt kê những chỗ server-side đáng chuyển và để phần còn lại thành nợ.

### 2.3 File, xoay vòng, thư mục

- Hai file JSON-lines trong `LOG_DIR`: `error.log` (mức `error` + `warn`) và `app.log` (mức `info` + `warn`). Một dòng = một object
  `{ ts, level, source, msg, fp?, route?, method?, status?, userId?, requestId?, version, ua?, stack?, fields? }`.
- **Xoay theo dung lượng**: mỗi file tối đa **10 MB**, giữ **5** bản cũ (`error.log.1` … `.5`) ⇒ trần cứng ~60 MB/loại, dù spam bao
  nhiêu. Spam chỉ đẩy dòng cũ ra ngoài.
- `LOG_DIR` không đặt, không tồn tại, hoặc không ghi được ⇒ app chạy bình thường, chỉ ghi stdout; trang Tổng quan báo ô "Ổ log" đỏ.
- Một container, một tiến trình ghi (đúng hiện trạng Oracle). Thư viện log mới: chỉ thêm nếu người lập plan chỉ ra lý do; module tự
  viết nhỏ là chấp nhận được.
- `version` = `process.env.NEXT_PUBLIC_APP_VERSION` (cùng nguồn với `/api/health`).

### 2.4 Che dữ liệu (redaction) — bắt buộc, có test

- Không ghi: body request, cookie, header `authorization`/`cookie`.
- Query: giá trị của khoá chứa `token|share|secret|key|code|signature|password` ⇒ `***`.
- Email trong `msg`/`fields` ⇒ `k***@domain`. IP **ghi đủ** (admin cần để phán đoán dùng chung).
- Cắt: `msg` ≤ 1 KB, `stack` ≤ 8 KB, cả dòng ≤ 16 KB.

### 2.5 Dấu vân tay (fingerprint)

`fp = hash(source + error.name + msgChuẩnHoá + khungStackĐầuTiênTrongApp)`:

- Chuẩn hoá thông báo: số ⇒ `#`; cuid/uuid/hex dài ⇒ `:id`; chuỗi trong nháy ⇒ `"…"`. Mục đích: kẻ tấn công gửi dữ liệu khác nhau
  không tạo ra vô số dấu vân tay.
- Khung stack đầu tiên **trong `src/`** lấy `file + tên hàm`, **không lấy số dòng** (số dòng đổi qua mỗi bản, làm mất "Tái phát").

### 2.6 Ngữ cảnh request của một lỗi 500 (sau builder check)

Hiện `handleApiError(error, context)` chỉ nhận một chuỗi; app không có request id; `src/proxy.ts` không chạy cho `/api`. Chốt:

- `handleApiError` nhận thêm tham số **tuỳ chọn** `req?: Request`. Plan chuyển **mọi** call site trong `route.ts` có sẵn biến request
  (việc cơ học, ~144 file) sang truyền `req`. Có `req` ⇒ ghi `method`, URL đã che (§2.4), `requestId`, user agent.
- `requestId` = header `cf-ray` của Cloudflare (mỗi request một mã, tra được cả trên Cloudflare); không có ⇒ bỏ trống.
- **Không ghi `userId` cho lỗi API/render**: lấy được nó phải đọc phiên (Redis/DB) ngay trên đường lỗi — trái phản mục tiêu. Hệ quả
  so với mock: bỏ "N người dùng" ở bảng Lỗi và dòng "Người dùng → hồ sơ" ở chi tiết lỗi. `userId` vẫn có ở các sự kiện tự biết user
  (đăng nhập, thao tác admin).
- Lỗi render (`onRequestError`) lấy `method`/`path`/header từ tham số của hook.

## 3. Đọc log — API và trang `/admin/health`

### 3.1 API (chỉ admin; teacher/student ⇒ 403, khách ⇒ 401)

- `GET /api/admin/health/errors?status=&q=&source=` — đọc `error.log*` (mới → cũ), gộp theo `fp`: `count`, `firstSeen`, `lastSeen`,
  số `userId` khác nhau, mẫu mới nhất, đếm theo giờ 24 giờ qua; trộn trạng thái từ bảng `ErrorIssue` (§4.2).
- `GET /api/admin/health/errors/[fp]` — chi tiết một dấu vân tay.
- `PATCH /api/admin/health/errors/[fp]` — `{ status: "RESOLVED" | "IGNORED" | "OPEN" }`, ghi `logAdminAction`.
- `GET /api/admin/health/logs?level=&q=&from=&to=&cursor=` — đọc `app.log*` + `error.log*`, mới nhất trước, trang 200 dòng, "Tải cũ hơn"
  bằng `cursor`.
- `POST /api/admin/health/check` — nút "Kiểm lại ngay": chạy các kiểm tra live (DB ping, ổ log) và trả kết quả; **không** gửi email.
- Hiệu năng: ở trần 60 MB/loại, mỗi request ≤ 2 giây trên máy Oracle. Được cache theo `(size, mtime)` của file. Không đọc cả file vào
  một chuỗi nếu tránh được (đọc ngược theo khối).

### 3.2 Trạng thái hiển thị của một lỗi

| Dữ liệu                                 | Hiển thị     | Email bản tin?                                                     |
| --------------------------------------- | ------------ | ------------------------------------------------------------------ |
| Không có hàng `ErrorIssue`, hoặc `OPEN` | **Mới**      | Có, lần đầu thấy                                                   |
| `RESOLVED` và `lastSeen` ≤ `resolvedAt` | **Đã sửa**   | Không                                                              |
| `RESOLVED` và `lastSeen` > `resolvedAt` | **Tái phát** | Có, một lần mỗi lần tái phát (kèm "sửa ở bản X, tái phát ở bản Y") |
| `IGNORED`                               | **Bỏ qua**   | Không                                                              |

Lọc nhanh của tab Lỗi: **Cần xem** (Mới + Tái phát) · Đã sửa · Bỏ qua · Tất cả. Badge đỏ trên rail và trên tab = số Cần xem có
`lastSeen` trong 24 giờ. Badge tính từ cache, hỏng ⇒ 0 (giữ khuôn try/catch của `getAdminBadges` ở `src/app/admin/layout.tsx`).

### 3.3 Log thường ghi những gì

Chỉ: cron (bắt đầu/kết thúc/kết quả), đăng nhập thành công, gửi email, thanh toán/IPN, thao tác admin, cảnh báo chậm/bất thường ở chỗ
code đã bắt sẵn. **Không** ghi từng request.

### 3.4 Trang (khớp mock `admin-health.html`)

- Rail: mục "Sức khoẻ hệ thống" trong nhóm Hệ thống (`src/components/AppShell/admin-nav-items.ts`, sau "Nhật ký quản trị"), badge đỏ (§3.2).
- `/admin/health` có tab `?tab=` giữ trên URL (khuôn tab của 5c-1): **Tổng quan** (mặc định) · **Lỗi** · **Log**.
- **Tổng quan** (khung A): dải trạng thái xanh/đỏ + sự cố gần nhất; 4 ô Ứng dụng (version, uptime) · Cơ sở dữ liệu (ms) · Ổ log
  (dung lượng đã dùng / còn, ghi được) · Lỗi 24 giờ; bảng Cron (chạy lần cuối trên lề đỏ, cron + mô tả, lịch, kết quả chip, thời lượng,
  lần chạy kế); nút "Kiểm lại ngay".
- **Lỗi** (khung B): thanh công cụ 5a (lọc nhanh, ô tìm, Bộ lọc nguồn); bảng (lần cuối, lỗi + route + số người dùng, nguồn, số lần,
  lần đầu, trạng thái, 👁 + ⋯ "Đánh dấu đã sửa / Bỏ qua / Mở lại" dùng `RowActionsMenu`). "Lần đầu" ngoài phần log còn giữ ⇒ "trước dd/MM".
- **Chi tiết lỗi** `/admin/health/errors/[fp]` (khung 3 của bản v1 trong cùng file, giữ nguyên): dải nhận diện + 2 nút; mẫu mới nhất
  (thời điểm, request đã che, request id, người dùng → link hồ sơ, trình duyệt, bản chạy); biểu đồ cột theo giờ 24 giờ; stack ẩn dòng
  `node_modules`; ghi chú "không lưu body/cookie/token".
- **Log** (khung C): lọc mức Tất cả / Info+ / Cảnh báo+ / Lỗi; ô tìm (chữ, request id); khoảng thời gian; Làm mới; dòng monospace,
  bấm mở ngữ cảnh JSON + link "mở lỗi đã gộp" / "lọc theo request id"; "Tải cũ hơn".
- 390px: trang không tràn ngang; bảng/log cuộn ngang **bên trong** khung (khuôn 5c-1).
- i18n vi + en cho mọi chữ; chữ hành động kèm icon.

## 4. Dữ liệu trong DB (migration viết tay, `db:migrate:deploy` do owner chạy)

### 4.1 `CronRun` — mỗi lượt chạy cron một dòng

`id, name, startedAt, finishedAt?, ok Boolean?, durationMs?, summary Json?, error String? (≤ 1 KB, đã che)`, index `(name, startedAt)`.

- Wrapper `withCronRun(name, fn)` bọc **cả 5 route cron hiện có** + `health-check`: tạo dòng lúc bắt đầu, cập nhật lúc xong. Giữ nguyên
  xác thực `CRON_SECRET` và payload trả về của từng route. Ghi `CronRun` thất bại ⇒ cron vẫn chạy (chỉ `reportError`).
- **Lịch là dữ liệu code**: một registry `{ name, mô tả i18n, lịch }` khớp `deploy/crontab.oracle`. **Test đọc file crontab và so với
  registry** — lệch là đỏ (tránh "quá giờ" báo sai khi ai đó sửa crontab).
- "Quá giờ": `now − startedAt lần cuối > chu kỳ + ân hạn` (ân hạn: 15 phút cho cron 10–15 phút; 1 giờ cho cron hằng ngày). "Hỏng":
  lượt cuối `ok=false`, hoặc treo (`finishedAt` null quá 30 phút).
- **`ok` lấy từ mã HTTP route trả về** (2xx ⇒ `true`), vì không cron nào ném ra ngoài: `subscriptions`/`demo-accounts` tự bắt lỗi và trả
  500 JSON; ba cron còn lại đi qua `handleApiError`. Wrapper **không** tự `reportError` cho lượt hỏng (lỗi đã được `handleApiError`/route
  ghi, tránh ghi đôi); wrapper chỉ ghi `logEvent` info + cập nhật `CronRun` (lấy `error` từ body JSON nếu có).
- Lỗi lẻ bị nuốt bên trong cron (`media-purge` ở các `catch` từng mục, ~`route.ts:68/120/147`) ⇒ thêm `reportError(source:"cron", level:"warn")`
  tại đúng các `catch` đó, và route trả thêm số mục lỗi để bảng Cron hiện chip "Thành công · N mục lỗi" (cam). Lượt vẫn `ok=true`.
- Cron hỏng được báo bằng **email sự cố** (§6.2), không vào bản tin lỗi 500.

### 4.2 `ErrorIssue` — trạng thái do admin đặt

`fingerprint @id, status (OPEN | RESOLVED | IGNORED), resolvedAt?, resolvedVersion?, updatedById, updatedAt`, cộng
`lastNotifiedAt?`/`lastNotifiedSeen?` nếu người lập plan cần cho §6.2. Chỉ admin ghi (qua PATCH) và cron `health-check` ghi (đánh dấu
đã báo). **Đường lỗi không bao giờ ghi bảng này.**

### 4.3 `LoginEvent` — mỗi lần đăng nhập thành công một dòng

`id, userId (FK User, onDelete Cascade), createdAt, ip String?, userAgent String?, method String`
(`password | google | magic-link | email-verification | one-time-token | other` — magic link có ở `LoginForm.tsx:77` + plugin `magicLink`;
xác minh email tự đăng nhập vì `autoSignInAfterVerification: true`), index `(userId, createdAt)` và `(createdAt)`.

- `ip` lấy từ `session.ipAddress` của Better Auth. Better Auth ghi `""` khi không xác định được IP
  (`node_modules/better-auth/dist/db/internal-adapter.mjs:275`) ⇒ lưu `null`. IPv6 bị Better Auth rút về **tiền tố /64** (mặc định
  `ipv6Subnet` 64) — **chấp nhận**: một thiết bị IPv6 đổi địa chỉ trong cùng /64 không bị đếm thành nhiều nơi. UI ghi rõ "/64" khi là IPv6.

### 4.4 Index và dọn dẹp

- Thêm `@@index([createdAt])` cho `User` (nợ 5c-1: đếm đăng ký 7/30 ngày + danh sách đăng ký gần đây). Không thêm index khác cho `User`
  (211 dòng; đo lại khi lớn).
- `health-check` xoá `CronRun` và `LoginEvent` cũ hơn **30 ngày** (xoá theo lô, có `take`).

## 5. Đăng nhập vượt giới hạn thiết bị

### 5.1 Ghi sự kiện

- Trong hook `session.create.after` (chạy được cả khi phiên nằm ở Redis — hook đã dùng `internalAdapter` vì lý do này), sau phần đá phiên
  cũ: ghi `LoginEvent` (ip, userAgent, method) + `logEvent("info","auth",…)`. **Bỏ qua** khi `impersonatedBy` có giá trị (khuôn D-343 ngay
  dưới trong cùng hook). Ghi thất bại ⇒ đăng nhập vẫn thành công.
- `method`: suy từ `ctx.path` của endpoint; người lập plan đọc `node_modules/better-auth` để lấy đúng các path (email, callback OAuth,
  one-time-token) — không đoán.
- **IP thật:** app đứng sau Cloudflare tunnel (`cloudflared` trong `docker-compose.yml`). Người lập plan đọc cách Better Auth lấy IP
  (`advanced.ipAddress`) trong `node_modules`, đặt header phù hợp (ứng viên `cf-connecting-ip`, rồi `x-forwarded-for`). Lưu ý cấu hình
  này **cũng đổi khoá rate-limit** của Better Auth (hiện có thể đang dùng chung một bucket — cảnh báo ở
  `node_modules/better-auth/dist/api/rate-limiter/index.mjs:245`). Controller xác minh trên production sau deploy: `LoginEvent.ip` không
  phải `127.0.0.1`/`172.*`.

### 5.2 Tín hiệu

- Một tài khoản bị đánh dấu khi **số IP khác nhau trong `LoginEvent` 24 giờ qua > `device_limit`** của gói hiện hiệu lực
  (`effectiveTier` + `getLimitForTier(tier, FEATURES.DEVICE_LIMIT)`, đúng cách hook đang tính). Loại: role `admin`, tài khoản `isDemo`,
  `ip` null.
- Trang Hôm nay: **thêm tín hiệu mới** "Đăng nhập vượt giới hạn thiết bị (24 giờ)" vào thẻ Dấu hiệu bất thường (dòng "≥ 3 IP" chỉ có
  trong mock, 5c-1 đã dời và **không có trong code** — đây là key i18n + truy vấn + test mới, không phải đổi tên), có số;
  dòng phụ liệt kê tối đa 5 tài khoản (trả phí trước, rồi nhiều IP hơn trước), mỗi tên link tới `/admin/users/[id]?tab=devices`.
- Chỉ đọc cửa sổ 24 giờ (index `createdAt`); không quét cả bảng.

### 5.3 Tab "Thiết bị" của chi tiết người dùng (khung E)

Tab `devices` **đã có** (danh sách phiên đang mở, `UserActionsPanel.tsx:38`). Đợt này thêm vào chính tab đó (đổi nhãn thành "Thiết bị &
đăng nhập"), không thêm tab mới:

- Hộp cảnh báo (khi vượt): "N IP khác nhau trong 24 giờ, vượt giới hạn M thiết bị của gói X" + "Cảnh báo gần nhất: …".
- **Gửi cảnh báo** — `POST /api/admin/users/[id]/login-warning`: gửi email mẫu cố định vi/en + tạo thông báo trong app
  (`createTransactionalNotification`, `src/lib/notifications.ts:233`). Nội dung: tài khoản đăng nhập từ N nơi, vượt giới hạn gói; nếu
  không phải bạn, đổi mật khẩu. Tối đa **một lần / 24 giờ / tài khoản** (lần hai ⇒ 409, hiện lỗi tầng 2). Ghi `logAdminAction`
  (`action: "login_warning"`); "Cảnh báo gần nhất" đọc từ Nhật ký quản trị, không thêm cột.
- **Đăng xuất mọi thiết bị** — `POST /api/admin/users/[id]/sessions/revoke-all` dùng `auth.api.revokeUserSessions` (có trong
  `node_modules/better-auth/dist/plugins/admin/admin.mjs:80`). Ghi `logAdminAction`. Tắt khi `isSelf` (khuôn của khoá tài khoản).
  Route `sessions/revoke` (thu hồi một phiên) giữ nguyên.
- Cả hai mở hộp xác nhận; nút có `loading`; lỗi theo 3 tầng.
- Bảng **Lịch sử đăng nhập** 30 ngày: lúc (lề đỏ), IP, thiết bị (rút từ user agent), cách đăng nhập.

### 5.4 Mã thiết bị (cập nhật 2026-11-13, thay phần "đếm IP" ở §5.2–5.3)

- **Cấp mã:** `src/proxy.ts` (chạy cho mọi trang, không chạy cho `/api`) đặt cookie `lh_did` khi request chưa có: giá trị
  `crypto.randomUUID()`, `httpOnly`, `secure` khi production, `sameSite: "lax"`, `path: "/"`, `maxAge` 400 ngày (trần của Chrome).
  Có rồi thì không đổi. Trang đăng nhập đi qua proxy nên cookie có trước lần đăng nhập đầu; callback Google là điều hướng GET cấp cao
  nên cookie `lax` vẫn được gửi.
- **Ghi:** `LoginEvent` thêm cột `deviceId String?`. Hook `session.create.after` đọc cookie `lh_did` từ header của request endpoint
  (đọc trong `node_modules/better-auth` cách lấy header từ `ctx`), chỉ nhận chuỗi khớp dạng UUID (≤ 36 ký tự), sai ⇒ `null`.
  Migration `20261113120000_system_health` **chưa chạy ở đâu** ⇒ sửa thẳng file đó, không thêm migration mới.
- **Đếm:** khoá thiết bị = `deviceId` nếu có; không có (app di động `expo`, cookie bị chặn) ⇒ `"ua:" + userAgent`; cả hai rỗng ⇒ bỏ qua.
  Đánh dấu khi **số khoá thiết bị khác nhau trong 24 giờ > `device_limit`** của gói. Vẫn loại admin, demo, impersonate.
- **Hiển thị:** tín hiệu Hôm nay đổi chữ thành "N thiết bị"; hộp cảnh báo ở tab Thiết bị: "N thiết bị khác nhau trong 24 giờ (M IP), vượt
  giới hạn L thiết bị của gói X"; bảng lịch sử thêm cột Thiết bị = `describeUserAgent(ua)` + 6 ký tự đầu của mã. Email cảnh báo nói
  "N thiết bị" thay "N nơi". IP vẫn ghi và vẫn hiện.
- **Giới hạn đã biết:** xoá dữ liệu trình duyệt / tab ẩn danh ⇒ mã mới ⇒ tính là thiết bị mới (báo dư, không bỏ sót). Mã là chuỗi
  ngẫu nhiên, không suy ra từ phần cứng; giữ trong DB 30 ngày như `LoginEvent`.
- Giá trị `device_limit` thật (đọc DB 2026-11-13): free 1, premium 3, ultra 3.

## 6. Cron `health-check` và email

### 6.1 Cron

`GET /api/cron/health-check`, `CRON_SECRET`, bọc `withCronRun`, lịch **mỗi 15 phút** (thêm dòng vào `deploy/crontab.oracle` — owner cho
phép implementer sửa **file** này, 2026-11-13; luật "không đụng `deploy/*`" là về **nhánh**, vẫn giữ nguyên). Mỗi lượt:
DB ping (đo ms) · ổ log (ghi thử, dung lượng) · cron hỏng/quá giờ (§4.1) · quét `error.log` từ lượt trước để tìm lỗi 500 Mới/Tái phát ·
gửi email · dọn dữ liệu cũ (§4.4). Kết quả lưu vào `summary` của chính lượt `CronRun` đó (trang Tổng quan và khung Hôm nay đọc từ đây).

### 6.2 Email — gửi từ cron, **không** gửi từ đường lỗi

- **Người nhận:** biến môi trường `ALERT_EMAILS` (danh sách, phân cách dấu phẩy) — không đọc DB, để vẫn gửi được khi DB chết. Thiếu biến
  ⇒ không gửi, trang Tổng quan ghi "chưa cấu hình email cảnh báo".
- **Sự cố sức khoẻ** (DB không trả lời, ổ log không ghi được, cron hỏng, cron quá giờ): một email khi **mở** sự cố, một email khi **đóng**
  ("đã ổn lại"). Tập sự cố đang mở lưu trong `summary` của lượt `health-check` trước; DB chết ⇒ giữ trong bộ nhớ tiến trình (restart có thể
  gửi lặp một lần — chấp nhận).
- **Bản tin lỗi:** gom mọi lỗi 500 (`source` api/render) **Mới** hoặc **Tái phát** kể từ lượt trước vào **một** email (tối đa 10 lỗi, kèm
  link chi tiết); `IGNORED` không vào. Mỗi dấu vân tay chỉ vào bản tin một lần cho mỗi lần Mới/Tái phát.
- Trần cứng: tối đa **1 email bản tin / lượt** và **6 email sự cố / giờ** ⇒ spam lỗi không thành spam email. Độ trễ báo lỗi ≤ 15 phút.
- Mẫu email vi/en qua `src/lib/email/templates.ts`.
- **Giới hạn đã biết (owner chọn chấp nhận, 2026-11-13):** nếu chính `health-check` không chạy (crond dừng, quên cài lại crontab sau
  deploy) thì không có email nào. Dấu hiệu duy nhất là dòng `health-check` "Quá giờ" + dải đỏ khi mở `/admin/health`. Không dùng dịch vụ
  dead-man bên ngoài ở đợt này.

### 6.3 Trang Hôm nay — khung "Hệ thống" (khung D)

Thay khung kẻ gạch `admin.overview.systemErrors.*` (`AdminOverviewView.tsx:~1102`) bằng thẻ "Hệ thống": DB/ổ log/email cảnh báo (ổn
hay không) · Cron hỏng/quá giờ (số + tên) · Lỗi cần xem (số mới + tái phát), link "Sức khoẻ hệ thống →". Dữ liệu từ lượt `health-check`
cuối + cache lỗi; hỏng ⇒ thẻ hiện "chưa đọc được", trang vẫn sống.

## 7. Bảo mật, vai trò

- Mọi API mới dưới `/api/admin/**` qua `requireAdmin`/`requirePermission`; test 401 (khách) / 403 (student, teacher, co-teacher) / 200 (admin).
- Đường dẫn file đọc chỉ trong `LOG_DIR`, tên file cố định — không nhận tên file từ query (chặn path traversal).
- `PATCH` trạng thái lỗi, gửi cảnh báo, đăng xuất mọi thiết bị: ghi Nhật ký quản trị.
- Admin bypass tier không liên quan ở đây; tín hiệu loại role admin (§5.2).

## 8. Test và cổng

- Theo `CLAUDE.md`: file mới trong `src/lib`, `src/app/api/**` có `.test.ts`; component có logic có `.test.tsx`; ~70% code mới.
- Bắt buộc có test hành vi cho: chuẩn hoá + dấu vân tay (hai thông báo chỉ khác id ⇒ cùng `fp`; khác số dòng ⇒ cùng `fp`); redaction
  (§2.4, từng khoá); xoay vòng (vượt 10 MB ⇒ `.1`, không quá 5 bản); `LOG_DIR` hỏng ⇒ không ném; gộp + trạng thái §3.2 (đủ 4 hàng bảng);
  quá giờ/hỏng/treo; registry khớp `deploy/crontab.oracle`; tín hiệu (free 2 / premium 5 thiết bị, đúng ngưỡng `>`, loại admin/demo/
  impersonate/ip null); giới hạn 1 cảnh báo/24 giờ; revoke-all chặn `isSelf`; email: không gửi khi `IGNORED`, một bản tin cho nhiều lỗi,
  không gửi lại sự cố đang mở, gửi email đóng; RBAC đủ vai.
- Controller đột biến từng test mới (chạy `TZ=UTC` cho phần giờ). Cổng: typecheck, lint, test:i18n, test:style-literals,
  test:input-labels, toàn bộ vitest, build. Không đụng file chịu lực layout ⇒ `test:layout` chạy như kiểm hồi quy, không bắt buộc ghi số đo.
- Trình duyệt thật (controller): 3 tab + chi tiết lỗi + tab Thiết bị ở 1280 và 390px, không tràn ngang; so cạnh nhau với mock.

## 9. Việc của owner khi deploy (checklist, spec không tự làm)

1. **Không tạo Block Volume** (cập nhật 2026-11-13, sau khi đo máy thật): boot volume đã 150 GB ⇒ thêm 50 GB (mức nhỏ nhất OCI) là chạm
   đúng trần miễn phí 200 GB; `df -h /` cho thấy còn trống 106 GB, còn log có trần cứng ~120 MB nhờ xoay vòng ⇒ ổ riêng không đem lại gì.
   Log ghi vào thư mục trên boot volume.
2. Trên VM: `sudo mkdir -p /var/log/littlehouse && sudo chown 1001:1001 /var/log/littlehouse` (user `nextjs` uid 1001 trong `Dockerfile:51`).
3. `.env.local` trên máy: `LOG_DIR=/app/logs`, `ALERT_EMAILS=…`.
4. `docker-compose.yml` (code đợt này sửa): bind `/var/log/littlehouse:/app/logs` cho service `app`.
5. Chạy migration: `npm run db:migrate:deploy` (deploy **không** tự chạy migration).
6. Cài lại crontab từ `deploy/crontab.oracle` (deploy **không** tự cài crontab) để có dòng `health-check`.
7. Sau deploy: đăng nhập thử, controller kiểm `LoginEvent.ip` là IP thật; mở `/admin/health` thấy ô "Ổ log" xanh.

## 10. Quyết định của người viết spec (owner kiểm khi đọc)

1. **Email lỗi 500 gửi từ cron 15 phút** dưới dạng bản tin, không gửi ngay lúc lỗi — để đường lỗi không chạm DB/email (quyết định #3 của
   owner). Đổi lại: trễ tối đa 15 phút.
2. **Người nhận email = biến `ALERT_EMAILS`**, không phải "mọi tài khoản admin" như đã nói lúc brainstorm — vì khi DB chết thì không đọc
   được danh sách admin.
3. Lịch sử đăng nhập + 2 nút đặt trong tab **"Thiết bị" đã có** (đổi nhãn "Thiết bị & đăng nhập"), không thêm tab "Đăng nhập" như mock E.
4. Tín hiệu vượt giới hạn **loại tài khoản demo** (dùng chung theo thiết kế marketing) và admin.
5. Trên trang Hôm nay, tín hiệu liệt kê tối đa 5 tài khoản ngay trong thẻ, không làm bộ lọc mới cho trang Người dùng.
6. Chỉ thêm index `User.createdAt`; các index khác của `User` vẫn là nợ.
7. Cảnh báo cho người dùng dùng mẫu cố định, tối đa 1 lần / 24 giờ / tài khoản.
8. Mock ghi "Giữ 30 ngày" cho log file là **sai**: file log giữ theo **dung lượng** (10 MB × 6), không theo ngày. 30 ngày chỉ áp cho
   `CronRun`/`LoginEvent` trong DB.
9. Ô "Gửi email" của mock v1 được thay bằng ô "Ổ log" (mock v2); lỗi gửi email hiện ở tab Lỗi với nguồn "Email".
10. Lỗi API/render **không ghi người dùng** (§2.6) ⇒ bỏ cột "N người dùng" và dòng "Người dùng" ở chi tiết lỗi so với mock. Request id = `cf-ray`.
11. Cron "Hỏng" = route trả mã ngoài 2xx; lỗi lẻ bên trong `media-purge` hiện thành chip cam "N mục lỗi" + dòng cảnh báo ở tab Lỗi (§4.1).
12. IPv6 đếm theo tiền tố /64 (mặc định Better Auth).

## 11. Để lại cho người lập plan

Tên file/module; cách đọc ngược file và cache; hình dạng chính xác `summary` của `health-check`; chia task; cách parse user agent (không
thêm thư viện nếu regex đơn giản đủ); vị trí chính xác các `logEvent` ở thanh toán.
