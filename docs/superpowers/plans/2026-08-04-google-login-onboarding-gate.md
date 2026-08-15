# Google Login — Cổng chọn vai trò (Onboarding Gate) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: dùng `superpowers:executing-plans` để thi hành
> plan này theo từng task. **KHÔNG dùng subagent** — `CLAUDE.md` §Conventions cấm, vì subagent
> khởi động từ ngữ cảnh trắng nên sẽ suy lại (và bịa lại) những thứ phiên này đã đọc tận mắt
> trong `node_modules/better-auth`. Các bước dùng cú pháp checkbox (`- [ ]`).

**Goal:** Bật đăng nhập Google mà không để giáo viên (khách TRẢ TIỀN) âm thầm bị gán
`role=student`, bằng một cổng bắt buộc chọn vai trò cho mọi tài khoản tạo qua OAuth.

**Architecture:** Thêm cột mốc `User.roleChosenAt` (nullable) — thứ duy nhất phân biệt được
"đã chọn student" với "chưa bao giờ được hỏi", vì `role` đã `@default("student")`. Đăng ký
bằng email+mật khẩu **đóng dấu ngay** (form đã hỏi vai trò); đăng ký qua Google để `null`.
Better Auth đá thẳng người dùng MỚI sang `/onboarding/role` bằng `newUserCallbackURL`; ai đóng
tab giữa chừng thì bị `AuthGuard` chặn ở lần vào sau. Chọn xong → `POST /api/account/role`.

**Tech Stack:** Next.js 16 App Router · Better Auth **1.6.25** (đã đọc source, không suy đoán) ·
Prisma 7 / PostgreSQL (schema `littlehouse`) · MUI 9 · Vitest + RTL.

## Global Constraints

- **Quyết định của owner (2026-08-04) — không được tự đổi:**
  - **Chỉ phương án A**: một cổng chặn duy nhất. **KHÔNG** làm phương án C (hai nút
    "đăng ký làm học viên/giáo viên với Google" mang `intendedRole` qua `additionalData`), dù đã
    xác minh là chạy được. Đừng "tối ưu thêm" bằng cách nhét C vào.
  - **Xoá hẳn Microsoft** khỏi code — không phải chỉ tắt bằng env.
  - **Chỉ brand Nhà Nhỏ** bật OAuth. Học Vui Online giữ `socialLogin: false`.
  - **Giữ `accountLinking.requireLocalEmailVerified` ở mặc định `true`** (không khai đè). Chỉ thêm
    màn báo lỗi tử tế + lối thoát.
- **Ngưỡng test: ~70% coverage trên code mới** là đủ merge (D-234). Không hạ
  `coverage-baseline.json` hay floor 90% trong `vitest.config.ts`.
- **Test đủ 4 vai** (D-213) ở mọi đơn vị rẽ nhánh theo vai: student / teacher-owner /
  co-teacher ACCEPTED / admin. Assert **hành vi quan sát được**, không assert lời gọi mock.
- **i18n**: mọi chữ người dùng thấy phải có **cả `vi` và `en`**. Không hardcode chuỗi UI.
- **Commit**: tác giả `lcdkhoa <lcdkhoa@hotmail.com>`, **KHÔNG** thêm trailer `Co-Authored-By:`.
- **Format**: chỉ `npx prettier --write <file vừa sửa>`. **KHÔNG** chạy `npm run format`.

## Bằng chứng đã đọc tận mắt (đừng đọc lại, cũng đừng nghi ngờ rồi làm khác)

| Khẳng định                                                                                            | Nguồn                                                                                                                      |
| ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `signIn.social` nhận `newUserCallbackURL`; người dùng MỚI được đá tới đó                              | `sign-in.mjs` body schema; `api/routes/callback.mjs:172` — `result.isRegister ? newUserURL \|\| callbackURL : callbackURL` |
| Lỗi OAuth đi tới `errorCallbackURL` kèm `?error=<code>`, khoảng trắng thành `_`                       | `oauth2/errors.mjs` `redirectOnError`; `callback.mjs:163` `result.error.split(" ").join("_")`                              |
| Người có account chưa verify email bị chặn nối → `"account not linked"` → `?error=account_not_linked` | `oauth2/link-account.mjs:22-28`                                                                                            |
| **`requireLocalEmailVerified` là vế ĐỘC LẬP** — đặt `trustedProviders` KHÔNG gỡ được chặn             | `link-account.mjs:23`, hai vế nối bằng `\|\|`                                                                              |
| **Redis cache cả object `user` trong mỗi session**                                                    | `db/internal-adapter.mjs:24-41` `refreshUserSessions`                                                                      |
| Chỉ `internalAdapter.updateUser` mới gọi `refreshUserSessions`                                        | `db/internal-adapter.mjs:516-525`                                                                                          |
| `auth.api.updateUser` **loại bỏ** field khai `input:false`                                            | `api/routes/update-user.mjs:54` — `parseUserInput(..., "update")`                                                          |
| `cookieCache.enabled: false`, `secondaryStorage: redis`                                               | `src/lib/auth-server.ts:149-151`, `:312`                                                                                   |
| `AuthGuard` là chốt chặn server duy nhất, đã đọc `x-pathname`                                         | `src/components/AuthGuard/index.tsx`                                                                                       |
| `x-pathname` do middleware đặt                                                                        | `src/proxy.ts` (cuối hàm `proxy`)                                                                                          |
| `POST /api/account/role` **chưa có ai gọi**                                                           | `grep -rn "account/role" src` → chỉ 1 comment ở `auth-server.ts:337`                                                       |
| Cột user không có `@map` ⇒ tên cột DB = camelCase; bảng `littlehouse.users`                           | `prisma/schema.prisma:32-113`                                                                                              |
| Microsoft chỉ nằm ở 6 file                                                                            | `grep -rln "microsoft\|Microsoft\|MICROSOFT" src .env.sample`                                                              |

## 🚨 Bẫy chí mạng — đọc trước Task 2

`roleChosenAt` phải là `input: false` (client không được tự đóng dấu để né cổng). Nhưng
`auth.api.updateUser` **vứt bỏ** field `input:false`. Nếu vì thế mà ghi bằng
`prisma.user.update` **rồi thôi**, Redis vẫn giữ `user` cũ với `roleChosenAt: null` ⇒
`AuthGuard` đọc lại vẫn thấy `null` ⇒ **đá về `/onboarding/role` vô hạn**, người dùng kẹt cứng
không thoát nổi (kể cả owner).

**Thứ tự BẮT BUỘC, không được đảo:**

1. `prisma.user.update({ data: { roleChosenAt: new Date() } })` — ghi DB trước.
2. `auth.api.updateUser({ body: { role }, headers })` — bên trong nó `updateWithHooks` đọc lại
   nguyên hàng user **đã có `roleChosenAt`**, rồi `refreshUserSessions(user)` bơm hàng đó vào
   mọi session trong Redis.

Đảo thứ tự = cache được làm mới bằng hàng CŨ ⇒ đúng cái vòng lặp trên.

## File Structure

**Tạo mới**

