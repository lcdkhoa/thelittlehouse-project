# F-060 Admin Orders Console

Domain: Commercial
Status: as-is (verified 2026-12-12)

## Summary

Admins review and manually resolve orders (the active fulfillment path for `VIETQR` transfers per `D-114`) on `/admin/orders` (`AdminOrdersPage`), backed by `GET /api/admin/orders` and `PATCH /api/admin/orders/{orderCode}/status` (`D-115`, `D-120`). `GET /api/admin/orders` supports server-side filtering (`q`, multi-select `status`, `plan`, `provider`, `from`/`to` date range) and pagination (`page`, `pageSize`), projecting out `rawPayload` (`D-116`, `D-120`). `PATCH /api/admin/orders/{orderCode}/status` accepts `"PAID"` or `"CANCELED"` on `PENDING` orders only, atomically claiming `PENDING → PAID` + `applySubscriptionForOrder` (`F-057`) + `refreshUserSessionCache` (`D-122`) or `PENDING → CANCELED`, and logging `order.activate` / `order.cancel` to `AdminAuditLog`.

## Roles

| Role          | Access                                                                                                                                 |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| student       | see S-060-9 (403 on `/api/admin/orders*`; `/admin/orders` guarded by `AuthGuard`)                                                      |
| teacher-owner | not applicable — course ownership grants no admin order-console access; see teacher                                                    |
| co-teacher    | not applicable — co-teacher status grants no admin order-console access; see teacher                                                   |
| admin         | see S-060-1, S-060-2, S-060-3, S-060-4, S-060-5, S-060-6, S-060-7, S-060-8, S-060-10, S-060-11, S-060-12, S-060-13, S-060-14, S-060-15 |
| teacher       | see S-060-9 (403 on `/api/admin/orders*`; `/admin/orders` guarded by `AuthGuard`)                                                      |
| anonymous     | see S-060-9 (401 unpinned on `/api/admin/orders*`; `/admin/orders` guarded by `AuthGuard`)                                             |

## Rules

- **BR-060-1:** `GET /api/admin/orders` runs `requireAdmin(req)` (`401`/`403`) → `adminOrdersQuerySchema.parse(Object.fromEntries(new URL(req.url).searchParams))` (`400` on invalid `page`/`pageSize`), builds one shared `Prisma.OrderWhereInput` (`status` CSV via `csvEnum` including `"EXPIRED"` even though `ORDER_STATUSES` excludes it; `plan` case-insensitive CSV via `csvString`; `provider` CSV via `csvEnum`; `q` case-insensitive `orderCode` or `user.email`; `from`/`to` `createdAt` bounds), runs `findMany` (ordered by `createdAt: "desc"`, omitting `rawPayload`) + `count` in `Promise.all`, and returns `{ orders, total }`. Unrecognized enum values in `status`/`provider` are stripped by `csvEnum` rather than returning `400` (`D-303`).
  Evidence:
  - decision: D-116
  - decision: D-120
  - decision: D-303
  - endpoint: GET /api/admin/orders
  - code: src/app/api/admin/orders/route.ts#GET
  - code: src/lib/validation.ts#adminOrdersQuerySchema
  - test: src/app/api/admin/orders/route.test.ts › GET /api/admin/orders › returns { orders, total } for an admin
  - test: src/app/api/admin/orders/route.test.ts › GET /api/admin/orders — lọc nhiều giá trị › findMany và count dùng CÙNG một where — nếu lệch thì phân trang sai
- **BR-060-2:** `PATCH /api/admin/orders/{orderCode}/status` runs `requireAdmin(req)` (`401`/`403`) → `adminOrderStatusSchema.parse` (`400`, `status: "PAID" | "CANCELED"`) → `prisma.order.findUnique({ where: { orderCode } })` (`404` if missing) → `order.status !== "PENDING"` check (`400 "Order is not pending review"`). There is no self-target block: an `admin` may activate or cancel their own order. Neither `/api/admin/orders*` nor `/admin/orders` checks `brand.flags.billing`.
  Evidence:
  - decision: D-114
  - endpoint: PATCH /api/admin/orders/{orderCode}/status
  - code: src/app/api/admin/orders/[orderCode]/status/route.ts#PATCH
  - code: src/lib/validation.ts#adminOrderStatusSchema
  - test: src/app/api/admin/orders/[orderCode]/status/route.test.ts › PATCH /api/admin/orders/[orderCode]/status › returns 404 when the order is missing
  - test: src/app/api/admin/orders/[orderCode]/status/route.test.ts › PATCH /api/admin/orders/[orderCode]/status › returns 400 when the order is not pending
