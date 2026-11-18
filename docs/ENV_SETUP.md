# Cấu hình biến môi trường (.env.local)

> **Cập nhật:** 2026-06-24 — đồng bộ với nền tảng khoá học hiện tại (Better Auth, Tiptap block editor, R2 JSON, Prisma 7).

App đọc biến môi trường từ file `.env.local` ở thư mục gốc:

- **Next.js** tự động nạp `.env.local` khi chạy `dev`/`build`.
- **Prisma CLI** (`migrate`, `seed`, `studio`) nạp `.env.local` qua `prisma.config.ts` (vì các lệnh này chạy ngoài Next).

> Mẫu đầy đủ nằm ở `.env.sample`. Cách nhanh nhất: copy nó thành `.env.local` rồi điền giá trị thật.
>
> ```bash
> cp .env.sample .env.local
> ```

Tài liệu liên quan: [`auth.md`](./auth.md) · [`README.md`](../README.md).

---

## 1. App

```bash
# URL gốc của app (dùng cho sitemap.xml, OG tags, canonical URLs, Better Auth callback)
# Local:      http://localhost:3000
# Production: https://your-domain.com
NEXT_PUBLIC_APP_URL=http://localhost:3000

# Google Analytics 4 — Measurement ID (G-XXXXXXXXXX). Để trống = tắt analytics.
NEXT_PUBLIC_GA_MEASUREMENT_ID=
```

| Biến                            | Bắt buộc  | Ghi chú                                                                                                                                                                                                         |
| ------------------------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_APP_URL`           | ✅ (prod) | URL gốc cho sitemap/OG, link chia sẻ, QR chứng chỉ; fallback cho `BETTER_AUTH_URL`. **Thiếu ở production ⇒ `/api/payments/checkout` ném lỗi** (`src/lib/payments/config.ts:18`). Soát bằng `npm run check:env`. |
| `NEXT_PUBLIC_GA_MEASUREMENT_ID` | ❌        | Bật GA4 (`src/components/Analytic`). Để trống → analytics tắt. Dev dùng `testMode` (không gửi hit thật), chỉ production mới gửi dữ liệu.                                                                        |

> `VERCEL_URL` và `NODE_ENV` được Vercel/Next tự set khi deploy — **không** cần khai báo thủ công.

---

## 2. Database — PostgreSQL (Supabase)

App dùng **Prisma 7** với driver adapter `@prisma/adapter-pg`. Bảng nằm trong Postgres schema **`littlehouse`**. Chỉ cần **connection string**, không cần khai báo từng field `DATABASE_HOST/USER/...` rời rạc.

```bash
# Runtime — connection POOLED (Supabase port 6543). App đọc biến này.
DATABASE_URL=postgresql://USER:PASSWORD@HOST:6543/postgres?pgbouncer=true

# Migrations — connection TRỰC TIẾP (Supabase port 5432). Prisma CLI đọc biến này.
DIRECT_URL=postgresql://USER:PASSWORD@HOST:5432/postgres

# Bật log query của Prisma (tuỳ chọn). Mặc định coi như tắt.
DATABASE_LOGGING=false
```

| Biến               | Bắt buộc              | Dùng ở đâu                                                      |
| ------------------ | --------------------- | --------------------------------------------------------------- |
| `DATABASE_URL`     | ✅                    | `src/lib/prisma.ts` (runtime). Thiếu → app throw khi khởi động. |
| `DIRECT_URL`       | ✅ (khi chạy migrate) | `prisma.config.ts` cho `prisma migrate`.                        |
| `DATABASE_LOGGING` | ❌                    | `"true"` để in query ra console.                                |

> Tại sao 2 URL? Runtime dùng URL **pooled** (PgBouncer 6543) để chịu tải serverless; còn `migrate` cần kết nối **trực tiếp** (5432) để chạy DDL.

---

## 3. Auth — Better Auth

Xác thực & phiên qua **Better Auth** (`src/lib/auth-server.ts`). Chi tiết RBAC, plugin, email: [`auth.md`](./auth.md).

```bash
# Bắt buộc — chuỗi ngẫu nhiên >= 32 ký tự (vd: openssl rand -base64 32)
BETTER_AUTH_SECRET=
# URL gốc (callback OAuth, link trong email). Thường trùng NEXT_PUBLIC_APP_URL.
BETTER_AUTH_URL=http://localhost:3000

