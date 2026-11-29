# Admin cấp mật khẩu tạm + buộc đổi ở lần đăng nhập sau — thiết kế

Ngày: 2026-11-29 · Trạng thái: **chờ owner duyệt** · Skill liên quan: `auth`, `rbac`, `database`,
`component-reuse`, `legal-compliance`

## 1. Ý định và lý do

Người dùng mất quyền vào hộp thư thì nút hiện có — "Gửi liên kết đổi mật khẩu"
(`/api/admin/users/[id]/reset-password`) — vô dụng: liên kết đi tới hộp thư họ không mở được. Owner
muốn một luồng **giống Microsoft Entra / Google Workspace**: admin cấp **mật khẩu tạm**, đưa cho người
dùng bằng kênh khác (Zalo, tận tay), người dùng đăng nhập bằng mật khẩu đó và **bị buộc đặt mật khẩu
của riêng mình** trước khi dùng tiếp.

## 2. Hiện trạng (đã đọc code, 2026-11-29)

- `POST /api/admin/users/[id]/set-password` **đã tồn tại** (D-343, để cứu mật khẩu demo): sinh 12 ký
  tự base64url (`generateDemoPassword`, `src/lib/demo-accounts.ts:75-77`), gọi
  `auth.api.setUserPassword`, ghi audit `user.set_password`, trả mật khẩu 1 lần. **Không giao diện
  nào gọi nó.**
- `setUserPassword` (Better Auth 1.7.14, `node_modules/better-auth/dist/plugins/admin/routes.mjs:804-841`):
  không thu hồi session, không đụng `emailVerified`, tự tạo account `credential` nếu user chỉ có Google.
- `docs/auth.md:83-84` ghi "admin không bao giờ đặt mật khẩu (`setUserPassword` cố ý không dùng)" —
  đã lệch code; thiết kế này đảo câu đó.
- `admin.demoAccounts.oneTimeWarning` (vi/en) bảo admin dùng "nút đặt lại mật khẩu ở trang chi tiết"
  — nút đó gửi email tới hộp thư demo không có thật.
- `AuthGuard` (`src/components/AuthGuard/index.tsx`) có cổng `needsRoleChoice` → `/onboarding/role`
  chạy trước kiểm vai (D-326). Segment `/onboarding` cố ý không bọc `AuthGuard` và tự kiểm session.
- `POST /api/account/password`: đòi `currentPassword` + `newPassword`, gọi `auth.api.changePassword`
  (xoá mọi session, cấp session mới cho người gọi), map lỗi Better Auth sang field.
- `src/components/Auth/ChangePasswordSection.tsx` là component riêng, dùng ở `/account/security`;
  với tài khoản không có `credential` (chỉ Google) nó chỉ hiện `account.password.oauthOnly`.
- `session.create.after` đã phân loại phương thức đăng nhập (`loginMethodFromPath(endpointPath)`,
  `auth-server.ts` ~dòng 536) và đã nhận biết `impersonatedBy`.
- `impersonatedBy` nằm trên **session**; `getCurrentUser` đọc nó (`src/lib/auth.ts:308`) nhưng
  `AuthUser` (`auth.ts:25-36`) chưa trả ra.
- Hệ thống chỉ có 3 vai `admin`/`teacher`/`student`.

## 3. Mục tiêu / không-mục tiêu / phản-mục tiêu

**Mục tiêu**

1. Admin cấp mật khẩu tạm cho user không phải admin, thấy nó đúng 1 lần, sao chép được.
2. User **đăng nhập bằng mật khẩu** khi đang có cờ ⇒ bị chuyển tới màn đặt mật khẩu mới ở mọi trang có
   `AuthGuard`, tới khi đổi xong.
3. Cấp mật khẩu tạm (user thật) thu hồi mọi session hiện có của user đó.
4. Mật khẩu tạm **hết hạn sau 7 ngày** nếu chưa được đổi.
5. Admin được cảnh báo khi email của user chưa từng xác minh, và được gợi ý khi user có Google.

**Không-mục tiêu**

- Vai supervisor / phân quyền admin hẹp hơn — **epic RBAC riêng** (owner chọn (c)), brainstorm sau.
- Chuyển tài khoản demo sang email thật — chủ đề brainstorm riêng.
- Admin tự gõ mật khẩu tay.
- Thay đổi hành vi admin sửa email user (owner quyết **1b**: giữ nguyên, không đặt lại
  `emailVerified`; admin đứng ra bảo đảm địa chỉ mới). Vì vậy cron `unverified-accounts` không đổi.
