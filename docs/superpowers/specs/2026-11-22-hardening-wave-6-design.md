# Gia cố đợt 6 — thiết kế

> Ngày 2026-11-22. Owner chốt phạm vi trong phiên 2026-11-22 (memory `hardening-wave-6-scope`).
> Nhánh `fix/hardening-wave-6`, tạo từ `master` `e15629cd` (= `prod-v1.16.0-2026`). Decision Log dự
> kiến **D-466**.
> Skill bắt buộc cho người làm: `auth`, `rbac`, `legal-compliance` (S1 gửi thông tin thiết bị của người
> đăng ký vào email), `component-reuse` (trang xác minh S1), `database` (chỉ đọc — đợt này không
> migration).

## 1. Ý định

Đợt 5 (D-464) gỡ cơ chế cookie H4 sau review, nên lỗ **chiếm trước tài khoản bằng email người khác**
còn mở: kẻ gian đăng ký bằng email của nạn nhân và đặt mật khẩu P. Nạn nhân bấm link xác minh ⇒ tài
khoản thành "đã xác minh" và tự đăng nhập (`autoSignInAfterVerification: true`,
`src/lib/auth-server.ts:517`). Kẻ gian vẫn giữ P ⇒ hai người dùng chung một tài khoản.

Đợt này đóng lỗ đó (S1), chuyển ghi audit mạo danh về server (S3, R-13), thêm quét lỗ hổng thư viện
tự động (S5, R-19), và dọn bốn nợ nhỏ review đợt 5 để lại (S8).

## 2. Mục tiêu, ngoài phạm vi, phản mục tiêu

**Mục tiêu:** S1, S3, S5, S8 (chi tiết §3).

**Ngoài phạm vi (owner chốt 2026-11-22):**

| Mục                                                                                          | Quyết định owner                                                       | Ghi chú                                                                                                 |
| -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| S2 — WATCH_END / MIN_TIME / SCROLL_END tin client (chứng chỉ giả)                            | Backlog, chưa làm                                                      | GitHub issue #4                                                                                         |
| S4 — `Permissions-Policy`, HSTS `includeSubDomains`, enforce CSP `script-src`                | Hoãn, owner nghiên cứu thêm                                            | CSP vẫn Report-Only (`src/proxy.ts:204`)                                                                |
| S6 — audio đi qua domain R2 công khai (`publicUrlFor`, `src/utils/cloudflare-bucket.ts:173`) | Hoãn, chỉ ghi nhận lỗ                                                  | WAF chặn lesson/attachments/submissions, KHÔNG chặn audio                                               |
| S7 — JWT `authenticated` Supabase (H7)                                                       | Gộp vào epic "chuyển Postgres sang instance Oracle riêng, bỏ Supabase" | Realtime là dịch vụ Supabase; rời Supabase thì chuông thông báo lùi về polling sẵn có và H7 tự biến mất |

**Phản mục tiêu — sửa xong mà xảy ra điều này là hỏng:**

- Người đăng ký thật (biết mật khẩu mình vừa đặt) không xác minh được, hoặc phải đặt mật khẩu hai lần.
- Máy quét link trong email (trường học, công ty, trình duyệt nhúng Gmail/Zalo) làm thay đổi trạng
  thái tài khoản chỉ bằng việc mở link (bài học D-464: cookie H4 bị gỡ vì chuyện này).
- Trang xác minh thành chỗ dò mật khẩu không giới hạn.
- Người dùng đang đăng nhập bị đăng xuất hàng loạt sau deploy.
- Admin mạo danh được mà không có dòng audit, hoặc mạo danh bị gãy.
- CI đỏ ngay ngày đầu vì `npm audit` (hiện có 3 lỗ high — §3.3).
- Các email xác thực khác (magic link, đặt lại mật khẩu, tài khoản đã tồn tại) đổi giao diện ngoài ý
  muốn.

## 3. Thiết kế