- **BR-060-3:** On `status === "PAID"`, `PATCH /api/admin/orders/{orderCode}/status` executes `prisma.$transaction` with atomic `tx.order.updateMany({ where: { id: order.id, status: "PENDING" } })` (`count === 0` throws `ORDER_NOT_PENDING` → `400`), merges `activatedByAdmin: admin.email` into `rawPayload`, calls `applySubscriptionForOrder(order.id, tx)` (`F-057`), calls `refreshUserSessionCache(order.userId)` post-commit (`D-122`), and logs `order.activate` to `AdminAuditLog`. On `status === "CANCELED"`, it atomically updates `PENDING → CANCELED` (`canceledByAdmin: admin.email`), returns `400` if `count === 0`, and logs `order.cancel` to `AdminAuditLog` without granting a tier or touching `Discount.redemptionCount`.
  Evidence:
  - decision: D-114
  - decision: D-122
  - code: src/app/api/admin/orders/[orderCode]/status/route.ts#PATCH
  - code: src/lib/subscription.ts#applySubscriptionForOrder
  - test: src/app/api/admin/orders/[orderCode]/status/route.test.ts › PATCH /api/admin/orders/[orderCode]/status › activates a PENDING order (PAID) and grants the tier
  - test: src/app/api/admin/orders/[orderCode]/status/route.test.ts › PATCH /api/admin/orders/[orderCode]/status › cancels a PENDING order without granting a tier

## Scenarios

### S-060-1 Admin lists orders with server-side pagination and projection (no rawPayload)

Role: admin
Given an authenticated `admin` requesting `GET /api/admin/orders`
When `page` and `pageSize` (default `1`, `10`, max `100`) are supplied
Then `GET` returns `200` `{ orders, total }` ordered by `createdAt` desc with `user: { id, name, email }` and without `rawPayload`
Evidence:

- decision: D-120
- code: src/app/api/admin/orders/route.ts#GET
- test: src/app/api/admin/orders/route.test.ts › GET /api/admin/orders › returns { orders, total } for an admin

### S-060-2 Admin filters orders by multi-select status, plan, provider, search query, and date range

Role: admin
Given an authenticated `admin` calling `GET /api/admin/orders`
When supplying CSV `status`, `plan`, `provider`, text `q` (`orderCode` or `user.email`), or `from`/`to` ISO dates
Then `findMany` and `count` share the exact same `where` clause, `status`/`provider` strip unknown enum values (`csvEnum`) instead of returning `400`, and empty/all-invalid CSV lists omit the filter rather than generating `{ in: [] }`
Evidence:

- decision: D-300
- decision: D-303
- code: src/app/api/admin/orders/route.ts#GET
- code: src/lib/validation.ts#adminOrdersQuerySchema
- test: src/app/api/admin/orders/route.test.ts › GET /api/admin/orders › builds a status + search filter from the query
- test: src/app/api/admin/orders/route.test.ts › GET /api/admin/orders — lọc nhiều giá trị › status CSV → { in: [...] }
- test: src/app/api/admin/orders/route.test.ts › GET /api/admin/orders — lọc nhiều giá trị › toàn giá trị lạ → bỏ lọc hẳn, vẫn 200
- test: src/app/api/admin/orders/route.test.ts › GET /api/admin/orders — lọc nhiều giá trị › findMany và count dùng CÙNG một where — nếu lệch thì phân trang sai

### S-060-3 Admin activates a PENDING order (PAID) and grants subscription

