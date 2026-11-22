# Gia cố đợt 6 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> Trong repo này người thực thi là OrcaRouter/agy theo `docs/agent-handbook/CONTROLLER.md`; controller chạy lệnh, đột biến và review.

**Goal:** Đóng lỗ dùng chung mật khẩu sau xác minh email (S1), ghi audit mạo danh ở server (S3), bật quét lỗ hổng thư viện (S5), dọn bốn nợ nhỏ đợt 5 (S8) — đúng spec.

**Architecture:** S1 thêm một endpoint `POST /api/account/verify-email` + trang `/verify-email/confirm`; link trong email trỏ tới trang đó, đường GET xác minh cũ của Better Auth bị chặn với request HTTP. S3 chuyển ghi audit vào `hooks.after` của Better Auth. Không migration. Mỗi task một commit, test viết trước.

**Tech Stack:** Next.js 16 route handlers, Better Auth 1.7.x (`hooks.before/after`, `auth.api.*`, `auth.$context`), `jose` (đã có qua Better Auth), Prisma 7, zod, vitest, MUI 9.

**Spec:** `docs/superpowers/specs/2026-11-22-hardening-wave-6-design.md` — người làm đọc spec trước; plan dẫn theo mục `§3.x`. Bản email duyệt: `docs/superpowers/specs/assets/2026-11-22-verify-email-new.html`.

## Global Constraints

- Skill phải nạp/dán theo task: `auth` (T2, T5–T9), `rbac` (T2, T5, T8), `component-reuse` (T9), `legal-compliance` (T6, T7), `database` (T3 — chỉ query, không schema), `learning-platform` (T3).
- Route: `runtime = "nodejs"`, `dynamic = "force-dynamic"`; thứ tự params → guard/rate limit → zod → DB; thân bọc `try/catch` → `handleApiError(err, "<METHOD> <path>", req)`.
- Lỗi nghiệp vụ = `new DomainError("<CODE>", status, field?)` (`src/lib/domain-error.ts`); client dịch qua `errors.domain.<CODE>` bằng `serverErrorText` / `resolveFieldError` (`src/lib/resolve-field-error.ts`). Khoá mới thêm vào `src/i18n/messages/vi.ts` **và** `en.ts`.
- Ghi lỗi: `reportError(err, { source, ... })` (mức error, hiện ở `/admin/health`); ghi sự kiện: `logEvent("info" | "warn", source, msg, fields)` — `src/lib/observability/index.ts`. (`logEvent` không có mức error; chỗ spec viết "`logEvent` mức error" = `reportError`.)
- Không migration, không `db:migrate:deploy`, không seed, không đọc `.env*`, không `npm run format`, không `next dev`, không merge/push/tag.
- Lỗi form 3 tầng (D-317); input có `id`; nút gửi không disable; chữ hành động kèm icon.
- Test theo hành vi (D-213); mỗi test mới phải đỏ được khi đột biến code.
- **Cổng cuối mỗi lượt: full `npx vitest run`** + `npm run lint` + `npx tsc --noEmit` + `npm run test:i18n` (bài học D-465: không chỉ chạy file đã đụng).
- Commit: author `lcdkhoa <lcdkhoa@hotmail.com>`, không trailer `Co-Authored-By`, `git commit -F <file>`.
- Prettier chỉ trên file đã sửa: `npx prettier --write <files>`.

## Review Focus

1. **Email viết hoa khác lúc đăng ký** (`An@X.com`): token chứa email đã `toLowerCase()` ⇒ endpoint tìm user theo email thường vẫn ra đúng người. Test ở T8.
2. **Bấm "Xác minh" hai lần / hai tab cùng lúc:** lần sau nhận `ALREADY_VERIFIED`, không tạo phiên thứ hai, không 500. Test ở T8.
3. **Người dùng đã đăng nhập tài khoản khác mở link xác minh:** POST đúng mật khẩu của tài khoản trong token ⇒ phiên mới thuộc tài khoản trong token; không gộp, không lẫn. Test ở T8.
4. **Admin đang mạo danh bấm mạo danh tiếp / dừng khi không mạo danh:** plugin trả lỗi ⇒ không có dòng audit nào được ghi. Test ở T5.
5. **Nộp lại quiz song song** (hai request cùng lúc, một đạt một trượt) ⇒ `LessonProgress` cuối cùng vẫn là điểm cao nhất, `COMPLETED`. Test ở T3.

