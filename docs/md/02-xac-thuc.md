# 2. Xác thực (Authentication — Better Auth)

> Toàn bộ đăng ký/đăng nhập/phiên đăng nhập/xác thực email/giới hạn thiết bị của Littlehouse chạy trên thư viện **Better Auth**, cấu hình ở `src/lib/auth-server.ts`.

## Vai trò trong hệ thống

Xác thực (authentication — "bạn là ai") là lớp nền cho hai lớp phía trên:

- **RBAC** (`src/lib/auth.ts`, xem `03-phan-quyen-rbac.md`) — dùng `role` lấy từ session để quyết định "bạn được làm gì".
- **Entitlements/tier** (`src/lib/entitlements.ts`, xem `06-goi-cuoc-va-tinh-nang.md`) — dùng `tier`/`tierExpiresAt` lấy từ session để quyết định "gói cước của bạn mở khoá tính năng nào". `role` và `tier` là hai trục độc lập, cùng nằm trên bản ghi `User` nhưng được set bởi hai đường khác nhau (role: signup/`/api/account/role`; tier: billing — `applySubscriptionForOrder`, admin API).

Toàn site là **login-only** (trừ `/`, `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/verify-email`, `/link-device`, `/payment/result`) — mọi route khác (`/courses`, `/account`, `/teach/*`, …) bắt buộc có phiên đăng nhập hợp lệ.

## Model / Schema liên quan

Bảng thuộc schema `littlehouse` (`prisma/schema.prisma`), đúng shape Better Auth yêu cầu:

| Model                                             | Field quan trọng                                                                                                                                                                                        | Ghi chú                                                                                                                       |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------- |
| `User` (`prisma/schema.prisma:32`)                | `id, name, email (unique), emailVerified, image, username, phone, dateOfBirth, gender, role: String? @default("student"), tier: String? @default("free"), tierExpiresAt, banned, banReason, banExpires` | `role`/`tier` là 2 cột tách biệt — không phải enum cứng ở DB (kiểm soát giá trị bằng code, không phải Prisma enum).           |
| `Account` (`prisma/schema.prisma:190`)            | `userId, providerId ("credential"                                                                                                                                                                       | "google"                                                                                                                      | "microsoft"), accessToken/refreshToken/idToken, password (hashed)`  | OAuth + credential trong cùng 1 bảng. |
| `Session` (`prisma/schema.prisma:211`)            | `userId, token (unique), expiresAt, ipAddress, userAgent, impersonatedBy`                                                                                                                               | `impersonatedBy` phục vụ admin-impersonation (xem `03-phan-quyen-rbac.md`). `ipAddress`/`userAgent` phục vụ liệt kê thiết bị. |
| `Verification` (`prisma/schema.prisma:228`)       | `identifier, value, expiresAt`                                                                                                                                                                          | Dùng chung cho email-verify, magic-link, reset-password token.                                                                |
| `DeviceLoginRequest` (`prisma/schema.prisma:737`) | `requestId (unique), pollSecret, status (PENDING→APPROVED→CONSUMED                                                                                                                                      | EXPIRED), token, approvedById, userAgent, ipAddress, expiresAt`                                                               | Hỗ trợ đăng nhập bằng QR (scan-to-approve), xem mục Luồng bên dưới. |

So với `docs/auth.md` §2: doc mô tả `role: Role @default(student)` (enum Prisma) — **đã lệch với code thật**, code hiện dùng `role: String? @default("student")` (không có Prisma enum `Role`), và có thêm các field `username/phone/dateOfBirth/gender/tier/tierExpiresAt/expiryReminderFor` chưa nằm trong doc gốc (được thêm ở giai đoạn billing sau). Coi code là nguồn sự thật.

## Luồng xử lý chính

### 2.1 Đăng ký + xác thực email

```mermaid
sequenceDiagram
    participant U as User (browser)
    participant SP as SignupPage
    participant BA as Better Auth (auth-server.ts)
    participant DB as Postgres
    participant E as Email adapter

    U->>SP: nhập name/email/password + chọn role (student/teacher)
    SP->>BA: authClient.signUp.email({..., intendedRole: role})
    BA->>BA: databaseHooks.user.create.before: đọc ctx.body.intendedRole, clamp -> "teacher" hoặc "student" (không bao giờ "admin")
    BA->>DB: tạo User (emailVerified=false) + Account (credential)
    BA->>E: sendVerificationEmail (adapter theo EMAIL_PROVIDER)
    BA->>DB: databaseHooks.user.create.after: gán CourseInvite theo email thành Notification (best-effort)
    BA-->>SP: KHÔNG có session (chưa verify)
    SP->>U: redirect /verify-email?email=...
    U->>E: click link xác thực trong mail
    BA->>DB: Verification record được dùng, emailVerified=true
    BA-->>U: autoSignInAfterVerification=true -> tự tạo session
```