### 3.1 S1 — Xác minh email phải chứng minh biết mật khẩu

**Phương án owner chọn (A).** Link xác minh không xác minh ngay. Nó mở một trang của app; trang yêu cầu
nhập lại mật khẩu đã đặt lúc đăng ký. Người không biết mật khẩu đó đi luồng "Quên mật khẩu".

**Vì sao kín:**

- Kẻ gian biết P nhưng không có hộp thư ⇒ không có token ⇒ không xác minh được ⇒ tài khoản bị cron
  `unverified-accounts` xoá sau 72 giờ (`UNVERIFIED_TTL_HOURS`,
  `src/app/api/cron/unverified-accounts/route.ts:10`).
- Nạn nhân có hộp thư nhưng không biết P ⇒ chọn "Quên mật khẩu" ⇒ luồng đặt lại có sẵn: thay mật khẩu,
  `onPasswordReset` đặt `emailVerified = true` (`auth-server.ts:487`), `revokeSessionsOnPasswordReset`
  thu hồi mọi phiên. P của kẻ gian mất hiệu lực.
- Mở link (GET) chỉ hiện form; trạng thái chỉ đổi khi POST có mật khẩu đúng ⇒ máy quét link vô hại.

**Các đường khác vào tài khoản chưa xác minh — đã kiểm:**

- **Magic link:** Better Auth gọi `revokeUnprovenAccountAccess` khi người dùng chưa xác minh
  (`node_modules/better-auth/dist/plugins/magic-link/index.mjs:193`) — xoá MỌI account (gồm mật khẩu
  P) + mọi phiên, rồi mới đặt verified. Đã kín, không sửa.
- **Google:** `accountLinking.requireLocalEmailVerified` mặc định `true`
  (`node_modules/better-auth/dist/oauth2/link-account.mjs:140-141`) ⇒ người dùng local chưa xác minh
  ⇒ `account_not_linked`. `LoginForm.tsx:78` hiện `auth.social.accountNotLinked`. Đã kín; chỉ cần câu
  chữ hướng người dùng sang "Quên mật khẩu" (§3.1.5).
- **Đặt lại mật khẩu:** đã kín (trên).

#### 3.1.1 Luồng

```
Đăng ký (/signup)  ──► email xác minh (mẫu mới §3.1.4)
                         link: <origin>/verify-email/confirm?token=<JWT>
                                     │ GET: chỉ hiện form, không đổi gì
                                     ▼
            ┌──────── Trang xác minh ─────────────────────────┐
            │ "Xác minh email cho ban@example.com"            │
            │ [ Mật khẩu ]                                    │
            │ [ Xác minh và đăng nhập ]                       │
            │ Không phải bạn đặt mật khẩu này? Đặt mật khẩu mới│──► /forgot-password?email=…
            └─────────────────────────────────────────────────┘
                 │ POST token + mật khẩu
                 ▼
     đúng  ⇒ emailVerified = true, tạo phiên, về `next` nếu có và qua `safeNextPath`
             (link chia sẻ D-465), không thì về "/" (server chọn trang theo vai trò, D-437)
     sai   ⇒ lỗi tầng field dưới ô mật khẩu
     token hết hạn / sai ⇒ lỗi tầng form + nút "Gửi lại email xác minh"
     đã xác minh từ trước ⇒ chuyển /login (không lộ gì thêm: người có token chính là chủ hộp thư)
```

#### 3.1.2 Server

1. **Link trong email.** `emailVerification.sendVerificationEmail({ user, url, token })` dựng link
   riêng `<origin>/verify-email/confirm?token=<token>` thay cho `url` của Better Auth
   (`/api/auth/verify-email?...`). `origin` lấy như hiện tại (`emailBrandContext`). Giữ
   `callbackURL` nếu cần mang `next` (D-465: link chia sẻ ⇒ đăng ký giữ `next`): truyền tiếp dưới dạng
   tham số `next` đã qua `safeNextPath`.