| File                                                                     | Trách nhiệm                                                                                          |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `prisma/migrations/20260804120000_add_user_role_chosen_at/migration.sql` | Thêm cột + **backfill** người dùng cũ. Thuần cộng thêm, không phá hỏng code đang chạy.               |
| `src/app/onboarding/role/page.tsx`                                       | Trang cổng (client): hai thẻ Học viên / Giáo viên + nút Đăng xuất.                                   |
| `src/app/onboarding/role/page.test.tsx`                                  | Test trang cổng.                                                                                     |
| `src/app/onboarding/layout.tsx`                                          | Bọc `OnboardingGuard` — cần đăng nhập, **không** chịu cổng vai trò (nếu không thì tự đá chính mình). |
| `src/components/AuthGuard/needsRoleChoice.ts`                            | Vị từ thuần `needsRoleChoice(user)` — tách riêng để test không cần dựng cả server component.         |
| `src/components/AuthGuard/needsRoleChoice.test.ts`                       | Test vị từ.                                                                                          |

**Sửa**

| File                                            | Sửa gì                                                                                                                        |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `prisma/schema.prisma:46`                       | Thêm `roleChosenAt DateTime?` ngay dưới `role`.                                                                               |
| `src/lib/auth-server.ts:159-175`                | Khai `roleChosenAt` trong `additionalFields` với `input: false`.                                                              |
| `src/lib/auth-server.ts:100-112`                | Xoá khối `socialProviders.microsoft`.                                                                                         |
| `src/lib/auth-server.ts:188-196`                | Hook `create.before` đóng dấu `roleChosenAt` khi có `intendedRole`.                                                           |
| `src/lib/auth.ts:243-255`                       | `getCurrentUser` trả thêm `roleChosenAt`.                                                                                     |
| `src/lib/auth.ts` (type `AuthUser`)             | Thêm trường `roleChosenAt: Date \| null`.                                                                                     |
| `src/components/AuthGuard/index.tsx`            | Chèn cổng sau khi kiểm role.                                                                                                  |
| `src/app/api/account/role/route.ts`             | Đóng dấu `roleChosenAt` theo đúng thứ tự ở trên.                                                                              |
| `src/components/Auth/SocialButtons.tsx`         | Xoá nút Microsoft; thêm `newUserCallbackURL` + `errorCallbackURL`.                                                            |
| `src/components/Auth/SocialButtons.test.tsx`    | Bỏ ca Microsoft; thêm ca 2 URL mới.                                                                                           |
| `src/lib/auth-server.test.ts`                   | Bỏ ca Microsoft.                                                                                                              |
| `src/app/signup/page.tsx:74`                    | Bọc `SocialButtons` trong `flags.socialLogin` (**bug đang có sẵn**).                                                          |
| `src/components/Auth/LoginForm.tsx`             | Đọc `?error=` và hiện banner tầng-2.                                                                                          |
| `src/app/account/page.tsx`                      | Truyền `hasPassword` xuống `ChangePasswordSection`.                                                                           |
| `src/components/Auth/ChangePasswordSection.tsx` | Nhận `hasPassword`; ẩn form khi user không có account `credential`.                                                           |
| `src/i18n/messages/vi.ts` + `en.ts`             | Thêm `auth.onboarding.*`, `auth.social.accountNotLinked`, `auth.password.oauthOnly`; **xoá** `auth.social.continueMicrosoft`. |
| `.env.sample:118-130`                           | Xoá 3 biến Microsoft + cờ public của nó.                                                                                      |
| `docs/changelogs.html`                          | Thêm **D-326**.                                                                                                               |
| `docs/auth.md`                                  | Ghi cổng vai trò + cột mốc.                                                                                                   |

---

### Task 1: Cột mốc `roleChosenAt` + backfill + lộ ra session

**Files:**

- Modify: `prisma/schema.prisma:46`
- Create: `prisma/migrations/20260804120000_add_user_role_chosen_at/migration.sql`
- Modify: `src/lib/auth-server.ts` (`additionalFields`, hook `create.before`)
- Modify: `src/lib/auth.ts` (type `AuthUser` + `getCurrentUser`)
- Test: `src/lib/auth-server.test.ts`

**Interfaces:**

- Produces: `AuthUser.roleChosenAt: Date | null` — Task 3 đọc trường này.
- Produces: cột DB `littlehouse.users."roleChosenAt"` — Task 2 ghi vào.

- [ ] **Step 1: Viết test ĐỎ cho hook đóng dấu**

Thêm vào `src/lib/auth-server.test.ts` (đọc file trước để bắt chước đúng cách nó lấy hook ra —
các ca `intendedRole` sẵn có đã làm việc đó rồi, tái sử dụng):

```ts
it("đóng dấu roleChosenAt khi đăng ký bằng email (form đã hỏi vai trò)", async () => {
  const result = await userCreateBefore({ email: "a@b.c" }, { body: { intendedRole: "teacher" } });
  expect(result.data.role).toBe("teacher");
  expect(result.data.roleChosenAt).toBeInstanceOf(Date);
});

it("KHÔNG đóng dấu khi không có intendedRole (luồng OAuth) — đây là thứ cổng vai trò bắt", async () => {
  const result = await userCreateBefore({ email: "a@b.c" }, { body: {} });
  expect(result.data.role).toBe("student");
  expect(result.data.roleChosenAt).toBeNull();
});
```

- [ ] **Step 2: Chạy để thấy nó ĐỎ**

Run: `npx vitest run src/lib/auth-server.test.ts -t "roleChosenAt"`
Expected: FAIL — `roleChosenAt` là `undefined`, không phải `Date`/`null`.

- [ ] **Step 3: Thêm cột vào schema**

Trong `prisma/schema.prisma`, ngay dưới dòng `role String? @default("student")`:

```prisma
  // Mốc "đã thực sự được hỏi vai trò". `role` một mình KHÔNG phân biệt được
  // "đã chọn học viên" với "chưa bao giờ được hỏi", vì nó @default("student").
  // Đăng ký bằng email+mật khẩu: form hỏi vai trò ⇒ đóng dấu ngay lúc tạo.
  // Đăng ký qua OAuth: không có bước hỏi ⇒ null ⇒ AuthGuard đá sang
  // /onboarding/role. Người dùng có trước D-326 được backfill = createdAt.
  roleChosenAt           DateTime?
```

- [ ] **Step 4: Viết migration bằng tay**

`prisma migrate dev` là tương tác và hay từ chối trong môi trường này (`CLAUDE.md` §Migrations).
Thay đổi này **thuần cộng thêm** nên an toàn, nhưng vẫn viết tay cho khớp tiền lệ.
Tạo `prisma/migrations/20260804120000_add_user_role_chosen_at/migration.sql`:

```sql
-- Mốc chọn vai trò cho cổng onboarding OAuth (D-326).
--
-- AN TOÀN THEO THỨ TỰ: thuần cộng thêm. Code cũ không biết cột này vẫn chạy
-- bình thường, nên áp trước hay sau deploy đều được — ngược hẳn với
-- 20260801200000_drop_user_username (D-313) vốn phải deploy trước.
--
-- BACKFILL LÀ BẮT BUỘC, KHÔNG PHẢI TÙY CHỌN: bỏ nó thì mọi tài khoản đang tồn
-- tại đều có roleChosenAt = NULL, và ngay lần vào trang tiếp theo TẤT CẢ sẽ bị
-- đá vào màn hỏi vai trò — kể cả admin. Người dùng cũ đã chọn vai trò ở form
-- đăng ký rồi, nên đóng dấu bằng chính createdAt của họ.

ALTER TABLE "littlehouse"."users" ADD COLUMN "roleChosenAt" TIMESTAMP(3);

UPDATE "littlehouse"."users" SET "roleChosenAt" = "createdAt" WHERE "roleChosenAt" IS NULL;
```

