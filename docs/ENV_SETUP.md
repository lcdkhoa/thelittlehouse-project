# Cấu hình biến môi trường (.env.local)

> **Cập nhật:** 2026-06-22 — đồng bộ với codebase hiện tại (module Learning, lưu nội dung trên Cloudflare R2, Prisma 7).

App đọc biến môi trường từ file `.env.local` ở thư mục gốc:

- **Next.js** tự động nạp `.env.local` khi chạy `dev`/`build`.
- **Prisma CLI** (`migrate`, `seed`, `studio`) nạp `.env.local` qua `prisma.config.ts` (vì các lệnh này chạy ngoài Next).

> Mẫu đầy đủ nằm ở `.env.sample`. Cách nhanh nhất: copy nó thành `.env.local` rồi điền giá trị thật.
>
> ```bash
> cp .env.sample .env.local
> ```

---

## 1. App

```bash
# URL gốc của app (dùng cho sitemap.xml, OG tags, canonical URLs)
# Local:      http://localhost:3000
# Production: https://your-domain.com
NEXT_PUBLIC_APP_URL=http://localhost:3000

# Google Analytics 4 — Measurement ID (G-XXXXXXXXXX). Để trống = tắt analytics.
NEXT_PUBLIC_GA_MEASUREMENT_ID=
```

| Biến                            | Bắt buộc | Ghi chú                                                                                                                                  |
| ------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_APP_URL`           | ❌       | URL gốc cho sitemap/OG.                                                                                                                  |
| `NEXT_PUBLIC_GA_MEASUREMENT_ID` | ❌       | Bật GA4 (`src/components/Analytic`). Để trống → analytics tắt. Dev dùng `testMode` (không gửi hit thật), chỉ production mới gửi dữ liệu. |

> `VERCEL_URL` và `NODE_ENV` được Vercel/Next tự set khi deploy — **không** cần khai báo thủ công.

---

## 2. Database — PostgreSQL (Supabase)

App dùng **Prisma 7** với driver adapter `@prisma/adapter-pg`. Chỉ cần **connection string**, không cần khai báo từng field `DATABASE_HOST/USER/...` rời rạc.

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

## 3. Cloudflare R2 — lưu nội dung bài học (MDX)

Nội dung bài học (file `.mdx`) được lưu trên **Cloudflare R2** (API tương thích S3). DB chỉ giữ metadata; R2 giữ phần thân bài. **Bắt buộc** để xem/tạo/sửa nội dung. Xử lý tại `src/utils/cloudflare-bucket.ts`.

```bash
# Tên bucket R2
CLOUDFLARE_R2_BUCKET=your-bucket-name

# Endpoint — chọn MỘT trong hai:
CLOUDFLARE_R2_URL=https://<account-id>.r2.cloudflarestorage.com
#   hoặc chỉ cần account id, endpoint sẽ tự dựng:
CLOUDFLARE_ACCOUNT_ID=your_cloudflare_account_id

# Access Key ID (= id của Cloudflare API token)
CLOUDFLARE_R2_ACCESS_KEY_ID=your_r2_access_key_id

# Secret — chọn MỘT trong hai:
CLOUDFLARE_R2_SECRET_ACCESS_KEY=your_r2_secret_access_key
#   hoặc cung cấp API token value, secret sẽ tự suy ra = sha256(value):
CLOUDFLARE_API_TOKEN=your_cloudflare_api_token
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

## 4. Cloudinary — upload ảnh trong editor

Khi soạn bài, nút chèn ảnh upload qua Cloudinary (`/api/learning/upload-image`). Cần thiết nếu dùng tính năng upload ảnh trong MDX editor.

```bash
# Đăng ký: https://cloudinary.com → Dashboard
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret
```

---

## 5. Thời tiết (header) — KHÔNG cần key

Widget thời tiết trên header gọi `/api/weather` — một edge proxy **miễn phí, không cần API key** (ip-api.com để định vị + Open-Meteo cho thời tiết + Nominatim để reverse-geocode). Không cần cấu hình gì.

---

## Đã loại bỏ (không còn dùng)

Sau khi gỡ các module Blogs/Tools/Resume, các biến sau **không còn cần** — có thể xoá khỏi `.env.local` cũ:

`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `VIRUSTOTAL_API_KEY`, `GOOGLE_SAFE_BROWSING_API_KEY`, `SCREENSHOT_API_KEY`, và các field DB rời `DATABASE_TYPE / DATABASE_HOST / DATABASE_PORT / DATABASE_USER / DATABASE_PASSWORD / DATABASE_NAME` (đã thay bằng `DATABASE_URL`).

---

## `.env.local` mẫu (dán nhanh)

```bash
# App
NEXT_PUBLIC_APP_URL=http://localhost:3000

# Database (Supabase)
DATABASE_URL=postgresql://USER:PASSWORD@HOST:6543/postgres?pgbouncer=true
DIRECT_URL=postgresql://USER:PASSWORD@HOST:5432/postgres
DATABASE_LOGGING=false

# Cloudflare R2 (nội dung MDX)
CLOUDFLARE_R2_BUCKET=your-bucket-name
CLOUDFLARE_R2_URL=https://<account-id>.r2.cloudflarestorage.com
CLOUDFLARE_R2_ACCESS_KEY_ID=your_r2_access_key_id
CLOUDFLARE_R2_SECRET_ACCESS_KEY=your_r2_secret_access_key

# Cloudinary (upload ảnh editor)
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret
```

---

## Lưu ý

- **Không commit** `.env.local` (đã nằm trong `.gitignore`). File `.env.sample` mới là file được commit để team biết cần key gì.
- Sửa `.env.local` xong phải **khởi động lại** `npm run dev`.
- Thiếu `DATABASE_URL` → app throw ngay khi import `src/lib/prisma.ts`. Thiếu key R2 → đọc/ghi nội dung bài học sẽ lỗi (các biến R2 được `requireEnv` kiểm tra).