2. **Endpoint mới** `POST /api/account/verify-email` (không đặt dưới `/api/auth/*` — catch-all Better
   Auth). Khuôn `rbac`: zod → rate limit → xử lý → `handleApiError`.
   - Body: `{ token: string, password: string }`.
   - **Rate limit** theo IP và theo email trong token (đề xuất 5 lần / 15 phút mỗi khoá; dùng limiter
     sẵn có — Upstash hoặc bộ nhớ, D-457 H3).
   - Giải mã token bằng đúng cơ chế Better Auth dùng khi tạo (JWT ký bằng `secret`, hạn
     `expiresIn` mặc định 3600 giây — `node_modules/better-auth/dist/api/routes/email-verification.mjs:14`).
     Token sai/hết hạn ⇒ lỗi form `errors.auth.verifyLinkInvalid` (khoá i18n mới).
   - Tìm user theo email trong token; đã verified ⇒ trả mã `ALREADY_VERIFIED`.
   - Tìm account `providerId = "credential"`; so mật khẩu bằng bộ băm của Better Auth
     (`(await auth.$context).password.verify`). Không có credential account (không xảy ra với luồng
     đăng ký email, nhưng phòng thủ) ⇒ như mật khẩu sai.
   - Sai ⇒ 400 có `field: "password"`, khoá `errors.auth.verifyPasswordWrong`.
   - Đúng ⇒ đặt verified **qua Better Auth** (gọi `auth.api.verifyEmail` trong tiến trình để hook và
     `autoSignInAfterVerification` chạy như cũ, chuyển tiếp `Set-Cookie`), rồi trả `{ ok, next }`.
     Nếu gọi trong tiến trình không mang được cookie phiên, builder chọn cách khác tương đương
     (vd. `auth.api.signInEmail` sau khi verified) — tiêu chí: người dùng ra khỏi trang là đã đăng
     nhập, có đúng một phiên mới, `LoginEvent` được ghi như lần đăng nhập thường.
3. **Chặn đường cũ.** `hooks.before` (`auth-server.ts:299`) từ chối request HTTP tới `/verify-email`
   của Better Auth (đường GET cũ xác minh không cần mật khẩu). Lệnh gọi trong tiến trình từ endpoint ở
   mục 2 phải đi qua được — builder chọn cách phân biệt (vd. không có `ctx.request`, hoặc cờ nội bộ),
   và test ghim cả hai nhánh. Email gửi trước deploy (hạn ≤ 1 giờ) mở đường cũ sẽ nhận lỗi ⇒ người
   dùng bấm "Gửi lại" trên `/verify-email`. Chấp nhận.
   - **Builder kiểm trước:** app có dùng đổi email (`change-email-verification` cùng endpoint) không.
     Grep 2026-11-22 không thấy `changeEmail` trong `src/` ⇒ chặn toàn bộ là an toàn; nếu thấy thì
     dừng, báo controller.
4. **Proxy:** thêm `/verify-email/confirm` vào `PUBLIC_PATHS` (`src/proxy.ts:28`, so khớp chính xác).

#### 3.1.3 Trang `/verify-email/confirm`

- Route mới, tiếng Anh, có gạch nối (D-434). Dùng `AuthShell` như `/verify-email` hiện có
  (`src/app/verify-email/page.tsx`). Trường mật khẩu = component mật khẩu dùng ở `/login` (tìm trong
  `src/components/Auth/` trước, không tạo mới — `component-reuse`).
- Hiện email đang xác minh (lấy từ token phía server hoặc từ phản hồi API; không tin `?email=` trên
  URL).
- Lỗi 3 tầng (D-317): mật khẩu sai = field (ô đỏ + helper, `id` cho input); token sai/hết hạn = form
  (`ModernAlert` + nút gửi lại, dùng lại `authClient.sendVerificationEmail` như trang hiện có); 500 /
  mất mạng = `ModernSnackbar`.