- [ ] **Step 5: Sinh lại Prisma client**

Run: `npm run db:generate`
Expected: sinh xong, không lỗi. (Chưa áp DB ở bước này — xem Step 9.)

- [ ] **Step 6: Khai `additionalFields` + đóng dấu trong hook**

Trong `src/lib/auth-server.ts`, thêm vào `user.additionalFields` (ngay sau dòng `role`):

```ts
      // Server-only: client KHÔNG được tự đóng dấu để né cổng chọn vai trò.
      // input:false ⇒ `auth.api.updateUser` sẽ VỨT BỎ nó (parseUserInput ở
      // better-auth/dist/api/routes/update-user.mjs:54), nên chỗ nào cần ghi
      // phải ghi bằng prisma TRƯỚC rồi mới gọi updateUser — xem
      // src/app/api/account/role/route.ts để biết vì sao thứ tự đó bắt buộc.
      roleChosenAt: { type: "date", required: false, defaultValue: null, input: false },
```

Sửa `databaseHooks.user.create.before` — giữ nguyên phần `brandId`, chỉ thêm mốc:

```ts
        before: async (user, ctx) => {
          const requested = (ctx?.body as { intendedRole?: string } | undefined)?.intendedRole;
          const role = requested === "teacher" ? "teacher" : "student";
          // Chỉ luồng đăng ký bằng email+mật khẩu mới gửi `intendedRole` (trang
          // /signup hỏi bằng RadioGroup). Vòng callback OAuth KHÔNG có body đó,
          // nên `requested` là undefined và mốc để null — đó chính là tín hiệu
          // cho AuthGuard biết người này chưa bao giờ được hỏi. Đừng "dọn dẹp"
          // thành `new Date()` vô điều kiện: làm thế là vô hiệu hoá cả cổng.
          const roleChosenAt = requested ? new Date() : null;
          const headers = ctx?.headers ?? ctx?.request?.headers;
          const host = headers?.get?.("x-forwarded-host") ?? headers?.get?.("host");
          const brandId = resolveBrandIdFromHost(host);
          return {
            data: {
              ...user,
              role,
              roleChosenAt,
              brandId: brandId === DEFAULT_BRAND_ID ? null : brandId,
            },
          };
        },
```

- [ ] **Step 7: Lộ trường ra `getCurrentUser`**

Trong `src/lib/auth.ts`, thêm vào type `AuthUser`:

```ts
/** null = chưa bao giờ được hỏi vai trò (tài khoản tạo qua OAuth). */
roleChosenAt: Date | null;
```

và trong `getCurrentUser`, cạnh `themePreset`:

```ts
    roleChosenAt: (() => {
      const raw = (session.user as { roleChosenAt?: string | Date | null }).roleChosenAt;
      return raw ? new Date(raw) : null;
    })(),
```

> Better Auth trả `additionalFields` kiểu `date` qua JSON dưới dạng chuỗi, y hệt
> `tierExpiresAt` ngay phía trên đã phải xử lý. Đừng gán thẳng.

- [ ] **Step 8: Chạy lại test — phải XANH**

Run: `npx vitest run src/lib/auth-server.test.ts`
Expected: PASS toàn bộ file.

- [ ] **Step 9: Áp migration lên DB**

Run: `npm run db:migrate:deploy`
Expected: `1 migration applied`. Rồi `npx prisma migrate status` → `Database schema is up to date`
với **70** migration.

Kiểm backfill có ăn thật không (không có hàng nào sót `NULL`):

```bash
npx tsx -e "1" # placeholder — dùng script kiểm dưới đây thay vì one-liner
```

Viết tạm `scripts/tmp-verify-role-chosen.ts`, chạy, **rồi xoá file đi**:

```ts
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { config } from "dotenv";
config({ path: ".env.local" });
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
const total = await prisma.user.count();
const missing = await prisma.user.count({ where: { roleChosenAt: null } });
console.log({ total, missing });
await prisma.$disconnect();
```

Expected: `missing: 0`. **Nếu `missing > 0` thì DỪNG** — đừng làm tiếp Task 3, vì cổng sẽ đá
người dùng thật vào màn hỏi vai trò.

- [ ] **Step 10: Commit**

```bash
npx prettier --write prisma/schema.prisma src/lib/auth-server.ts src/lib/auth.ts src/lib/auth-server.test.ts
git add prisma/schema.prisma prisma/migrations/20260804120000_add_user_role_chosen_at src/lib/auth-server.ts src/lib/auth.ts src/lib/auth-server.test.ts
git commit -m "feat(auth): cot moc roleChosenAt + backfill nguoi dung cu (D-326)"
```

---

### Task 2: `POST /api/account/role` đóng dấu mốc — đúng thứ tự chống vòng lặp

**Files:**

- Modify: `src/app/api/account/role/route.ts`
- Test: `src/app/api/account/role/route.test.ts`

**Interfaces:**

- Consumes: cột `roleChosenAt` (Task 1).
- Produces: `POST /api/account/role` với body `{ role: "student" | "teacher" }` trả
  `{ success: true, data: { id, role } }` **và** đã đóng dấu `roleChosenAt`. Task 3 gọi nó.

- [ ] **Step 1: Viết test ĐỎ**

Thêm vào `src/app/api/account/role/route.test.ts` (đọc file trước để dùng đúng khuôn mock sẵn có):

```ts
it("đóng dấu roleChosenAt, và ghi prisma TRƯỚC updateUser để Redis nhận hàng mới", async () => {
  const order: string[] = [];
  prismaMock.user.update.mockImplementation(async () => {
    order.push("prisma");
    return { id: "u1", role: "teacher" };
  });
  authMock.api.updateUser.mockImplementation(async () => {
    order.push("updateUser");
    return {};
  });
  prismaMock.user.findUniqueOrThrow.mockResolvedValue({ id: "u1", role: "teacher" });

  const res = await POST(req({ role: "teacher" }));

  expect(res.status).toBe(200);
  expect(prismaMock.user.update).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { id: "u1" },
      data: { roleChosenAt: expect.any(Date) },
    }),
  );
  // Đảo thứ tự = refreshUserSessions bơm hàng CŨ (roleChosenAt null) vào Redis
  // ⇒ AuthGuard đá vòng vô hạn. Đây là lý do test này tồn tại.
  expect(order).toEqual(["prisma", "updateUser"]);
});

it("admin gọi vào KHÔNG bị hạ vai, nhưng vẫn được đóng dấu để không kẹt ở cổng", async () => {
  requireAuthMock.mockResolvedValue({ id: "admin1", role: "admin" });
  const res = await POST(req({ role: "student" }));
  const body = await res.json();
  expect(body.data.role).toBe("admin");
  expect(prismaMock.user.update).toHaveBeenCalledWith(
    expect.objectContaining({ data: { roleChosenAt: expect.any(Date) } }),
  );
  expect(authMock.api.updateUser).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/app/api/account/role/route.test.ts`
Expected: FAIL — `prisma.user.update` chưa từng được gọi.

- [ ] **Step 3: Sửa route**

Thay thân hàm `POST` trong `src/app/api/account/role/route.ts`:

