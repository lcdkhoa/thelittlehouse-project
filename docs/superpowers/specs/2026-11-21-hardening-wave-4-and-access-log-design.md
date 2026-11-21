# Gia cố đợt 4 + access log — thiết kế (2026-11-21)

Nguồn: báo cáo quét bảo mật 2026-11-21 (hai luồng auth + phân quyền API) và yêu cầu owner
"log phải cho thấy API nào được gọi và các thông tin cần thiết, chỉ redact PII theo chuẩn".
Nhánh `fix/hardening-wave-4`, chồng trên `fix/not-found-no-provider` (`7b3251a2`, sửa 500 ở
not-found khi bot gửi server action giả).

## Phạm vi

| Mã  | Việc                                                                                                                | File chính                                                                               |
| --- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| W1  | Gỡ plugin `expo()` (không có app mobile) — đóng open redirect + login CSRF qua `/api/auth/expo-authorization-proxy` | `src/lib/auth-server.ts`                                                                 |
| W2  | Đổi mật khẩu và đặt lại mật khẩu thu hồi các phiên khác                                                             | `src/lib/auth-server.ts`, `src/app/api/account/password/route.ts`                        |
| W3  | Mọi trang `/admin` tự kiểm quyền admin ở chính `page.tsx`, không chỉ dựa vào layout                                 | `src/lib/admin-page-guard.ts` (mới), 19 `page.tsx` dưới `src/app/admin`                  |
| W4  | Restore backup chỉ nhận `r2Key` thuộc `courses/<courseId>/attachments/`; `sizeBytes` lấy từ R2                      | `src/lib/course-backup-upload.ts`, `src/lib/course-backup-restore.ts`                    |
| L1  | Dòng lỗi (error.log) ghi đủ ngữ cảnh request, đã redact                                                             | `src/instrumentation.ts`, `src/lib/observability/*`                                      |
| L2  | Access log: mỗi request một dòng trong `access.log`                                                                 | `src/lib/observability/access-log.ts` (mới), `src/instrumentation.ts`, `src/lib/auth.ts` |

Ngoài phạm vi (đợt sau, cần spec riêng): QR device-link trao session (A2), guest-progress và
`completionRule` (B4, B5), ghi danh lớp ép buộc (B6), các mục mức thấp. R2 public bucket (B1) chờ
owner kiểm Cloudflare.

## W1 — gỡ `expo()`

- Xoá `expo()` khỏi `plugins` và xoá `import { expo } from "@better-auth/expo"`.
- Giữ dependency trong `package.json` (gỡ package làm đổi lockfile; để đợt dọn dẹp).
- Test: `GET /api/auth/expo-authorization-proxy?authorizationURL=https://evil.example/?state=x`
  qua `auth.handler` phải trả 404 (endpoint không còn). Nếu dựng `auth` trong test quá nặng, test
  thay thế: assert danh sách `auth.options.plugins` không chứa plugin `id === "expo"`.

## W2 — thu hồi phiên khi đổi / đặt lại mật khẩu

- `emailAndPassword.revokeSessionsOnPasswordReset: true`.
- `account/password/route.ts`: `revokeOtherSessions: true`. Phiên hiện tại (người đang đổi) vẫn
  sống — đó là hành vi của Better Auth `changePassword`.
- Test route: body gửi tới `auth.api.changePassword` có `revokeOtherSessions: true`.
- Rủi ro chấp nhận: thiết bị khác của chính người dùng bị đăng xuất sau khi đổi mật khẩu — chuẩn
  OWASP ASVS 3.3.

## W3 — guard ở từng trang admin

- Helper mới `src/lib/admin-page-guard.ts` (`import "server-only"`):
  `export async function requireAdminPage(): Promise<AuthUser>` — gọi `getCurrentUser()`; không
  có user hoặc `role !== "admin"` ⇒ `notFound()` (không lộ sự tồn tại của trang admin). Trả user.
- Gọi `await requireAdminPage()` ở **dòng đầu** của default export trong **mọi** `page.tsx` dưới
  `src/app/admin/**` (kể cả `@crumbs`), TRƯỚC mọi query dữ liệu. Trang nào đã gọi
  `getCurrentUser()` thì thay bằng giá trị trả về của `requireAdminPage()`.
- Miễn: trang `"use client"` (`audits`, `orders`) — không chạy trên server, không mang dữ liệu
  trong payload; dữ liệu của chúng đến từ `/api/admin/*`, nơi mọi route đã gọi `requireAdmin`.
- Lý do: Next.js không render lại layout khi điều hướng phía client (partial rendering); request
  RSC tự dựng có thể chỉ render segment trang. Guard ở layout (`AuthGuard`) giữ nguyên.