---

### Task 1: S5 — Trả nợ `npm audit` + cổng CI + Dependabot (§3.3)

**Files:**

- Modify: `package.json` (`overrides`), `package-lock.json` (qua `npm install`)
- Modify: `.github/workflows/ci.yml` (thêm bước audit)
- Create: `.github/dependabot.yml`

- [ ] **Step 1:** Chạy `npm audit --omit=dev --audit-level=high` — Expected: exit 1, "3 high severity vulnerabilities" (`effect`).
- [ ] **Step 2:** Thêm `"effect": "^3.22.5"` vào khối `overrides` có sẵn của `package.json` (cạnh `exceljs`), chạy `npm install`.
- [ ] **Step 3:** Chạy `npm ls effect` — Expected: mọi bản `effect` ≥ 3.22.5. Chạy `npm audit --omit=dev --audit-level=high` — Expected: exit 0.
- [ ] **Step 4:** Chạy `npm run db:generate` và `npm run build` — Expected: cả hai xanh. Gãy ⇒ dừng, báo controller (không hạ prisma, không `npm audit fix --force`).
- [ ] **Step 5:** `ci.yml`: thêm bước `npm audit --omit=dev --audit-level=high` sau bước `npm ci`, trước lint. **Không** sửa `deploy-oracle.yml`.
- [ ] **Step 6:** Tạo `.github/dependabot.yml`: `version: 2`; `updates` gồm `package-ecosystem: npm` (`directory: "/"`) và `package-ecosystem: github-actions` (`directory: "/"`); cả hai `schedule.interval: weekly`; npm có `groups` gộp `update-types: [minor, patch]` thành một nhóm và `open-pull-requests-limit: 5`.
- [ ] **Step 7:** Full vitest + lint + tsc — Expected: chỉ đỏ nợ cũ `src/brands/no-hardcoded-brand.test.ts`.
- [ ] **Step 8:** Commit `chore: trả nợ npm audit (effect) + cổng audit CI + Dependabot`.

### Task 2: S8.1–S8.3 — Log hook phiên, comment device limit, chuỗi lỗi device-link (§3.4)

**Files:**

- Modify: `src/lib/auth-server.ts:395` (comment), `:415-417` (`console.error` → `logEvent`)
- Modify: `src/app/api/device-link/[requestId]/approve/route.ts:24,29,30,37`
- Modify: `src/app/link-device/page.tsx:74` (hiện lỗi qua `serverErrorText`)
- Modify: `src/i18n/messages/vi.ts`, `en.ts` (`errors.domain.*`)
- Test: `src/lib/auth-server.test.ts`, `src/app/api/device-link/[requestId]/approve/route.test.ts`, test của `link-device/page`

**Interfaces:** Produces mã lỗi `DEVICE_LINK_IMPERSONATION_FORBIDDEN` (403), `DEVICE_LINK_ALREADY_HANDLED` (400), `DEVICE_LINK_EXPIRED` (400).

- [ ] **Step 1: Test đỏ** — approve route: phiên mạo danh ⇒ `status 403`, `body.error === "DEVICE_LINK_IMPERSONATION_FORBIDDEN"`; request không PENDING ⇒ `400` + `"DEVICE_LINK_ALREADY_HANDLED"`; hết hạn ⇒ `"DEVICE_LINK_EXPIRED"`; `updated.count === 0` ⇒ `"DEVICE_LINK_ALREADY_HANDLED"`. Trang link-device: API trả `error: "DEVICE_LINK_EXPIRED"` ⇒ màn hình hiện đúng câu tiếng Việt của khoá đó (không hiện mã thô).
- [ ] **Step 2: Test đỏ** — `auth-server.test.ts`: gọi hook `session.create.after` không có `ctx.context.internalAdapter` ⇒ `logEvent` được gọi với `("warn", "auth", <msg>)`; `console.error` không được gọi.
- [ ] **Step 3:** Chạy hai file test — Expected: FAIL.
- [ ] **Step 4:** Sửa route bằng `throw new DomainError(<CODE>, <status>)` (hoặc `jsonError(status, CODE)` giữ nguyên khuôn file); thêm 3 khoá `errors.domain.*` vi/en (vi giữ ý câu cũ); trang dùng `serverErrorText(t, json.error, t("auth.link.approveFailed"))`; hook dùng `logEvent`; comment dòng 395 bỏ số cứng, trỏ tới `FEATURES.DEVICE_LIMIT` (giá trị thật nằm ở bảng `PlanFeature`).
- [ ] **Step 5:** Chạy lại — Expected: PASS. Cổng cuối.
- [ ] **Step 6:** Commit `fix: mã lỗi i18n cho device-link, log hook phiên qua logEvent`.

