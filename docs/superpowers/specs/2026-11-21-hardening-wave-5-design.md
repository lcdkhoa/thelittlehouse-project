# Gia cố đợt 5 — thiết kế

> Ngày 2026-11-21. Owner chốt phạm vi trong phiên 2026-11-21 (memory `hardening-wave-5-scope`).
> Nhánh `fix/hardening-wave-5`, tạo từ `docs/legal-compliance` (`508ce80f` = master + sổ pháp lý
> D-463). Decision Log dự kiến **D-464**.
> Skill bắt buộc cho người làm: `rbac`, `auth`, `database`, `learning-platform`, `legal-compliance`
> (và `component-reuse` cho phần UI nhỏ ở H3, R-04).

## 1. Ý định

Đợt quét bảo mật 2026-11-21 (ghi ở D-462) để lại bảy lỗ. Khảo sát code ngày 2026-11-21 xác nhận cả
bảy đều có thật. Đợt này đóng các lỗ cho phép:

- chiếm hoặc dùng chung phiên của người khác (H1);
- lấy chứng chỉ mà không học (H2);
- ghi danh ép một học sinh và dò email nào có tài khoản (H3);
- chiếm trước tài khoản của một email (H4);
- sửa dữ liệu của khoá khác, đẩy khoá lên đầu catalog, tải tệp vô hạn vào R2 (H6).

Cùng lúc, đợt này đóng hai khoảng trống pháp lý cùng khu vực code: **R-03** (tắt GA4) và **R-04**
(đồng ý điều khoản phải là đồng ý thật). H7 (token Supabase) chỉ **đo** ở đợt này.

## 2. Mục tiêu, ngoài phạm vi, phản mục tiêu

**Mục tiêu:** đóng H1, H2, H3, H4, H6, R-03, R-04; có số đo H7; vá tạm hai lối khai thác của chế
độ khách (§3.9).

**Ngoài phạm vi (owner chốt):**

- **Gỡ chế độ khách** — epic riêng ngay sau đợt này. Vì vậy H5 (khách nộp quiz thấy đáp án) chỉ vá
  tạm ở §3.9, không thiết kế lại.
- **R-12** (`Order.rawPayload.bankNotification`): không làm, chỉ ghi log.
- **Sửa H7**: đợt 6, theo số đo của đợt này.
- R2 public bucket: đã chặn bằng WAF, tách bucket là việc khác.
- Xin đồng ý lại khi `termsVersion` đổi (R-09); sửa `termsAcceptedAt` đã đóng dấu sai trong quá khứ.

**Phản mục tiêu — sửa xong mà xảy ra điều này là hỏng:**

- Học sinh làm bài thật bị chặn hoàn thành (đọc xong, xem xong video không có quiz bắt buộc, nộp
  bài tập thật).
- Người dùng đang đăng nhập bị đăng xuất hàng loạt sau deploy.
- Đường đăng ký email bình thường (ô tick đã tick) hoặc Google từ `/signup` bị gãy.
- Co-teacher ACCEPTED mất quyền thêm học sinh đã ghi danh vào lớp (hồi quy kiểu D-461 v1).
- Bài kiểm tra xem thử của chủ khoá/admin (D-227) mất phần đáp án.

## 3. Thiết kế từng mục

### 3.1 H1 — QR device-link trao chính phiên của người duyệt

**Hiện tại:**

- `src/app/link-device/page.tsx:59` gọi `authClient.oneTimeToken.generate()` rồi gửi token lên
  `POST /api/device-link/[requestId]/approve`.
- Route approve (`approve/route.ts:19-30`) lưu **bất kỳ** chuỗi `token` nào client gửi
  (`deviceApproveSchema` = `z.string().min(1)`, `src/lib/validation.ts:1548`).
- Thiết bị mới nhận token qua `GET /api/device-link/[requestId]` (có `pollSecret`, dùng một lần) rồi
  gọi `oneTimeToken.verify` (`src/components/Auth/QrLogin.tsx:65`).
- Plugin lưu `session.session.token` **của người duyệt**
  (`node_modules/better-auth/dist/plugins/one-time-token/index.mjs:24-28`); `verify` đặt cookie cho
  **chính phiên đó** (`:80-84`). Hai thiết bị dùng chung một phiên.

**Hậu quả:**

- `databaseHooks.session.create.after` (`src/lib/auth-server.ts:376-440`) không chạy, nên không có
  giới hạn thiết bị và không có `LoginEvent`.
- Thiết bị mới không hiện riêng trong `DevicesSection`. Đổi mật khẩu (`revokeOtherSessions`) giữ
  phiên chung lại, nên kẻ gian sống sót.
