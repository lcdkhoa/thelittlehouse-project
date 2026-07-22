# Multi-tenancy P1 — Nền tảng tenancy (Foundation)

**Ngày:** 2026-07-22 · **Trạng thái:** Design approved · **Phase:** P1 của epic multi-tenancy
· **North Star:** `docs/superpowers/specs/2026-07-22-multi-tenancy-architecture.md` (đọc trước)

> **Mục tiêu duy nhất của P1: dựng khung tenancy mà KHÔNG đổi hành vi người dùng.** Sau P1, hệ thống
> vẫn chạy y như một tenant (tenant "root" = Nhà Nhỏ). Đây là bước nền an toàn nhất để ship trước —
> mọi phase sau (portal, auth tách tenant, storage, billing, SSO) dựng trên nó.

---

## 1. Phạm vi P1

**Trong phạm vi:**
1. Bảng `Tenant` + `TenantDomain` (schema + migration hand-authored).
2. Cột `tenantId` + composite index trên **mọi** bảng dữ liệu tenant-scoped; re-scope unique constraints.
3. **Tenant context** (AsyncLocalStorage) + **Prisma Client Extension** cưỡng chế filter `tenantId`.
4. **Datasource-resolver factory** — mọi truy cập DB qua factory nhận tenant context (v1 luôn trả DB
   dùng chung; interface sẵn cho DB-per-tenant sau — North Star §7.1).
5. `getRequestTenant()` (Node) resolve Host → tenant qua lớp cache interface-hóa; `x-tenant` trong proxy.
6. **Migrate TOÀN BỘ dữ liệu hiện có về một tenant "root"** — không đặc-cách Học Vui (ca Học Vui là
   cặp script riêng chạy sau P1, xem North Star §8bis); `lcdkhoa` → role `super-admin`.
7. Test đa-tenant chứng minh cô lập.

**NGOÀI phạm vi P1 (để phase sau):** super-admin portal UI, branding DB-driven, tách unique email
theo tenant ở tầng auth flow/UI, supervisor role UI, storage prefix, tenant billing, SSO, RLS, Redis.
(P1 **đặt schema** cho một số thứ này — VD `tenantId` trên User — nhưng chưa đổi luồng auth.)

---

## 2. Thiết kế chi tiết

### 2.1 Schema — bảng mới

```prisma
model Tenant {
  id                 String   @id @default(cuid())
  slug               String   @unique          // định danh nội bộ, VD "root", "hoc-vui"
  name               String
  status             String   @default("active") // active | suspended
  // Forward-compat scale (North Star §7.1): "shared" = DB dùng chung. Sau này một
  // tenant lớn có thể trỏ datasource riêng mà không đụng code nghiệp vụ.
  datasourceKey      String   @default("shared")
  // Các cột plan/hạn mức/flags/branding/hợp đồng KHAI BÁO Ở PHASE SAU (P2/P5) —
  // P1 chỉ cần khung tenancy. Giữ model tối thiểu để migration nhẹ.
  createdAt          DateTime @default(now())
  updatedAt          DateTime @updatedAt
  domains            TenantDomain[]
  @@map("tenants")
  @@schema("littlehouse")
}

model TenantDomain {
  id         String   @id @default(cuid())
  tenantId   String   @map("tenant_id")
  tenant     Tenant   @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  hostname   String   @unique                  // lowercase, no port
  isPrimary  Boolean  @default(false)
  verifiedAt DateTime?
  createdAt  DateTime @default(now())
  @@index([tenantId])
  @@map("tenant_domains")
  @@schema("littlehouse")
}
```

Seed P1: **chỉ** tenant `root` (Nhà Nhỏ), **không** tạo `tenant_domains` row nào — `root` là fallback
cho mọi host chưa được claim (brand mặc định `nha-nho` vốn có `hostnames: []`). Host `hocvui.*` rơi về
`root` ở P1 (hành vi không đổi; brand skin Học Vui vẫn chạy qua `User.brandId` cũ). Tenant `hoc-vui` +
domain của nó **KHÔNG** tạo ở P1 — do script `migrate-hocvui` dựng sau (North Star §8bis).