```ts
export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const { role } = selfRoleSchema.parse(await req.json());

    // ⚠️ THỨ TỰ NÀY LÀ BẮT BUỘC — đừng gộp, đừng đảo.
    //
    // `roleChosenAt` khai input:false, nên `auth.api.updateUser` VỨT BỎ nó
    // (parseUserInput, better-auth/dist/api/routes/update-user.mjs:54) ⇒ phải
    // ghi bằng prisma. Nhưng repo bật `secondaryStorage: redis`, và Redis cache
    // NGUYÊN object `user` bên trong mỗi session
    // (better-auth/dist/db/internal-adapter.mjs:24-41). Ghi prisma thôi thì
    // cache vẫn giữ roleChosenAt = null ⇒ AuthGuard đá về /onboarding/role
    // mãi mãi, người dùng không thoát được.
    //
    // `auth.api.updateUser` → internalAdapter.updateUser → refreshUserSessions
    // (internal-adapter.mjs:516-525) đọc lại NGUYÊN hàng user từ DB rồi bơm vào
    // Redis. Nên prisma phải chạy TRƯỚC để hàng đó đã có mốc.
    await prisma.user.update({
      where: { id: user.id },
      data: { roleChosenAt: new Date() },
    });

    // Không bao giờ để admin tự hạ vai qua luồng onboarding. Mốc ở trên VẪN
    // được đóng — nếu không, một admin có roleChosenAt null sẽ kẹt vĩnh viễn ở
    // cổng: chọn gì cũng bị nhánh này chặn, mốc không bao giờ được ghi.
    if (user.role === "admin") {
      return jsonOk({ id: user.id, role: user.role });
    }

    await auth.api.updateUser({ body: { role }, headers: req.headers });

    const updated = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { id: true, role: true },
    });
    return jsonOk(updated);
  } catch (error) {
    return handleApiError(error, "POST /api/account/role");
  }
}
```

- [ ] **Step 4: Chạy test — XANH**

Run: `npx vitest run src/app/api/account/role/route.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/app/api/account/role/route.ts src/app/api/account/role/route.test.ts
git add src/app/api/account/role
git commit -m "feat(auth): /api/account/role dong dau roleChosenAt, lam moi cache Redis (D-326)"
```

---

### Task 3: Cổng trong `AuthGuard` + trang `/onboarding/role`

**Files:**

- Create: `src/components/AuthGuard/needsRoleChoice.ts`
- Create: `src/components/AuthGuard/needsRoleChoice.test.ts`
- Modify: `src/components/AuthGuard/index.tsx`
- Create: `src/app/onboarding/layout.tsx`
- Create: `src/app/onboarding/role/page.tsx`
- Create: `src/app/onboarding/role/page.test.tsx`
- Modify: `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts`

**Interfaces:**

- Consumes: `AuthUser.roleChosenAt` (Task 1), `POST /api/account/role` (Task 2).
- Produces: hằng `ONBOARDING_ROLE_PATH = "/onboarding/role"` export từ
  `src/components/AuthGuard/needsRoleChoice.ts`; Task 4 import để làm `newUserCallbackURL`.

- [ ] **Step 1: Viết test ĐỎ cho vị từ**

Tạo `src/components/AuthGuard/needsRoleChoice.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { needsRoleChoice } from "./needsRoleChoice";

const base = { id: "u1", email: "a@b.c", tier: "free", tierExpiresAt: null, themePreset: null };

describe("needsRoleChoice", () => {
  it("bắt tài khoản chưa bao giờ được hỏi (OAuth)", () => {
    expect(needsRoleChoice({ ...base, role: "student", roleChosenAt: null })).toBe(true);
  });

  it("bỏ qua tài khoản đã chọn — kể cả khi chọn ĐÚNG student", () => {
    expect(needsRoleChoice({ ...base, role: "student", roleChosenAt: new Date() })).toBe(false);
  });

  it("bỏ qua admin dù mốc còn null — admin không bao giờ tự chọn vai, chặn là khoá chết họ", () => {
    expect(needsRoleChoice({ ...base, role: "admin", roleChosenAt: null })).toBe(false);
  });

  it("bắt teacher chưa đóng dấu (không có nhánh ưu ái theo vai)", () => {
    expect(needsRoleChoice({ ...base, role: "teacher", roleChosenAt: null })).toBe(true);
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/components/AuthGuard/needsRoleChoice.test.ts`
Expected: FAIL — không import được `./needsRoleChoice`.

- [ ] **Step 3: Viết vị từ**

Tạo `src/components/AuthGuard/needsRoleChoice.ts`:

```ts
import type { AuthUser } from "@/lib/auth";

/** Trang hỏi vai trò. Không nằm trong PUBLIC_PATHS: vẫn cần đăng nhập. */
export const ONBOARDING_ROLE_PATH = "/onboarding/role";

/**
 * `true` khi tài khoản chưa bao giờ được hỏi vai trò — dấu hiệu của một tài
 * khoản tạo qua OAuth (D-326).
 *
 * `admin` được miễn có chủ đích: vai admin chỉ cấp qua seed/admin chứ không bao
 * giờ tự chọn, và `/api/account/role` từ chối hạ vai admin — nên chặn họ ở cổng
 * là khoá chết một tài khoản đặc quyền. Đây KHÔNG phải "admin bypass" kiểu
 * D-196; đây là tránh khoá chết.
 */
export function needsRoleChoice(user: AuthUser): boolean {
  if (user.role === "admin") return false;
  return user.roleChosenAt === null;
}
```

- [ ] **Step 4: Chạy test — XANH**

Run: `npx vitest run src/components/AuthGuard/needsRoleChoice.test.ts`
Expected: PASS 4/4.

- [ ] **Step 5: Chèn cổng vào `AuthGuard`**

Trong `src/components/AuthGuard/index.tsx`, thêm import và chèn **sau** khối `if (!user)`,
**trước** khối kiểm `roles`:

```tsx
import { needsRoleChoice, ONBOARDING_ROLE_PATH } from "./needsRoleChoice";
```

```tsx
// Cổng chọn vai trò (D-326). Đặt TRƯỚC khối `roles` có chủ đích: một tài khoản
// OAuth luôn mang role="student" mặc định, nên nếu để sau, giáo viên đăng ký
// bằng Google vào /teach sẽ bị đá về /courses bởi khối roles và KHÔNG BAO GIỜ
// tới được màn hỏi vai trò — đúng cái bế tắc cổng này sinh ra để gỡ.
if (needsRoleChoice(user)) {
  redirect(ONBOARDING_ROLE_PATH);
}
```

- [ ] **Step 6: Layout `/onboarding` — chỉ kiểm đăng nhập, KHÔNG dùng `AuthGuard`**

Tạo `src/app/onboarding/layout.tsx`:

```tsx
// Segment /onboarding cố ý KHÔNG bọc <AuthGuard>: AuthGuard đá mọi người có
// roleChosenAt = null về đúng /onboarding/role, nên bọc nó ở đây là trang tự
// chuyển hướng về chính nó — vòng lặp vô hạn. Vẫn phải chặn khách vãng lai, nên
// tự kiểm session ở đây, đúng cách AuthGuard làm với người chưa đăng nhập.
import "server-only";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";

export default async function OnboardingLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return <>{children}</>;
}
```

- [ ] **Step 7: Thêm chuỗi i18n**

Trong `src/i18n/messages/vi.ts`, thêm vào khối `auth` (cạnh `social`):

