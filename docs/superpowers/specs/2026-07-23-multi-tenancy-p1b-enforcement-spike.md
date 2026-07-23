# Multi-tenancy P1b — Enforcement Core: Spike Findings

**Ngày:** 2026-07-23 · **Loại:** Spike (de-risk trước khi viết plan P1b) · **North Star:**
`docs/superpowers/specs/2026-07-22-multi-tenancy-architecture.md`

> Spike này trả lời 2 ẩn số rủi ro cao của P1b trước khi cam kết plan: (1) Prisma 7 `$extends` có chèn
> được filter `tenantId` vào **mọi** operation không, và xử các cạm bẫy `findUnique`/nested-write/
> transaction thế nào; (2) AsyncLocalStorage giữ tenant context qua request trên Next 16 ra sao.
> **Kết luận: cách tiếp cận KHẢ THI**, với 3 điểm phải xử lý tường minh + 3 điểm phải xác thực runtime
> trong lúc code P1b (TDD). Không có bug chặn đường.

## 0. Bối cảnh xác nhận từ repo
- `@prisma/client` / `prisma` / `@prisma/adapter-pg` = **7.8.0**; `next` = **16.2.9**.
- Repo **chưa dùng** `$extends` hay `AsyncLocalStorage` ở đâu → làm mới hoàn toàn (`src/lib/tenant/`).
- Prisma client tạo tại `src/lib/prisma.ts` (`new PrismaClient({ adapter })`, cache trên `globalThis`).
- Tiền lệ RLS đã tồn tại: migration `20260623140000_notifications_rls` (Postgres RLS trên `notifications`)
  → chứng tỏ RLS khả dụng trên DB này (dùng cho defense-in-depth phase sau, North Star §3).

## 1. Cơ chế chính (xác nhận từ doc Prisma)
Pattern chuẩn: `client.$extends({ query: { $allModels: { $allOperations({ model, operation, args, query }) {…} } } })`.
- Chèn `args.where = { ...args.where, tenantId }` cho các op đọc/ghi có `where`.
- Chèn `args.data.tenantId` cho `create`; với `createMany` set `tenantId` cho từng phần tử.
- `query(args)` chạy op gốc với args đã sửa.
- **Giới hạn doc nêu rõ:** KHÔNG được mutate `include`/`select` (đổi output type, vỡ type-safety) → filter chỉ đụng `where`/`data`, không đụng shape trả về. Phù hợp nhu cầu của ta.

## 2. Ba cạm bẫy PHẢI xử lý tường minh trong P1b

### 2.1 `findUnique` / `findUniqueOrThrow` — where chỉ nhận field unique
`findUnique` runtime chỉ chấp nhận input là các field thuộc unique constraint → **không thể** thêm
`tenantId` (non-unique) một cách tin cậy. **Giải pháp cộng đồng chuẩn:** trong `$allOperations`, khi
`operation ∈ {findUnique, findUniqueOrThrow}` → **rewrite thành `findFirst`/`findFirstOrThrow`** rồi
thêm `tenantId` vào where (tương đương SQL `WHERE id=$1 AND tenant_id=$2 LIMIT 1`). Vì `query(args)`
chạy op gốc, việc đổi operation cần gọi qua **base client** (tham chiếu client gốc trong closure) thay
vì `query()`. Đây là điểm implement tinh tế nhất của P1b — phải có test cho từng nhánh op.

### 2.2 Nested writes / relations — KHÔNG tự inject
`$allOperations` **không đệ quy** vào `create`/`connectOrCreate` lồng trong relation → con lồng không
tự nhận `tenantId`. Lựa chọn (chốt trong plan P1b):
- (a) Dùng thư viện `prisma-extension-nested-operations` để đi sâu; **hoặc**
- (b) **Cấm nested create xuyên tenant ở tầng app** (tất cả nested write vốn trong cùng 1 tenant vì
  parent đã có tenantId) + để **RLS** làm lưới an toàn thật (defense-in-depth). Đề xuất: (b) cho v1 —
  đơn giản, không thêm dependency; rủi ro chính là *nested READ* xuyên tenant, đã bị chặn bởi filter
  top-level + FK. Ghi rõ là residual cần test.

### 2.3 `create`/`createMany`/`upsert` phải set `tenantId`
Đây là lý do sau P1a `tsc` đỏ (tenantId bắt buộc). Extension set `data.tenantId` từ context → **P1c**
mới bỏ được lỗi đỏ khi mọi call đi qua client đã `$extends`. `upsert` cần cả `where` (findFirst-style)
lẫn `create.data.tenantId` + `update`.

