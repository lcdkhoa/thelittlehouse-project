# Spec: Tài khoản Demo/Marketing do Admin cấp

Admin (role `admin`) tạo theo lô một số tài khoản **giáo viên** hoặc **học sinh** mẫu, email đặt
theo quy tắc cố định (`giaovien01@ngoinhanho.com.vn`, `hocsinh01@ngoinhanho.com.vn`, …), mật khẩu
random hiện ra **đúng một lần** để copy đi chia sẻ (marketing, cho khách trải nghiệm trước khi
mua). Admin có thể disable tay bất kỳ lúc nào (tái dùng ban/unban đã có); nếu không disable tay,
tài khoản **tự khoá sau 14 ngày tính từ lần đăng nhập thật đầu tiên** của người cầm nó — không
phải từ lúc admin tạo.

Toàn bộ cơ chế **disable / chọn gói / chọn role / audit / impersonate / revoke session / xoá** đã
có sẵn ở `/admin/users` (`UserActionsPanel.tsx` + các route dưới `src/app/api/admin/users/[id]/*`)
và **KHÔNG đổi gì** — spec này chỉ thêm phần duy nhất còn thiếu: **tạo tài khoản theo lô** + cơ chế
tự hết hạn theo lần đăng nhập đầu.

## Quyết định (owner đã chốt)

- **Gói mặc định:** giáo viên demo = `ultra`; học sinh demo = không cấp gói (giữ `free`).
- **Tự hết hạn:** 14 ngày, tính từ **lần đăng nhập thật đầu tiên** của tài khoản đó (không phải từ
  ngày tạo — một tài khoản chưa ai đăng nhập thì chưa bắt đầu tính giờ).
- **Tạo theo lô:** nhập số lượng N, hệ thống tự sinh N cặp email/mật khẩu theo đúng quy tắc đặt
  tên cố định dưới đây (không phải random slug).
- **Quy tắc đặt tên (owner cung cấp, cố định — không cấu hình):**
  - Giáo viên: `giaovien<NN>@ngoinhanho.com.vn`
  - Học sinh: `hocsinh<NN>@ngoinhanho.com.vn`
  - `<NN>` là số thứ tự 2 chữ số (`01`, `02`, …), **tiếp nối** số lớn nhất đang có cho đúng
    prefix đó — tạo thêm lần sau không đè/trùng số của lần trước.

## Phạm vi

**Trong phạm vi:** 1 API tạo theo lô (chỉ 2 role: teacher/student, không có admin), 1 dialog UI
trong `/admin/users`, cờ đánh dấu "đây là tài khoản demo" để lọc riêng khỏi user thật, cơ chế tự
khoá sau 14 ngày kể từ lần đăng nhập đầu, 1 route đặt lại mật khẩu nếu admin lỡ mất bản copy.

**Ngoài phạm vi (để sau nếu cần):**
- Tạo user "chung" (không giới hạn 2 prefix cố định) — không phải nhu cầu hiện tại (YAGNI).
- Số ngày hết hạn cấu hình được theo từng tài khoản — hiện hard-code 14 ngày.
- Giới hạn 99 tài khoản demo/role (2 chữ số). Cần hơn → mở rộng đệm số, không xử lý ở lần này.
- Landing page công khai riêng cho demo (link tự đăng ký lấy account) — admin tạo tay, không có
  self-serve.

## Mô hình dữ liệu

Thêm 2 cột trên `User` (`prisma/schema.prisma`):

```prisma
// Đánh dấu tài khoản demo/marketing do admin cấp (D-343) — lọc riêng khỏi user
// thật ở /admin/users, không phải giá trị người dùng tự đặt được.
isDemo            Boolean   @default(false)
// Mốc đăng nhập THẬT đầu tiên (không tính lượt admin bấm Impersonate) — null =
// chưa ai đăng nhập, đồng hồ 14 ngày chưa bắt đầu. Chỉ set 1 lần, không bị ghi
// đè lại sau đó.
demoFirstLoginAt  DateTime?

@@index([isDemo, demoFirstLoginAt]) // cron quét tài khoản demo quá hạn
```