Các bước với file:dòng cụ thể:

1. `src/app/signup/page.tsx:41-53` — form gọi `authClient.signUp.email({name, email, password, intendedRole: role, callbackURL: DEFAULT_ROUTE})`. Trường `role` thật bị plugin `admin()` chặn làm input đăng ký, nên UI gửi dưới tên tuỳ biến `intendedRole`.
2. `src/lib/auth-server.ts:115-122` — `databaseHooks.user.create.before`: đọc `ctx.body.intendedRole`; **kẹp (clamp)**: `requested === "teacher" ? "teacher" : "student"` — bất kỳ giá trị nào khác (kể cả cố tình gửi `"admin"`) đều rơi về `"student"`. Đây là điểm chặn duy nhất — vì đăng ký không trả session để gọi API xác thực sau đó, role phải được set ngay lúc tạo user.
3. `src/lib/auth-server.ts:126-144` — `databaseHooks.user.create.after`: quét `CourseInvite` theo email, tạo `Notification` (không chặn luồng đăng ký nếu lỗi).
4. `src/lib/auth-server.ts:191-198, 200-207` — `emailAndPassword.requireEmailVerification: true` + `emailVerification.sendOnSignUp: true, autoSignInAfterVerification: true`; cả `sendVerificationEmail` lẫn `sendResetPassword` gọi `sendEmail(...)` từ `src/lib/email/index.ts:35`.
5. `src/app/verify-email/page.tsx:14-37` — trang chờ xác thực, có nút "gửi lại" gọi `authClient.sendVerificationEmail`.
6. `src/app/login/page.tsx:55-61` — khi đăng nhập mà email chưa verify, Better Auth trả lỗi `EMAIL_NOT_VERIFIED`, UI điều hướng lại `/verify-email`.
7. `POST /api/account/role` (`src/app/api/account/role/route.ts:16-40`) — cho phép người dùng **đã đăng nhập** đổi student ↔ teacher sau này (không có gatekeeping giữa hai vai trò này — quyết định sản phẩm D-07); luôn no-op nếu user hiện là `admin` (dòng 22-24, chống tự-hạ-quyền qua endpoint này); cập nhật qua `auth.api.updateUser` (không phải `prisma.user.update` trực tiếp) để invalidate cache Redis phía Better Auth.

### 2.2 Đăng nhập & phiên (session)

- Ba phương thức: email+password, magic link, Google/Microsoft OAuth (bật khi có `GOOGLE_CLIENT_ID`/`MICROSOFT_CLIENT_ID` trong env — `src/lib/auth-server.ts:39-52`), cộng "đăng nhập QR" (mục 2.4).
- Session config: `src/lib/auth-server.ts:82-88` — `expiresIn: 7 ngày`, `updateAge: 24h` (làm mới metadata mỗi 24h), **`cookieCache.enabled: false`** — cố ý tắt cache cookie mặc định của Better Auth vì nó "đóng băng" field user (tier, role) vào cookie lúc đăng nhập; nếu bật, đổi tier qua thanh toán sẽ không phản ánh cho tới khi user đăng xuất/vào lại. Đánh đổi: mỗi `getSession()` phải truy vấn lại (chấp nhận vì rẻ).
- Rate limit chống brute-force (`src/lib/auth-server.ts:65-75`): mặc định 60 req/60s toàn cục; riêng `/sign-in/email`, `/sign-up/email` giới hạn 5/60s, `/forget-password` 3/60s. Dùng Upstash Redis nếu cấu hình (`secondary-storage`), fallback bộ nhớ tiến trình.
- **Hai lớp guard route** (khớp `docs/auth.md` §4, đã xác minh đúng với code):
  1. `src/proxy.ts:62-68` — middleware edge, kiểm tra **lạc quan** chỉ bằng `getSessionCookie(request)` (không verify chữ ký/DB): không có cookie + không thuộc `PUBLIC_PATHS` (`src/proxy.ts:6-15`) → redirect `/login?next=<path>`.
  2. `src/components/AuthGuard/index.tsx:28-47` — server component bọc `layout.tsx` của route cần bảo vệ, gọi `getCurrentUser()` (`src/lib/auth.ts:160-171`, có `React.cache` để dùng chung 1 lần tra cứu/request) — đây là lớp **xác thực thật** (bắt được cookie giả/hết hạn mà lớp 1 bỏ lọt), đồng thời enforce `roles` (vd. `["teacher","admin"]` cho `/teach`).