# Email tài khoản admin — db:seed promote user này thành admin (đăng ký trước, rồi seed).
ADMIN_EMAIL=

# ── Google OAuth (tuỳ chọn) ──
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=

# Cờ public — client biết nút OAuth nào hiện (mirror credentials server ở trên).
NEXT_PUBLIC_AUTH_GOOGLE=false
```

| Biến                 | Bắt buộc | Ghi chú                                                      |
| -------------------- | -------- | ------------------------------------------------------------ |
| `BETTER_AUTH_SECRET` | ✅       | Ký session/cookie. Thiếu → auth không khởi động.             |
| `BETTER_AUTH_URL`    | ✅       | Base URL cho OAuth callback & email links.                   |
| `ADMIN_EMAIL`        | ❌       | `npm run db:seed` promote email này → `admin`.               |
| `GOOGLE_*`           | ❌       | Chỉ cần khi bật Google OAuth. Microsoft OAuth đã gỡ (D-326). |
| `NEXT_PUBLIC_AUTH_*` | ❌       | Đặt `"true"` khi đã cấu hình provider (UI `SocialButtons`).  |

> Dev tối thiểu: `BETTER_AUTH_SECRET` + `BETTER_AUTH_URL` + `EMAIL_PROVIDER=console` (mục 4) — đăng ký/đăng nhập email+password và magic link in link ra terminal.

---

## 4. Email

Adapter provider-agnostic (`src/lib/email/`). Dev mặc định **console** (in link xác minh / magic-link ra terminal).

```bash
EMAIL_PROVIDER=console
# Người gửi đã verify (khi dùng resend), vd: "Ngôi Nhà Nhỏ <no-reply@your-domain.com>"
EMAIL_FROM=
RESEND_API_KEY=
```

| Biến             | Bắt buộc    | Ghi chú                                                                        |
| ---------------- | ----------- | ------------------------------------------------------------------------------ |
| `EMAIL_PROVIDER` | ❌          | `console` (dev) \| `resend` \| `smtp`. Mặc định: console (dev), resend (prod). |
| `EMAIL_FROM`     | ✅ (resend) | Địa chỉ From đã verify trên Resend.                                            |
| `RESEND_API_KEY` | ✅ (resend) | API key Resend.                                                                |

---

## 5. Cloudflare R2 — thân bài bài học (block JSON)

Thân bài **Reading** (ProseMirror JSON) lưu trên **Cloudflare R2** (API tương thích S3) tại `courses/<courseId>/lessons/<lessonId>.json`. DB chỉ giữ metadata; R2 giữ nội dung. **Bắt buộc** để xem/tạo/sửa bài đọc. Xử lý tại `src/utils/cloudflare-bucket.ts`.

```bash
CLOUDFLARE_R2_BUCKET=your-bucket-name

# Endpoint — chọn MỘT trong hai:
CLOUDFLARE_R2_URL=https://<account-id>.r2.cloudflarestorage.com
# CLOUDFLARE_ACCOUNT_ID=your_cloudflare_account_id

CLOUDFLARE_R2_ACCESS_KEY_ID=your_r2_access_key_id