- Nút gửi không bị disable khi form trống (D-317); dùng prop `loading` của `ModernButton`.
- `Referrer-Policy: no-referrer` cho trang này (token nằm trên URL).
- Chữ hành động kèm icon (memory `action-text-needs-icon`).
- i18n vi + en cho mọi chữ.

#### 3.1.4 Email xác minh mới

> Owner 2026-11-22: duyệt bản HTML dưới đây ("tạm vậy, điều chỉnh sau nếu cần").

Bản duyệt: `docs/superpowers/specs/assets/2026-11-22-verify-email-new.html` (controller dựng
2026-11-22 từ template thật, cùng màu và khung; bản hiện hành để so:
`assets/2026-11-22-verify-email-current.html`).
Thêm vào `src/lib/email/templates.ts`:

- `layout()` nhận thêm các khe **tuỳ chọn**: `preheader`, `details` (bảng "Chi tiết yêu cầu"),
  `ctaHint` (dòng dưới nút), `notice` (khối cảnh báo vàng, ramp `premium` của brand), `tips` (danh sách
  mẹo an toàn), `reason` (dòng "bạn nhận email này vì…"). Thiếu khe ⇒ HTML các email khác **không
  đổi** (test so chuỗi HTML của magic link / reset / account-exists trước và sau).
- Nội dung `verification` (vi + en, cả bản `text`):
  - Intro nêu địa chỉ email; "Nếu đó là bạn, hãy bấm nút…".
  - Chi tiết yêu cầu: thời gian (giờ Việt Nam, `Asia/Ho_Chi_Minh`) + thiết bị
    (`describeUserAgent` ở `src/lib/user-agent.ts:58`, lấy UA của request đăng ký). Không IP, không vị
    trí. Thiếu UA ⇒ bỏ dòng thiết bị.
  - **Gửi lại (controller chốt):** `sendVerificationEmail` cũng chạy từ `/send-verification-email`
    (không cần phiên, ai cũng gọi được cho email chưa xác minh — `email-verification.mjs:113-121`;
    nút "Gửi lại" ở `/verify-email` dùng nó). UA lúc đó là của người bấm gửi lại, không phải của lần
    đăng ký ⇒ **bỏ hẳn khối "Chi tiết yêu cầu"** khi path ≠ `/sign-up/email`. Các khối còn lại (cảnh
    báo, mẹo, footer) giữ nguyên. Lý do: không đưa thiết bị của người lạ vào hộp thư, và không gắn nhãn
    sai "đăng ký" cho một lần gửi lại.
  - Dòng dưới nút: "Ở bước tiếp theo, bạn sẽ nhập mật khẩu đã đặt lúc đăng ký. Liên kết hết hạn sau
    1 giờ."
  - Khối "⚠️ Không phải bạn đăng ký?": đừng bấm nút; không cần làm gì, tài khoản chưa xác minh không
    đăng nhập được và tự xoá sau 72 giờ; muốn tự dùng email ⇒ "Quên mật khẩu", mật khẩu người khác đặt
    bị huỷ. Số 72 lấy từ `UNVERIFIED_TTL_HOURS`, số 1 giờ từ cấu hình hạn token — không gõ cứng.
  - Mẹo an toàn: không bao giờ hỏi mật khẩu/mã qua email-tin nhắn-điện thoại; link chính thức bắt đầu
    bằng origin của brand (lấy từ brand, không gõ cứng `ngoinhanho.com.vn`); không chuyển tiếp email.
  - Footer: lý do nhận email + "email tự động, vui lòng không trả lời" + ©.
- Mọi giá trị chèn vào HTML qua `escapeHtml` (email, chuỗi thiết bị).
- Bản cuối cùng phải khớp bản owner duyệt (memory `ui-must-match-mockup`): controller mở hai bản cạnh
  nhau trước khi nhận task.

#### 3.1.5 Câu chữ liên quan