### 2.2 Schema — cột `tenantId` trên bảng dữ liệu

Thêm `tenantId String @map("tenant_id")` (+ relation tùy chọn tới Tenant) vào các model ở North Star
§4.2. **Denormalize `tenantId` cả trên bảng con** (`Module/Section/Lesson/Quiz/Question/...`) dù suy
ra được qua Course — để enforcement + index đồng nhất, không phải JOIN khi filter.

**Re-scope unique constraints (quan trọng — nếu bỏ sót sẽ vỡ cô lập hoặc chặn signup hợp lệ):**
- `User.email`: bỏ `@unique` toàn cục → `@@unique([tenantId, email])`. *(Đặt schema ở P1; luồng auth
  thực đổi ở P3 — nhưng constraint phải đúng ngay để migrate root data không xung đột.)*
- `Course.slug` → `@@unique([tenantId, slug])`; `Category.slug` → `@@unique([tenantId, slug])`;
  `CourseSeries.slug` (nếu có) tương tự.
- `Account`: → `@@unique([tenantId, providerId, accountId])` *(đặt schema; flow ở P6)*.
- Rà soát toàn bộ `@unique`/`@@unique` khác trong schema, quyết định giữ-global hay re-scope
  (liệt kê đầy đủ trong plan implementation).

**Composite index:** thêm `@@index([tenantId, <khóa nóng>])` theo North Star §4.3.

### 2.3 Migration (hand-authored — `migrate dev` đang hỏng, CLAUDE.md)

Theo format `_init` (thêm cột → backfill → thêm constraint/index):
1. `CREATE TABLE tenants`, `tenant_domains`.
2. `INSERT` tenant `root` (không tạo domain row — root là fallback; xem §2.1).
3. `ALTER TABLE ... ADD COLUMN tenant_id TEXT` (nullable tạm) trên mọi bảng scoped.
4. **Backfill:** `UPDATE <table> SET tenant_id = '<root id>'` cho **tất cả** — không phân biệt brand
   (mọi thứ về root; ca Học Vui tách ra script riêng sau P1).
5. `UPDATE "user" SET role='super-admin' WHERE email='lcdkhoa@hotmail.com'`.
6. `ALTER COLUMN tenant_id SET NOT NULL`; drop unique cũ, add `@@unique([tenant_id, ...])`; add index.
7. Áp bằng `npm run db:migrate:deploy`; sau đó `npm run db:generate`.

**Cascade dữ liệu cũ — ĐÃ CHỐT:** tất cả về root, không đặc-cách. Backfill là một `UPDATE = root`
đồng nhất cho mọi bảng → đơn giản, không vắt-chéo tenant. (Ca Học Vui — move khóa
`xac-suat-thong-ke` + clone user — là North Star §8bis, chạy **sau** P1.)

### 2.4 Tenant context + Prisma extension (trái tim P1)

`src/lib/tenant/context.ts`:
- `AsyncLocalStorage<TenantContext>` với `TenantContext = { tenantId: string; scope: "tenant" |
  "platform"; datasourceKey: string }`.
- `runWithTenant(ctx, fn)` bọc mỗi request; `getTenantContext()` đọc context hiện tại (throw nếu
  thiếu ở đường bắt buộc scoped — fail-closed).

`src/lib/tenant/prisma-extension.ts`:
- Prisma Client Extension (`$extends`) chèn `where.tenantId = ctx.tenantId` vào **mọi** query
  (`findMany/findFirst/findUnique/count/update/delete/...`) của model tenant-scoped; chèn `tenantId`
  vào `create/createMany` data.
- Danh sách model scoped là allowlist tường minh (không đoán); model global (Tenant*, Plan*) bỏ qua.
- Scope `"platform"` (super-admin) bỏ filter — chỉ dùng ở đường quản trị, có audit.
- Fail-closed: nếu không có tenant context trên một model scoped → throw (không bao giờ trả cross-tenant).