### Task 3: S8.4 — Làm lại quiz không làm tụt kết quả (VIDEO + QUIZ) (§3.4 mục 4)

**Files:**

- Modify: `src/app/api/lessons/[id]/quiz/submit/route.ts:134-147` (tính status), `:230-233` (upsert)
- Test: `src/app/api/lessons/[id]/quiz/submit/route.test.ts`

- [ ] **Step 1: Test đỏ** (mỗi ca với `LessonProgress` đã có sẵn, DB mock theo khuôn file test hiện có):
  - `QUIZ đã COMPLETED score 90, nộp lại đạt 60 điểm < passing ⇒ upsert ghi status "COMPLETED", score 90, completedAt = mốc cũ`.
  - `QUIZ đã COMPLETED score 80, nộp lại 95 ⇒ score 95, status COMPLETED, completedAt = mốc cũ`.
  - `QUIZ IN_PROGRESS score 40, nộp lại 30 ⇒ score 40, IN_PROGRESS`.
  - `QUIZ chưa có progress, nộp trượt 30 ⇒ tạo IN_PROGRESS score 30` (hành vi cũ giữ nguyên).
  - `VIDEO checkpoint score 100 đã đạt, làm lại 20 ⇒ score 100`.
  - `Mỗi lượt vẫn tạo QuizAttempt với score thật của lượt (60 ở ca đầu)`.
  - `ephemeral (owner preview) ⇒ không đọc/ghi LessonProgress`.
  - Review Focus 5: đọc progress cũ và upsert nằm **trong** `prisma.$transaction` (test kiểm `tx.lessonProgress.findUnique` được gọi trên `tx`, không phải `prisma`).
- [ ] **Step 2:** Chạy — Expected: FAIL ở các ca giữ điểm.
- [ ] **Step 3:** Trong transaction: đọc `{ status, score, completedAt }` hiện có bằng `tx`; ghi `score = max(cũ ?? -∞, mới)`, `status = cũ === "COMPLETED" ? "COMPLETED" : status mới`, `completedAt = cũ?.completedAt ?? completedAt mới`. Bỏ lần đọc `prisma.lessonProgress.findUnique` riêng cho VIDEO ở dòng 137-144 (gộp vào quy tắc chung). Response trả cho client giữ `score`/`passed` **của lượt này** (màn kết quả lượt vừa nộp không đổi).
- [ ] **Step 4:** `grep -rn "lessonProgress" src/lib src/app --include=*.ts | grep -i "score"` — liệt kê nơi đọc `score`/`status` của QUIZ (sổ điểm, readiness, chứng chỉ). Ghi danh sách vào tin nhắn trả controller; nơi nào ngầm hiểu "điểm lần cuối" ⇒ báo, không tự sửa.
- [ ] **Step 5:** Chạy lại — Expected: PASS. Cổng cuối.
- [ ] **Step 6:** Commit `fix: làm lại quiz/checkpoint giữ kết quả tốt nhất`.

### Task 4: S3a — `logAdminAction` ghi lỗi qua `reportError` (§3.2)

**Files:**

- Modify: `src/lib/admin-audit.ts:42-43`
- Test: `src/lib/admin-audit.test.ts`

- [ ] **Step 1: Test đỏ** — `prisma.adminAuditLog.create` ném ⇒ `logAdminAction` resolve (không ném) **và** `reportError` được gọi một lần với `source: "admin"` và `fields.action === <action>`; `console.error` không được gọi.
- [ ] **Step 2:** Chạy — FAIL. **Step 3:** đổi `catch`. **Step 4:** PASS + cổng cuối.
- [ ] **Step 5:** Commit `fix: lỗi ghi audit admin đi qua reportError`.