Role: admin
Given an authenticated `admin` and a `PENDING` `Order` (including the admin's own order)
When calling `PATCH /api/admin/orders/{orderCode}/status` with `{ status: "PAID" }`
Then the route atomically claims `PENDING → PAID` (`activatedByAdmin`), calls `applySubscriptionForOrder`, refreshes `refreshUserSessionCache`, logs `order.activate` to `AdminAuditLog`, and returns `200` `{ status: "PAID" }`
Evidence:

- decision: D-114
- decision: D-122
- code: src/app/api/admin/orders/[orderCode]/status/route.ts#PATCH
- test: src/app/api/admin/orders/[orderCode]/status/route.test.ts › PATCH /api/admin/orders/[orderCode]/status › activates a PENDING order (PAID) and grants the tier

### S-060-4 Admin cancels a PENDING order (CANCELED) without granting tier

Role: admin
Given an authenticated `admin` and a `PENDING` `Order`
When calling `PATCH /api/admin/orders/{orderCode}/status` with `{ status: "CANCELED" }`
Then the route atomically updates `PENDING → CANCELED` (`canceledByAdmin`), logs `order.cancel` to `AdminAuditLog`, skips `applySubscriptionForOrder`, and returns `200` `{ status: "CANCELED" }`
Evidence:

- code: src/app/api/admin/orders/[orderCode]/status/route.ts#PATCH
- test: src/app/api/admin/orders/[orderCode]/status/route.test.ts › PATCH /api/admin/orders/[orderCode]/status › cancels a PENDING order without granting a tier

### S-060-5 Missing order returns 404 on PATCH /api/admin/orders/{orderCode}/status

Role: admin
Given an authenticated `admin` calling `PATCH /api/admin/orders/{orderCode}/status` for an unknown `orderCode`
When `prisma.order.findUnique` returns `null`
Then the route returns `404` `"Order not found"`
Evidence:

- code: src/app/api/admin/orders/[orderCode]/status/route.ts#PATCH
- test: src/app/api/admin/orders/[orderCode]/status/route.test.ts › PATCH /api/admin/orders/[orderCode]/status › returns 404 when the order is missing

### S-060-6 Non-PENDING order or concurrent webhook claim returns 400 on PATCH

Role: admin
Given an order already `PAID`, `FAILED`, or `CANCELED` (or claimed concurrently by the VietQR webhook between read and `updateMany`, where `count === 0` throws `ORDER_NOT_PENDING` — no test pins the race path; the cited test covers only an already-non-`PENDING` row)
When an `admin` calls `PATCH /api/admin/orders/{orderCode}/status`
Then the route returns `400` `"Order is not pending review"` without re-applying the subscription
Evidence:

- code: src/app/api/admin/orders/[orderCode]/status/route.ts#PATCH
- test: src/app/api/admin/orders/[orderCode]/status/route.test.ts › PATCH /api/admin/orders/[orderCode]/status › returns 400 when the order is not pending

### S-060-7 Invalid status body returns 400 (zod) on PATCH

Role: admin
Given an authenticated `admin` sending a status other than `"PAID"` or `"CANCELED"` (e.g. `"PENDING"` or `"EXPIRED"`)
When `adminOrderStatusSchema.parse` runs
Then `handleApiError` returns `400` `errors.validation` (status pinned by the cited test; the `errors.validation` body is unpinned)
Evidence:

- code: src/app/api/admin/orders/[orderCode]/status/route.ts#PATCH
- code: src/lib/validation.ts#adminOrderStatusSchema
- test: src/app/api/admin/orders/[orderCode]/status/route.test.ts › PATCH /api/admin/orders/[orderCode]/status › returns 400 on an invalid status (zod)

### S-060-8 Invalid pagination query returns 400 (zod) on GET /api/admin/orders

Role: admin
Given an authenticated `admin` calling `GET /api/admin/orders` with `page < 1` or `pageSize > 100`
When `adminOrdersQuerySchema.parse` runs
Then `handleApiError` returns `400` `errors.validation` (no test pins this)
Evidence:

- code: src/app/api/admin/orders/route.ts#GET
- code: src/lib/validation.ts#adminOrdersQuerySchema

### S-060-9 Non-admin and anonymous callers rejected on /api/admin/orders* (401 unpinned / 403)

Role: anonymous, student, teacher
Given an unauthenticated caller (`401` unpinned in tests — cited tests only mock `403` from `requireAdmin`) or a `student`/`teacher`
When requesting `GET /api/admin/orders` or `PATCH /api/admin/orders/{orderCode}/status`
Then `requireAdmin` rejects before any query or mutation
Evidence:

- code: src/app/api/admin/orders/route.ts#GET
- code: src/app/api/admin/orders/[orderCode]/status/route.ts#PATCH
- test: src/app/api/admin/orders/route.test.ts › GET /api/admin/orders › maps a 403 from requireAdmin
- test: src/app/api/admin/orders/[orderCode]/status/route.test.ts › PATCH /api/admin/orders/[orderCode]/status › maps a 403 from requireAdmin

### S-060-10 /admin/orders toolbar syncs search, filters, and page-1 reset with /api/admin/orders

Role: admin
Given an `admin` on `/admin/orders` (`AdminOrdersPage`)
When typing in `ModernSearchBar` (350ms debounce), applying `ModernFilter` (`status` including `"EXPIRED"` — a dead option added in `D-300` that `D-460`'s `CHECK` constraint made unmatchable, `plan`, `provider`, `created` date range via `apiFilterParams`), or removing an `ActiveFilterChips` chip
Then the page resets `page=1` when filters change (unless already on page 1), preserves filters in `ModernPagination` and `RowActionsMenu` `viewHref`, and fetches `/api/admin/orders`
Evidence:

- decision: D-300
- decision: D-301
- decision: D-445
- decision: D-460
- code: src/app/admin/orders/page.tsx#AdminOrdersPage
- test: src/app/admin/orders/page.test.tsx › /admin/orders — filter → query param › dịch preset ngày thành from/to, không gửi khoá 'created'
- test: src/app/admin/orders/page.test.tsx › /admin/orders — đổi filter thì về trang 1 › đang ở trang 2, áp bộ lọc mới ⇒ nhảy về trang 1
- test: src/app/admin/orders/page.test.tsx › /admin/orders — loading indicator & viewHref › preserves searchParams in row viewHref

### S-060-11 /admin/orders deep-links detail modal via ?id= and falls back to by-id API

Role: admin
Given an `admin` opening `/admin/orders?id=<orderId>` or clicking a row
When the order is not in the current `orders` page
Then `AdminOrdersPage` fetches `GET /api/payments/orders/by-id/{orderId}` (`F-056`) to populate the detail `ModernDialog` (showing `Activate`/`Cancel` actions when `status === "PENDING"`; no test pins the `by-id` call in `page.test.tsx`). When deep-linked via `?id=<orderCode>` and the row is not on the current page, it hits the same `by-id` 404 wall as `/order` (`OQ-056-2`).
Evidence:

- decision: D-120
- code: src/app/admin/orders/page.tsx#AdminOrdersPage

### S-060-12 /admin/orders routes PATCH 4xx to banner and GET/PATCH 5xx to snackbar

Role: admin
Given an `admin` on `/admin/orders` (`AdminOrdersPage`)
When `GET /api/admin/orders` fails (`500` snackbar), `PATCH` returns `403`/`4xx` (inline `ModernAlert` banner), or `PATCH` returns `500` (`ModernSnackbar` toast)
Then errors route to the 3-tier surfaces via `useFormErrors` while keeping `orders` updated in place on success
Evidence:

- decision: D-447
- code: src/app/admin/orders/page.tsx#AdminOrdersPage
- test: src/app/admin/orders/page.test.tsx › /admin/orders — lỗi GET và PATCH › routes a GET list failure to the system snackbar
- test: src/app/admin/orders/page.test.tsx › /admin/orders — lỗi GET và PATCH › shows a PATCH authorization error in the action banner
- test: src/app/admin/orders/page.test.tsx › /admin/orders — lỗi GET và PATCH › routes a PATCH 500 response to the system snackbar

### S-060-13 Admin cannot activate a CANCELED or FAILED order that was actually paid (400)

Role: admin
Given a `CANCELED` or `FAILED` `Order` for which a late transfer or gateway payment actually arrived
When an `admin` tries to activate it via `PATCH /api/admin/orders/{orderCode}/status` with `{ status: "PAID" }`
Then the route rejects with `400` `"Order is not pending review"`; the only remediation is a manual tier grant (`F-054`) or manual refund
Evidence:

- code: src/app/api/admin/orders/[orderCode]/status/route.ts#PATCH
- test: src/app/api/admin/orders/[orderCode]/status/route.test.ts › PATCH /api/admin/orders/[orderCode]/status › returns 400 when the order is not pending

### S-060-14 Admin PATCH accepts MOMO/VNPAY orders, ignores expiresAt, and sends no email

Role: admin
Given a `PENDING` `Order` with `provider: "MOMO"` or `"VNPAY"` (even past `expiresAt`)
When an `admin` calls `PATCH /api/admin/orders/{orderCode}/status` with `"PAID"` or `"CANCELED"`
Then `PATCH` succeeds (ignoring `provider` and `expiresAt`), and neither branch sends an email to the buyer or admin
Evidence:

- code: src/app/api/admin/orders/[orderCode]/status/route.ts#PATCH

### S-060-15 Unparseable from/to date query returns 500 on GET /api/admin/orders (unpinned)

Role: admin
Given an authenticated `admin` calling `GET /api/admin/orders` with an unparseable `from` or `to` string (e.g. `from=not-a-date`)
When `new Date(from)` produces `Invalid Date` and passes to `prisma.order.findMany`
Then Prisma throws a validation error and `handleApiError` returns `500` (no test pins this)
Evidence:

- code: src/app/api/admin/orders/route.ts#GET
- code: src/lib/api-helpers.ts#handleApiError

## Endpoints

| Method & Path                              | Purpose                                      |
| ------------------------------------------ | -------------------------------------------- |
| GET /api/admin/orders                      | Paginated, filtered order list (admin)       |
| PATCH /api/admin/orders/{orderCode}/status | Manually mark PENDING order PAID or CANCELED |

## UI surfaces

- **admin:** `/admin/orders` (`AdminOrdersPage`, guarded by `AdminLayout` `AuthGuard`) renders `ModernAppPage`, `ModernSearchBar`, `ModernFilter`, `ActiveFilterChips`, order table with `ModernOrderStatusChip` + `RowActionsMenu`, `ModernPagination`, detail `ModernDialog`, and confirm `ModernDialog`.
  Evidence:
  - code: src/app/admin/orders/page.tsx#AdminOrdersPage
  - code: src/app/admin/layout.tsx#AdminLayout

## Data

- `Order` (see `F-056`)
- `AdminAuditLog` (`order.activate`, `order.cancel`)

## Open questions

None.