## 3. Ba điểm PHẢI xác thực runtime khi code P1b (TDD, cần 1 Postgres thật)
Doc/cộng đồng không bảo chứng 100%; verify bằng test tích hợp trên một Postgres (local hoặc clone đã
có schema P1a):
1. **Cô lập thực:** 2 tenant, tạo row mỗi bên → mọi op của tenant A **không** thấy row tenant B; `count`
   đúng; `updateMany`/`deleteMany` không đụng chéo.
2. **findUnique-by-id xuyên tenant → null** (sau rewrite findFirst): lấy id của row tenant B trong
   context tenant A phải trả `null` (không rò).
3. **`$transaction`** áp extension (op trong transaction vẫn bị filter) + **fail-closed** (op trên model
   scoped khi thiếu tenant context → throw, không trả cross-tenant).

## 4. AsyncLocalStorage trên Next 16
- Node `AsyncLocalStorage` chạy trong **Node runtime** của Next 16 (route handlers + RSC), **không** phải
  Edge/middleware. Vì proxy (Edge) không hit DB, `runWithTenant` bọc ở **rìa Node**: đầu mỗi API route
  handler + trong root layout/loader (chỗ đã gọi `getRequestBrand()`), resolve tenant rồi
  `als.run(ctx, () => …)`.
- Extension đọc `als.getStore()` **tại thời điểm query** (trong `$allOperations`), không phải lúc tạo
  client → 1 client `$extends` singleton dùng chung, context lấy per-request từ ALS. An toàn giữa các
  request đồng thời trên serverless (mỗi invocation có store riêng).
- **Fail-closed:** nếu `getStore()` trả undefined trên model scoped → throw (trừ `scope==="platform"`
  của super-admin). Model global (Plan/Order/…) + auth-infra (Account/Session/…) nằm ngoài allowlist
  scoped → extension bỏ qua.
- ⚠️ Cần verify: đường **Better Auth adapter** dùng `prisma` gốc (`src/lib/auth-server.ts`) — KHÔNG
  được bọc bởi extension tenant (nó tự quản User/Account/Session, và chạy trong context auth). Giữ
  **client gốc** cho Better Auth; client `$extends` chỉ cho code nghiệp vụ (qua factory `getTenantDb`).

## 5. Thiết kế P1b chốt (feed vào spec/plan)
`src/lib/tenant/`:
- `context.ts` — `AsyncLocalStorage<TenantContext>`, `TenantContext = { tenantId; scope: "tenant"|"platform"; datasourceKey }`, `runWithTenant(ctx, fn)`, `getTenantContext()` (throw nếu thiếu ở đường bắt buộc).
- `scoped-models.ts` — allowlist tường minh 34 model scoped (khớp P1a) + set model global/auth-infra bị loại.
- `prisma-extension.ts` — `$allModels.$allOperations`: read op → inject where; write op → inject data; findUnique/OrThrow → rewrite findFirst/OrThrow qua base client; fail-closed; platform-scope bypass.
- `db.ts` — factory `getTenantDb(ctx)` trả client đã `$extends` (v1 map mọi `datasourceKey` → client gốc `src/lib/prisma.ts`); **North Star §7.1** forward-compat cho DB-per-tenant.
- `resolve.ts` — `getRequestTenant()` (Node): Host → `TenantDomain` (cache interface, in-memory 60s v1) → tenant; fallback `root`.
- Wire `runWithTenant` ở rìa request; Better Auth giữ client gốc.

## 6. Rủi ro còn lại & giảm thiểu
- findUnique-rewrite là chỗ dễ sai nhất → test từng op, và một test so id-cross-tenant → null.
- Nested write không phủ → chọn (b) + RLS phase sau; test nested read không rò.
- Better Auth vô tình bị bọc extension → giữ tách client rõ ràng; test signup/login vẫn chạy.
- Branch tsc đỏ tới P1c (đã chấp nhận) → P1b tự nó chưa xanh build; gate P1b = unit/integration test của `src/lib/tenant/**`, không phải `npm run build`.

## 7. Kết luận
Khả thi. Viết **spec P1b** rồi **plan P1b** theo §5, với 3 điểm §3 là các test tích hợp bắt buộc (cần 1
Postgres thật — local hoặc clone). Không có blocker kiến trúc.

## Nguồn
- [Prisma Client Extensions — query component](https://www.prisma.io/docs/orm/prisma-client/client-extensions/query)
- [Prisma Discussion #19917 — multi-tenant client with extensions](https://github.com/prisma/prisma/discussions/19917)
- [prisma-extension-nested-operations](https://www.npmjs.com/package/prisma-extension-nested-operations)
- [NestJS + Prisma RLS multi-tenancy (AsyncLocalStorage/cls pattern)](https://dev.to/moofoo/nestjspostgresprisma-multi-tenancy-using-nestjs-prisma-nestjs-cls-and-prisma-client-extensions-ok7)