- `auth.social.accountNotLinked`: thêm hướng dẫn — nếu chưa xác minh email, dùng "Quên mật khẩu".
- Trang `/verify-email` ("kiểm tra hộp thư"): thêm một câu "bạn sẽ cần mật khẩu vừa đặt để xác minh".

#### 3.1.6 Pháp lý

Email gửi **thời gian + loại thiết bị** của người bấm đăng ký tới chủ hộp thư. Mục đích: bảo mật tài
khoản (lợi ích chính đáng, tối thiểu hoá — không IP, không vị trí). Builder chạy skill
`legal-compliance`; nếu sổ yêu cầu cập nhật privacy (mục dữ liệu thiết bị) thì ghi vào sổ, không tự sửa
trang privacy — báo controller.

### 3.2 S3 — Audit mạo danh ghi ở server (R-13)

Hiện tại: UI gọi `POST /api/admin/audit` (`impersonate.start`) **trước**, rồi gọi
`authClient.admin.impersonateUser` (`src/app/admin/users/[id]/UserActionsPanel.tsx:423-430`). Một admin
gọi thẳng API Better Auth là bỏ qua được dòng audit. Dừng mạo danh không được ghi.

Thiết kế:

- `hooks.after` (`createAuthMiddleware`) trong `auth-server.ts`:
  - path `/admin/impersonate-user` thành công ⇒ `logAdminAction({ action: "impersonate.start", actor:
admin của phiên gốc, resource: "user", targetId, targetLabel: email })`.
  - path `/admin/stop-impersonating` thành công ⇒ `impersonate.stop` (action mới, đăng ký trong
    `src/configs/admin-audit-actions.ts` + nhãn i18n vi/en của bộ lọc `/admin/audits`).
  - Builder đọc `node_modules/better-auth/dist/plugins/admin/routes.mjs` để lấy đúng path, cách biết
    "thành công" trong `hooks.after`, và cách lấy admin gốc khi dừng (`session.impersonatedBy`).
- Ghi audit thất bại ⇒ **không** chặn mạo danh (phiên đã tạo), nhưng ghi lỗi để hiện ở
  `/admin/health`. (Controller chốt; lý do: hook after không hoàn tác được phiên một cách sạch.)
  `logAdminAction` (`src/lib/admin-audit.ts:42-43`) đã tự nuốt lỗi DB bằng `console.error`, không ném.
  **Controller chốt:** đổi `catch` của helper sang `logEvent` mức error — áp cho MỌI hành động admin có
  audit (vẫn không ném, chỉ đổi đích ghi lỗi); cập nhật test của helper. Không tạo đường riêng cho mạo
  danh.
- Gỡ route `POST /api/admin/audit` + test của nó + lời gọi ở `UserActionsPanel.tsx`. Route
  `GET /api/admin/audit-logs` giữ nguyên.

### 3.3 S5 — Quét lỗ hổng thư viện (R-19)

- **Trước khi bật cổng, trả nợ:** `npm audit --omit=dev --audit-level=high` hôm nay báo **3 high**
  (`effect` ≤ 3.22.0, ReDoS GHSA-7589-6fvf-x4pw) qua chuỗi
  `prisma@7.10.1 → @prisma/config@7.10.1 → effect@3.20.0`. `npm audit fix --force` đề xuất hạ
  prisma xuống 6.12 — **cấm**. Cách sửa: thêm `overrides.effect: "^3.22.5"` trong `package.json`
  (cùng major), chạy `npm install`, `npm run db:generate`, `npm run build`, full vitest. Nếu
  prisma CLI gãy ⇒ dừng, báo controller.
- `ci.yml` (chạy khi push `master`): thêm bước `npm audit --omit=dev --audit-level=high`. **Không** thêm
  vào job `verify` của `deploy-oracle.yml` — một advisory mới công bố không được chặn deploy khẩn.