Đăng ký thêm 2 field này vào Better Auth `additionalFields` (`src/lib/auth-server.ts`), theo đúng
khuôn `tier`/`brandId` đang có — **`input: false`** cả hai, để endpoint update công khai
(`PATCH /api/account`) không cho user tự bật/tắt cờ này hay tự sửa mốc đăng nhập:

```ts
isDemo:           { type: "boolean", required: false, defaultValue: false, input: false },
demoFirstLoginAt: { type: "date",    required: false, defaultValue: null,  input: false },
```

`data` truyền vào `auth.api.createUser` đi thẳng vào `internalAdapter.createUser` (đã đọc
`node_modules/better-auth/dist/plugins/admin/routes.mjs:162-199` — bỏ qua rào `input:false`,
chỉ áp cho endpoint update công khai), nên route tạo mới ở dưới set được `isDemo`/`tier`/
`emailVerified` ngay lúc tạo mà không cần đổi gì thêm ở tầng Better Auth.

## Luồng tạo tài khoản (API mới)

`POST /api/admin/demo-accounts` — admin-only (`requireAdmin`), audited.

Request: `{ role: "teacher" | "student", count: number }` (zod: `count` 1–50; batch nào vượt quá
99 tài khoản cộng dồn cho role đó thì trả lỗi rõ ràng — không tự mở rộng đệm số).

Xử lý:

1. `prefix = role === "teacher" ? "giaovien" : "hocsinh"`, domain cố định `ngoinhanho.com.vn`.
2. Query `User` theo `email LIKE '<prefix>%@ngoinhanho.com.vn'`, tách số thứ tự, lấy max hiện có
   (0 nếu chưa có ai) → sinh tiếp `count` số kế tiếp, pad 2 chữ số.
3. Với mỗi số thứ tự `NN`: sinh mật khẩu random (đủ mạnh, ví dụ 12 ký tự), gọi
   `auth.api.createUser({ headers: req.headers, body: {
     email: "<prefix><NN>@ngoinhanho.com.vn",
     password,
     name: role === "teacher" ? \`Giáo viên demo ${NN}\` : \`Học sinh demo ${NN}\`,
     role,
     data: {
       isDemo: true,
       emailVerified: true,
       tier: role === "teacher" ? "ultra" : undefined,
       // Hạn phụ, độc lập với đồng hồ 14-ngày-từ-lần-đăng-nhập-đầu ở dưới — chỉ
       // là lưới an toàn cho trường hợp KHÔNG AI đăng nhập nên đồng hồ chính
       // không bao giờ chạy: cron hết hạn gói đã có sẵn
       // (`/api/cron/subscriptions`, không đổi gì) tự rơi tier về free sau đó.
       tierExpiresAt: role === "teacher" ? <ngày tạo + 14 ngày> : undefined,
     },
   } })`.
4. Không set `brandId` — domain `ngoinhanho.com.vn` (gốc, không phải subdomain `hocvui.*`) đã tự
   resolve về brand mặc định (`nha-nho`) qua `resolveBrandIdFromHost` sẵn có
   (`src/brands/registry.ts` — đã xác nhận `hoc-vui` chỉ chiếm `hocvui.ngoinhanho.com.vn`, còn
   `nha-nho` là catch-all không khai `hostnames`), khớp đúng ý muốn.
5. Audit **một bản ghi cho cả lô** (không phải N bản): `logAdminAction({ action:
   "user.create_demo_batch", resource: "user", detail: { role, count, emails: [...] } })` —
   **KHÔNG** ghi mật khẩu vào audit log dưới bất kỳ hình thức nào.
6. Response: `{ accounts: [{ email, password, name }, …] }`.

## UI — hiện mật khẩu đúng một lần

Dialog mới trong `/admin/users` (nút "Tạo tài khoản demo" cạnh `UsersToolbar`, theo khuôn
`ModernDialog` + `ModernTextField` + `ModernButton` như `GrantSeatsDialog`): chọn role (teacher/
student), nhập số lượng, bấm tạo → hiện bảng kết quả (email + mật khẩu, nút copy từng dòng / copy
tất cả). Đóng dialog là **mất vĩnh viễn** — Better Auth hash ngay, không đọc lại được. Cảnh báo rõ
trong UI trước khi đóng.