# Secret — chọn MỘT trong hai:
CLOUDFLARE_R2_SECRET_ACCESS_KEY=your_r2_secret_access_key
# CLOUDFLARE_API_TOKEN=your_cloudflare_api_token
```

**Cách R2 xác thực (S3 API):**

- `Access Key ID` = **id** của Cloudflare API token (không phải chuỗi `cfat_...`).
- `Secret Access Key` = hoặc đặt trực tiếp `CLOUDFLARE_R2_SECRET_ACCESS_KEY`, hoặc để code tự suy ra `sha256(CLOUDFLARE_API_TOKEN)`.

| Biến                                                              | Bắt buộc           | Ghi chú                          |
| ----------------------------------------------------------------- | ------------------ | -------------------------------- |
| `CLOUDFLARE_R2_BUCKET`                                            | ✅                 | Tên bucket.                      |
| `CLOUDFLARE_R2_URL` **hoặc** `CLOUDFLARE_ACCOUNT_ID`              | ✅ (một trong hai) | Endpoint R2.                     |
| `CLOUDFLARE_R2_ACCESS_KEY_ID`                                     | ✅                 | Id của API token.                |
| `CLOUDFLARE_R2_SECRET_ACCESS_KEY` **hoặc** `CLOUDFLARE_API_TOKEN` | ✅ (một trong hai) | Secret, hoặc token để tự derive. |

---

## 6. Cloudinary — upload ảnh trong block editor

Khi soạn bài (Tiptap), nút chèn ảnh upload qua Cloudinary (`POST /api/media/upload-image`). Cần thiết nếu dùng tính năng upload ảnh trong editor.

```bash
# Đăng ký: https://cloudinary.com → Dashboard
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret
```

| Biến                  | Bắt buộc | Ghi chú                                            |
| --------------------- | -------- | -------------------------------------------------- |
| `CLOUDINARY_*` (cả 3) | ❌\*     | Thiếu → upload ảnh trong editor lỗi; app vẫn chạy. |

---

## 7. Upstash Redis (tuỳ chọn)

Dùng cho **rate limit** (`src/lib/rate-limit.ts`), secondary storage session Better Auth, idempotency broadcast, và nền tảng QR-login / device limits. Bỏ trống → rate limit no-op, session chỉ trên DB.

```bash
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=
```

| Biến                       | Bắt buộc | Ghi chú                      |
| -------------------------- | -------- | ---------------------------- |
| `UPSTASH_REDIS_REST_URL`   | ❌       | REST URL từ Upstash console. |
| `UPSTASH_REDIS_REST_TOKEN` | ❌       | Token tương ứng.             |

---

## 8. Supabase Realtime — đẩy thông báo (notification bell)

Chuông thông báo dùng **Supabase Realtime** để đẩy tin tức thời. App xác thực bằng Better Auth (không phải Supabase Auth), nên server tự **mint JWT ngắn hạn** ký bằng `SUPABASE_JWT_SECRET` để client `setAuth()` cho kênh Realtime; RLS lọc đúng thông báo của từng user. Thiếu các biến này → chuông **fallback sang polling** (~90s, vẫn chạy).

```bash
NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_key
SUPABASE_JWT_SECRET=your_jwt_secret
```

| Biến                            | Bắt buộc | Ghi chú                                                                           |
| ------------------------------- | -------- | --------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`      | ❌\*     | Project URL. Thiếu → chuông polling.                                              |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ❌\*     | Anon key (public). Thiếu → chuông polling.                                        |
| `SUPABASE_JWT_SECRET`           | ❌\*     | Ký JWT realtime (`src/lib/supabase-token.ts`). Thiếu → token route 503 → polling. |

> \* Không bắt buộc để app chạy, nhưng **cả ba** phải có thì notification mới realtime. RLS bật cho `littlehouse.notifications` + `notification_receipts` (migration `20260623140000_notifications_rls`); Prisma (role chủ bảng) **bỏ qua RLS** nên API không bị ảnh hưởng.

---

## 9. Header widget — KHÔNG cần key

Header chỉ còn **đồng hồ** (`HeadeClockWidget`, dùng `useClockTick`). Widget thời tiết cũ và route `/api/weather` **đã bị gỡ** — không cần cấu hình gì.

---

## 10. Cron — dọn thông báo hết hạn

> **Từ D-368/369 (chuyển sang Oracle):** cron do crontab của máy chủ gọi (`deploy/crontab.oracle` →
> `deploy/run-cron.sh <tên>`), không còn Vercel Cron. Sáu job: `subscriptions`,
> `notifications-cleanup`, `demo-accounts`, `media-purge`, `asr-sweep`, `health-check`. Đoạn dưới mô
> tả cơ chế cũ; yêu cầu về `CRON_SECRET` vẫn đúng.