- `.github/dependabot.yml`: hệ `npm` (thư mục gốc) + `github-actions`; lịch hằng tuần; gộp
  minor+patch thành một nhóm; `open-pull-requests-limit: 5`. Ghi chú: repo merge local, không dùng PR
  ⇒ owner xử lý PR Dependabot trên GitHub hoặc kéo về merge local.

### 3.4 S8 — Nợ nhỏ từ đợt 5

1. Hook `session.create.after` thiếu endpoint context: `console.error` → `logEvent`
   (`auth-server.ts:415`).
2. Comment "free=2, premium=5" (`auth-server.ts:395`) sửa theo số đo D-464 (free 1, premium 3, ultra 3) — hoặc bỏ số, trỏ tới `FEATURES.DEVICE_LIMIT`.
3. Câu 403 tiếng Việt viết cứng ở `src/app/api/device-link/[requestId]/approve/route.ts:24` (và các câu
   400 cùng file, dòng 29/30/37) ⇒ khoá i18n theo khuôn lỗi hiện hành; client hiện qua helper rơi về
   `errors.validation`.
4. **Làm lại không bao giờ làm tụt kết quả — VIDEO checkpoint VÀ QUIZ (owner chốt 2026-11-22:
   "quiz giữ kết quả tốt nhất", như cách tính mặc định "điểm cao nhất" của Moodle).**
   `src/app/api/lessons/[id]/quiz/submit/route.ts:230-233` upsert ghi đè `status`, `score`,
   `completedAt` mỗi lần nộp:
   - VIDEO: status đã được giữ (dòng 137-144) nhưng score bị ghi đè ⇒ đạt rồi làm lại trượt ⇒ player
     coi checkpoint chưa đạt (`/progress` 400).
   - QUIZ: status tính lại `passed ? COMPLETED : IN_PROGRESS` (dòng 134) ⇒ đã đạt, làm lại trượt ⇒ bài
     quay về "đang học".

   Quy tắc mới cho `LessonProgress` của cả hai loại:
   - `score` = max(điểm đã lưu, điểm lần này);
   - `status` đã `COMPLETED` thì giữ `COMPLETED`;
   - `completedAt` giữ mốc lần đạt ĐẦU TIÊN (không đặt lại mỗi lần nộp).

   Không đổi: mỗi lượt vẫn ghi một `QuizAttempt` riêng với điểm thật của lượt đó (lịch sử + sổ điểm
   theo lượt); giới hạn số lượt (`quiz_retries`, `maxAttempts`) vẫn tính như cũ; nhánh mô phỏng /
   xem thử (`ephemeral`) không ghi gì. Đọc giá trị cũ và ghi phải nằm trong cùng transaction (hai lần
   nộp song song không được làm tụt điểm). Builder rà mọi nơi đọc `LessonProgress.score` /
   `status` của QUIZ (sổ điểm, readiness, cấp chứng chỉ, màn kết quả) và báo nơi nào đang ngầm hiểu
   "điểm lần cuối".

## 4. Phương án đã cân nhắc

| Mục  | Đã chọn                                     | Đã loại và lý do                                                                                                                                                                                                                                                                                    |
| ---- | ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1   | A — trang xác minh hỏi lại mật khẩu (owner) | B — bỏ ô mật khẩu ở form đăng ký, email = link đặt mật khẩu (kín nhất nhưng đổi form đăng ký và onboarding nhiều); C — xác minh xong thu hồi phiên + báo "nếu không phải bạn thì đặt lại" (kẻ gian vẫn giữ mật khẩu); cookie trình duyệt (đã thử ở đợt 5, gỡ vì máy quét link và trình duyệt nhúng) |
| S3   | `hooks.after` ở server, bỏ route client     | Giữ POST client + thêm hook (hai nguồn, trùng dòng); `hooks.before` (ghi cả lần thất bại, phải tự kiểm quyền admin trước plugin)                                                                                                                                                                    |
| S5   | override `effect` + cổng ở `ci.yml`         | Hạ `--audit-level=critical` (né nợ thay vì trả); gắn vào `verify` của deploy (advisory mới chặn deploy khẩn)                                                                                                                                                                                        |
| S8.4 | VIDEO + QUIZ giữ kết quả tốt nhất (owner)   | Giữ điểm lần cuối (lỗi hiện tại)                                                                                                                                                                                                                                                                    |