- Đăng xuất: `authClient.signOut()` (gọi trong `AuthContext` — `src/contexts/AuthContext.tsx:87-89`), redirect về `/`.

### 2.3 Đăng nhập bằng QR (scan-to-approve, thiết bị chéo)

```mermaid
flowchart LR
    A["Desktop: chưa đăng nhập\nchọn 'Đăng nhập QR'"] -->|POST /api/device-link| B["Tạo DeviceLoginRequest\nstatus=PENDING\nrandom requestId + pollSecret"]
    B -->|set cookie pollSecret theo requestId| A
    B --> C["Desktop hiển thị QR chứa requestId"]
    D["Phone: đã đăng nhập\nquét QR -> /link-device?req=..."] -->|GET /api/device-link/req| E["Xem thông tin thiết bị yêu cầu\n(userAgent, IP)"]
    D -->|bấm Approve, sinh oneTimeToken\nPOST /api/device-link/req/approve| F["DeviceLoginRequest.status=APPROVED\ntoken lưu tạm"]
    A -->|Desktop poll GET /api/device-link/req\nkèm cookie pollSecret| G{"cookie khớp pollSecret?"}
    G -->|đúng| H["updateMany atomically:\nstatus=CONSUMED, token cleared\ntrả token 1 LẦN DUY NHẤT"]
    G -->|sai/không có| I["trả token: null"]
    H --> J["Desktop dùng oneTimeToken\nđăng nhập qua Better Auth"]
```

1. `src/app/api/device-link/route.ts:18-45` — `POST /api/device-link` (không cần đăng nhập): sinh `requestId` + `pollSecret` (24 byte random, base64url), lưu `DeviceLoginRequest`, set `pollSecret` vào cookie httpOnly (`path: /api/device-link`, TTL 3 phút).
2. `src/app/link-device/page.tsx:25-51` — trang trên điện thoại (đã đăng nhập) poll `GET /api/device-link/[requestId]` để lấy `userAgent`/`ipAddress` của thiết bị yêu cầu, hiển thị cảnh báo (`auth.link.approveWarning`) để người dùng nhận diện yêu cầu lạ.
3. `src/app/link-device/page.tsx:57-73` + `src/app/api/device-link/[requestId]/approve/route.ts:15-34` — bấm "Approve": client sinh one-time token qua `authClient.oneTimeToken.generate()` (plugin `oneTimeToken()` — `src/lib/auth-server.ts:240`), gửi lên `POST /api/device-link/[requestId]/approve` (yêu cầu `requireAuth`), server set `status=APPROVED`, lưu `token` + `approvedById`.
4. `src/app/api/device-link/[requestId]/route.ts:18-52` — desktop poll `GET /api/device-link/[requestId]`: nếu `status !== APPROVED` trả `token: null`; nếu `APPROVED`, so khớp cookie `pollSecret` (`matchesPollSecret`, `src/lib/device-link.ts`) — **chỉ thiết bị đã tạo request mới đọc được token** (ai chỉ biết `requestId`, vd đọc được từ ảnh QR/log, chỉ thấy thông tin thiết bị chứ không lấy được token). Token được lấy đúng **một lần** nhờ `updateMany({where: {requestId, status: "APPROVED"}, data: {status: "CONSUMED", token: null}})` — chỉ request thắng race-condition update này mới trả token thật (`claimed.count === 1`).

Đây là điểm sửa bảo mật SEC-H3 (2026-07-02, ghi trong `docs/auth.md` §7) — trước đó có thể có lỗ hổng nếu chỉ dựa vào `requestId`.

### 2.4 Giới hạn số thiết bị đăng nhập cùng lúc (device_limit)

- Hook `session.create.after` (`src/lib/auth-server.ts:147-186`): sau khi tạo session mới, lấy `tier` hiệu lực của user (`effectiveTier(user.tier, user.tierExpiresAt, new Date())` — `src/lib/subscription-core.ts`), tra hạn mức bằng `getLimitForTier(tier, FEATURES.DEVICE_LIMIT)` (`src/lib/entitlements.ts:115-122`, số — mặc định free=2 theo registry `src/configs/features.ts:32-38`; premium=5, ultra=10 theo giá trị cấu hình DB `PlanFeature`, xem `06-goi-cuoc-va-tinh-nang.md`).
- Nếu `listSessions(userId).length > limit`, sắp theo `createdAt` tăng dần và xoá (evict) các session **cũ nhất** vượt hạn mức bằng `deleteSessions(tokens)` — dùng `ctx.context.internalAdapter` (kho session nội bộ của Better Auth) thay vì `prisma.session` trực tiếp, để hoạt động đúng bất kể session lưu ở DB hay ở Redis secondary storage.
- Đây là nơi duy nhất trong module xác thực chạm vào hệ thống entitlements/tier — chi tiết đầy đủ về cách `FEATURE_REGISTRY`, `PlanFeature`, `resolveValue` hoạt động nằm ở `06-goi-cuoc-va-tinh-nang.md`.