Vercel Cron (`vercel.json`) gọi **hai** endpoint mỗi ngày, cùng dùng `CRON_SECRET`:
`GET /api/cron/notifications-cleanup` (xoá notification quá `expiresAt`) và
`GET /api/cron/subscriptions` (hạ tier user hết hạn + nhắc trước 7 ngày). Cả hai
**bắt buộc** `CRON_SECRET`: Vercel gắn `Authorization: Bearer <CRON_SECRET>` khi biến được đặt; route từ chối mọi request khác (và từ chối hoàn toàn nếu chưa đặt secret).

```bash
CRON_SECRET=$(openssl rand -hex 32)
```

| Biến          | Bắt buộc               | Ghi chú                                                            |
| ------------- | ---------------------- | ------------------------------------------------------------------ |
| `CRON_SECRET` | ✅ (để cron chạy được) | Bí mật xác thực cron. Thiếu → endpoint trả 401, cron không xoá gì. |

> Test local: `curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/notifications-cleanup`.

---

## 11. Thanh toán (Payments)

Adapter thanh toán ở `src/lib/payments/` (đọc env qua `config.ts` với `req()` — thiếu sẽ throw). Luồng **đang chạy là VietQR** (chuyển khoản thủ công + admin duyệt); MoMo/VNPay có adapter nhưng đang ẩn UI, chờ đăng ký doanh nghiệp (Decision Log D-114).

| Biến                | Bắt buộc      | Ghi chú                                                                        |
| ------------------- | ------------- | ------------------------------------------------------------------------------ |
| `ADMIN_EMAIL`       | ✅ (VietQR)   | Nơi nhận email thông báo đơn mới để duyệt. Thiếu → đơn VietQR không tới admin. |
| `MOMO_PARTNER_CODE` | khi bật MoMo  | MoMo AIO credentials.                                                          |
| `MOMO_ACCESS_KEY`   | khi bật MoMo  |                                                                                |
| `MOMO_SECRET_KEY`   | khi bật MoMo  | Ký HMAC-SHA256.                                                                |
| `MOMO_ENDPOINT`     | khi bật MoMo  | URL create-payment.                                                            |
| `VNPAY_TMN_CODE`    | khi bật VNPay | VNPay merchant code.                                                           |
| `VNPAY_HASH_SECRET` | khi bật VNPay | Ký HMAC-SHA512.                                                                |
| `VNPAY_PAY_URL`     | khi bật VNPay | URL redirect thanh toán.                                                       |

> Số tài khoản nhận VietQR (VCB `1033229653`) hiện **hardcode** trong `src/app/order/page.tsx` — cân nhắc chuyển ra env khi cần đổi.

---

## 12. Khác

| Biến             | Bắt buộc           | Ghi chú                                                                              |
| ---------------- | ------------------ | ------------------------------------------------------------------------------------ |
| `YTB_API_KEY`    | khi dùng auto-fill | YouTube Data API key cho `GET /api/media/video-duration` (tự điền thời lượng video). |
| `CERT_FONT_PATH` | khi tạo chứng chỉ  | Đường dẫn font cho `src/lib/cert-generator.ts` (sinh PDF chứng chỉ).                 |

---

## Đã loại bỏ (không còn dùng)

Sau khi gỡ module Learning (blog MDX), Blogs/Tools/Resume, các biến sau **không còn cần** — có thể xoá khỏi `.env.local` cũ:

`VIRUSTOTAL_API_KEY`, `GOOGLE_SAFE_BROWSING_API_KEY`, `SCREENSHOT_API_KEY`, và các field DB rời `DATABASE_TYPE / DATABASE_HOST / DATABASE_PORT / DATABASE_USER / DATABASE_PASSWORD / DATABASE_NAME` (đã thay bằng `DATABASE_URL`).

---

## `.env.local` mẫu (dán nhanh)