```ts
    onboarding: {
      title: "Bạn dùng Nhà Nhỏ với vai trò nào?",
      subtitle: "Chọn một lần để chúng tôi mở đúng công cụ cho bạn. Có thể đổi lại sau ở trang tài khoản.",
      student: "Học viên",
      studentHint: "Tôi vào đây để học các khoá học.",
      teacher: "Giáo viên",
      teacherHint: "Tôi tạo khoá học và dạy học viên của mình.",
      saving: "Đang lưu…",
      failed: "Không lưu được lựa chọn. Vui lòng thử lại.",
      signOut: "Đăng xuất",
    },
```

Trong `src/i18n/messages/en.ts`, cùng vị trí:

```ts
    onboarding: {
      title: "How will you use Nhà Nhỏ?",
      subtitle: "Pick once so we open the right tools for you. You can change this later in your account.",
      student: "Learner",
      studentHint: "I'm here to take courses.",
      teacher: "Teacher",
      teacherHint: "I create courses and teach my own learners.",
      saving: "Saving…",
      failed: "Couldn't save your choice. Please try again.",
      signOut: "Sign out",
    },
```

- [ ] **Step 8: Viết test ĐỎ cho trang cổng**

Tạo `src/app/onboarding/role/page.test.tsx`. Bọc `LocaleProvider` — thiếu nó thì `t()` trả về
chính key và mọi assertion theo chữ tiếng Việt sẽ trượt (bẫy đã trả giá ở D-325):

```tsx
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "@/contexts/LocaleContext";
import OnboardingRolePage from "./page";

const push = vi.fn();
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ push }) }));
const signOut = vi.fn();
vi.mock("@/lib/auth-client", () => ({ authClient: { signOut: () => signOut() } }));

function renderPage() {
  return render(
    <LocaleProvider>
      <OnboardingRolePage />
    </LocaleProvider>,
  );
}

describe("OnboardingRolePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, data: { id: "u1", role: "teacher" } }),
    }) as unknown as typeof fetch;
  });

  it("gửi đúng vai trò giáo viên rồi mới điều hướng", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Giáo viên/i }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/teach"));
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/account/role",
      expect.objectContaining({ body: JSON.stringify({ role: "teacher" }) }),
    );
  });

  it("chọn học viên thì về trang khoá học", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Học viên/i }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/courses"));
  });

  it("lỗi mạng thì hiện banner và KHÔNG điều hướng — nếu không người dùng bị đá về đây ngay", async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) }) as never;
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Học viên/i }));
    expect(await screen.findByText(/Không lưu được lựa chọn/i)).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("luôn còn đường đăng xuất — cổng không được khoá kín", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Đăng xuất/i }));
    await waitFor(() => expect(signOut).toHaveBeenCalled());
  });
});
```

- [ ] **Step 9: Chạy để thấy ĐỎ**

Run: `npx vitest run src/app/onboarding/role/page.test.tsx`
Expected: FAIL — không import được `./page`.

- [ ] **Step 10: Viết trang cổng**

Tạo `src/app/onboarding/role/page.tsx`:

```tsx
"use client";

import { Box, Stack, Typography } from "@mui/material";
import { useRouter } from "nextjs-toploader/app";
import { useState } from "react";
import AuthShell from "@/components/Auth/AuthShell";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import { DEFAULT_ROUTE } from "@/configs/constants";
import { useTranslation } from "@/contexts/LocaleContext";
import { authClient } from "@/lib/auth-client";

type Choice = "student" | "teacher";

/**
 * Cổng chọn vai trò cho tài khoản tạo qua OAuth (D-326). Vào được đây nghĩa là
 * `roleChosenAt` đang null.
 *
 * Cổng có đường THOÁT (đăng xuất) là bắt buộc: khoá kín một người dùng trong
 * một trang không có lối ra là hỏng, kể cả khi trang chỉ có một câu hỏi.
 */
export default function OnboardingRolePage() {
  const router = useRouter();
  const { t } = useTranslation();
  const [pending, setPending] = useState<Choice | null>(null);
  const [error, setError] = useState<string | null>(null);

  const choose = async (role: Choice) => {
    setError(null);
    setPending(role);
    try {
      const res = await fetch("/api/account/role", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });
      if (!res.ok) throw new Error("save failed");
      // Điều hướng CHỈ khi đã lưu xong. Đi sớm là bị AuthGuard đá ngược về đây
      // vì mốc chưa được ghi — trông như trang bị treo.
      router.push(role === "teacher" ? "/teach" : DEFAULT_ROUTE);
    } catch {
      setError(t("auth.onboarding.failed"));
      setPending(null);
    }
  };

  return (
    <AuthShell title={t("auth.onboarding.title")} subtitle={t("auth.onboarding.subtitle")}>
      {error ? (
        <ModernAlert severity="error" sx={{ mb: 2 }}>
          {error}
        </ModernAlert>
      ) : null}
      <Stack spacing={2}>
        {(["student", "teacher"] as const).map((role) => (
          <ModernButton
            key={role}
            buttonVariant="secondary"
            fullWidth
            disabled={pending !== null}
            onClick={() => choose(role)}
            sx={{ py: 2, flexDirection: "column", alignItems: "flex-start", textAlign: "left" }}
          >
            <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
              {pending === role ? t("auth.onboarding.saving") : t(`auth.onboarding.${role}`)}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {t(`auth.onboarding.${role}Hint`)}
            </Typography>
          </ModernButton>
        ))}
      </Stack>
      <Box sx={{ mt: 3, textAlign: "center" }}>
        <ModernButton
          buttonVariant="ghost"
          disabled={pending !== null}
          onClick={() => authClient.signOut()}
        >
          {t("auth.onboarding.signOut")}
        </ModernButton>
      </Box>
    </AuthShell>
  );
}
```

> `ModernButtonVariant` là `"primary" | "secondary" | "ghost" | "son" | "straw"`
> (`src/components/ModernButton/index.tsx:7`) — **không có `"text"`**, nên nút đăng xuất dùng
> `ghost`. `AuthShell` nhận `title: string` (bắt buộc) + `subtitle?` + `footer?`
> (`AuthShell.tsx:11-19`). **Đừng** thêm biến thể mới cho component dùng chung mà chưa hỏi owner
> (`CLAUDE.md` §Conventions).

- [ ] **Step 11: Chạy test — XANH**

Run: `npx vitest run src/app/onboarding/role/page.test.tsx src/components/AuthGuard`
Expected: PASS toàn bộ.

- [ ] **Step 12: Commit**

```bash
npx prettier --write src/components/AuthGuard src/app/onboarding src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/components/AuthGuard src/app/onboarding src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(auth): cong chon vai tro cho tai khoan OAuth (D-326)"
```

---

### Task 4: Xoá Microsoft · nối `newUserCallbackURL`/`errorCallbackURL` · vá gate brand ở signup

**Files:**

- Modify: `src/components/Auth/SocialButtons.tsx`
- Modify: `src/components/Auth/SocialButtons.test.tsx`
- Modify: `src/lib/auth-server.ts` (xoá khối microsoft)
- Modify: `src/lib/auth-server.test.ts`
- Modify: `src/app/signup/page.tsx:74`
- Create: `src/app/signup/page.test.tsx` (chưa từng tồn tại — trả một phần nợ test tồn kho)
- Modify: `src/i18n/messages/vi.ts`, `en.ts` (xoá `continueMicrosoft`)
- Modify: `.env.sample`

**Interfaces:**

- Consumes: `ONBOARDING_ROLE_PATH` (Task 3).

- [ ] **Step 1: Viết test ĐỎ**