## 5. Ràng buộc

- Không migration (không đổi schema).
- Route mới theo khuôn `rbac`; lỗi qua `handleApiError`; chữ người dùng thấy qua i18n vi + en.
- Không đụng file chịu lực layout (`scripts/check-layout-guard.ts`). Trang `/verify-email/confirm`
  nằm trong `AuthShell`, không phải file chịu lực.
- Test theo hành vi (D-213): S1 phủ người đăng ký thật, kẻ gian (không có token), nạn nhân (có token,
  sai mật khẩu ⇒ đi reset), token hết hạn, đã xác minh, rate limit, đường cũ bị chặn, lời gọi nội bộ
  đi qua. S3 phủ admin bắt đầu/dừng, người không phải admin gọi (không có dòng audit, plugin từ chối),
  ghi audit lỗi (mạo danh vẫn chạy + có `logEvent`). Mọi test mới phải đỏ được khi đột biến code
  (controller kiểm).
- Cổng cuối của mỗi lượt implementer: **full vitest** + lint + `tsc` + `test:i18n` (bài học D-465).

## 5b. Cảnh báo pháp lý và sửa sau review vòng 1 (2026-11-22)

> ⚖️ **Cảnh báo pháp lý — xác minh email đợt 6**
>
> - Email gửi thời gian + nhãn thiết bị của người đăng ký tới chủ hộp thư → Luật 91/2025 Đ.9, Đ.11
>   [TT] — chỉ lần đăng ký, không IP, không vị trí; đã ghi sổ §2.2, §2.3.
> - Chủ thật giành lại tài khoản vẫn mang dấu đồng ý và vai trò của người đăng ký trước → Luật 91/2025
>   Đ.9 [TT] — lỗ có sẵn, ngoài phạm vi đợt này (R-24).
> - Cần owner / luật sư quyết: có làm R-24 không, và khi nào.

Controller chốt theo review, thay các câu tương ứng ở §3:

- Rate limit: IP 30 / 15 phút (lớp học chung NAT), email vẫn 5 / 15 phút.
- Link cũ có token: chuyển hướng sang trang xác nhận (vẫn đòi mật khẩu), không báo lỗi JSON.
- Lời gọi verify trong tiến trình mang UA, IP và `lh_did`; không mang cookie phiên.
- Dòng audit dừng mạo danh: đích suy từ dòng start gần nhất, gắn `targetInferred: true`.
- Submit quiz trả `lessonCompleted` để màn kết quả giữ "Bài tiếp" và review.
- `npm audit` chạy cuối job CI.

## 6. Để lại cho builder

- Cách giải mã token và cách đặt verified + tạo phiên trong tiến trình (§3.1.2 mục 2, 3) — miễn đạt tiêu
  chí đã nêu.
- Hình thức hiển thị chuỗi thiết bị trong email (độ dài, khi UA lạ).
- Số liệu rate limit cụ thể nếu 5 / 15 phút không khớp limiter sẵn có.
- Link "Đặt mật khẩu mới" tới `/forgot-password?email=…`: trang đó hiện không đọc tham số `email`.
  Builder chọn: thêm đọc tham số để điền sẵn ô email, hoặc bỏ tham số.

## 7. Việc của owner sau deploy

- Không có migration, không có env mới.
- Người dùng có email xác minh gửi trước deploy (≤ 1 giờ) phải bấm "Gửi lại".
- Bật Dependabot sẽ bắt đầu mở PR trên GitHub hằng tuần.