- Test:
  - `admin-page-guard.test.ts`: null user ⇒ `notFound`; student, teacher ⇒ `notFound`; admin ⇒
    trả user.
  - Test cấu trúc `src/app/admin/admin-pages-guarded.test.ts`: duyệt mọi `page.tsx` dưới
    `src/app/admin`, assert mỗi file hoặc bắt đầu bằng `"use client"`, hoặc import và gọi
    `requireAdminPage`. Thêm trang server mới mà quên guard ⇒ test đỏ.

## W4 — restore chỉ nhận key của chính khoá

- `course-backup-upload.ts` (chỗ đã kiểm `backup.courseId !== courseId`): thêm kiểm mọi
  attachment (cấp khoá + cấp bài): `r2Key` phải bắt đầu bằng `courses/${courseId}/attachments/`
  và không chứa `..` hoặc `\`. Sai ⇒ lỗi cùng kiểu với lỗi courseId lệch (preview và restore đều
  bị chặn).
- `course-backup-restore.ts`: `sizeBytes` = `await attachmentObjectSize(r2Key)` nếu trả số, ngược
  lại giữ giá trị trong file (object không còn thì không chiếm dung lượng). Gọi trước transaction.
- Test: backup có `r2Key` của khoá khác ⇒ bị từ chối; key có `..` ⇒ bị từ chối; key hợp lệ ⇒ qua;
  `sizeBytes` trong row = kích thước thật khi `attachmentObjectSize` trả số.

## L1 + L2 — log

### Chính sách PII (áp cho cả error.log và access.log)

Theo OWASP Logging Cheat Sheet, OWASP ASVS V7 và GDPR / Nghị định 13/2023 (giảm thiểu dữ liệu):

| Dữ liệu                                      | Cách ghi                                                                                                                                                                                                                                                            |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| IP (`cf-connecting-ip`)                      | `ip`: IPv4 bỏ octet cuối (`203.0.113.0`), IPv6 giữ 3 nhóm đầu (`2001:db8:1::`). `ipHash`: HMAC-SHA256(IP đầy đủ, khoá dẫn xuất từ `BETTER_AUTH_SECRET` + nhãn `"log-ip"`) cắt 16 hex — để nối các request cùng IP mà không lưu IP thật. Thiếu secret ⇒ bỏ `ipHash`. |
| Email trong URL/msg                          | `maskEmails` (đã có).                                                                                                                                                                                                                                               |
| Query nhạy cảm                               | `redactUrl` (đã có: token, share, secret, key, code, signature, password…).                                                                                                                                                                                         |
| Token nằm trong PATH                         | Che segment: `/api/auth/reset-password/<x>` ⇒ `/api/auth/reset-password/***`. Thêm vào `redactUrl` một danh sách prefix path có token (bắt đầu với prefix này).                                                                                                     |
| Cookie, Authorization, body request/response | KHÔNG BAO GIỜ ghi.                                                                                                                                                                                                                                                  |
| `userId`                                     | Ghi (định danh nội bộ, pseudonymous). Không ghi email/tên.                                                                                                                                                                                                          |
| User-Agent                                   | Ghi, cắt 256 ký tự.                                                                                                                                                                                                                                                 |
| Referer                                      | Chỉ ghi origin (`https://host`), không ghi path/query.                                                                                                                                                                                                              |
| Quốc gia                                     | `cf-ipcountry` (2 ký tự).                                                                                                                                                                                                                                           |

### L1 — dòng lỗi đầy đủ ngữ cảnh

- `onRequestError` (`src/instrumentation.ts`) truyền thêm vào `fields`: `ua`, `ip`, `ipHash`,
  `country`, `contentType` (header request, cắt 100), `nextAction` (true nếu có header
  `next-action`), `referer` (origin), `rid` (request id, xem L2). Dòng `requestId` giữ `cf-ray`.
- `reportError` khi có `ctx.req` (route API): thêm `ip`, `ipHash`, `country` cùng chính sách.
- Helper dùng chung `requestMeta(headers)` trong `src/lib/observability/request-meta.ts` (mới):
  nhận `Headers` hoặc object header của Node, trả `{ ip?, ipHash?, country?, ua?, referer?,
contentType?, nextAction? }` đã redact. Mọi chỗ khác gọi helper này.

### L2 — access log

- File mới `access.log` trong `LOG_DIR` (thêm vào union `LogFileName`), xoay vòng 20 MB × 10.
- Cơ chế: `register()` trong `src/instrumentation.ts` (chỉ `NEXT_RUNTIME === "nodejs"`) gọi
  `installAccessLog()` từ `src/lib/observability/access-log.ts`. Hàm này vá **một lần**
  `http.Server.prototype.emit`: với sự kiện `"request"`:
  1. Gán `req.headers["x-lh-rid"]` = `cf-ray` nếu có, ngược lại `crypto.randomUUID()` — LUÔN ghi
     đè giá trị client gửi.
  2. Ghi `start = process.hrtime.bigint()`.
  3. `res.once("finish" | "close")` (một lần duy nhất) ⇒ dựng và ghi một dòng.
     Next standalone chạy một tiến trình và tạo server bằng `http.createServer`
     (`node_modules/next/dist/server/lib/start-server.js:232`), nên vá prototype bắt được mọi request.
- Bỏ qua (không ghi): path bắt đầu `/_next/static/`, `/_next/image`, `/favicon`, `/api/health`
  (healthcheck Docker 15 s/lần), và path có đuôi file tĩnh (`.png .jpg .jpeg .gif .svg .webp .ico
.css .js .map .woff .woff2 .ttf .txt .xml .webmanifest`).
- Dòng log (JSON, `level` `info`; `warn` nếu status ≥ 500 hoặc ≥ 400 với `kind` `api`):
  `ts, level, source: "access", msg: "<METHOD> <path>", version, method, url (đã redact), status,
durMs (số nguyên), bytes (content-length response nếu có), rid, requestId (cf-ray), userId,
role, kind, ip, ipHash, country, ua, referer, nextAction, contentType (chỉ khi method không phải
GET/HEAD)`.
  - `kind`: `"api"` (path `/api/`), `"action"` (có header `next-action`), `"rsc"` (header `rsc:
1`), còn lại `"page"`.
- `userId` / `role`: `src/lib/auth.ts` sau khi phân giải session ở `getAuthContext` và
  `getCurrentUser` gọi `noteRequestUser(rid, { userId, role })` (export từ `access-log.ts`). Bảng
  dùng chung qua `globalThis[Symbol.for("lh.access.users")]` (Map, xoá khi request kết thúc, trần
  10 000 mục — vượt thì xoá mục cũ nhất). `rid` đọc từ header `x-lh-rid` (của `req.headers` hoặc
  `headers()`); không có ⇒ bỏ qua.
- Mọi lỗi bên trong logger bị nuốt; logger không bao giờ làm hỏng request.
- `access.log` chỉ ghi file (không `console`) để không làm ngập `docker compose logs`.
- Tắt được bằng `ACCESS_LOG=off`.

### Test L1/L2

- `request-meta.test.ts`: IPv4/IPv6 bị cắt đúng; `ipHash` ổn định với cùng IP và khác với IP
  khác; không có secret ⇒ không có `ipHash`; referer chỉ còn origin; `nextAction` đúng.
- `redact.test.ts`: `/api/auth/reset-password/abc123?callbackURL=/x` ⇒ segment token thành `***`.
- `access-log.test.ts`: dựng `http.createServer` thật trên cổng 0 sau `installAccessLog()`, gửi
  request bằng `fetch`, đọc `access.log` trong thư mục tạm: có status, `durMs`, `rid`, `kind`;
  header `x-lh-rid` client gửi bị ghi đè; path tĩnh bị bỏ qua; `noteRequestUser` ⇒ dòng có
  `userId`; email trong query bị che; `ACCESS_LOG=off` ⇒ không ghi. Cài hai lần ⇒ chỉ vá một lần.
- Đo thật (controller): `npm run build` + `next start`, gửi vài request (trang, API, request bot
  giả lập) và dán các dòng `access.log` vào Decision Log.

## Bổ sung sau đo thật và review vòng 1 (D-462)

- `maskEmails` che cả dạng `%40` (đo thật: `alice%40example.com` lọt log).
- `generateMetadata` có query Prisma trong trang admin cũng gọi `requireAdminPage()` trước; test
  cấu trúc kiểm cả phần này.
- `redactUrl`: giá trị của `next`, `callbackURL`, `redirect`, `redirectTo`, `returnTo`,
  `newUserCallbackURL`, `errorCallbackURL` được giải mã, redact đệ quy (sâu tối đa 2), mã hoá lại;
  khoá `req` (khớp chính xác) bị che; `/api/device-link/<id>` bị che segment.
- Access log: thêm `impBy` (admin đang mạo danh), `aborted: true` khi client huỷ trước khi xong;
  quy tắc bỏ qua theo đuôi file không áp cho `/api/`.
- Restore: lỗi R2 khi lấy kích cỡ ⇒ dùng `sizeBytes` trong file; chạy lô 8.
- Giữ `access.log.*` 30 ngày bằng cron `deploy/crontab.oracle`; `ACCESS_LOG` ghi trong
  `.env.sample`.