Sửa `src/components/Auth/SocialButtons.test.tsx` — xoá các ca Microsoft, thêm:

```tsx
it("người dùng MỚI qua Google được đá thẳng sang cổng chọn vai trò", async () => {
  process.env.NEXT_PUBLIC_AUTH_GOOGLE = "true";
  render(
    <LocaleProvider>
      <SocialButtons />
    </LocaleProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: /Google/i }));
  await waitFor(() =>
    expect(socialMock).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: "google",
        callbackURL: "/courses",
        newUserCallbackURL: "/onboarding/role",
        errorCallbackURL: "/login",
      }),
    ),
  );
});

it("không còn nút Microsoft dù cờ env có bật", () => {
  process.env.NEXT_PUBLIC_AUTH_GOOGLE = "false";
  process.env.NEXT_PUBLIC_AUTH_MICROSOFT = "true";
  const { container } = render(
    <LocaleProvider>
      <SocialButtons />
    </LocaleProvider>,
  );
  expect(container).toBeEmptyDOMElement();
});
```

`src/app/signup/page.test.tsx` **chưa tồn tại** (thư mục chỉ có `layout.tsx` + `page.tsx`) —
phải tạo mới. `page.tsx` là component có logic (state, nhánh, handler) nên theo `CLAUDE.md`
nó **bắt buộc** phải có test; đây cũng là trả một phần nợ test tồn kho. Bắt chước khuôn mock
của `LoginForm.test.tsx` (nó đã mock `@/brands/BrandContext` đúng cách cần ở đây):

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "@/contexts/LocaleContext";
import SignupPage from "./page";