- Chặn `/api/*` khi phiên đang bị buộc đổi (xem §6).

**Phản-mục tiêu**

- Mật khẩu tạm xuất hiện ngoài response một lần cho admin: log, audit `detail`, Sentry, DB dạng rõ.
- Cấp mật khẩu tạm làm email thành "đã xác minh" (owner: **không**).
- Admin đang "Đăng nhập thay" bị kẹt ở màn đổi mật khẩu.
- Một admin đặt được mật khẩu của admin khác (owner chọn (b)).
- Người chưa biết mật khẩu suy ra được trạng thái "mật khẩu tạm đã hết hạn" của một tài khoản
  (lộ thông tin tài khoản).

## 4. Các cách đã cân nhắc

| Cách  | Mô tả                                             | Đánh đổi                                                                                                                     | Kết quả        |
| ----- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | -------------- |
| **A** | Mật khẩu tạm + cờ + cổng buộc đổi                 | Đúng mô hình Entra/Workspace; dùng lại khuôn cổng D-326. Thêm cột; admin biết 1 mật khẩu dùng được tới khi đổi hoặc hết hạn  | **Owner chọn** |
| B     | Admin lấy liên kết reset 1 lần, gửi qua kênh khác | Admin không biết mật khẩu; nhưng khác Microsoft và `onPasswordReset` tự set `emailVerified=true` — trái quyết định của owner | Loại           |
| C     | Chỉ thêm nút gọi route sẵn có, không cổng         | Mật khẩu admin biết sống vĩnh viễn                                                                                           | Loại           |

Phạm vi cổng — cân nhắc "cổng mọi phương thức đăng nhập" vs "chỉ phiên đăng nhập bằng mật khẩu".
Owner chọn **chỉ phiên mật khẩu** (thông lệ Entra/Workspace/Okta: đăng nhập SSO không bị hỏi vì bên
SSO đã chứng minh danh tính); phần rủi ro còn lại — mật khẩu admin biết vẫn sống khi user chỉ vào bằng
Google — được chặn bằng hạn 7 ngày.

## 5. Thiết kế

**[owner]** = owner quyết trong hội thoại 2026-11-29. **[Controller]** = Controller quyết, owner sửa
được khi duyệt.

### 5.1 Dữ liệu

- `User.mustChangePassword Boolean @default(false)` và `User.tempPasswordExpiresAt DateTime?`
  (migration hand-author theo skill `database`). **[Controller: tên cột]**
- Khai báo cả hai trong `user.additionalFields` với `input: false` (skill `auth` quy tắc 5).
- Cờ "phiên này bị buộc đổi" gắn trên **session**, đặt lúc tạo session. **[owner: ý 1]** Cách lưu
  (session `additionalFields` của Better Auth hay cách khác) do builder chọn, **sau khi đọc** source
  Better Auth đã cài và trích file trong comment; phải sống được qua snapshot Redis của `getSession`.
- Mọi lần ghi field `User` bằng Prisma phải `await refreshUserSessionCache(userId)` sau commit, trừ
  khi session của user đó vừa bị thu hồi hết.

### 5.2 Admin cấp mật khẩu tạm — `POST /api/admin/users/[id]/set-password` (sửa route có sẵn)

1. `requireAdmin(req)`.
2. Đọc target `{ email, role, emailVerified, isDemo }`; không có ⇒ 404.
3. Target là `admin` (gồm chính mình) ⇒ **403**, key i18n riêng. **[owner: (b)]**
4. Sinh mật khẩu (`generateDemoPassword`), `auth.api.setUserPassword`.
5. **User thật** (`isDemo = false`): `mustChangePassword = true`,
   `tempPasswordExpiresAt = now + 7 ngày`, rồi thu hồi mọi session (`auth.api.revokeUserSessions`, như
   route `sessions/revoke-all`). **[owner]**
6. **Demo** (`isDemo = true`): chỉ đổi mật khẩu — không cờ, không hạn, không thu hồi session. **[owner: 2a]**
7. Audit `user.set_password`, `detail` = `{ forcedChange: boolean, expiresAt, emailVerified }` —
   **không bao giờ** chứa mật khẩu (assert như test demo-accounts hiện có).