### Task 5: S3b — Audit mạo danh ở server, bỏ route client (§3.2)

**Files:**

- Modify: `src/lib/auth-server.ts` (thêm `hooks.after` cạnh `hooks.before` dòng ~299)
- Modify: `src/configs/admin-audit-actions.ts` (thêm `"impersonate.stop"`)
- Modify: `src/i18n/messages/vi.ts:~1060`, `en.ts` (nhãn `impersonate_stop`: vi "Thoát đăng nhập thay", en "Stop impersonating")
- Modify: `src/app/admin/users/[id]/UserActionsPanel.tsx:~423` (bỏ lời gọi `/api/admin/audit`)
- Delete: `src/app/api/admin/audit/route.ts`, `route.test.ts`
- Test: `src/lib/auth-server.test.ts`, `UserActionsPanel.test.tsx`

**Interfaces:** Consumes `logAdminAction` (T4). Path Better Auth: `/admin/impersonate-user` (`node_modules/better-auth/dist/plugins/admin/routes.mjs:559`), `/admin/stop-impersonating` (`:630`, admin gốc = `session.session.impersonatedBy`). Kết quả endpoint nằm ở `ctx.context.returned` trong hook after (`node_modules/better-auth/dist/api/dispatch.mjs:132`) — là `APIError` khi thất bại.

- [ ] **Step 1: Test đỏ** (`auth-server.test.ts`, gọi hàm hook after đã export/được truy cập theo khuôn test hiện có):
  - path `/admin/impersonate-user`, `returned` thành công, phiên admin A, body `userId: U` ⇒ `logAdminAction` với `action: "impersonate.start"`, actor A, `targetId: U`, `targetLabel` = email của U.
  - path `/admin/stop-impersonating` thành công, phiên đang mạo danh có `impersonatedBy: A`, user U ⇒ `action: "impersonate.stop"`, actor A, `targetId: U`.
  - `returned` là `APIError` (non-admin gọi, hoặc dừng khi không mạo danh — Review Focus 4) ⇒ không ghi.
  - path khác (vd. `/sign-in/email`) ⇒ không ghi.
- [ ] **Step 2: Test đỏ** — `UserActionsPanel.test.tsx`: bấm mạo danh ⇒ `fetch` **không** được gọi tới `/api/admin/audit`; `authClient.admin.impersonateUser` vẫn được gọi với `{ userId }`.
- [ ] **Step 3:** Chạy — FAIL.
- [ ] **Step 4:** Viết hook (`createAuthMiddleware`), thêm action + nhãn i18n, xoá route + test, bỏ lời gọi trong panel. `grep -rn "api/admin/audit\"" src` — Expected: rỗng (route `audit-logs` không bị đụng).
- [ ] **Step 5:** PASS + cổng cuối.
- [ ] **Step 6:** Commit `feat: audit mạo danh ghi ở server (bắt đầu + dừng), bỏ route client`.

### Task 6: S1a — Template email xác minh mới (§3.1.4)

**Files:**

- Modify: `src/lib/email/templates.ts` (`layout()` thêm khe tuỳ chọn; `authTranslations().{vi,en}.verification`; `verificationEmail`)
- Test: `src/lib/email/templates.test.ts`

**Interfaces — Produces:**

```ts
export interface VerificationEmailOptions {
  /** Thời điểm đăng ký; chỉ có ở lần gửi từ /sign-up/email. */
  requestedAt?: Date;
  /** Chuỗi từ describeUserAgent(); null/undefined ⇒ bỏ dòng thiết bị. */
  device?: string | null;
  /** Hạn link (giờ) — từ cấu hình hạn token, không gõ cứng. */
  expiresInHours: number;
  /** = UNVERIFIED_TTL_HOURS. */
  unverifiedTtlHours: number;
  /** Origin của brand cho mẹo "link chính thức bắt đầu bằng …". */
  origin: string;
}
export function verificationEmail(
  to: string,
  url: string,
  locale: "vi" | "en",
  brand: BrandConfig,
  opts: VerificationEmailOptions,
): EmailMessage;
```