```bash
# App
NEXT_PUBLIC_APP_URL=http://localhost:3000

# Database (Supabase)
DATABASE_URL=postgresql://USER:PASSWORD@HOST:6543/postgres?pgbouncer=true
DIRECT_URL=postgresql://USER:PASSWORD@HOST:5432/postgres

# Auth (Better Auth)
BETTER_AUTH_SECRET=   # openssl rand -base64 32
BETTER_AUTH_URL=http://localhost:3000
ADMIN_EMAIL=
EMAIL_PROVIDER=console

# Cloudflare R2 (thân bài JSON)
CLOUDFLARE_R2_BUCKET=your-bucket-name
CLOUDFLARE_R2_URL=https://<account-id>.r2.cloudflarestorage.com
CLOUDFLARE_R2_ACCESS_KEY_ID=your_r2_access_key_id
CLOUDFLARE_R2_SECRET_ACCESS_KEY=your_r2_secret_access_key

# Cloudinary (upload ảnh editor — tuỳ chọn)
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret

# Supabase Realtime (tuỳ chọn — thiếu thì chuông polling)
# NEXT_PUBLIC_SUPABASE_URL=
# NEXT_PUBLIC_SUPABASE_ANON_KEY=
# SUPABASE_JWT_SECRET=

# Cron (production)
# CRON_SECRET=
```

---

## Lưu ý

- **Không commit** `.env.local` (đã nằm trong `.gitignore`). File `.env.sample` là file được commit để team biết cần key gì.
- Sửa `.env.local` xong phải **khởi động lại** `npm run dev`.
- Thiếu `DATABASE_URL` → app throw khi import `src/lib/prisma.ts`.
- Thiếu key R2 → đọc/ghi thân bài Reading sẽ lỗi (`requireEnv` trong `cloudflare-bucket.ts`).
- Thiếu `BETTER_AUTH_SECRET` → auth routes không hoạt động.

---

## 13. Quy trình thêm & quản lý biến môi trường khi Deploy (Oracle / Production)

Vì file `.env.local` nằm trong `.gitignore` (không tự sync qua Git để bảo mật), khi dự án có thêm hoặc cập nhật biến môi trường trên Server Oracle, thực hiện theo quy trình sau:

### 1. Khai báo ở mã nguồn (Máy Dev Local)

1. **Cập nhật `.env.sample`**: Khai báo tên key mới kèm chú thích / giá trị mẫu. Commit `.env.sample` lên Git.
2. **Cập nhật `.env.local` ở máy dev**: Thêm giá trị thực tế bên máy dev local.

### 2. Nạp biến mới lên Server Oracle

1. **SSH vào Server**:
   ```bash
   cd /home/ubuntu/littlehouse
   nano .env.local
   ```
2. **Thêm/chỉnh sửa biến trong `.env.local`**.
   > ⚠️ **Lưu ý quan trọng về định dạng `.env`**:
   >
   > - Chuỗi secret (như `BETTER_AUTH_SECRET`) **không được chứa ký tự `#`** (kể cả trong dấu ngoặc kép `"`), vì các trình đọc `.env` sẽ hiểu `#` là bắt đầu của ghi chú (comment) và làm cắt xén/mất giá trị biến. Nên dùng chuỗi Hex/Base64 thuần túy (vd: `openssl rand -hex 32`).
3. **Khởi chạy lại container để nạp biến mới**:
   - Nếu là biến **Server-only** (không có tiền tố `NEXT_PUBLIC_`):
     ```bash
     docker compose --env-file .env.deploy up -d --force-recreate app
     ```
   - Nếu là biến **Client-side** (`NEXT_PUBLIC_*`): Cần rebuild lại image vì Next.js nhúng các biến này vào bundle ở bước build:
     ```bash
     bash deploy/deploy.sh
     ```

### 3. Kiểm tra biến môi trường đang chạy trên Server

Do `docker-compose.yml` yêu cầu file `.env.deploy` chứa `TUNNEL_TOKEN`, các lệnh `docker compose` thủ công trên server luôn cần truyền cờ `--env-file .env.deploy`:

```bash
# Kiểm tra 1 biến cụ thể trong container
docker compose --env-file .env.deploy exec app env | grep BETTER_AUTH_SECRET
```