- Kẻ gian chỉ cần lừa nạn nhân bấm duyệt một link `/link-device?req=…`.
- Người duyệt cũng có thể gửi token của tài khoản mình, ép thiết bị kia đăng nhập vào tài khoản
  người duyệt.

**Yêu cầu:**

1. Route approve **không nhận token từ client**. Nó chỉ ghi `approvedById = user.id` và đổi trạng
   thái PENDING → APPROVED. Chuyển trạng thái phải nguyên tử (`updateMany where status=PENDING`),
   để hai lần duyệt đồng thời chỉ một lần thắng.
2. Khi thiết bị mới đòi phiên (đã khớp `pollSecret`, chưa hết hạn — kiểm lại `expiresAt` cả khi đã
   APPROVED), **server tạo một phiên MỚI** cho `approvedById`, đặt cookie phiên cho thiết bị mới
   trong cùng response, rồi chuyển APPROVED → CONSUMED nguyên tử.
3. **Cơ chế (controller chốt sau builder check):** bước đòi phiên là một **endpoint của plugin Better
   Auth tự viết** (`createAuthEndpoint`, nằm dưới `/api/auth/*`), không phải route Next thường.
   Lý do đo được:
   - `createWithHooks` (`node_modules/better-auth/dist/db/with-hooks.mjs:8`) lấy context bằng
     `tryGetCurrentAuthEndpointContext()`. Ngoài endpoint của Better Auth, context là `null`.
   - Hook `session.create.after` (`src/lib/auth-server.ts:370-388`) gặp `if (!ia) return;` và bỏ qua
     **im lặng** giới hạn thiết bị, `LoginEvent`, log đăng nhập.
   - `setSessionCookie` cũng cần endpoint context.

   Endpoint gọi `ctx.context.internalAdapter.createSession(userId)` rồi `setSessionCookie`. Test phải
   chứng minh **tác dụng** của hook (phiên cũ bị đá khi vượt giới hạn, có `LoginEvent`), không chỉ
   "hook được gọi". GET poll hiện tại chỉ báo trạng thái, không trả token.

4. Vượt giới hạn thiết bị ⇒ **giống hệt đăng nhập thường**: phiên mới được tạo, hook `after` đá các
   phiên cũ nhất vượt hạn mức (`auth-server.ts:396-403`). Không có hook `session.create.before`.
5. `oneTimeToken` plugin: gỡ khỏi cấu hình nếu không còn chỗ nào dùng (grep `oneTimeToken` phía
   client và server); cột `DeviceLoginRequest.token` không còn được ghi. Không cần migration xoá
   cột ở đợt này.
6. `QrLogin` không gọi `oneTimeToken.verify` nữa. Poll thấy `{ status: "APPROVED" }` ⇒ client gọi
   endpoint đòi phiên (mục 3; cookie `pollSecret` phải tới được endpoint này, nên path của cookie
   được nới cho khớp), nhận cookie phiên rồi điều hướng như sau đăng nhập.
7. Trang `/link-device` giữ cảnh báo hiện có (UA, IP), không cần sửa chữ.

**Tiêu chí chấp nhận:**

- Sau khi liên kết, `internalAdapter.listSessions(userId)` trả **hai phiên có token khác nhau**.
  Production lưu phiên ở Redis (`secondaryStorage`, `auth-server.ts:490`), nên test và mọi kiểm tra
  đọc phiên qua `internalAdapter`, không qua `prisma.session`.
- Thiết bị mới hiện trong `DevicesSection` và thu hồi riêng được.
- Đổi mật khẩu trên máy gốc làm phiên của thiết bị mới mất hiệu lực.
- Approve với body chứa `token` bị bỏ qua, không lưu.

### 3.2 H2 — Hoàn thành bài học không qua `completionRule`

**Hiện tại:**

- `POST /api/lessons/[id]/progress` (`route.ts:36-40`) chỉ chặn QUIZ + COMPLETED.
- ASSIGNMENT, VIDEO có quiz bắt buộc, READING, AUDIO, DISCUSSION đều tự đánh dấu COMPLETED được.
- `getLessonGate` trả `completionRule` và `completionEnforced` nhưng không chỗ nào ở server đọc.
- `checkAndIssueCert` (`src/lib/cert-service.ts:64-173`) chỉ đếm `LessonProgress.status=COMPLETED`.
  Vì vậy một khoá không có bài QUIZ cho ra chứng chỉ chỉ bằng vài lệnh POST.

**Yêu cầu** — route `/progress`, khi `status === "COMPLETED"`:

| Loại bài / luật                                 | Server làm                                                                                                                |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| QUIZ (`PASS_QUIZ`)                              | Giữ nguyên: 400.                                                                                                          |
| ASSIGNMENT (`SUBMIT_ASSIGNMENT`)                | 400 trừ khi người này **đã có `Submission`** cho bài đó.                                                                  |
| VIDEO/AUDIO có quiz checkpoint `required`       | 400 trừ khi `LessonProgress.score >= quiz.passingScore` của người này (xem ghi chú dưới bảng).                            |
| `completionEnforced = false`                    | Cho qua (giáo viên đã tắt ép buộc).                                                                                       |
| `MANUAL`, `WATCH_END`, `MIN_TIME`, `SCROLL_END` | Cho qua — **cố ý tin client**. Ghi comment tại chỗ và ghi vào D-464: đo thời gian/cuộn thật cần heartbeat, ngoài phạm vi. |

- **Ghi chú VIDEO/AUDIO (controller chốt sau builder check):** quiz checkpoint **không** tạo
  `QuizAttempt` (`quiz/submit/route.ts:320-342` chỉ ghi cho bài QUIZ). Lượt đạt được lưu ở
  `LessonProgress.score`, trạng thái giữ IN_PROGRESS với VIDEO (`:211-218`). Client cũng đọc chính giá
  trị này (`VideoLessonPlayer.tsx:429`). Vì vậy luật dùng `LessonProgress.score`, và để giá trị đó
  đáng tin:
  - `/progress` **bỏ qua `score` do client gửi với mọi loại bài**. Đã grep: không client nào gửi
    `score` lên route này (`LessonPane.tsx:443` chỉ gửi `status`). Chỉ grader của `quiz/submit` ghi
    `score`.
  - AUDIO: grader hiện đặt COMPLETED thẳng khi đạt (không có nhánh như VIDEO ở `:211`) — giữ nguyên.
  - Điểm giả đã ghi trước deploy vẫn còn trong DB; chấp nhận, ghi vào D-464.
- Mã lỗi trả về là i18n key (vi + en), không phải chuỗi tiếng Việt cứng.
- Trường hợp ASSIGNMENT: route nộp bài (`submissions/route.ts`) hiện đã tự đánh dấu hoàn thành; giữ
  nguyên đường đó.
- Không đổi `isCourseComplete` / `checkAndIssueCert` ở đợt này (phương án 3 trong §4 bị loại).

**Tiêu chí chấp nhận:**

- Học sinh POST COMPLETED cho ASSIGNMENT chưa nộp ⇒ 400, không có dòng `LessonProgress` COMPLETED,
  không có chứng chỉ.
- Đã nộp ⇒ 200.
- VIDEO có quiz bắt buộc chưa đạt ⇒ 400; đã đạt ⇒ 200.
- READING `MANUAL` ⇒ 200.

### 3.3 H3 — Thêm email vào lớp ghi danh ép và lộ tài khoản

**Hiện tại:**

- `POST /api/classes/[id]/members` (`route.ts:43-62, 104-149`): mọi email đã có tài khoản không
  phải giáo viên đều vào `admitToClass`, tạo `Enrollment` mà học sinh không đồng ý.
- Phản hồi phân biệt `admitted` (userId), `invited` (email), `TEACHER_ACCOUNT`. Khi hết ghế, email có
  tài khoản trả 403, còn email lạ trả 200 — một cách dò thứ hai.
- Mô hình đã chốt (D-288) nói khác: chỉ học sinh **đã ghi danh khoá** được nhận ngay.

**Yêu cầu (owner chốt):**

1. Với mỗi email: tài khoản đó **đã có `Enrollment` ở khoá này** ⇒ nhận vào lớp như nhánh `userIds`
   hiện tại (cùng luật F1, cùng kiểm ghế).
2. Mọi trường hợp còn lại — chưa có tài khoản, có tài khoản học sinh chưa ghi danh, tài khoản giáo
   viên — ⇒ tạo `ClassInvite` như email lạ hiện nay. Tài khoản có sẵn nhận thông báo trong app (đã
   có ở luồng mời). Chấp nhận lời mời đi qua `acceptClassInvite`, nơi đã chặn giáo viên và kiểm ghế.
3. **Phản hồi đồng nhất:** trả số lượng `{ admitted: number, invited: number, skipped: number }` và
   danh sách email đã được **mời** (giáo viên tự gõ các email đó, nên trả lại không lộ gì). Không trả
   `userId`, không trả lý do theo từng email liên quan tới việc tài khoản có tồn tại hay không.
   Email đã ghi danh khoá được nhận vào lớp: được phép nêu, vì giáo viên vốn thấy roster khoá mình.