- [ ] **Step 1: Test đỏ:**
  - `HTML 3 email khác không đổi`: chụp `magicLinkEmail`, `resetPasswordEmail`, `accountExistsEmail` (cùng đầu vào cố định) trên `HEAD` trước khi sửa, lưu thành chuỗi kỳ vọng trong test; sau khi sửa phải bằng nhau từng ký tự.
  - Có `requestedAt` + `device` ⇒ HTML chứa `Chi tiết yêu cầu`, giờ định dạng theo `Asia/Ho_Chi_Minh` (vd. `2026-11-22T03:42:00Z` ⇒ `10:42, 22/11/2026`), chuỗi thiết bị.
  - Không `requestedAt` (gửi lại) ⇒ HTML **không** chứa `Chi tiết yêu cầu`; vẫn chứa `Không phải bạn đăng ký?` và mẹo an toàn.
  - `device` null ⇒ không có dòng `Thiết bị:`.
  - `expiresInHours: 1`, `unverifiedTtlHours: 72` ⇒ HTML chứa `1 giờ` và `72 giờ`; đổi thành `2`/`48` ⇒ HTML đổi theo (chống gõ cứng).
  - `to = 'a"<b>@x.com'`, `device = '<script>'` ⇒ HTML chứa dạng đã escape, không chứa `<script>`.
  - Bản `en` có đủ các khối tương ứng; bản `text` (plain) có cảnh báo + hạn link.
- [ ] **Step 2:** Chạy — FAIL.
- [ ] **Step 3:** Viết theo bản duyệt `docs/superpowers/specs/assets/2026-11-22-verify-email-new.html` (cấu trúc, câu chữ vi, màu từ `brand.ramps`: khối cảnh báo dùng `premium[50]/[200]/[600]/[800]/[900]`). Khe mới của `layout()` đều tuỳ chọn; vắng khe ⇒ markup cũ y nguyên. Mọi giá trị chèn qua `escapeHtml`.
- [ ] **Step 4:** PASS + cổng cuối. Ghi đường dẫn file HTML render mẫu (ghi ra thư mục tạm, không commit) để controller so cạnh bản duyệt.
- [ ] **Step 5:** Commit `feat: email xác minh có cảnh báo và chi tiết yêu cầu`.

### Task 7: S1b — Link xác minh mới + chặn đường GET cũ (§3.1.2 mục 1, 3)

**Files:**

- Modify: `src/lib/auth-server.ts` (`emailVerification.sendVerificationEmail` dòng ~518; `hooks.before` dòng ~300)
- Test: `src/lib/auth-server.test.ts`

**Interfaces:** Consumes `verificationEmail(..., opts)` (T6), `describeUserAgent` (`src/lib/user-agent.ts:58`), `UNVERIFIED_TTL_HOURS` (`src/app/api/cron/unverified-accounts/route.ts:10` — nếu import từ file route gây vòng/`server-only` lệch, chuyển hằng sang `src/lib/` và import ở cả hai nơi), `safeNextPath` (`src/lib/safe-next.ts:50`). Produces URL `<origin>/verify-email/confirm?token=<token>[&next=<safe path>]`.

- [ ] **Step 1: Bước kiểm trước:** `grep -rn "changeEmail\|change-email" src --include=*.ts --include=*.tsx` — Expected: rỗng. Có kết quả ⇒ dừng, báo controller.
- [ ] **Step 2: Test đỏ:**
  - Hook gửi email nhận `({ user, url, token }, request)` với `request.url` kết thúc `/api/auth/sign-up/email` ⇒ `sendEmail` nhận HTML có link `…/verify-email/confirm?token=<token>`, có `Chi tiết yêu cầu`, thiết bị = `describeUserAgent(request UA)`.
  - Cùng hook, `request.url` kết thúc `/api/auth/send-verification-email` ⇒ link mới, **không** có `Chi tiết yêu cầu`.
  - `url` Better Auth có `callbackURL=%2Fcourses%2Fabc%2Flearn%3Fshare%3Dt` ⇒ link mới có `next=` giữ đường dẫn đó; `callbackURL=https%3A%2F%2Fevil.com` ⇒ không có `next`.
  - `hooks.before`: path `/verify-email` với `ctx.request` có mặt (HTTP) ⇒ ném `APIError` (mã `VERIFY_LINK_MOVED`); path `/verify-email` **không** có `ctx.request` (gọi trong tiến trình) ⇒ đi qua; path `/sign-up/email` ⇒ hành vi `TERMS_NOT_ACCEPTED` cũ giữ nguyên.