## Điểm vào API / route liên quan

| Method | Path                                   | File                                                                                                          | Mô tả                                                                                                                                                        |
| ------ | -------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| \*     | `/api/auth/[...all]`                   | Better Auth catch-all handler (tạo bởi `nextCookies()` plugin qua Next.js route export chuẩn của Better Auth) | Toàn bộ endpoint chuẩn: sign-up, sign-in, sign-out, session, verify-email, forget/reset-password, magic-link, social callback, admin plugin, one-time-token. |
| POST   | `/api/account/role`                    | `src/app/api/account/role/route.ts:16`                                                                        | Đổi role student↔teacher cho user đang đăng nhập; no-op với admin; validate bằng `selfRoleSchema` (`src/lib/validation.ts`).                                 |
| POST   | `/api/device-link`                     | `src/app/api/device-link/route.ts:18`                                                                         | Không cần đăng nhập; tạo `DeviceLoginRequest`, set cookie `pollSecret`.                                                                                      |
| GET    | `/api/device-link/[requestId]`         | `src/app/api/device-link/[requestId]/route.ts:18`                                                             | Poll trạng thái + claim one-time token (chỉ thiết bị tạo request).                                                                                           |
| POST   | `/api/device-link/[requestId]/approve` | `src/app/api/device-link/[requestId]/approve/route.ts:15`                                                     | Yêu cầu đăng nhập; approve yêu cầu, gắn one-time token.                                                                                                      |

## Best practice đã áp dụng

- **Dùng thư viện auth trưởng thành (Better Auth) thay vì tự viết JWT/session** — tránh các lỗi kinh điển (timing attack ở so sánh token, quản lý hết hạn, CSRF, rotate secret...) mà một hệ tự chế dễ mắc phải; đổi lại phải học API/hook của thư viện.
- **Bắt buộc xác thực email** (`requireEmailVerification: true`) trước khi có phiên đăng nhập — chặn tài khoản ảo/spam ngay từ đầu, và vì vậy role phải được chốt tại thời điểm tạo user (không có bước "xác thực xong rồi mới set role" vì không có session ở giữa).
- **Role tách biệt khỏi tier** — role nằm trong session/JWT do Better Auth quản lý, tier là cột billing riêng, được đọc qua `getAuthContext`/`getCurrentUser` (`src/lib/auth.ts`) chứ không lẫn vào logic RBAC — giữ hai trục quyền hạn độc lập, dễ audit.
- **Client dùng context/hook chuẩn** (`AuthContext` bọc `authClient.useSession()`) thay vì mỗi component tự gọi API/tự giữ state — một nguồn sự thật duy nhất cho `user`/`isAuthenticated`/`isLoading` (`src/contexts/AuthContext.tsx:52-94`).
- **Tắt `cookieCache`** dù Better Auth khuyến khích bật để giảm truy vấn — đánh đổi lấy tính đúng đắn khi tier đổi theo thời gian thực (thanh toán, admin cấp quyền) mà không cần user đăng xuất/vào lại.
- **Hai lớp guard (middleware lạc quan + AuthGuard xác thực)** — middleware edge nhanh nhưng chỉ kiểm tra sự tồn tại cookie; `AuthGuard` chậm hơn nhưng xác thực chữ ký + tra DB + enforce role, đảm bảo trang được bảo vệ **không bao giờ** render/stream dữ liệu cho khách chưa đăng nhập kể cả khi cookie giả mạo qua được lớp 1.
- **Token đăng nhập QR chỉ trả cho đúng thiết bị tạo request, và chỉ trả đúng 1 lần** (cookie `pollSecret` + `updateMany` atomically) — chống replay/leak nếu `requestId` (nằm trong QR, dễ bị chụp/lưu log) bị lộ.
- **Rate limit riêng cho endpoint nhạy cảm** (sign-in/sign-up/forget-password) chặt hơn mặc định — giảm rủi ro brute-force mật khẩu / lạm dụng đăng ký hàng loạt.