4. Kiểm ghế chỉ chạy cho phần nhận ngay (đã ghi danh), nên 403 hết ghế không còn tiết lộ email lạ.
   **Lô trộn khi hết ghế:** kiểm ghế cho phần nhận ngay chạy **trước** mọi lần ghi. Hết ghế ⇒ 403 cho
   cả request, không tạo lời mời nào (giữ ngữ nghĩa cả-lô hiện tại). Không lộ gì, vì chỉ email đã ghi
   danh khoá mới góp vào số cần ghế.
   **Phạm vi phản hồi mới (controller chốt sau builder check):**
   - Nhánh `userIds` (`OpenLearnersPanel`, `TransferClassDialog` gửi) giữ nguyên phản hồi hiện tại:
     các id đó là học sinh đã ghi danh mà giáo viên chọn từ danh sách của chính khoá mình, nên không
     có gì để dò.
   - Nhánh email: email **đã ghi danh khoá** nhưng đang ở lớp khác vẫn trả
     `rejected[{ email, reason: "IN_OTHER_CLASS", classTitle }]`. Luồng chuyển lớp P3-8
     (`AdmitByEmailField.tsx:112`) cần nó, và giáo viên vốn thấy roster khoá mình. Mọi lý do khác
     theo từng email (`TEACHER_ACCOUNT`, `NOT_ENROLLED`) bị bỏ khỏi nhánh email.