- [ ] **Step 3:** Chạy — FAIL. **Step 4:** Viết. **Step 5:** PASS + cổng cuối.
- [ ] **Step 6:** Commit `feat: link xác minh trỏ trang xác nhận, chặn GET verify-email trực tiếp`.

### Task 8: S1c — `POST /api/account/verify-email` (§3.1.2 mục 2)

**Files:**

- Create: `src/app/api/account/verify-email/route.ts`
- Test: `src/app/api/account/verify-email/route.test.ts`

**Interfaces — Produces:**

- Request: `{ token: string (min 1), password: string (min 1) }`.
- 200: `{ success: true, data: { next: string } }` + `Set-Cookie` phiên (chuyển từ phản hồi Better Auth). `next` = `safeNextPath(next từ body?)` ?? `"/"` — body có thể kèm `next?: string`.
- Lỗi (`DomainError`): `VERIFY_LINK_INVALID` 400 (token sai/hết hạn/không có user); `ALREADY_VERIFIED` 409; `VERIFY_PASSWORD_WRONG` 400 `field: "password"`; quá hạn mức ⇒ 429 (`RateLimitError`).
- Consumes: `auth` (`src/lib/auth-server.ts`), `enforceRateLimit(identifier, { name, limit, windowSec })` (`src/lib/rate-limit.ts:64`).

- [ ] **Step 1: Test đỏ** (mỗi ca assert status + `body.error` + `field` + có/không `Set-Cookie` + có/không gọi `auth.api.verifyEmail`):
  - Người đăng ký thật: token hợp lệ, mật khẩu đúng ⇒ 200, `next: "/"`, có `Set-Cookie`, `auth.api.verifyEmail` được gọi đúng một lần với `query.token`.
  - `next: "/courses/abc/learn?share=t"` ⇒ trả lại nguyên; `next: "//evil.com"` ⇒ `"/"`.
  - Mật khẩu sai ⇒ 400 `VERIFY_PASSWORD_WRONG`, `field: "password"`, không verify, không cookie.
  - User không có account `credential` ⇒ như mật khẩu sai.
  - Token ký sai secret / hết hạn (JWT `exp` quá khứ) / email không có user ⇒ 400 `VERIFY_LINK_INVALID`.
  - User đã verified ⇒ 409 `ALREADY_VERIFIED`, không tạo phiên (Review Focus 2).
  - Token email `an@x.com`, user lưu `an@x.com`, form gõ khác hoa ở đâu đó không liên quan ⇒ tìm đúng user (Review Focus 1).
  - Request đã kèm cookie phiên của tài khoản B ⇒ phiên mới thuộc user trong token (Review Focus 3): assert `auth.api.verifyEmail` không nhận header cookie của B.
  - Lần thứ 6 trong cửa sổ (cùng IP) ⇒ 429; lần thứ 6 cùng email khác IP ⇒ 429.
  - Body thiếu `password` ⇒ 400 (zod).
- [ ] **Step 2:** Chạy — FAIL.
- [ ] **Step 3:** Viết route: zod → `enforceRateLimit(ip, { name: "verify-email-ip", limit: 5, windowSec: 900 })` và theo email trong payload (`name: "verify-email-email"`) → `jwtVerify(token, secret, { algorithms: ["HS256"] })` với `secret = (await auth.$context).secret` (cùng cách Better Auth, `email-verification.mjs:178`) → `findUserByEmail` → `password.verify({ hash, password })` của `auth.$context` trên account `providerId: "credential"` → `auth.api.verifyEmail({ query: { token }, asResponse: true })` **không** truyền header cookie của request → chép `Set-Cookie` sang `jsonOk`. Nếu phản hồi `verifyEmail` không có `Set-Cookie`, dùng `auth.api.signInEmail({ body: { email, password }, asResponse: true })` sau khi đã verified và chép cookie từ đó; test ca 1 phải chứng minh có đúng một phiên.
- [ ] **Step 4:** PASS + cổng cuối.
- [ ] **Step 5:** Commit `feat: endpoint xác minh email bằng mật khẩu đăng ký`.