`src/lib/tenant/db.ts` (datasource-resolver factory — North Star §7.1):
- `getTenantDb(ctx)` trả PrismaClient đã `$extends` extension, chọn theo `ctx.datasourceKey` (v1 map
  mọi key → client dùng chung `src/lib/prisma.ts`). **Mọi code nghiệp vụ dùng factory này**, không
  import `prisma` trực tiếp trên đường request-scoped.

### 2.5 Resolve Host → tenant

`src/lib/tenant/resolve.ts`:
- `getRequestTenant()` (Node, `server-only`): Host (`x-forwarded-host` ưu tiên) → `TenantDomain`
  lookup qua **lớp cache interface-hóa** (`TenantResolver`): v1 in-memory TTL ~60s; interface sẵn để
  thay Upstash Redis sau (North Star §7.2). Host lạ → tenant `root`.
- **Middleware (`src/proxy.ts`) KHÔNG hit DB** (Edge). Giữ set `x-tenant` **informational** = host thô
  hoặc bỏ; resolution "thật" là Node-side `getRequestTenant()`. (Mirror cách `getRequestBrand()` hoạt
  động — API routes bypass middleware.)
- Wire `runWithTenant` ở rìa: root layout / API handler entry resolve tenant rồi bọc phần còn lại.

### 2.6 Wiring `brandId` cũ

`User.brandId` (D-154) **giữ lại** ở P1 (chưa xóa) — brand skin vẫn resolve như cũ song song trong khi
tenancy lên khung. P2 mới hợp nhất branding vào Tenant và bỏ dần registry code. Tránh đổi hai thứ cùng lúc.

---

## 3. Testing (theo CLAUDE.md — bắt buộc, role/tenant behavior)

- **Cô lập (quan trọng nhất):** test tenant A **không** đọc/ghi được row tenant B qua Prisma
  extension — cho mọi thao tác CRUD, trên vài model đại diện (Course/Enrollment/User). Assert hành vi
  quan sát được (query trả rỗng / throw), không assert mock.
- **Fail-closed:** query model scoped mà thiếu tenant context → throw.
- **Super-admin scope="platform":** đọc xuyên tenant được (đường quản trị).
- **Resolve Host:** subdomain + custom domain → đúng tenant; host lạ → root.
- **Migration/backfill:** test (hoặc script kiểm) mọi row có `tenant_id` NOT NULL sau migrate; user
  Học Vui về đúng tenant; `lcdkhoa` là super-admin.
- **Không đổi hành vi:** một số test end-to-end hiện có phải vẫn xanh sau khi bọc tenant context (root).
- Coverage ratchet không tụt (D-202); file mới trong `src/lib/tenant/**` phải có `.test.ts` kèm.

## 4. Rủi ro & giảm thiểu
- **Bỏ sót một đường DB không qua factory** → rò rỉ cross-tenant. Giảm thiểu: grep mọi `import { prisma }`
  và chuyển sang factory; lint rule/CI guard cấm import `prisma` trực tiếp ở tầng request; extension
  fail-closed.
- **Backfill** (đã chốt tất cả về root nên đơn giản) → vẫn kiểm đếm trước/sau để chắc mọi row có
  `tenant_id` NOT NULL, không sót bảng scoped nào.
- **Re-scope unique** làm vỡ ràng buộc cũ. Giảm thiểu: liệt kê đầy đủ mọi unique, quyết định từng cái.
- **Prisma extension + AsyncLocalStorage** trên serverless: verify context không rò giữa request
  (mỗi invocation bọc riêng).

## 5. Acceptance (Definition of Done P1)
- [ ] Schema + migration áp thành công; mọi bảng scoped có `tenant_id` NOT NULL + index; unique re-scoped.
- [ ] Mọi truy cập DB request-scoped đi qua factory; extension tự filter; không còn `import { prisma }`
      trực tiếp ở tầng nghiệp vụ (hoặc được whitelist có lý do).
- [ ] Test cô lập chứng minh A không thấy B; fail-closed; super-admin platform-scope hoạt động.
- [ ] Hành vi người dùng cuối **không đổi** (chạy như một tenant root).
- [ ] `lint` + `build` + `test` xanh; coverage không tụt.
- [ ] Decision Log D-<n> + MEMORY.md pointer cập nhật.