Nếu admin lỡ đóng dialog trước khi copy: route nhỏ mới `POST /api/admin/users/[id]/set-password`
(bọc `auth.api.setUserPassword`, cùng khuôn `ban/route.ts`) sinh mật khẩu mới, hiện lại đúng một
lần theo cùng cơ chế.

## Đăng nhập lần đầu → bắt đầu đồng hồ 14 ngày

Mở rộng hook đang có sẵn `databaseHooks.session.create.after` trong `src/lib/auth-server.ts:246`
(hiện đang làm việc "evict session cũ nếu vượt trần thiết bị theo tier") — thêm bước:

```ts
if (!session.impersonatedBy) {
  const target = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { isDemo: true, demoFirstLoginAt: true },
  });
  if (target?.isDemo && !target.demoFirstLoginAt) {
    await prisma.user.update({
      where: { id: session.userId },
      data: { demoFirstLoginAt: new Date() },
    });
  }
}
```

**Vì sao cần lọc `impersonatedBy`:** đã đọc `node_modules/better-auth/dist/plugins/admin/
routes.mjs:594-597` — nút "Impersonate" (admin tự vào xem account demo trước khi phát) tạo session
qua `internalAdapter.createSession(targetUser.id, true, { impersonatedBy: adminId }, true)`, **đi
qua cùng hook `session.create.after`** này. Không lọc thì admin tự bấm Impersonate để kiểm tra
trước khi gửi đi sẽ vô tình bấm giờ 14 ngày chạy trước khi khách thật kịp đăng nhập — đúng loại bug
"hành vi ẩn" mà lẽ ra phải bắt trước khi ship.

## Tự khoá sau 14 ngày — cron mới

`GET /api/cron/demo-accounts` — route mới, **tách riêng** khỏi `/api/cron/subscriptions` (khác mối
quan tâm: cron kia lo hạn *gói trả phí*, cron này lo hạn *tài khoản demo*; gộp chung sẽ làm cron
subscriptions phải biết về khái niệm demo mà nó không cần biết). Cùng khuôn xác thực
`Authorization: Bearer ${CRON_SECRET}` như `subscriptions/route.ts:13-15`.

```ts
const cutoff = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
const expired = await prisma.user.findMany({
  where: { isDemo: true, banned: { not: true }, demoFirstLoginAt: { lte: cutoff } },
  select: { id: true, email: true },
});
for (const u of expired) {
  await prisma.user.update({
    where: { id: u.id },
    data: {
      banned: true,
      banReason: "Demo account — hết 14 ngày kể từ lần đăng nhập đầu",
      updatedAt: new Date(),
    },
  });
}
```

Cần đăng ký thêm entry trong Vercel Cron (`vercel.json`) — cùng cách `subscriptions` đã đăng ký.

**Đã xác minh (không phải suy đoán), và một câu hỏi thật còn mở:**

- `auth.api.banUser` **và** `auth.api.revokeUserSessions` đều bắt buộc có session admin phía sau
  (`use: [adminMiddleware]`, đọc thẳng `ctx.context.session.user.id` không qua nhánh optional —
  `node_modules/better-auth/dist/plugins/admin/routes.mjs:522-531,726-734`) — cron chạy bằng
  `CRON_SECRET`, không có session, nên **không gọi được hai API này**. Vì vậy cron ở trên cập nhật
  cột `banned` bằng Prisma thẳng, không qua Better Auth.
- Việc đó vẫn **chặn được lượt đăng nhập tiếp theo**: cờ `banned` được kiểm tra trực tiếp từ DB
  trong một hook của chính admin plugin, chạy ở **lúc tạo session mới** (đăng nhập) —
  `node_modules/better-auth/dist/plugins/admin/admin.mjs:33-49`
  (`session.create.before` → `internalAdapter.findUserById(...).banned`) — hook này chỉ đọc giá
  trị cột, không quan tâm ai/bằng cách nào set `banned=true`, nên update bằng Prisma thẳng vẫn có
  hiệu lực đầy đủ với người **chưa** đăng nhập lúc cron chạy.
