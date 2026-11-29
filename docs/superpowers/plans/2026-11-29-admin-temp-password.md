# Admin cấp mật khẩu tạm + buộc đổi ở lần đăng nhập sau (D-474) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans để làm từng task. Bước
> dùng checkbox (`- [ ]`). Repo này: implementer đọc `docs/agent-handbook/ANTIGRAVITY.md` +
> `PROJECT_MEMORY.md` trước Task 0 (D-420).

**Goal:** Admin cấp mật khẩu tạm (hạn 7 ngày) cho user không phải admin; phiên đăng nhập **bằng mật
khẩu** khi còn cờ bị buộc sang `/onboarding/password` cho tới khi đổi xong.

**Architecture:** Hai cột mới trên `User` (`mustChangePassword`, `tempPasswordExpiresAt`) + một cột
trên `Session` (`forcePasswordChange`). Hook `session.create.before` của Better Auth đọc cờ user khi
đăng nhập `/sign-in/email`: hết hạn ⇒ ném lỗi; còn hạn ⇒ đánh dấu phiên. `AuthGuard` có cổng mới đọc
cờ phiên, chạy trước cổng chọn vai trò.

**Tech Stack:** Next.js 16, Better Auth 1.7.14, Prisma 7, MUI 9, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-29-admin-temp-password-design.md` — nguồn chuẩn cho **cái
gì**; đọc hết trước Task 0. Số dòng trong plan là tham chiếu ngày 2026-11-29, đối chiếu lại trước khi
sửa.

## Global Constraints

- Skill nạp trước khi sửa vùng tương ứng (`.agents/skills/<name>/SKILL.md`): `auth` (mọi task),
  `database` (Task 1, mọi query Prisma), `rbac` (route, page loader), `component-reuse` (Task 4, 5).
- Nhánh `feat/admin-temp-password` (controller tạo từ `master`). `git branch --show-current` trước mỗi
  commit. FIX_BASE = commit spec+plan.
- Hạn mật khẩu tạm: **7 ngày**, một hằng số `TEMP_PASSWORD_TTL_DAYS = 7` trong
  `src/configs/auth-ttl.ts`.
- Mật khẩu tạm **không bao giờ** vào log, audit `detail`, `logEvent`, Sentry hay DB dạng rõ; chỉ có
  trong response 200 của route set-password.
- Cấp mật khẩu tạm **không** đổi `emailVerified`. Admin sửa email user: **không đổi** hành vi (spec §3).
- Target `role === "admin"` ⇒ 403. Target `isDemo` ⇒ chỉ đổi mật khẩu (không cờ, không hạn, không thu
  hồi phiên).
- Mọi ghi field `User` bằng Prisma ⇒ `await refreshUserSessionCache(userId)` sau commit (skill `auth`
  quy tắc 2), trừ khi phiên của user đó vừa bị thu hồi hết trong cùng request.
- Đọc source Better Auth đã cài cho mọi hook đụng tới và trích `file:dòng` trong comment (skill `auth`).
- Route tiếng Anh (D-434): `/onboarding/password`. Mọi chữ mới vào **cả** `src/i18n/messages/vi.ts` và
  `en.ts`; tiếng Việt dùng "học sinh", không "học viên" (D-433).
- Lỗi form 3 tầng (D-317→324): lỗi một ô ⇒ helper text dưới ô; lỗi nghiệp vụ ⇒ `ModernAlert`; 500 /
  offline ⇒ `ModernSnackbar`. Server trả **key i18n** qua `DomainError`.
- Test mới: thấy **đỏ** trước rồi mới xanh; ghi lệnh + số test đỏ vào báo cáo. Test theo **hành vi**
  (payload, status, chữ người dùng thấy, URL redirect, giá trị ghi DB), không chỉ assert mock được gọi.
  Không hạ `coverage-baseline.json`; coverage nhánh code mới ≥ 70%.
- Không đọc/in `.env*`. **Không** lệnh ghi DB (`db:migrate:deploy`, `db:push`, seed, script ghi DB) —
  controller tự apply migration. Không merge/push/tag, không đụng `deploy/*`, không `npm run format`
  (chỉ `npx prettier --write <file đã sửa>`), không `next dev`. **Không** sửa `docs/changelogs.html`
  (controller ghi D-474).
- Commit: author `lcdkhoa <lcdkhoa@hotmail.com>`, **không** trailer `Co-Authored-By`; message tiếng
  Việt, tiền tố `feat(auth)` / `feat(admin)` / `test` / `docs`, đuôi `(D-474)`. Commit nhiều dòng bằng
  `git commit -F <file>`, luôn `git add` đúng file.
- Cổng mỗi task: `npm run db:generate` (khi đã đổi schema), `npx tsc --noEmit -p .`, `npm run lint`,
  `npx vitest run <các file test đã đụng>`.

## Review Focus (controller sẽ soi)

1. Hết hạn + **sai** mật khẩu ⇒ lỗi sai mật khẩu thường của Better Auth, **không** `TEMP_PASSWORD_EXPIRED`
   (không lộ trạng thái cho người lạ). → test ở Task 2.
2. Phiên Google / magic link / QR / impersonate **không bao giờ** có `forcePasswordChange`. → Task 2.
3. Bấm "Cấp mật khẩu tạm" hai lần nhanh ⇒ chỉ một request (khoá busy theo hành động); cấp lại cho user
   đang có cờ ⇒ hạn mới, mật khẩu cũ chết. → Task 3, Task 5.
4. Phiên bị đánh dấu + chưa chọn vai ⇒ `/onboarding/password` trước; mở `/onboarding/password` khi
   phiên không bị đánh dấu ⇒ về `/`; layout `/onboarding` (nhánh consent) không chặn trang này. → Task 4.
5. Mật khẩu không xuất hiện trong audit / log. → Task 3.

---

## Task 0 — Đọc

- [ ] Đọc `ANTIGRAVITY.md`, `PROJECT_MEMORY.md`, spec, skill `auth`, `database`, `rbac`,
      `component-reuse`.
- [ ] Đọc `src/lib/auth-server.ts` (245-300 `session` + `user.additionalFields`; 420-540
      `databaseHooks.session.create.after`; 544-570 `emailAndPassword`), `src/lib/auth.ts` (20-36
      `AuthUser`; 110-140 `getAuthContext`; 290-315 `getCurrentUser`), `src/lib/login-events.ts`
      (`LOGIN_PATHS`, `loginMethodFromPath`), `src/components/AuthGuard/index.tsx` +
      `needsRoleChoice.ts`, `src/app/onboarding/layout.tsx`, `src/app/api/account/password/route.ts`,
      `src/components/Auth/ChangePasswordSection.tsx`, `src/components/Auth/LoginForm.tsx` (85-120),
      `src/app/api/admin/users/[id]/set-password/route.ts`, `src/app/admin/users/[id]/page.tsx`,
      `UserActionsPanel.tsx`, `src/app/admin/users/useAdminUserActions.ts`,
      `src/app/admin/users/CreateDemoAccountsDialog.tsx`, `src/lib/safe-next.ts`.
- [ ] Đọc Better Auth: `node_modules/better-auth/dist/db/with-hooks.mjs:7-42` (`create.before` trả
      `{ data }` để gộp, trả `false` để huỷ, lỗi ném ra lan lên endpoint);
      `node_modules/better-auth/dist/db/internal-adapter.mjs:259-300` (`createSession`);
      `node_modules/better-auth/dist/api/routes/sign-in.mjs` quanh dòng 240 — **xác nhận** mật khẩu
      được kiểm **trước** `createSession`. Không đúng ⇒ dừng, báo controller (Review Focus 1 phụ thuộc
      vào điều này).

## Task 1 — Schema, migration, field auth, `AuthUser`

**Files:** `prisma/schema.prisma`, tạo `prisma/migrations/20261129120000_temp_password/migration.sql`,
`src/configs/auth-ttl.ts`, `src/lib/auth-server.ts`, `src/lib/auth.ts`, `src/lib/auth.test.ts`.

**Interfaces — Produces:**

- `User.mustChangePassword Boolean @default(false)`, `User.tempPasswordExpiresAt DateTime?`
- `Session.forcePasswordChange Boolean @default(false)`
- `TEMP_PASSWORD_TTL_DAYS = 7` (export từ `src/configs/auth-ttl.ts`)
- `AuthUser.forcePasswordChange: boolean` — `true` chỉ khi `session.session.forcePasswordChange === true`
  **và** phiên không có `impersonatedBy`.

- [ ] Thêm ba cột vào schema; migration hand-author theo khuôn migration gần nhất (`ALTER TABLE
    "littlehouse"."users" ADD COLUMN …`, `"littlehouse"."sessions" …`). **Không chạy** migration.
      `npm run db:generate`.
- [ ] `user.additionalFields`: `mustChangePassword` (`boolean`, default `false`, `input: false`),
      `tempPasswordExpiresAt` (`date`, default `null`, `input: false`). `session` thêm
      `additionalFields.forcePasswordChange` (`boolean`, `required: false`, default `false`,
      `input: false`). Comment trích `@better-auth/core/dist/db/get-tables.mjs:145`.
- [ ] Test trước (`auth.test.ts`), cho **cả** `getCurrentUser` và `getAuthContext`:
  1. session có `forcePasswordChange: true`, không impersonate ⇒ `user.forcePasswordChange === true`.
  2. có `forcePasswordChange: true` + `impersonatedBy: "admin-1"` ⇒ `false`.
  3. field vắng ⇒ `false`.
- [ ] Đỏ ⇒ thêm field vào `AuthUser` + hai hàm ⇒ xanh.
- [ ] Commit `feat(auth): cột mật khẩu tạm và cờ buộc đổi trên phiên (D-474)`.

## Task 2 — Hook đăng nhập + gỡ cờ khi reset email + `LoginForm`

**Files:** tạo `src/lib/temp-password.ts` + `src/lib/temp-password.test.ts`; sửa
`src/lib/auth-server.ts`, `src/lib/auth-server.test.ts`, `src/components/Auth/LoginForm.tsx` + test,
i18n.

**Interfaces — Produces:**

```ts
export type TempPasswordDecision = "allow" | "flag" | "expired";
export function decideTempPasswordSession(input: {
  path: string | undefined;
  impersonatedBy: string | null | undefined;
  user: { mustChangePassword: boolean; tempPasswordExpiresAt: Date | null; isDemo: boolean } | null;
  now: Date;
}): TempPasswordDecision;
export function tempPasswordExpiry(now: Date): Date; // now + TEMP_PASSWORD_TTL_DAYS
```

- [ ] Test `decideTempPasswordSession` trước, mỗi case một `it`:
  1. path `/sign-in/email`, cờ bật, hạn tương lai ⇒ `"flag"`.
  2. như 1 nhưng hạn ≤ `now` ⇒ `"expired"` (biên: hạn đúng bằng `now` ⇒ `"expired"`).
  3. cờ bật, path Google callback / `/magic-link/verify` / device-link claim / `undefined` ⇒ `"allow"`.
  4. `impersonatedBy` có giá trị ⇒ `"allow"` dù path mật khẩu.
  5. cờ tắt ⇒ `"allow"`; `user` null ⇒ `"allow"`; `isDemo` ⇒ `"allow"`.
  6. cờ bật, `tempPasswordExpiresAt: null` ⇒ `"flag"` (dữ liệu thiếu hạn không khoá người dùng).
  - `tempPasswordExpiry(new Date("2026-11-29T00:00:00Z"))` ⇒ `2026-12-06T00:00:00Z`.
- [ ] Đỏ ⇒ viết hai hàm (so path qua `LOGIN_PATHS.EMAIL_PASSWORD`) ⇒ xanh.
- [ ] Thêm `databaseHooks.session.create.before(session, ctx)`: chỉ khi `ctx.path` là
      `LOGIN_PATHS.EMAIL_PASSWORD` và `session.impersonatedBy` rỗng mới đọc user bằng Prisma
      (`mustChangePassword`, `tempPasswordExpiresAt`, `isDemo`) — các phương thức khác không tốn
      query; rồi gọi hàm trên.
      `"expired"` ⇒ `throw new APIError("FORBIDDEN", { code: "TEMP_PASSWORD_EXPIRED", message: "TEMP_PASSWORD_EXPIRED" })`;
      `"flag"` ⇒ `return { data: { forcePasswordChange: true } }`; `"allow"` ⇒ `return`. Comment trích
      `with-hooks.mjs` và dòng `sign-in.mjs` đã xác nhận ở Task 0.
- [ ] `onPasswordReset`: luôn `updateMany({ where: { id, mustChangePassword: true }, data: {
    mustChangePassword: false, tempPasswordExpiresAt: null } })` — giữ nguyên nhánh `emailVerified`
      hiện có (gộp chung một lệnh update được thì gộp).
- [ ] Test `auth-server.test.ts`: hook trả `{ data: { forcePasswordChange: true } }` / ném
      `TEMP_PASSWORD_EXPIRED` / trả `undefined` theo ba nhánh; `onPasswordReset` gỡ cờ cho user có cờ và
      không ghi gì thừa cho user không cờ.
- [ ] `LoginForm`: `error.code === "TEMP_PASSWORD_EXPIRED"` ⇒ hiện `t("errors.domain.TEMP_PASSWORD_EXPIRED")`
      (vi: "Mật khẩu tạm đã hết hạn. Hãy liên hệ quản trị viên để được cấp lại."). Test: mock
      `authClient.signIn.email` trả code đó ⇒ thấy chữ trên; code khác ⇒ giữ hành vi cũ.
- [ ] Commit `feat(auth): đánh dấu phiên đăng nhập bằng mật khẩu tạm và chặn khi hết hạn (D-474)`.

## Task 3 — Route `POST /api/admin/users/[id]/set-password`

**Files:** `src/app/api/admin/users/[id]/set-password/route.ts` + `route.test.ts`, i18n.

**Interfaces — Consumes:** `tempPasswordExpiry` (Task 2). **Produces:** response
`{ id: string; password: string; expiresAt: string | null }` (`null` với demo).

- [ ] Test trước (thay/giữ test sẵn có):
  1. target student thật ⇒ 200; `setUserPassword` nhận đúng mật khẩu trả về; `prisma.user.update` ghi
     `mustChangePassword: true` + `tempPasswordExpiresAt` = now+7 ngày (fake timers);
     `revokeUserSessions({ body: { userId } })` được gọi **sau** update; `expiresAt` ISO trong body.
  2. target teacher thật ⇒ như 1.
  3. target `isDemo` ⇒ 200, `expiresAt: null`, **không** update cờ, **không** revoke.
  4. target `role: "admin"` (kể cả `id` = chính admin) ⇒ 403, body `code`
     `CANNOT_SET_ADMIN_PASSWORD`, `setUserPassword` không được gọi.
  5. không phải admin ⇒ 401/403 (khuôn test sẵn có); không có target ⇒ 404.
  6. `JSON.stringify` mọi đối số của `logAdminAction` **không** chứa mật khẩu; `detail` =
     `{ forcedChange, expiresAt, emailVerified }`.
- [ ] Đỏ ⇒ sửa route theo spec §5.2 (thứ tự 1→8). 403 dùng `DomainError("CANNOT_SET_ADMIN_PASSWORD", 403)`
      ⇒ xanh. i18n `errors.domain.CANNOT_SET_ADMIN_PASSWORD` (vi: "Không thể cấp mật khẩu tạm cho tài
      khoản quản trị.").
- [ ] Commit `feat(admin): cấp mật khẩu tạm có hạn và thu hồi phiên (D-474)`.

## Task 4 — Cổng buộc đổi + trang `/onboarding/password` + gỡ cờ khi đổi

**Files:** tạo `src/components/AuthGuard/needsPasswordChange.ts` + test; sửa
`src/components/AuthGuard/index.tsx` + `index.test.tsx`; tạo `src/app/onboarding/password/page.tsx`,
`ForcedPasswordForm.tsx` + test; sửa `src/app/onboarding/layout.tsx` nếu cần;
`src/components/Auth/ChangePasswordSection.tsx` + test; `src/app/api/account/password/route.ts` + test;
i18n.

**Interfaces — Consumes:** `AuthUser.forcePasswordChange` (Task 1). **Produces:**

- `needsPasswordChange(user: Pick<AuthUser, "forcePasswordChange">): boolean`
- `export const ONBOARDING_PASSWORD_PATH = "/onboarding/password"` trong `needsPasswordChange.ts`
  (khuôn `ONBOARDING_ROLE_PATH` ở `needsRoleChoice.ts:4`)
- `ChangePasswordSection` prop mới `onChanged?: () => void` (gọi sau khi đổi thành công, sau snackbar)
  và `description?: string` (thay `account.password.hint` khi có). Không prop ⇒ hành vi cũ y nguyên.

- [ ] `AuthGuard` test trước: phiên bị đánh dấu ⇒ redirect `/onboarding/password?next=<x-pathname>`;
      bị đánh dấu **và** `roleChosenAt: null` ⇒ vẫn `/onboarding/password` (không phải `/onboarding/role`);
      không đánh dấu ⇒ hành vi cũ. Đỏ ⇒ thêm cổng **sau** kiểm session, **trước** `needsRoleChoice` ⇒ xanh.
- [ ] Trang `/onboarding/password` (server): `getCurrentUser()`; không bị đánh dấu ⇒ `redirect("/")`.
      Render `ForcedPasswordForm` (client) với `next` đã qua `safe-next.ts`. Form gồm: tiêu đề, đoạn dẫn,
      `ChangePasswordSection` với `description` + `onChanged={() => { router.replace(next ?? "/"); router.refresh(); }}`,
      dòng "Không có mật khẩu tạm? Đăng xuất và liên hệ quản trị viên, hoặc dùng Quên mật khẩu." có
      link `/forgot-password`, nút Đăng xuất qua `useAuth().signOut()` rồi điều hướng `/`.
      Layout `/onboarding`: nhánh consent hiện chỉ dành cho `/onboarding/role` — xác nhận nó không bọc
      chặn trang mới; cần sửa thì sửa tối thiểu và test.
- [ ] Test `ForcedPasswordForm`: đổi thành công ⇒ `router.replace` với `next`; `next` ngoài domain ⇒
      `/`; bấm Đăng xuất ⇒ `signOut` từ `useAuth` rồi điều hướng.
- [ ] `/api/account/password` test trước: user có cờ đổi thành công ⇒ `updateMany` gỡ cả hai cột +
      `refreshUserSessionCache`; sai mật khẩu hiện tại ⇒ không gỡ; `newPassword === currentPassword` ⇒
      400 `DomainError("PASSWORD_UNCHANGED", 400, "newPassword")`, `changePassword` không được gọi (áp
      cho mọi user). Đỏ ⇒ sửa ⇒ xanh. i18n `errors.domain.PASSWORD_UNCHANGED` (vi: "Mật khẩu mới phải
      khác mật khẩu hiện tại.").
- [ ] i18n `onboarding.password.*`: `title` (vi "Đặt mật khẩu mới"), `intro` ("Quản trị viên vừa cấp
      cho bạn mật khẩu tạm. Hãy đặt mật khẩu của riêng bạn để tiếp tục."), `noTempPassword`,
      `forgotLink`, `signOut`.
- [ ] Commit `feat(auth): cổng buộc đổi mật khẩu tạm (D-474)`.

## Task 5 — Giao diện admin

**Files:** `src/app/admin/users/[id]/page.tsx`, `UserActionsPanel.tsx` + test, tạo
`src/app/admin/users/[id]/TempPasswordDialog.tsx` + test, `src/app/admin/users/useAdminUserActions.ts`,
i18n.

**Interfaces — Consumes:** response Task 3. **Produces:**

- Prop `hasGoogle: boolean` trên target của `UserActionsPanel` (loader:
  `prisma.account.count({ where: { userId: id, providerId: "google" } }) > 0`).
- `useAdminUserActions().setTempPassword(): Promise<{ password: string; expiresAt: string | null } | null>`
  — khoá busy `"setTempPassword"`, lỗi đi qua `useFormErrors` như các hành động khác.

- [ ] `TempPasswordDialog` test trước — props `{ open, user: { emailVerified, isDemo, hasGoogle },
    onConfirm: () => Promise<{password, expiresAt} | null>, onClose }`:
  1. `emailVerified: true`, user thật ⇒ **một** bước xác nhận, chữ nói đăng xuất mọi phiên + buộc đổi + 7
     ngày; bấm xác nhận ⇒ `onConfirm` gọi đúng 1 lần.
  2. `emailVerified: false` ⇒ bước 1 (email chưa xác minh) ⇒ bước 2 (không đăng nhập được tới khi xác
     minh; nên sửa email trước) ⇒ mới gọi `onConfirm`. Huỷ ở bước nào cũng không gọi.
  3. `isDemo` ⇒ một bước, chữ "mật khẩu cũ sẽ không dùng được nữa", không nhắc buộc đổi.
  4. `hasGoogle` ⇒ có dòng gợi ý Google ở bước xác nhận.
  5. Kết quả: hiện mật khẩu, hạn (nếu có), nút sao chép (`navigator.clipboard.writeText` nhận đúng
     mật khẩu), cảnh báo "đóng là mất"; bấm nền / Esc **không** đóng; chỉ nút "Xong" đóng.
  6. Nhấn xác nhận hai lần nhanh ⇒ `onConfirm` chỉ một lần.
- [ ] Đỏ ⇒ viết dialog (dùng component Modern* sẵn có theo skill `component-reuse`; khuôn hiển thị
      mật khẩu theo `CreateDemoAccountsDialog`) ⇒ xanh.
- [ ] `UserActionsPanel`: nút "Cấp mật khẩu tạm" cạnh "Gửi liên kết đổi mật khẩu", **không render**
      khi `user.role === "admin"`; mở dialog. Lỗi 403/404 ⇒ banner `ModernAlert` sẵn có của panel.
      Test: nút có với student/teacher, vắng với admin; luồng thành công hiện mật khẩu.
- [ ] i18n: `admin.actions.setTempPassword` ("Cấp mật khẩu tạm"); sửa `admin.detail.passwordHint`
      ("Gửi liên kết qua email, hoặc cấp mật khẩu tạm khi người dùng không vào được hộp thư");
      `admin.tempPassword.*` cho mọi chữ của dialog; sửa `admin.demoAccounts.oneTimeWarning` trỏ tới nút
      "Cấp mật khẩu tạm".
- [ ] Commit `feat(admin): nút và hộp thoại cấp mật khẩu tạm (D-474)`.

## Task 6 — Tài liệu + cổng cuối

- [ ] `docs/auth.md`: sửa dòng 83-84 (admin cấp được mật khẩu tạm, có hạn, buộc đổi khi đăng nhập
      bằng mật khẩu, không cho target admin); thêm mô tả cổng `/onboarding/password` vào mục luồng
      đăng nhập. Grep `src/app/help/content/` cho mục mật khẩu admin — có thì cập nhật cả vi + en.
- [ ] Cổng: `npx tsc --noEmit -p .`, `npm run lint`, `npm run test:i18n`, `npx vitest run` toàn bộ, `npm run test:coverage:ratchet`. Dán kết quả.
- [ ] Commit `docs(auth): mô tả mật khẩu tạm và cổng buộc đổi (D-474)`.

## Controller (không giao implementer)

- Apply migration (`npm run db:migrate:deploy`) sau khi duyệt diff Task 1.
- Kiểm thật bằng app (skill `verify`): cấp mật khẩu tạm cho tài khoản test → đăng nhập mật khẩu → bị
  chuyển `/onboarding/password` → đổi → vào được; đăng nhập với mật khẩu tạm hết hạn (sửa hạn trong
  DB test) đúng và sai mật khẩu; impersonate user có cờ không bị chặn.
- Đột biến từng test mới; review Opus 4 vai; Decision Log D-474 + memory.