8. Trả `{ id, password, expiresAt }`.

Hằng số 7 ngày đặt ở một chỗ (ví dụ `TEMP_PASSWORD_TTL_DAYS`). **[Controller]**

### 5.3 Giao diện admin — hàng "Mật khẩu" trong `UserActionsPanel`

- Nút **"Cấp mật khẩu tạm"** cạnh "Gửi liên kết đổi mật khẩu". Target là admin ⇒ không hiện nút.
  **[Controller]**
- Sửa `admin.detail.passwordHint` (hiện "Người dùng tự đặt lại qua email") cho đúng hai lựa chọn.
- Xác nhận **[owner]**:
  - `emailVerified = true` (gồm demo): **1** hộp xác nhận. User thật: "Mọi phiên đăng nhập của người
    này sẽ bị đăng xuất; họ phải đổi mật khẩu khi đăng nhập bằng mật khẩu này; mật khẩu hết hạn sau 7
    ngày." Demo: "Mật khẩu cũ sẽ không dùng được nữa."
  - `emailVerified = false`: **2** bước cảnh báo liên tiếp. Bước 1: email chưa từng xác minh. Bước 2
    **[Controller: nội dung]**: "Người này sẽ không đăng nhập được bằng mật khẩu tạm cho tới khi xác
    minh email (hệ thống bắt buộc xác minh). Nếu họ không còn vào được hộp thư, hãy sửa email trước."
    Đường xác minh lại đã có: `LoginForm.tsx:105` bắt `EMAIL_NOT_VERIFIED`, `/verify-email` có nút gửi
    lại, form xác nhận đòi mật khẩu (`ConfirmVerifyForm.tsx:52-65`) nên mật khẩu tạm dùng được.
  - User có account Google liên kết: hộp xác nhận thêm dòng "Người này đăng nhập được bằng Google — có
    thể không cần mật khẩu tạm." **[owner: ý 5]** Loader trang chi tiết admin cần trả thêm cờ này.
- Kết quả: hộp thoại hiện mật khẩu **một lần**, nút sao chép, hạn dùng, cảnh báo "đóng là mất" — khuôn
  hiển thị của `CreateDemoAccountsDialog`. Chỉ đóng bằng nút rõ ràng. **[Controller]**
- Cờ busy khoá theo hành động (khuôn D-347). Lỗi 3 tầng (D-317→324): 403/404 ⇒ `ModernAlert`;
  500/offline ⇒ `ModernSnackbar`.
- Sửa `admin.demoAccounts.oneTimeWarning` (vi + en) trỏ tới nút mới.

### 5.4 Đăng nhập khi có cờ

Áp **chỉ** cho đăng nhập email + mật khẩu. **[owner: ý 1]** Google, magic link, QR không bị ảnh hưởng.

- **Hết hạn** (`tempPasswordExpiresAt < now`): từ chối tạo session, trả mã lỗi riêng
  (ví dụ `TEMP_PASSWORD_EXPIRED`) ⇒ `LoginForm` hiện "Mật khẩu tạm đã hết hạn, hãy liên hệ quản trị
  viên." **[owner: ý 2]** Kiểm tra phải chạy **sau** khi mật khẩu đã được xác thực đúng (phản-mục
  tiêu: không lộ trạng thái cho người không biết mật khẩu). Chỗ đặt (hook `session.create.before`
  theo phương thức, hay hook sau sign-in) do builder chọn sau khi đọc source Better Auth.
- **Còn hạn**: tạo session bình thường, đánh dấu session là "bị buộc đổi" (§5.1).
- Session do "Đăng nhập thay" tạo (`impersonatedBy`) không bao giờ bị đánh dấu.

### 5.5 Cổng buộc đổi mật khẩu

- Hàm thuần `needsPasswordChange(user)` cạnh `needsRoleChoice.ts`, đọc cờ trên session (thêm field
  cần thiết vào `AuthUser`, gồm `impersonatedBy`).
- Trong `AuthGuard`: **sau** kiểm session, **trước** cổng chọn vai trò. **[Controller]** — nếu ngược
  lại, user chưa chọn vai sẽ vào `/onboarding/role` trước khi thay mật khẩu admin biết. Redirect tới
  `/onboarding/password?next=…` (mang `x-pathname` như cổng vai trò).