let flags = { socialLogin: true };
vi.mock("@/brands/BrandContext", () => ({ useBrand: () => ({ flags }) }));
vi.mock("nextjs-toploader/app", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/auth-client", () => ({ authClient: { signUp: { email: vi.fn() } } }));

const renderPage = () =>
  render(
    <LocaleProvider>
      <SignupPage />
    </LocaleProvider>,
  );

describe("SignupPage — gate OAuth theo brand", () => {
  it("brand bật socialLogin thì hiện nút Google", () => {
    flags = { socialLogin: true };
    process.env.NEXT_PUBLIC_AUTH_GOOGLE = "true";
    renderPage();
    expect(screen.getByRole("button", { name: /Google/i })).toBeInTheDocument();
  });

  it("brand tắt socialLogin thì KHÔNG hiện nút Google (bug trước D-326)", () => {
    flags = { socialLogin: false };
    process.env.NEXT_PUBLIC_AUTH_GOOGLE = "true";
    renderPage();
    expect(screen.queryByRole("button", { name: /Google/i })).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Chạy để thấy ĐỎ**

Run: `npx vitest run src/components/Auth/SocialButtons.test.tsx src/app/signup`
Expected: FAIL — chưa có `newUserCallbackURL`; nút Microsoft vẫn render; signup vẫn hiện Google.

- [ ] **Step 3: Viết lại `SocialButtons.tsx`**

```tsx
"use client";

import { Box, Divider, Typography } from "@mui/material";
import { useState } from "react";
import { ONBOARDING_ROLE_PATH } from "@/components/AuthGuard/needsRoleChoice";
import ModernButton from "@/components/ModernButton";
import { DEFAULT_ROUTE } from "@/configs/constants";
import { useTranslation } from "@/contexts/LocaleContext";
import { authClient } from "@/lib/auth-client";

/**
 * Nút đăng nhập Google. Chỉ render khi `NEXT_PUBLIC_AUTH_GOOGLE === "true"`,
 * cờ này phải khớp với credentials phía server ở src/lib/auth-server.ts.
 *
 * Microsoft đã bị gỡ hẳn theo quyết định của owner (D-326) — đừng thêm lại
 * "cho đủ bộ".
 *
 * Ba URL, ba đường khác nhau, đừng gộp:
 * - `callbackURL`        — người dùng CŨ đăng nhập lại.
 * - `newUserCallbackURL` — người dùng MỚI (better-auth callback.mjs:172 chọn nó
 *   khi `result.isRegister`). Đây là đường vào cổng chọn vai trò.
 * - `errorCallbackURL`   — thất bại; better-auth gắn `?error=<code>` vào
 *   (oauth2/errors.mjs). Trỏ về /login để LoginForm dịch mã đó ra tiếng người.
 */
export default function SocialButtons({ disabled, label }: { disabled?: boolean; label?: string }) {
  const { t } = useTranslation();
  const [pending, setPending] = useState(false);

  if (process.env.NEXT_PUBLIC_AUTH_GOOGLE !== "true") return null;

  const handle = async () => {
    setPending(true);
    try {
      await authClient.signIn.social({
        provider: "google",
        callbackURL: DEFAULT_ROUTE,
        newUserCallbackURL: ONBOARDING_ROLE_PATH,
        errorCallbackURL: "/login",
      });
    } finally {
      setPending(false);
    }
  };

  return (
    <Box>
      <ModernButton
        buttonVariant="secondary"
        fullWidth
        disabled={disabled || pending}
        onClick={handle}
        sx={{ color: "text.primary", borderColor: "divider" }}
      >
        {pending ? t("auth.social.redirecting") : t("auth.social.continueGoogle")}
      </ModernButton>
      <Divider sx={{ my: 2.5 }}>
        <Typography variant="caption" color="text.secondary">
          {label ?? t("auth.social.or")}
        </Typography>
      </Divider>
    </Box>
  );
}
```

- [ ] **Step 4: Xoá Microsoft ở server + env + i18n**

Trong `src/lib/auth-server.ts` xoá nguyên khối:

```ts
if (process.env.MICROSOFT_CLIENT_ID && process.env.MICROSOFT_CLIENT_SECRET) {
  socialProviders.microsoft = { ... };
}
```

Trong `.env.sample` xoá 3 dòng `MICROSOFT_*` và dòng `NEXT_PUBLIC_AUTH_MICROSOFT=false`.
Trong `vi.ts` + `en.ts` xoá key `auth.social.continueMicrosoft`.
Trong `src/lib/auth-server.test.ts` xoá các ca kiểm Microsoft.

- [ ] **Step 5: Vá gate brand ở trang đăng ký**

Trong `src/app/signup/page.tsx`, thêm `import { useBrand } from "@/brands/BrandContext";`,
lấy `const { flags } = useBrand();` trong component, rồi đổi dòng 74:

```tsx
{
  /* Cùng điều kiện với LoginForm.tsx. Trước D-326 trang này render vô điều
          kiện, nên brand nào tắt socialLogin (Học Vui Online — redirect URI
          chưa đăng ký cho domain của họ) vẫn hiện nút Google ở trang ĐĂNG KÝ mà
          trang ĐĂNG NHẬP thì không; bấm vào là redirect_uri_mismatch. */
}
{
  flags.socialLogin ? <SocialButtons disabled={pending} /> : null;
}
```

- [ ] **Step 6: Chạy test — XANH**

Run: `npx vitest run src/components/Auth/SocialButtons.test.tsx src/app/signup src/lib/auth-server.test.ts`
Expected: PASS. Rồi kiểm sạch dấu vết:
Run: `grep -rn "icrosoft\|MICROSOFT" src .env.sample`
Expected: không kết quả.

- [ ] **Step 7: Commit**

```bash
npx prettier --write src/components/Auth/SocialButtons.tsx src/components/Auth/SocialButtons.test.tsx src/lib/auth-server.ts src/lib/auth-server.test.ts src/app/signup/page.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add -A
git commit -m "feat(auth): go Microsoft, noi Google vao cong vai tro, va gate brand o /signup (D-326)"
```

---

### Task 5: Lối thoát cho email chưa xác minh · ẩn form mật khẩu với user Google thuần

**Files:**

- Modify: `src/components/Auth/LoginForm.tsx`
- Modify: `src/components/Auth/LoginForm.test.tsx`
- Modify: `src/app/account/page.tsx`
- Modify: `src/components/Auth/ChangePasswordSection.tsx`
- Modify: `src/components/Auth/ChangePasswordSection.test.tsx`
- Modify: `src/i18n/messages/vi.ts`, `en.ts`

- [ ] **Step 1: Thêm chuỗi i18n**

`vi.ts`, trong `auth.social`:

```ts
      accountNotLinked:
        "Email này đã được đăng ký bằng mật khẩu nhưng chưa xác minh. Hãy đăng nhập bằng mật khẩu để nhận lại liên kết xác minh, rồi thử lại với Google.",
```

`vi.ts`, trong `auth.password` (tạo khối nếu chưa có):

```ts
      oauthOnly: "Tài khoản này đăng nhập bằng Google nên không có mật khẩu để đổi.",
```

`en.ts` tương ứng:

```ts
      accountNotLinked:
        "This email was registered with a password but never verified. Sign in with your password to get a fresh verification link, then try Google again.",
```

```ts
      oauthOnly: "This account signs in with Google, so there's no password to change.",
```

> Thông điệp cố ý **không** nói rõ email nào — trang lỗi không biết email (nó nằm trong vòng
> OAuth), và nói ra sẽ biến trang đăng nhập thành công cụ dò xem email nào đã đăng ký.

- [ ] **Step 2: Viết test ĐỎ**

Thêm vào `src/components/Auth/LoginForm.test.tsx`:

```tsx
it("hiện banner tử tế khi Google trả account_not_linked", async () => {
  window.history.replaceState({}, "", "/login?error=account_not_linked");
  renderLoginForm();
  expect(await screen.findByText(/chưa xác minh/i)).toBeInTheDocument();
});

it("mã lỗi lạ không làm vỡ trang", () => {
  window.history.replaceState({}, "", "/login?error=some_unknown_thing");
  renderLoginForm();
  expect(screen.queryByText(/chưa xác minh/i)).not.toBeInTheDocument();
});
```

> Đọc `LoginForm.test.tsx` trước để dùng đúng helper render sẵn có (file đã mock
> `nextjs-toploader/app`, `@/brands/BrandContext`, `@/lib/auth-client`). Trả URL về `/login`
> ở `afterEach` để ca sau không thừa hưởng query.

Thêm vào `src/components/Auth/ChangePasswordSection.test.tsx`:

```tsx
it("user Google thuần: ẩn form, chỉ giải thích", () => {
  render(
    <LocaleProvider>
      <ChangePasswordSection hasPassword={false} />
    </LocaleProvider>,
  );
  expect(screen.getByText(/đăng nhập bằng Google/i)).toBeInTheDocument();
  expect(screen.queryByLabelText(/Mật khẩu hiện tại/i)).not.toBeInTheDocument();
});

it("user có mật khẩu: vẫn thấy form như cũ", () => {
  render(
    <LocaleProvider>
      <ChangePasswordSection hasPassword />
    </LocaleProvider>,
  );
  expect(screen.getByLabelText(/Mật khẩu hiện tại/i)).toBeInTheDocument();
});
```

- [ ] **Step 3: Chạy để thấy ĐỎ**

Run: `npx vitest run src/components/Auth/LoginForm.test.tsx src/components/Auth/ChangePasswordSection.test.tsx`
Expected: FAIL cả hai file.

- [ ] **Step 4: Đọc `?error=` trong `LoginForm`**

**KHÔNG dùng `useSearchParams`.** File này đã có tiền lệ đọc query bằng
`new URLSearchParams(window.location.search)` trong `nextTarget()` (`LoginForm.tsx:22-28`);
`useSearchParams` trong App Router bắt phải có ranh giới `Suspense` bao ngoài và sẽ làm vỡ
mock sẵn có của `LoginForm.test.tsx`. Theo tiền lệ, nhưng đọc trong `useEffect` — đọc
`window` lúc render gây lệch hydrate (`CLAUDE.md` §Frontend conventions).

Thêm vào `LoginForm.tsx`:

```tsx
// Better Auth chuyển hướng thất bại về `errorCallbackURL` kèm ?error=<code>
// (oauth2/errors.mjs). `account_not_linked` là ca duy nhất người dùng tự gỡ
// được, nên chỉ dịch mã đó; mã khác im lặng để không doạ người dùng bằng chuỗi
// máy móc. Danh sách trắng, không phải catch-all.
const [oauthError, setOauthError] = useState<string | null>(null);
useEffect(() => {
  const code = new URLSearchParams(window.location.search).get("error");
  if (code === "account_not_linked") setOauthError(t("auth.social.accountNotLinked"));
}, [t]);
```

Test tương ứng đặt query bằng `window.history.replaceState` trước khi render, vì không có
mock `useSearchParams` nào để chỉnh:

```tsx
window.history.replaceState({}, "", "/login?error=account_not_linked");
```

và render ngay trên form, cạnh chỗ `error` sẵn có:

```tsx
{
  oauthError ? (
    <ModernAlert severity="warning" sx={{ mb: 2 }}>
      {oauthError}
    </ModernAlert>
  ) : null;
}
```

- [ ] **Step 5: Truyền `hasPassword` từ `/account`**

Trong `src/app/account/page.tsx` (đã là Server Component), trước phần render:

```tsx
// Tài khoản Google thuần không có hàng `credential` nào, nên không có mật khẩu
// để đổi. Server đã trả lỗi đúng (CREDENTIAL_ACCOUNT_NOT_FOUND, D-317) nhưng
// hiện một cái form chỉ để nó báo lỗi là UX tồi — ẩn hẳn.
const hasPassword =
  (await prisma.account.count({
    where: { userId: user.id, providerId: "credential" },
  })) > 0;
```

```tsx
<ChangePasswordSection hasPassword={hasPassword} />
```

Trong `ChangePasswordSection.tsx`, thêm prop và nhánh sớm:

```tsx
export default function ChangePasswordSection({ hasPassword = true }: { hasPassword?: boolean }) {
  const { t } = useTranslation();
  if (!hasPassword) {
    return (
      <Typography variant="body2" color="text.secondary">
        {t("auth.password.oauthOnly")}
      </Typography>
    );
  }
  // …phần còn lại giữ nguyên
```

> Mặc định `true` để mọi chỗ gọi cũ (nếu có) không đổi hành vi. Đọc lại file trước khi sửa —
> hook phải nằm **trên** nhánh return sớm, nếu không React đổ lỗi thứ tự hook.

- [ ] **Step 6: Chạy test — XANH**

Run: `npx vitest run src/components/Auth/LoginForm.test.tsx src/components/Auth/ChangePasswordSection.test.tsx src/app/account`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
npx prettier --write src/components/Auth/LoginForm.tsx src/components/Auth/LoginForm.test.tsx src/components/Auth/ChangePasswordSection.tsx src/components/Auth/ChangePasswordSection.test.tsx src/app/account/page.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add -A
git commit -m "feat(auth): loi thoat cho email chua xac minh + an form mat khau voi user Google (D-326)"
```

---

### Task 6: Kiểm toàn cục · docs · Decision Log

**Files:**

- Modify: `docs/changelogs.html` (append `D-326`)
- Modify: `docs/auth.md`

- [ ] **Step 1: Chạy full suite**

Run: `npm run test`
Expected: 0 đỏ. Mốc trước D-326: **598 file / 6477 test** (D-325). Bất kỳ đỏ nào cũng là của
nhánh này — mốc 0 đỏ đã được chốt ở D-296.

> Flake đã biết, đừng đuổi theo: `QuizEditor.test.tsx` / `CourseEditor.test.tsx` có test
> save-flow flaky sẵn.

- [ ] **Step 2: Lint + build**

Run: `npm run lint && npm run build`
Expected: cả hai xanh. Nếu type đổ vì route cũ, xoá `.next` rồi build lại.

- [ ] **Step 3: Kiểm i18n khớp vi/en**

Run: `npx tsx scripts/check-i18n.ts`
Expected: không báo key lệch (đã xoá `continueMicrosoft` ở **cả hai** file, đã thêm
`onboarding.*` ở **cả hai**).

- [ ] **Step 4: Tự soi như QA khó tính — 4 vai + edge case**

Đọc lại diff và trả lời bằng chứng, không bằng cảm giác:

- **student** đã chọn vai → `roleChosenAt` khác null → không thấy cổng.
- **teacher-owner** đăng ký Google → mốc null → cổng chặn TRƯỚC khối `roles` của `AuthGuard`
  (nếu đảo thứ tự, họ bị `/teach` đá về `/courses` và không bao giờ tới cổng).
- **co-teacher ACCEPTED** — cổng không đọc quan hệ khoá học, chỉ đọc `roleChosenAt`, nên không
  có nhánh riêng. Ghi nhận rõ điều này thay vì im lặng.
- **admin** → `needsRoleChoice` trả `false` → không bị khoá chết.
- Người dùng đóng tab ở cổng → lần vào sau `AuthGuard` đá lại → không mất trạng thái.
- Trang **công khai** (`/courses/[slug]`, `/help`) không bọc `AuthGuard` ⇒ người chưa chọn vai
  vẫn xem được. **Cố ý** — cổng là chuyện thương mại/UX, không phải hàng rào an toàn.
- **API gọi thẳng** không bị cổng chặn. Cố ý: vai vẫn là `student`, không có leo thang đặc quyền.
  Ghi vào notes của D-326 để phiên sau không tưởng là bỏ sót rồi đi "vá".

- [ ] **Step 5: Thêm D-326 vào Decision Log**

`Edit` phần đuôi `];` của mảng `DECISIONS[]` trong `docs/changelogs.html` — **không đọc cả file**
(~100k token). Thêm:

```js
,{ "id":"D-326", "date":"2026-08-04",
   "decision":"**Cổng chọn vai trò bắt buộc cho tài khoản OAuth.** Thêm `User.roleChosenAt` (nullable) — `role` một mình không phân biệt được \"đã chọn học viên\" với \"chưa bao giờ được hỏi\" vì nó `@default(\"student\")`. Đăng ký email+mật khẩu đóng dấu ngay; đăng ký Google để null và bị `AuthGuard` đá sang `/onboarding/role`. Owner chốt **chỉ phương án A** (một cổng chặn), **không** làm phương án C. **Gỡ hẳn Microsoft OAuth** khỏi code. Giữ `requireLocalEmailVerified` mặc định `true`, chỉ thêm lối thoát.",
   "notes":"Phương án C ĐÃ xác minh là chạy được (`signIn.social` có `additionalData`, đọc lại bằng `getOAuthState()` export công khai từ `better-auth/api`) nhưng owner chọn không làm — đừng 'bổ sung cho đủ'. **Bẫy đã trả giá:** repo bật `secondaryStorage: redis`, và Redis cache NGUYÊN object `user` trong mỗi session (`internal-adapter.mjs:24-41`); `roleChosenAt` khai `input:false` nên `auth.api.updateUser` vứt bỏ nó, phải ghi bằng prisma TRƯỚC rồi mới gọi `updateUser` để `refreshUserSessions` bơm hàng mới vào cache — đảo thứ tự là vòng lặp chuyển hướng vô hạn, có test khoá thứ tự. Cổng đặt TRƯỚC khối `roles` trong `AuthGuard`, nếu không giáo viên đăng ký bằng Google bị `/teach` đá về `/courses` và không bao giờ tới cổng. Migration backfill `roleChosenAt = createdAt` cho người dùng cũ — bỏ backfill là đá TOÀN BỘ người đang dùng vào màn hỏi vai trò. Cố ý KHÔNG chặn ở API và ở trang công khai: cổng là chuyện thương mại/UX, vai vẫn là `student` nên không có leo thang đặc quyền. Tiện thể vá bug có sẵn: `/signup` render `SocialButtons` mà quên gate `flags.socialLogin`, nên brand Học Vui (redirect URI chưa đăng ký) hiện nút Google ở trang đăng ký dù trang đăng nhập đã ẩn.",
   "tags":["Auth","RBAC","UX"] }
```

- [ ] **Step 6: Cập nhật `docs/auth.md`**

Thêm một mục mô tả cột mốc + cổng + thứ tự ghi bắt buộc, trỏ tới D-326. Blueprint
(`docs/html/` + `docs/md/`) **không** đụng: đây là một cổng onboarding, chưa phải "mô hình
auth/RBAC mới" theo ngưỡng trong `CLAUDE.md`.

- [ ] **Step 7: Commit**

```bash
npx prettier --write docs/auth.md
git add docs/changelogs.html docs/auth.md
git commit -m "docs: D-326 cong chon vai tro cho tai khoan OAuth"
```

---

## Bàn giao cho owner — em không tự làm được

1. **Tạo OAuth client ở Google Cloud Console** (loại "Web application") và đưa em
   `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET`, hoặc tự đặt vào Vercel.
   - Authorized redirect URI phải là: `https://<domain-nhà-nhỏ>/api/auth/callback/google`
     (Better Auth dựng đường này từ `baseURL`; xem `callback.mjs` `redirectURI`).
   - **Chỉ khai domain của Nhà Nhỏ.** Học Vui giữ `socialLogin: false`.
2. **Đặt biến trên Vercel**: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
   `NEXT_PUBLIC_AUTH_GOOGLE=true`. Thiếu cờ public thì server sẵn sàng mà nút không hiện.
3. **Kiểm tay sau deploy** (em không có tài khoản Google thật để chạy):
   - Tài khoản Google hoàn toàn mới → phải rơi vào `/onboarding/role`, chọn "Giáo viên" → vào
     được `/teach`.
   - Đóng tab ngay ở màn hỏi vai trò → mở lại app → **phải** bị đá về đúng màn đó, không lọt.
   - Tài khoản đã có sẵn bằng email+mật khẩu (**đã verify**) bấm Google cùng email → phải nối vào
     đúng tài khoản cũ, giữ nguyên khoá học/tiến độ/tier, **không** hiện cổng.
   - Tài khoản đăng ký bằng mật khẩu nhưng **chưa verify** bấm Google → về `/login` với banner
     tiếng Việt, không phải trang lỗi trắng.
   - Đăng nhập bằng tài khoản admin và tài khoản cũ bất kỳ → **không** ai thấy cổng (chứng minh
     backfill ăn).