## Rủi ro / lưu ý khi mở rộng hoặc tự xây lại

- **`role`/`tier` là cột kiểu `String?` tự do ở Prisma, không phải enum DB** — không có ràng buộc CHECK ở tầng DB, toàn bộ việc "chỉ được student/teacher/admin" chỉ được đảm bảo bởi code (`normalizeRole` ở nhiều nơi: `src/lib/auth.ts:72-74`, `src/contexts/AuthContext.tsx:46-48`). Nếu thêm role mới phải sửa đồng bộ ở cả hai nơi (và bất kỳ chỗ nào khác gọi `normalizeRole`).
- **`intendedRole` là một field "ngầm" không khai báo trong `additionalFields`** — nó chỉ tồn tại vì Better Auth cho phép đọc `ctx.body` thô trong hook; nếu upgrade Better Auth và cấu trúc `ctx.body` đổi, hook này âm thầm luôn set `"student"` mà không báo lỗi. Cần test lại sau mỗi lần nâng cấp Better Auth.
- **`databaseHooks.user.create.after` không transactional với việc tạo user** — nếu tạo `Notification` theo `CourseInvite` lỗi, code chỉ `console.error` (best-effort, đúng chủ ý) — nghĩa là một số invite có thể không bao giờ chuyển thành notification nếu lỗi xảy ra liên tục; không có cơ chế retry.
- **Giới hạn thiết bị đánh giá tại thời điểm tạo session, không phải tại mọi request** — nếu admin hạ tier của một user đang có nhiều session hơn hạn mức mới, các session cũ **không bị đá ra ngay lập tức**; chỉ khi user đó tạo session mới (đăng nhập thêm 1 thiết bị) thì hook mới evict bớt. Đây là hành vi "lazy enforcement", cần biết trước khi dựa vào nó để giới hạn cứng theo thời gian thực.
- **Race condition khi nhiều tab poll `/api/device-link/[requestId]` cùng lúc** đã được xử lý đúng bằng `updateMany` có điều kiện `status: "APPROVED"` — nhưng nếu tự xây lại cơ chế tương tự, dễ mắc lỗi TOCTOU nếu dùng `findUnique` rồi `update` riêng lẻ (không atomic).
- **`PUBLIC_PATHS` trong `src/proxy.ts` là danh sách tĩnh phải cập nhật thủ công** — quên thêm route công khai mới vào đây sẽ khiến middleware redirect nhầm sang `/login`; quên xoá route đã hết công khai sẽ để lộ trang không nên truy cập ẩn danh (dù `AuthGuard` vẫn chặn nếu có bọc, nhưng không phải mọi trang public đều có/không có `AuthGuard` một cách nhất quán — phải tự kiểm chứng route cụ thể).
- **Middleware chỉ kiểm tra cookie tồn tại, không xác thực nó** — cố tình, vì edge runtime không nên gọi DB; nhưng nếu một trang chỉ dựa vào proxy mà quên bọc `<AuthGuard>` ở layout, nó sẽ **render được** với cookie giả/hết hạn. Luôn bọc route cần bảo vệ bằng `AuthGuard`, đừng tin riêng middleware.
- **Doc `docs/auth.md` đã lệch một phần với code**: mục §2 (Prisma enum `Role`) là stale — thực tế `role` là `String?`; các field billing (`tier`, `tierExpiresAt`, `username`, `phone`, `dateOfBirth`, `gender`, `expiryReminderFor`) không có trong doc gốc. Khi đọc `docs/auth.md`, luôn đối chiếu lại `prisma/schema.prisma` và `src/lib/auth-server.ts` trước khi tin.

## Tham chiếu chéo

- `03-phan-quyen-rbac.html` / `.md` — RBAC (`requirePermission`, `requireAdmin`) dùng `role` lấy từ lớp xác thực này; admin impersonation cũng dựa trên `Session.impersonatedBy`.
- `06-goi-cuoc-va-tinh-nang.html` / `.md` — chi tiết `FEATURE_REGISTRY`, `PlanFeature`, cách `device_limit` được resolve theo tier.
- `01-co-so-du-lieu.html` / `.md` — tổng quan schema Prisma, vị trí các model `User/Account/Session/Verification/DeviceLoginRequest` trong toàn bộ schema `littlehouse`.
- Tài liệu gốc trong repo: `docs/auth.md` (nguồn tham khảo chính, một phần đã cũ — xem mục Rủi ro), `docs/learning-platform-redesign.md` (Decision Log D-04, D-06–D-11, D-42, D-43, D-97).