- Trang `/onboarding/password` (route tiếng Anh, D-434) trong segment `/onboarding` (tự kiểm session,
  không bọc `AuthGuard`). Session không bị đánh dấu ⇒ redirect `/`. Nhánh consent của layout
  `/onboarding` không được chặn trang này.
- Form dùng lại `ChangePasswordSection` (thêm prop nếu cần chữ dẫn / điều hướng sau khi lưu, không
  fork): **mật khẩu tạm hiện tại** + mật khẩu mới + nhập lại, gọi nguyên `POST /api/account/password`.
  **[owner: ý 3]** Mật khẩu mới trùng mật khẩu tạm ⇒ lỗi field.
- Dòng hướng dẫn: "Không có mật khẩu tạm? Đăng xuất và liên hệ quản trị viên, hoặc dùng Quên mật khẩu."
- Nút "Đăng xuất" qua `useAuth().signOut()` + điều hướng (D-327).

### 5.6 Gỡ cờ

Đặt `mustChangePassword = false`, `tempPasswordExpiresAt = null` khi:

- `POST /api/account/password` thành công (`changePassword` cấp session mới — session mới không bị
  đánh dấu). Sau đó điều hướng tới `next` (qua `safe-next.ts`) hoặc `/`.
- Hoàn tất reset qua email — trong `onPasswordReset` (`auth-server.ts:561-564`). **[owner: ý 4]**
  Session đã bị thu hồi bởi `revokeSessionsOnPasswordReset`.
- Admin cấp mật khẩu tạm lần nữa ⇒ đặt lại hạn mới (không gỡ).

## 6. Rủi ro chấp nhận

- **`/api/*` không bị cổng.** Phiên bị buộc đổi vẫn gọi API được. Chấp nhận: người giữ phiên là người
  biết mật khẩu tạm; mục đích cổng là thay mật khẩu admin biết. Không có app mobile.
- Trong tối đa 7 ngày, admin biết một mật khẩu dùng được — bản chất của cách A.
- Sau khi cấp, tài khoản chỉ Google có thêm account `credential` ⇒ `/account/security` hiện form đổi
  mật khẩu cho họ. Chấp nhận, hợp lý.
- User bị khoá (`banned`) vẫn cấp được mật khẩu tạm; vẫn bị khoá.
- Admin sửa email user không đặt lại `emailVerified` (owner 1b) — admin chịu trách nhiệm địa chỉ mới.

## 7. Kiểm thử (D-213, D-234)

- Route set-password: admin → student/teacher thật (cờ, hạn, session bị thu hồi, audit không có mật
  khẩu); admin → demo (không cờ, không thu hồi); admin → admin 403; không phải admin 401/403; 404.
- Đăng nhập mật khẩu: có cờ còn hạn ⇒ session bị đánh dấu; hết hạn + đúng mật khẩu ⇒
  `TEMP_PASSWORD_EXPIRED`; hết hạn + **sai** mật khẩu ⇒ lỗi sai mật khẩu thường (không lộ hạn);
  Google / magic link khi có cờ ⇒ không bị đánh dấu; impersonate ⇒ không bị đánh dấu.
- `needsPasswordChange` + thứ tự cổng trong `AuthGuard` (bị đánh dấu + chưa chọn vai ⇒
  `/onboarding/password`).
- Gỡ cờ: đổi mật khẩu thành công gỡ; sai mật khẩu hiện tại không gỡ; reset email gỡ.
- UI: 1 bước xác nhận khi đã xác minh, 2 bước khi chưa; dòng gợi ý Google; mật khẩu hiện 1 lần; nút ẩn
  với target admin.
- i18n vi + en cho mọi chữ mới.

## 8. Tài liệu đi kèm

- Decision Log mục mới: đảo câu "admin không bao giờ đặt mật khẩu" (câu nằm ở `docs/auth.md`, builder
  grep xem có D-### gốc không — có thì `reverses: true`).
- Sửa `docs/auth.md` dòng 83-84 và mô tả cổng mới.
- Trang trợ giúp admin nếu có mục mật khẩu (`src/app/help/content/`) — builder grep.

## 9. Để lại cho builder

Tên key i18n, mã lỗi, bố cục hộp thoại, tên file test, cách lưu cờ trên session, chỗ đặt kiểm tra hết
hạn (trong ràng buộc §5.4), số migration.