- **Câu hỏi còn mở:** nếu demo user đang có sẵn 1 session **còn hiệu lực** đúng lúc cron ban họ
  (đã đăng nhập trước đó, cookie chưa hết hạn), việc set `banned=true` bằng Prisma **không tự huỷ
  session đang sống** đó — hook trên chỉ chạy ở `session.create`, không phải mỗi lần request đọc
  session. `banUser` (qua UI) xử lý việc này bằng `internalAdapter.deleteUserSessions(...)` ngay
  trong cùng transaction — nhưng đó là API nội bộ của Better Auth, chỉ dùng được **trong** một
  endpoint/hook của chính nó, không export ra để gọi rời từ route thường. Ứng dụng này còn dùng
  **Upstash Redis làm secondary storage cho session** khi có cấu hình (`src/lib/auth-server.ts:90-
  138,326-338` — "session được phục vụ từ snapshot Redis, không phải Postgres" khi bật), nên xoá
  `prisma.session` thẳng (nếu bảng đó vẫn còn dùng) chưa chắc dọn được bản cache Redis. **Cần xác
  minh lúc viết code**: `auth` (kết quả `betterAuth(...)`) có lộ được `internalAdapter`/`$context`
  ra ngoài để cron gọi thẳng `deleteUserSessions` không (nhiều bản Better Auth có `auth.$context`
  cho đúng việc này) — nếu có thì dùng nó; nếu không, chấp nhận rằng ban qua cron chỉ chặn **lượt
  đăng nhập sau**, còn session đang mở sống tới khi tự hết hạn tự nhiên (không phải bug chặn được
  hoàn toàn, nhưng vẫn là cải thiện thật so với hiện trạng — hiện tại demo account không tự khoá gì
  cả).

## Trang quản trị `/admin/users`

- **Filter mới** trong `UsersToolbar.tsx`: nhóm `demo` (single: "Chỉ tài khoản demo" / mặc định ẩn
  khỏi danh sách hay hiện lẫn — cần hỏi owner lúc viết plan chi tiết UI, xem mục "Câu hỏi mở").
- **Badge** trong `UsersTable.tsx` và `UserActionsPanel.tsx`: chip "Demo" cạnh chip role, tái dùng
  `ModernChip` tone `neutral`.
- Không thêm cột riêng cho `demoFirstLoginAt` ở bảng danh sách (đủ xem trong trang chi tiết) — giữ
  bảng gọn, tránh phình cột như `plan` mới thêm gần đây (D-311).

## Audit

Action mới `user.create_demo_batch` (không phải `user.create` — để phân biệt rõ trong
`/admin/audits` giữa "tạo tài khoản demo theo lô" và một hành vi tạo user thường sau này nếu có).
Action `user.set_password` cho route đặt lại mật khẩu.

## Kiểm thử (theo ngưỡng D-234 ~70% code mới)

- Route tạo lô: sinh đúng số lượng, đúng prefix, tiếp số đúng khi đã có sẵn (không đè/trùng), lỗi
  rõ khi vượt 99, audit không chứa mật khẩu, chặn non-admin (403).
- Hook `session.create.after`: dựng test độc lập cho nhánh mới — set `demoFirstLoginAt` lần đăng
  nhập thật đầu, **giữ nguyên `null` khi session có `impersonatedBy`**, không ghi đè nếu đã có giá
  trị (đăng nhập lần 2 không dịch mốc).
- Cron: quét đúng tài khoản quá 14 ngày kể từ `demoFirstLoginAt`, bỏ qua tài khoản chưa từng đăng
  nhập (`demoFirstLoginAt: null`) và tài khoản đã banned sẵn, chặn thiếu `CRON_SECRET`.
- UI dialog: hiện đúng bảng kết quả, cảnh báo trước khi đóng, nút copy.

## Quyết định bổ sung (owner chốt 2026-08-06)

1. **Filter "demo" mặc định ẩn** khỏi danh sách chính ở `/admin/users` — user thật không bị lẫn,
   bấm filter mới thấy tài khoản demo. Khớp đúng lý do ban đầu (tách riêng để dễ audit).
2. **Tên hiển thị cố định**, không có ô sửa tay — `Giáo viên demo <NN>` / `Học sinh demo <NN>` là
   đủ, đúng tinh thần tạo theo lô nhanh, không cần đặt tên riêng từng cái.
3. **`count` tối đa 50/lần giữ nguyên** — đủ dư so với nhu cầu "10, 20" đã nêu; gọi nhiều lần nếu
   cần hơn (số thứ tự tự tiếp nối, không đè).