### Task 9: S1d — Trang `/verify-email/confirm` + public path + câu chữ (§3.1.3, §3.1.5)

**Files:**

- Create: `src/app/verify-email/confirm/page.tsx` (+ `ConfirmVerifyForm.tsx` nếu cần tách client), `layout.tsx` nếu cần metadata/headers
- Modify: `src/proxy.ts:28` (`PUBLIC_PATHS` thêm `"/verify-email/confirm"`) + đặt `Referrer-Policy: no-referrer` cho đường này
- Modify: `src/app/verify-email/page.tsx` (câu "bạn sẽ cần mật khẩu vừa đặt")
- Modify: `src/i18n/messages/vi.ts`, `en.ts` (`auth.verifyConfirm.*`, `errors.domain.VERIFY_LINK_INVALID|ALREADY_VERIFIED|VERIFY_PASSWORD_WRONG|VERIFY_LINK_MOVED`, sửa `auth.social.accountNotLinked`)
- Optional: `src/app/forgot-password/page.tsx` đọc `?email=` để điền sẵn (spec §6 để builder chọn)
- Test: `src/app/verify-email/confirm/*.test.tsx`, `src/proxy.test.ts`

**Interfaces:** Consumes endpoint T8. Trường mật khẩu = `AuthTextField` (`src/components/Auth/AuthTextField.tsx`, cùng cách `LoginForm.tsx:183`); khung = `AuthShell`; gửi lại = `authClient.sendVerificationEmail({ email, callbackURL })` như `src/app/verify-email/page.tsx`.

- [ ] **Step 1: Test đỏ:**
  - `proxy.test.ts`: GET `/verify-email/confirm?token=x` không phiên ⇒ không redirect `/login`; header `Referrer-Policy: no-referrer`.
  - Trang: render với `?token=t` ⇒ có ô mật khẩu có `id`, nút "Xác minh và đăng nhập" có icon; **GET không gọi fetch nào** (máy quét link vô hại).
  - Bấm gửi khi ô trống ⇒ lỗi field dưới ô, không gọi API, focus vào ô.
  - API trả `VERIFY_PASSWORD_WRONG` + `field` ⇒ ô đỏ + helper text tiếng Việt của khoá.
  - API trả `VERIFY_LINK_INVALID` ⇒ `ModernAlert` lỗi + nút gửi lại; bấm ⇒ gọi `sendVerificationEmail`.
  - API trả `ALREADY_VERIFIED` ⇒ điều hướng `/login`.
  - API 200 `next: "/courses/abc/learn?share=t"` ⇒ `window.location` / router tới đúng đường đó.
  - Link "Không phải bạn đặt mật khẩu này? Đặt mật khẩu mới" trỏ `/forgot-password` (kèm `?email=` nếu làm phần tuỳ chọn, và test trang forgot-password điền sẵn).
  - Mất mạng (fetch reject) ⇒ snackbar lỗi hệ thống.
- [ ] **Step 2:** Chạy — FAIL. **Step 3:** Viết. **Step 4:** PASS + cổng cuối + `npm run test:input-labels` + `npm run test:style-literals` + `npm run test:mui-wrapped`.
- [ ] **Step 5:** Commit `feat: trang xác minh email bằng mật khẩu`.

### Task 10 (controller): Kiểm toàn nhánh, đo app thật, ghi sổ

- [ ] `npm run build` xanh; full vitest; đột biến từng test mới (T2–T9).
- [ ] Đo app thật (`next start` cổng 3000, tài khoản test): đăng ký email mới ⇒ email (đọc qua log/adapter, không gửi thư thật nếu tránh được) có link `/verify-email/confirm`; GET `/api/auth/verify-email?token=…` ⇒ bị chặn; POST sai mật khẩu ⇒ 400 field; đúng ⇒ đăng nhập, `LoginEvent` có dòng; mạo danh + dừng ⇒ 2 dòng ở `/admin/audits`.
- [ ] So email render (T6 step 4) cạnh bản duyệt.
- [ ] Review Opus 4 vai (CONTROLLER §5), tối đa 3 vòng.
- [ ] Decision Log D-466; sổ pháp lý: R-13, R-19 `ĐÃ ĐÓNG (D-466)`, ghi chú dữ liệu thiết bị trong email (§3.1.6), chạy `build-html.mjs`; memory.
