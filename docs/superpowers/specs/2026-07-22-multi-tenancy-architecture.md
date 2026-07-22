# Multi-tenancy Architecture — North Star

**Ngày:** 2026-07-22 · **Trạng thái:** Design approved (brainstorm Q&A với owner 2026-07-22) · **Loại:** Epic North Star (SSOT)

> **Đọc file này trước tiên.** Đây là nguồn sự thật duy nhất (self-contained) cho toàn bộ epic
> chuyển hệ thống từ **multi-brand (1 tenant, nhiều skin)** sang **multi-tenant (nhiều tenant, cô
> lập dữ liệu)**. Mọi quyết định + lý do + phân rã phase nằm ở đây, để bất kỳ phiên làm việc nào
> (kể cả sau khi context/memory đã mất) cũng bắt nhịp được chỉ từ file này. Mỗi phase có spec
> standalone riêng, mở rộng từ phần "Phân rã phase" bên dưới khi bắt đầu phase đó.

---

## 1. Bài toán & mục tiêu

Hôm nay hệ thống là **multi-brand white-label (D-154)**: brand ("Nhà Nhỏ" mặc định + "Học Vui
Online") chỉ là **lớp sơn** — đổi màu/font/logo/email theo Host header, nhưng **dữ liệu dùng chung
hoàn toàn** (khóa học, category, học viên cùng một hồ; catalog chia sẻ; R2 không có ranh giới
brand). Con trỏ duy nhất trong DB là `User.brandId` (`src/lib/auth-server.ts` hook), còn định
nghĩa brand nằm 100% trong code `src/brands/`.

Owner muốn nâng lên **multi-tenant thật sự**: mỗi tenant = một trung tâm/cơ sở giáo dục dùng chung
**core** của nền tảng, nhưng **dữ liệu cô lập** — cả vì lý do **nghiệp vụ/UX** (mỗi tenant chỉ thấy
dữ liệu của mình) lẫn **bảo mật/pháp lý** (tenant A không được thấy dữ liệu tenant B kể cả khi cố
tình). Truy cập qua subdomain (`a.ngoinhanho.com.vn`) hoặc **custom domain riêng của khách**
(`hocmuondoi.com` → tenant A).

### Mục tiêu chốt (mức cô lập = "row-level tenancy", best-practice SaaS)

- Cô lập dữ liệu logic ở tầng hàng (row) qua cột `tenantId` + **một chokepoint cưỡng chế duy nhất**.
- Tenant + danh sách domain nằm trong **DB (không hardcode)** — thêm tenant/map domain không cần deploy.
- Users **tách theo tenant** (cùng email = user khác nhau ở tenant khác nhau).
- `lcdkhoa` = **super-admin xuyên tenant**, có portal riêng; mỗi tenant có **supervisor** riêng.
- Billing v1 = hợp đồng thủ công ở **tầng tenant**; commerce học viên tắt.
- Storage cô lập bằng **prefix theo tenant**, một bucket.

---

## 2. Quyết định đã chốt (Q&A owner 2026-07-22)

| #   | Vấn đề | Quyết định |
| --- | ------ | ---------- |
| 1 | Mức tenancy | **Row-level** (cột `tenantId` + enforcement chokepoint). Không làm physical DB-per-tenant ở v1. |
| 2 | Resolve tenant | Theo **Host** (subdomain **hoặc** custom domain). **DB-driven** (`Tenant` + `TenantDomain`), **không hardcode** registry code. Custom domain: CNAME → Vercel → map DB → tenant. |
| 3 | User ↔ tenant | **Tách theo tenant (2A)**. Cùng `email` tồn tại độc lập mỗi tenant → `@@unique([tenantId, email])`. Account OAuth → `@@unique([tenantId, providerId, accountId])`. |
| 4 | Roles | **Platform:** `super-admin` (owner, xuyên tenant, portal riêng). **Tenant:** `supervisor → teacher → student`. `/admin` hiện tại thành admin-trong-tenant. |
| 5 | Super-admin portal | Route/portal riêng; login → chọn tenant từ list → vào context tenant đó (impersonation) → mọi màn hình filter đúng tenant. Audit ghi rõ tenant. |
| 6 | Billing (Dòng 1: bạn ↔ tenant) | **Hợp đồng thủ công theo bậc**, entitlements resolve ở **tầng tenant** (tenant plan là trần). Tái dùng `entitlements-core`/`requireFeature`/`requireWithin`. **Không** auto-charge tenant ở v1. |
| 7 | Commerce (Dòng 2: tenant ↔ học viên) | **Tắt mặc định** (`commerceEnabled=false`) ở v1. Khi bật (phase sau) → mô hình **tenant BYO gateway** (tenant tự là Merchant-of-Record), **không** platform-as-MoR (né rủi ro pháp lý cầm tiền hộ ở VN). |
| 8 | Công tắc thương mại | Chỉ **super-admin** bật/tắt (custom domain, SSO, commerce, hạn mức). Tenant chỉ dùng trong "quyền" đã được mở. |
| 9 | Storage | **5A** — prefix theo tenant, một bucket R2. Chokepoint `buildTenantKey(tenantId, …)`. |
| 10 | Category | **Per-tenant** (mỗi tenant bộ lĩnh vực riêng). Cơ chế quản lý/seed để **cân nhắc sau**. |
| 11 | SSO per-tenant | **Rủi ro cao nhất** (Better Auth account-linking vốn global). v1 **chỉ email/password** cho tenant khách; SSO là **phase riêng, spike verify trước**. |
| 12 | Scale forward-compat | Đúc 3 điểm rẻ tiền vào thiết kế (xem §7): datasource-resolver, cache chia sẻ interface, composite index `(tenantId,…)`. |

---

## 3. Kiến trúc tenancy & chokepoint cô lập (trái tim bảo mật)

Cô lập **không** dựa vào việc lập trình viên nhớ filter, mà cưỡng chế qua **một chokepoint duy nhất**:

- **Prisma Client Extension** tự chèn `where: { tenantId }` vào *mọi* query của các model
  tenant-scoped. `tenantId` lấy từ **AsyncLocalStorage** (tenant context của request hiện tại) — set
  một lần ở rìa request. Quên filter là điều bất khả.
- **Tenant context** mang: `tenantId`, `role` scope (platform vs tenant), và **`datasourceKey`**
  (xem §7.1 — hiện luôn trỏ DB dùng chung, nhưng interface sẵn sàng cho DB-per-tenant sau này).
- **Super-admin context**: có thể chọn 1 tenant cụ thể (impersonation) hoặc "platform" (không filter,
  chỉ dùng cho màn quản trị tenant). Mọi hành động super-admin ghi audit kèm tenant.
- **Defense-in-depth (phase sau):** bật **Postgres Row-Level Security (RLS)** trên schema
  `littlehouse` — DB tự chặn kể cả app sai. Mạnh nhất, nặng hơn; v1 dựa vào Prisma extension.

**Nguyên tắc bảo mật giữ nguyên từ D-154:** tenant **chỉ** resolve từ Host đã qua allowlist (DB),
**không bao giờ** từ cookie/query/body. `tenantId` là `input:false` — client không set được.

---

## 4. Data model đích

### 4.1 Bảng control-plane mới (chỉ super-admin ghi)

- **`Tenant`** — `id, slug, name, status(active|suspended), planId`, hợp đồng
  (`contractStart, contractEnd`), flags (`customDomainEnabled, ssoEnabled, commerceEnabled`), hạn
  mức (`maxStudents, maxTeachers, maxCourses, storageQuotaGB`), **branding** (theme skin id, logo
  url, màu, email theme — chuyển từ code `src/brands/` vào DB), `datasourceKey (default "shared")`,
  `createdAt`.
- **`TenantDomain`** — `id, tenantId, hostname @unique, isPrimary, verifiedAt`. Thay thế
  `registry.hostnames` + là chỗ map `hocmuondoi.com → tenant A`. Thêm domain = 1 row, không deploy.
- **`TenantPlan`** — bundle năng lực + hạn mức (tái dùng tinh thần `Plan/Feature`, nâng lên tenant).
- **`TenantSubscriptionEvent`** — lịch sử hợp đồng/gia hạn (audit Dòng 1).

### 4.2 Cột `tenantId` thêm vào các bảng dữ liệu

`User, Course, Category, CourseSeries, Enrollment, LessonProgress, QuizAttempt, Submission,
BankQuestion, DiscussionMessage, Notification, NotificationReceipt, Order, SubscriptionEvent,
LiveSession, CourseTeacher, Discount, AdminAuditLog, Assignment, Certificate, CourseCertConfig,
ModuleUnlock, LessonNote, CourseFavorite, CourseInvite, CourseSetting, CourseProctorConfig` …
→ **mọi bảng nội dung/vận hành**. (Module/Section/Lesson/Quiz/Question suy ra tenant qua Course cha
nhưng thêm `tenantId` denormalized để enforcement + index đồng nhất — chốt cụ thể trong spec P1.)

**Giữ global (platform-level, KHÔNG có `tenantId`):** `FEATURE_REGISTRY` (code), bản thân các bảng
`Tenant*`, `Plan/Feature/PlanFeature/PlanPrice` (định nghĩa gói — tham chiếu bởi TenantPlan).

### 4.3 Index

Composite `(tenantId, <khóa nóng>)` trên mọi bảng scoped (VD `(tenantId, slug)`,
`(tenantId, courseId)`, `(tenantId, email)`). Ràng buộc unique cũ toàn cục phải re-scope theo tenant
(quan trọng: `User.email`, `Course.slug`, `Category.slug`, `Account`).

---

## 5. Resolve tenant theo Host

Mirror `getRequestBrand()` hiện có nhưng đọc DB thay vì registry:

- **`getRequestTenant()`** (server, `src/lib/tenant/` mới): Host (`x-forwarded-host` ưu tiên) → tra
  `TenantDomain` qua **lớp lookup interface-hóa** (v1: cache in-memory TTL ~60s giống cache feature;
  forward-compat: thay bằng Upstash Redis — xem §7.2) → `Tenant`. Host lạ (preview/localhost/IP) →
  tenant mặc định (**root**) hoặc trang chọn tenant.
- Middleware/proxy (`src/proxy.ts`) set header `x-tenant` (giống `x-brand` cũ). API routes bypass
  proxy nên resolution "thật" nằm ở `getRequestTenant()` (Node), không phải middleware.
- **Không đọc tenant từ cookie/query/body** — chỉ Host qua allowlist DB.

---

## 6. Các subsystem đổi theo tenant

### 6.1 Auth (Better Auth) — tách theo tenant

- Bỏ `email @unique` toàn cục → `@@unique([tenantId, email])`.
- `Account` → `@@unique([tenantId, providerId, accountId])`.
- Hook signup: đọc Host → resolve tenant → gán `tenantId` (thay/ kèm `brandId` cũ), `input:false`.
- Roles: platform `super-admin`; tenant `supervisor/teacher/student`.
- ⚠️ **SSO per-tenant** = phase riêng (§8 P6). v1 chỉ email/password cho tenant khách
  (`ssoEnabled=false`).

### 6.2 Branding (từ code → DB)

`src/brands/` (code-owned) → `Tenant.branding` (DB). Bảo mật giữ nguyên: **chỉ super-admin** (và
supervisor trong giới hạn palette cho phép) ghi được; giữ AA-check/validate. Tái dùng hệ **theme
skin** đã có (`User.themePreset`, `src/themes/`) — tenant branding chọn skin + override
logo/màu/email. Registry code còn lại làm **fallback** cho tenant root/host.

### 6.3 Entitlements & billing (tầng tenant)

Tái dùng `src/lib/entitlements-core.ts` + `requireFeature`/`requireWithin`/`getLimit`, nhưng resolve
trên **tenant plan** (trần) thay vì `user.tier`. Super-admin gán gói + hạn mức + công tắc. Billing
Dòng 1 thủ công (giống `grantTierByAdmin`, audit đầy đủ). Trong tenant white-label (3A), khái niệm
student tier free/premium/ultra **biến mất** — mọi học viên hưởng theo gói tenant. Dòng 2 tắt.

### 6.4 Super-admin portal

Route group riêng (VD `/platform`), chỉ `super-admin`. Login → list tenant → chọn tenant → context
tenant (impersonation) → màn hình filter đúng tenant (giống `/admin` nhưng scoped). Provisioning
tenant (tạo/khóa, gán plan/hạn mức, map domain, bật/tắt công tắc). Mọi hành động → `AdminAuditLog`
kèm `tenantId`.

### 6.5 Storage (5A)

Chokepoint `buildTenantKey(tenantId, …)` → mọi R2 key thành
`tenants/<tenantId>/courses/<courseId>/…`. Cấm hardcode path nơi khác. Signed-URL cấp theo prefix.
Migrate: di chuyển object cũ về prefix tenant root.

---

## 7. Forward-compat cho scale (đúc vào thiết kế ngay, rẻ)

Đánh giá: **Vercel không phải bức tường** (compute autoscale). Bức tường thật = **(1) Postgres
connections/throughput**, **(2) chi phí Vercel do `force-dynamic` không cache**. Nội dung nặng đã
offload R2/Bunny (đúng). 3 quyết định rẻ đúc ngay:

### 7.1 Datasource-resolver (đưa vào P1 — quan trọng nhất)

Mọi truy cập DB đi qua một **factory nhận tenant context** (không import 1 Prisma client cứng). V1
luôn trả DB dùng chung; nhưng interface đã sẵn để một tenant "cá voi" sau này trỏ sang **DB/pod
riêng** (`Tenant.datasourceKey`) mà **không đụng code nghiệp vụ**. `tenantId` = shard key tự nhiên;
"tách cá voi ra pod" là chiến lược scale chuẩn (Notion/Figma). Đây là lợi thế lớn nhất của việc làm
multi-tenant đúng ngay từ đầu.

### 7.2 Lớp cache tenant/entitlements interface-hóa (forward-compat)

Resolve `domain→tenant` + entitlements đi qua một interface cache. V1: in-memory TTL 60s. Khi scale:
thay bằng **Upstash Redis** (chia sẻ giữa các Vercel instance) — cắt tải DB cho dữ liệu đọc-nhiều.
Không làm Redis ngay, chỉ **interface-hóa để cắm vào được**.

### 7.3 Composite index `(tenantId, …)` từ ngày đầu (P1)

Rẻ, tránh re-index bảng lớn về sau.

**Không over-engineer:** không sharding/microservices/DB-per-tenant/RLS ngay; không rời Vercel. Một
Postgres index tốt gánh rất nhiều. Cron nặng → queue (QStash) khi cần, v1 giữ Vercel Cron.

---

## 8. Phân rã phase (mỗi phase → spec standalone khi bắt đầu)

> Bảng này scoped đủ để bất kỳ phiên sau nào viết được spec chi tiết mà không phải suy diễn lại
> quyết định. Mở rộng từng dòng thành `docs/superpowers/specs/YYYY-MM-DD-multi-tenancy-p<n>-*.md`
> khi khởi động phase đó.

### P1 — Nền tảng tenancy (spec chi tiết: `2026-07-22-multi-tenancy-p1-foundation.md`)
- **Mục tiêu:** dựng khung tenancy mà **KHÔNG đổi hành vi** — sau P1 hệ thống vẫn chạy như một tenant.
- **Scope:** `Tenant`/`TenantDomain` (bảng + migration hand-authored); cột `tenantId` + composite
  index trên mọi bảng scoped; **Prisma extension enforcement** + **AsyncLocalStorage tenant context**
  + **datasource-resolver factory** (§7.1); `getRequestTenant()` + `x-tenant` trong proxy; **migrate
  TOÀN BỘ data hiện có về một tenant "root" (Nhà Nhỏ)** — **không** đặc-cách Học Vui (xem §8bis);
  `lcdkhoa` → `super-admin`. P1 chỉ tạo tenant `root` (kèm mọi domain hiện có, gồm cả
  `hocvui.*` → tạm trỏ root, brand skin vẫn chạy qua `brandId` cũ nên hành vi không đổi).
- **Acceptance:** mọi query đi qua extension tự filter; test đa-role/đa-tenant chứng minh tenant A
  không đọc được data tenant B; hành vi người dùng cuối không đổi; lint/build/test xanh.
- **Rủi ro:** backfill dữ liệu lớn; re-scope unique constraints; đảm bảo mọi đường DB đã qua factory.

### P2 — Branding DB-driven + super-admin portal + provisioning
- Chuyển `src/brands/` → `Tenant.branding`; portal `/platform` (list/chọn/impersonate tenant, tạo
  tenant, map domain, gán plan/công tắc); tái dùng theme skins. Registry code thành fallback host.
- **Acceptance:** super-admin tạo tenant + map domain + đổi branding không cần deploy; audit kèm tenant.

### P3 — Auth tách tenant + roles + audit
- `@@unique([tenantId, email])` + `Account` re-scope; role `supervisor`; `/admin` → scoped-in-tenant;
  audit log theo tenant. Email/password trước (SSO ở P6).
- **Acceptance:** cùng email đăng ký độc lập 2 tenant; supervisor chỉ thao tác trong tenant mình.

### P4 — Storage 5A
- `buildTenantKey` chokepoint; di chuyển object R2 cũ về prefix tenant; signed-URL theo prefix.
- **Acceptance:** không còn key nào không mang tenant prefix; asset tenant A không truy cập chéo.

### P5 — Entitlements/billing tầng tenant (Dòng 1)
- `TenantPlan` + hạn mức + `requireWithin` ở tầng tenant; super-admin gán gói/hợp đồng;
  `TenantSubscriptionEvent`; ẩn billing phía tenant (giống `billing:false`).
- **Acceptance:** vượt `maxStudents`/`maxCourses` bị chặn plain (không upsell); super-admin cấp gói audited.

### P6 — SSO per-tenant (rủi ro cao — spike trước)
- **Spike** verify Better Auth cho override account-resolution theo tenant TRƯỚC khi cam kết. OAuth
  callback về đúng host tenant; `Account @@unique([tenantId, providerId, accountId])`; đăng ký
  redirect URI per-domain. Bật theo `Tenant.ssoEnabled`.
- **Acceptance:** cùng Google account đăng nhập 2 tenant = 2 user tách biệt.

### 8bis — Học Vui: tenant TẠM THỜI (cặp script riêng, KHÔNG nằm trong P1)

Học Vui là ca đặc biệt, **có ngày tháo** (HĐ hết sau ~1 tháng kể từ 2026-07-22), nên **tách hẳn khỏi
migration nền tảng P1** để cái tạm không làm bẩn cái nền. Chạy **sau P1**, gồm hai script:

- **`migrate-hocvui` (dựng):**
  1. Tạo tenant `hoc-vui` + trỏ domain `hocvui.localhost` / `hocvui.ngoinhanho.com.vn` sang nó
     (gỡ khỏi root).
  2. **Move** khóa `courses/xac-suat-thong-ke` (theo slug) từ root → tenant hoc-vui (cả cây
     Module/Section/Lesson/Quiz + body R2 của khóa đó).
  3. **Clone TẤT CẢ user** sang tenant hoc-vui: `User` + `Account` (login được bình thường — hash mật
     khẩu/OAuth copy y chang; **KHÔNG** clone `Session`). Chỉ clone **dữ liệu học tập của đúng khóa
     `xac-suat-thong-ke`** (enrollment/progress/quiz-attempt/submission/note) sang các bản user hoc-vui;
     **không** clone ghi danh/tiến độ các khóa khác (chúng ở root, vắng mặt trong hoc-vui).
- **`teardown-hocvui` (tháo, chạy khi hết HĐ):**
  1. **Xóa sạch mọi row có `tenantId='hoc-vui'`** (user-clone, account-clone, dữ liệu học tập phát
     sinh trong tháng đó — **bỏ hết**, không giữ).
  2. **Trả khóa `xac-suat-thong-ke` về root** — chỉ **nội dung khóa/bài học** (Course/Module/Lesson +
     body R2), **không** kèm dữ liệu người học phát sinh ở Học Vui.
  3. Trỏ lại các domain `hocvui.*` về root (hoặc gỡ).

Cả hai script phải **idempotent + kiểm đếm trước/sau**, và bám **số thật** từ DB (đọc chỉ-đọc, xin phép
owner đúng lúc chạy) — không đoán.

### (Sau) Defense-in-depth & scale khi cần
- Postgres RLS; Upstash Redis cache (§7.2); read replica; tách "cá voi" sang datasource riêng
  (§7.1); queue cho cron nặng. Chỉ làm khi số liệu thật đòi hỏi.

### (Sau) Dòng 2 — commerce học viên (tenant BYO gateway)
- `commerceEnabled` + `TenantPaymentConfig` (tenant tự cắm gateway, tự là MoR). Không platform-as-MoR.

---

## 9. Ngoài phạm vi v1 / để sau
- Physical DB-per-tenant, RLS, Redis, read-replica (forward-compat interface có sẵn, chưa build).
- SSO per-tenant (P6), commerce học viên (Dòng 2), platform-as-MoR.
- Cơ chế seed/quản lý Category per-tenant (quyết định #10 — làm sau).
- Auto-billing tenant, chia doanh thu.

## 10. Việc vận hành khi go-live một tenant mới (sau P2)
1. Super-admin tạo tenant + gán plan/hạn mức + công tắc.
2. Map subdomain (mặc định) hoặc custom domain khách; thêm domain vào Vercel + Better Auth
   `trustedOrigins`; khách trỏ CNAME.
3. Branding qua portal (không deploy).
4. Cấp tài khoản supervisor cho khách.

## 11. Con trỏ
- Tiền thân: `docs/superpowers/specs/2026-07-06-multi-brand-white-label.md` (D-154, multi-brand).
- Decision Log: `docs/changelogs.html` (entry D-<n> cho epic này).
- Spec P1: `docs/superpowers/specs/2026-07-22-multi-tenancy-p1-foundation.md`.