5. Thêm `enforceRateLimit` cho route (theo user), cỡ ngang các route ghi khác của khu lớp.
6. UI `AdmitByEmailField` (`src/app/teach/classroom/[courseId]/students/AdmitByEmailField.tsx`) hiển
   thị theo phản hồi mới. Sửa câu `en.ts:3777` / vi tương ứng ("Existing student accounts are
   admitted immediately") cho đúng hành vi mới.
7. Owner, co-teacher ACCEPTED và admin cùng dùng được route như hiện tại.

**Tiêu chí chấp nhận (đủ vai):**

- Email học sinh có tài khoản nhưng chưa ghi danh ⇒ không có `Enrollment` mới, có `ClassInvite`
  PENDING, có thông báo.
- Email học sinh đã ghi danh ⇒ vào lớp.
- Ba loại email (không tài khoản / học sinh chưa ghi danh / giáo viên) ⇒ **phản hồi giống hệt nhau
  về hình dạng và mã trạng thái**. Có một test so sánh trực tiếp ba phản hồi.
- Hết ghế + email lạ, và hết ghế + email học sinh chưa ghi danh ⇒ cùng 200.

### 3.4 H4 — Chiếm trước tài khoản bằng email người khác

**Hiện tại:**

- Ai cũng đăng ký được bằng email bất kỳ. Tài khoản chưa xác minh không đăng nhập được, nhưng
  `create.before` đã lưu tên, `intendedRole` (có thể là teacher), `termsAcceptedAt` do kẻ gian chọn.
- Chủ thật về sau:
  - bấm link xác minh ⇒ dùng chung mật khẩu với kẻ gian;
  - quên mật khẩu ⇒ `emailVerified` vẫn false, bị chặn ở bước xác minh;
  - Google ⇒ `account_not_linked`, và chữ hướng dẫn bảo "đăng nhập bằng mật khẩu" mà họ không có;
  - magic link ⇒ sạch (`revokeUnprovenAccountAccess`) nhưng giữ tên và vai trò do kẻ gian đặt.
- Không có job dọn tài khoản chưa xác minh.

**Yêu cầu:**

1. `emailAndPassword.onPasswordReset`: đặt lại mật khẩu thành công qua link email ⇒ đặt
   `emailVerified = true` (link đã chứng minh quyền sở hữu email).
2. Chữ lỗi `account_not_linked` (`LoginForm`, `vi.ts`/`en.ts` khoảng dòng 329) và email "tài khoản đã
   tồn tại" (`auth-server.ts:465-474`) hướng người dùng sang **quên mật khẩu hoặc magic link**,
   không còn "đăng nhập bằng mật khẩu".

> **ĐÃ GỠ (owner 2026-11-22, D-464):** mục 3 dưới đây đã được làm rồi hoàn tác (`c213473f` → revert
> `cb11ed98`) sau review Opus vòng 1: máy quét link email, trình duyệt nhúng của app mail/Zalo trên iOS và lần
> đăng ký lại làm xoá nhầm mật khẩu người thật. Lỗ "dùng chung mật khẩu sau khi chủ thật bấm xác minh" **còn
> mở**, để đợt sau với thiết kế khác. Tiêu chí chấp nhận "xác minh từ trình duyệt không có cookie ⇒ mật khẩu
> cũ không còn dùng được" không còn hiệu lực.

3. **Chặn dùng chung mật khẩu khi xác minh từ trình duyệt lạ** (lựa chọn của controller, owner có thể
   bác khi duyệt spec):
   - Đăng ký email thành công ⇒ trình duyệt nhận một cookie httpOnly ngắn hạn, gắn với `userId`.
   - Lúc xác minh email (`emailVerification.beforeEmailVerification` hoặc `afterEmailVerification`),
     nếu không có cookie đó ⇒ coi người bấm link là chủ email nhưng **không phải** người đặt mật
     khẩu: xoá tài khoản credential (mật khẩu) và mọi phiên của user đó, rồi đưa người dùng tới
     bước đặt mật khẩu mới.
   - Đổi lại, người tự đăng ký trên máy tính rồi bấm xác minh trên điện thoại phải đặt lại mật khẩu
     một lần. Ghi đánh đổi này vào D-464.
   - Người làm phải đọc `node_modules/better-auth/dist/api/routes/email-verification.mjs`
     (khoảng dòng 287-316: tự đăng nhập sau xác minh) để chọn đúng điểm móc, và test đường thường
     (cùng trình duyệt) vẫn đăng nhập thẳng.
   - **Kết cục khi xác minh từ trình duyệt lạ (controller chốt):** `autoSignInAfterVerification`
     vẫn tạo phiên mới sau hook. Người bấm link (chủ email) được đăng nhập, không còn mật khẩu. Họ
     đặt mật khẩu qua "Quên mật khẩu": `resetPassword` tự tạo lại tài khoản credential
     (`node_modules/better-auth/dist/utils/password.mjs:35-41`). Họ cũng có thể dùng magic link hoặc
     Google. Trang sau xác minh hiện một dòng báo việc này (i18n). Không chặn tự đăng nhập.
   - **Không được tạo một cách dò email mới:** đăng ký trùng email hiện trả "thành công" giả (D-239).
     Vì vậy **mọi** phản hồi đăng ký thành công đều đặt cookie cùng tên, cùng hình dạng. Với email
     trùng, giá trị là ngẫu nhiên, không gắn với user nào. Có test so sánh header `Set-Cookie` của
     hai trường hợp.
4. **Cron dọn tài khoản chưa xác minh:** route `src/app/api/cron/unverified-accounts/route.ts` theo
   khuôn các cron hiện có (khoá `CRON_SECRET`, ghi `CronRun`). Xoá `User` có `emailVerified = false`
   và tạo hơn **72 giờ**. Không cần điều kiện "không có phiên": tài khoản chưa xác minh không đăng
   nhập được, và phiên nằm ở Redis. Thêm dòng vào `deploy/crontab.oracle` (chạy mỗi ngày).
   Load skill `database` trước khi viết truy vấn xoá; liệt kê quan hệ cascade bị kéo theo trong test.
5. Vai trò và `termsAcceptedAt` của tài khoản chưa xác minh: xử lý theo §3.5 (đóng dấu chỉ khi có đồng
   ý thật). Không thêm luật riêng ở đây.

**Tiêu chí chấp nhận:**

- Quên mật khẩu trên tài khoản chưa xác minh ⇒ đăng nhập được ngay sau khi đặt lại.
- Xác minh từ trình duyệt không có cookie ⇒ mật khẩu cũ không còn dùng được.
- Xác minh từ cùng trình duyệt ⇒ đăng nhập như hiện nay.
- Cron xoá đúng tài khoản chưa xác minh quá 72 giờ, không đụng tài khoản đã xác minh hay mới tạo.

### 3.5 R-04 — Đồng ý điều khoản phải là đồng ý thật

**Hiện tại** — `create.before` (`auth-server.ts:336-337`) đóng dấu `termsAcceptedAt` /
`termsVersion` cho mọi tài khoản mới:

| Đường tạo tài khoản             | Đồng ý hiện có                                      |
| ------------------------------- | --------------------------------------------------- |
| `/signup` email + mật khẩu      | Ô tick, nhưng chỉ kiểm ở client; API gọi thẳng được |
| `/signup` Google                | Ô tick chặn ở client (`beforeStart`)                |
| `/login` Google (tài khoản mới) | Chỉ một dòng chữ dưới nút                           |
| `/login` magic link             | Không có gì                                         |
| Admin tạo tài khoản demo        | Không có gì                                         |

**Yêu cầu (owner chốt "đầy đủ"):**

1. **Magic link:** `magicLink({ disableSignUp: true })`. Email chưa có tài khoản ⇒ không tạo user.
   - `signIn.magicLink` **vẫn** trả `{ status: true }` và vẫn gửi mail. Lỗi chỉ xuất hiện khi bấm link:
     Better Auth chuyển hướng tới `errorCallbackURL` kèm `error=new_user_signup_disabled`
     (`node_modules/better-auth/dist/plugins/magic-link/index.mjs:191`).
   - `LoginForm.tsx:77` hiện không truyền `errorCallbackURL`, nên lỗi rơi về `next`. Phải truyền
     `errorCallbackURL` trỏ về `/login`.
   - `/login` đọc mã lỗi và hiện thông báo dẫn sang `/signup`.
2. **Đăng ký email:** server bắt buộc body có `acceptTerms: true`. Thiếu ⇒ 400 với i18n key, gắn vào ô
   tick (tầng lỗi "field", D-317). `TermsConsent` gửi giá trị này.
   - Kiểm ở **`hooks.before` cho đường `/sign-up/email`**, không ở `user.create.before`. Đăng ký trùng
     email không bao giờ chạm `create.before`. Nếu kiểm ở đó, email trùng nhận 200 còn email mới nhận
     400, tức là thêm một cách dò email (trái D-239).
3. **Google (controller chốt sau builder check):** luồng OAuth **không** mang `intendedRole` hay body
   nào (`auth-server.ts:308-312`). Vì vậy mọi tài khoản Google mới, kể cả tạo từ `/signup`, đã có
   `roleChosenAt = null` và đi qua `/onboarding/role`.
   - Từ nay, mọi tài khoản OAuth mới có `termsAcceptedAt = null` và **đồng ý ở cổng vai trò** (mục 4).
   - Bỏ ô tick chặn client cho nút Google ở `/signup` (`beforeStart`, `signup/page.tsx:95`), để người
     dùng không phải tick hai lần. Ô tick của form email ở `/signup` giữ nguyên.
   - Loại phương án mang dấu tick qua OAuth bằng `additionalData`: thêm đường đi, mà cổng vai trò
     đằng nào người dùng cũng phải qua.
4. **Cổng `/onboarding/role`** (`src/app/onboarding/role/page.tsx` + `src/app/api/account/role/route.ts`):
   khi `termsAcceptedAt` đang null, hiện `TermsConsent` (component có sẵn); API chọn vai trò bắt buộc
   `acceptTerms: true` trong trường hợp đó và đóng dấu `termsAcceptedAt` + `termsVersion =
LEGAL_EFFECTIVE_DATE` cùng lúc ghi vai trò.
5. **Tài khoản demo** do admin tạo: không đóng dấu (`null`).
6. `create.before` đóng dấu **chỉ khi** có tín hiệu đồng ý từ server (mục 2, 3). Sửa comment tại
   `auth-server.ts:329-335` cho đúng.
7. Không động tới các dòng đã đóng dấu trong quá khứ.

**Tiêu chí chấp nhận:**

- Magic link với email lạ ⇒ không có `User` mới.
- `POST /api/auth/sign-up/email` thiếu `acceptTerms` ⇒ 400, không có `User`.
- Email trùng và email mới cùng thiếu `acceptTerms` ⇒ cùng 400, cùng hình dạng body.
- Google mới (từ `/login` hay `/signup`) ⇒ `termsAcceptedAt` null cho tới khi tick ở cổng vai trò,
  sau đó có giá trị.
- `/signup` email có tick ⇒ đóng dấu như cũ.
- Magic link với email lạ ⇒ bấm link về `/login` có thông báo, không về `next`.

### 3.6 H6 — Ba lỗi nhỏ

1. **`sectionId` của bài học** (`POST /api/modules/[id]/lessons` `route.ts:45-47`,
   `PATCH /api/lessons/[id]` `route.ts:117`): `sectionId` khác null phải là section **cùng module** với
   bài học, sai ⇒ 400 (i18n key, gắn trường). Khuôn có sẵn: `src/lib/class-schedule-write.ts:106-113`.
   Không thêm FK kép (cần migration — để sau).
2. **`sortOrder`:**
   - `Course.sortOrder` quyết định thứ tự catalog chung (`src/lib/browse-collection.ts:67`,
     `src/app/courses/page.tsx:77,144`) ⇒ **chỉ admin** được đặt. Người không phải admin gửi
     `sortOrder` ở `POST /api/courses` / `PATCH /api/courses/[id]` ⇒ trường bị bỏ qua, không lỗi (để
     form giáo viên hiện tại không gãy).
   - Module, section, lesson: kẹp `z.number().int().min(0).max(9999)` như đính kèm.
3. **Upload bài nộp** (`POST /api/lessons/[id]/submissions/upload`, `route.ts:36-60`): áp đúng các
   bước kiểm của route nộp bài (`submissions/route.ts:166,194-197,259`): `assertLearner`, phải có
   `Enrollment`, phải là thành viên lớp MANAGED như route nộp bài yêu cầu, cộng `enforceRateLimit`.
   Xoá comment "NỢ CÓ Ý THỨC" ở `submissions/route.ts:191-193` khi nợ đã trả.

**Tiêu chí chấp nhận:**

- Giáo viên khác khoá, học sinh chưa ghi danh, giáo viên chủ khoá tải lên ⇒ đều bị từ chối.
- Học sinh hợp lệ ⇒ được.
- Co-teacher đặt `Course.sortOrder` ⇒ giá trị không đổi.
- Admin đặt ⇒ đổi.

### 3.7 R-03 — Tắt Google Analytics 4

- Gỡ `src/components/Analytic/` (cả test), mount ở `src/app/layout.tsx:15,162`,
  `NEXT_PUBLIC_GA_MEASUREMENT_ID` ở `src/lib/env-build-time.ts:27-28`, dependency `react-ga4`
  (`package.json` + lockfile bằng `npm uninstall react-ga4`).
- Không có call site nào ngoài thư mục `Analytic` (đã grep), CSP không có domain Google Analytics.
- Docs: `.env.sample:22-25`, `docs/ENV_SETUP.md:28-35`, `README.md:40,51,88`, `docs/enrollment.md`
  (câu nói `trackCourseEnroll` được bắn — đã sai từ trước).
- Privacy §5 ("chỉ cookie cần thiết") trở thành đúng sự thật; không cần sửa chữ.

### 3.8 H7 — Đo mức lộ của token Supabase (chỉ đo)

**Hiện tại:**

- `GET /api/notifications/realtime-token` cấp cho mọi người dùng đã đăng nhập một JWT HS256
  `{ sub, role: "authenticated" }`, ký bằng secret chung của project (`src/lib/supabase-token.ts`).
- RLS duy nhất trong repo: `prisma/migrations/20260623140000_notifications_rls`.

**Việc của controller, không giao implementer** — chạy truy vấn **chỉ-đọc** (owner đã cho phép ở
phiên 2026-11-21), ghi kết quả vào D-464:

1. `information_schema.role_table_grants` với grantee `anon`, `authenticated` — mọi schema.
2. `pg_policies` — mọi policy có `roles` chứa `authenticated` hoặc `public`, mọi schema.
3. `pg_class.relrowsecurity` cho các bảng có grant ở mục 1.
4. `pg_publication_tables` của `supabase_realtime`.
5. `pg_default_acl`.
6. Schema được PostgREST expose: owner đọc ở Supabase Dashboard → API settings (không truy vấn được).

Đầu ra: bảng "token này đọc/ghi được gì ngoài `littlehouse`", làm đầu vào cho thiết kế đợt 6.

### 3.9 Vá tạm chế độ khách (cho tới epic gỡ chế độ khách)

1. **`guest-progress`** (`src/app/api/courses/[id]/guest-progress/route.ts:96-115`,
   `src/lib/guest-progress-claim.ts:41-61`):
   - chỉ chuyển sang tài khoản thật những bài mà `completionRule` là `MANUAL`, `WATCH_END`,
     `MIN_TIME`, `SCROLL_END`, hoặc `completionEnforced = false`;
   - bỏ hẳn bài QUIZ, ASSIGNMENT, và VIDEO/AUDIO có quiz checkpoint bắt buộc;
   - bỏ hẳn `quizScores` — không ghi `score` từ client.
2. **Nộp quiz không lưu** (`quiz/submit/route.ts:225-236`, nhánh `preview0`):
   - chủ khoá/admin xem thử (`preview=1` + `isOwnerOrAdmin`) ⇒ giữ nguyên `results` đầy đủ (D-227);
   - mọi trường hợp còn lại của nhánh này (khách `?share=`, khách học thử, người đăng nhập không
     ghi danh) ⇒ chỉ trả `score`, `passed`, `passingScore`, `earned`, `totalPoints`,
     `durationSeconds` và mỗi câu `{ questionId, correct }`; không có khoá đáp án, không có
     `explanation`.
   - UI kết quả của khách vẫn hiện được đúng/sai từng câu, không gãy khi thiếu khoá đáp án.

**Tiêu chí chấp nhận:**

- Khách nộp quiz ⇒ JSON không chứa `correctOptionIds`, `correctBlanks`, `correctPairs`,
  `correctChart`, `correctClassification`, `correctOrdering`, `explanation`. Test duyệt đệ quy toàn
  bộ JSON, không chỉ cấp đầu.
- Chủ khoá xem thử ⇒ vẫn có.

## 4. Phương án đã cân nhắc

| Mục  | Đã chọn                                                             | Đã loại và lý do                                                                                                                                       |
| ---- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| H1   | Server tạo phiên mới khi thiết bị nhận                              | Giữ `oneTimeToken` nhưng sinh phiên nguồn mới trước (rối, vẫn phụ thuộc plugin); chỉ kiểm token thuộc người duyệt (vẫn dùng chung phiên).              |
| H2   | Kiểm `completionRule` ở `/progress`                                 | Thêm kiểm ở `isCourseComplete` (đổi điều kiện cấp chứng chỉ cho dữ liệu cũ, đụng cả chặn rời khoá ở `enroll/route.ts:153`); heartbeat thời gian (lớn). |
| H3   | Chưa ghi danh ⇒ lời mời; phản hồi đồng nhất (owner)                 | Giữ ghi danh thẳng + che phản hồi (vẫn ghi danh không đồng ý, trái D-288); chỉ nhận tài khoản đã xác minh (chỉ vá một phần).                           |
| H4   | Reset ⇒ verified + chữ hướng dẫn + cookie trình duyệt + cron 72 giờ | Chỉ reset + cron (chừa lỗ dùng chung mật khẩu sau xác minh); xoá mật khẩu ở MỌI lần xác minh (mọi người đăng ký phải đặt lại mật khẩu).                |
| R-04 | Đầy đủ (owner)                                                      | Tối thiểu: chỉ `disableSignUp` (Google từ `/login` và API vẫn đóng dấu giả).                                                                           |
| R-03 | Gỡ hẳn GA4 (owner)                                                  | Banner đồng ý + bỏ sự kiện học tập (owner muốn làm lại analytics sau).                                                                                 |
| H7   | Đo đợt này, sửa đợt 6 (owner)                                       | Role Postgres riêng ngay (cần migration tạo role + cấu hình Supabase chưa đo).                                                                         |
| H5   | Vá tạm, gỡ chế độ khách ở epic sau (owner)                          | Thiết kế chính sách "hiện đáp án" chung cho mọi đường (thừa nếu chế độ khách bị gỡ).                                                                   |

## 5. Ràng buộc

- Mọi route sửa theo khuôn `rbac`: thứ tự params → guard → zod → entitlement → DB; `handleApiError`.
- Không migration ở đợt này. Nếu thấy bắt buộc ⇒ dừng, báo controller (owner tự chạy migration).
- Mọi chữ người dùng thấy: i18n vi + en. Lỗi form theo 3 tầng (D-317).
- Không đụng file chịu lực layout trong `scripts/check-layout-guard.ts`; nếu buộc phải đụng ⇒ controller
  chạy `npm run test:layout`.
- Test theo hành vi đủ vai (D-213): student / teacher-owner / co-teacher ACCEPTED / admin / khách, và
  mỗi test mới phải đỏ được khi đột biến code (controller kiểm).
- Sổ pháp lý: đóng R-03, R-04 (`ĐÃ ĐÓNG (D-464)`), ghi R-12 "owner 2026-11-21: không làm", cập nhật §5
  của sổ cho H1–H6; chạy `build-html.mjs`.

- Phiên ở production nằm trong Redis (Upstash, `secondaryStorage`). Mọi đọc/xoá phiên đi qua
  `internalAdapter`, không qua `prisma.session`.

## 6. Để lại cho người làm

- Tên file, tên hàm, cách tách helper.
- Cơ chế chở tín hiệu đồng ý trong luồng Google `/signup` (§3.5 mục 3), miễn là server kiểm được.
- Tên và thời hạn cookie ở §3.4 mục 3 (gợi ý: 24 giờ, `SameSite=Lax`, `httpOnly`, path `/`).
- Ngưỡng rate limit cụ thể ở §3.3 và §3.6, miễn là theo khuôn `enforceRateLimit` sẵn có.

## 7. Thứ tự đề xuất

R-03 (độc lập, nhỏ) → H6 → H2 + §3.9 (cùng khu tiến độ/quiz) → H3 → R-04 → H4 (cùng `auth-server.ts`,
H4 dựa vào R-04) → H1 → H7 (controller đo). Mỗi mục một commit hoặc một nhóm commit, test trước.
