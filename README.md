# 🏡 Littlehouse

> Nền tảng học tập (EdTech) song ngữ **Việt / Anh** — nơi xuất bản và đọc các bài học dạng MDX, với trình soạn thảo tích hợp.

Dự án được tách ra từ một portfolio cá nhân, nay tập trung **duy nhất vào module Learning**. Giao diện theo hệ thiết kế **Lumen** (sáng, premium, tối ưu cho việc đọc/học) — chi tiết tại [`docs/design_philosophy.md`](docs/design_philosophy.md).

---

## Công nghệ

| Lớp        | Công nghệ                                                                              |
| ---------- | -------------------------------------------------------------------------------------- |
| Framework  | **Next.js 16** (App Router) + **React 19** + **TypeScript**                            |
| UI         | **MUI 9** + Emotion · hệ thiết kế **Lumen**                                            |
| Font       | Be Vietnam Pro (display) · Lexend (body) · JetBrains Mono (code) — nạp qua `next/font` |
| Nội dung   | **MDX** (`next-mdx-remote`) — thân bài lưu trên **Cloudflare R2**, metadata trên DB    |
| Database   | **PostgreSQL** (Supabase) qua **Prisma 7** (driver adapter `@prisma/adapter-pg`)       |
| Upload ảnh | **Cloudinary** (trong MDX editor)                                                      |
| Analytics  | Google Analytics 4 (`react-ga4`)                                                       |
| Deploy     | **Vercel**                                                                             |

---

## Yêu cầu

- **Node.js 24** trở lên
- Một database PostgreSQL (khuyến nghị Supabase)
- (Tuỳ chọn) Cloudflare R2 + Cloudinary để xem/soạn nội dung; Google Analytics để bật tracking

---

## Cài đặt & chạy

```bash
# 1. Cài dependencies (postinstall sẽ tự chạy prisma generate)
npm install

# 2. Tạo file môi trường rồi điền giá trị
cp .env.sample .env.local

# 3. Áp migration + seed dữ liệu mẫu (1 bài học)
npm run db:migrate:deploy
npm run db:seed

# 4. Chạy dev server → http://localhost:3000  (/ sẽ redirect sang /learning)
npm run dev
```

> Cấu hình biến môi trường chi tiết: [`docs/ENV_SETUP.md`](docs/ENV_SETUP.md).

---

## Biến môi trường (tóm tắt)

| Nhóm          | Biến                                                                                                                                                                                           | Bắt buộc                  |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| App           | `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_GA_MEASUREMENT_ID`                                                                                                                                         | ❌                        |
| Database      | `DATABASE_URL` (pooled), `DIRECT_URL` (migrate), `DATABASE_LOGGING`                                                                                                                            | ✅                        |
| Cloudflare R2 | `CLOUDFLARE_R2_BUCKET`, endpoint (`CLOUDFLARE_R2_URL` _hoặc_ `CLOUDFLARE_ACCOUNT_ID`), `CLOUDFLARE_R2_ACCESS_KEY_ID`, secret (`CLOUDFLARE_R2_SECRET_ACCESS_KEY` _hoặc_ `CLOUDFLARE_API_TOKEN`) | ✅ (để xem/soạn nội dung) |
| Cloudinary    | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`                                                                                                                         | ✅ (để upload ảnh)        |

> Widget thời tiết trên header **không cần** API key. Xem đầy đủ ở [`docs/ENV_SETUP.md`](docs/ENV_SETUP.md).

---

## Scripts

| Lệnh                        | Mô tả                                             |
| --------------------------- | ------------------------------------------------- |
| `npm run dev`               | Chạy dev server (localhost:3000)                  |
| `npm run build`             | Build production                                  |
| `npm run start`             | Chạy bản build                                    |
| `npm run lint`              | ESLint toàn repo                                  |
| `npm run format`            | Prettier (ghi đè); `format:check` để chỉ kiểm tra |
| `npm run db:generate`       | Tạo lại Prisma Client sau khi đổi schema          |
| `npm run db:migrate`        | `prisma migrate dev` — tạo/áp migration ở local   |
| `npm run db:migrate:deploy` | Áp migration (production / không tương tác)       |
| `npm run db:seed`           | Seed dữ liệu (1 bài học mẫu) qua `prisma/seed.ts` |
| `npm run db:studio`         | Mở Prisma Studio                                  |
| `npm run db:reset`          | Reset + migrate + seed lại (xoá dữ liệu)          |

> Chưa cấu hình test runner.

---

## Kiến trúc

### Nội dung = Metadata (DB) + Thân bài (R2)

- **PostgreSQL** chỉ lưu _metadata_ của bài học (title, excerpt, slug, tags, `sortOrder`…). Bảng nằm trong Postgres schema riêng **`littlehouse`** (mapping qua `@@schema`), gồm `users` + `learning`.
- **Cloudflare R2** (S3-compatible) lưu _thân bài MDX_ tại `learning/<id>.mdx`. DB là nguồn sự thật cho "bài nào tồn tại"; R2 là nguồn sự thật cho "nội dung".
- Luồng đọc (`src/utils/get-learning-post.ts`): tra DB theo slug → đọc `learning/<id>.mdx` từ R2 → `gray-matter` parse frontmatter + body.

### Song ngữ

Các field như `title`/`excerpt` có thể là chuỗi thường **hoặc** object `{ en, vi }`. Luôn đọc qua `resolveLocale(field, locale)` (`src/utils/resolve-locale.ts`). Locale lưu ở `localStorage` qua `LocaleContext` (mặc định `en`).

### Phân quyền (placeholder)

`src/lib/auth.ts` là lớp uỷ quyền **chưa kích hoạt**: mọi API ghi đều đi qua `requirePermission(...)` (hiện cho qua hết). RBAC + ownership đã viết sẵn (comment), chỉ chờ bật khi làm tính năng đăng nhập — model `User` và cột `ownerId` tồn tại sẵn cho mục đích này.

### Giao diện

- Layout là shell tối giản: `Header` (logo + widget thời tiết + nút đổi theme, **không có menu**) phía trên vùng nội dung.
- Theme sáng/tối từ `src/styles/theme.ts`; token màu/typography/spacing… tập trung ở `src/styles/color.ts` + [`docs/design_philosophy.md`](docs/design_philosophy.md). **Không hardcode** màu/size — lấy từ `theme.*` hoặc `tokens`.

---

## Cấu trúc thư mục

```
littlehouse-project/
├── public/                     # icon.ico, icons/, images/, robots.txt
├── prisma/
│   ├── schema.prisma           # User + Learning (schema "littlehouse")
│   ├── migrations/             # 20260620000000_init (learning-only)
│   ├── seed.ts                 # Seed metadata + upload .mdx lên R2
│   └── seed-content/learning/  # MDX mẫu (sample.mdx)
├── src/
│   ├── app/
│   │   ├── api/                # API routes: learning, files, mdx, weather
│   │   ├── learning/           # Trang list, [slug], create, editor + components
│   │   ├── layout.tsx          # Root layout (Header + providers)
│   │   ├── page.tsx            # "/" → redirect /learning
│   │   ├── not-found.tsx       # Trang 404
│   │   └── sitemap.ts          # sitemap.xml (bài học)
│   ├── components/             # Analytic, Header, MdxEditor, Buttons, Modern*,
│   │                           #   ThemeRegistry, PageHero, SearchAndFilter, EmptyState, Icons
│   ├── configs/                # constants.ts (nav, page title)
│   ├── contexts/               # ThemeContext, LocaleContext, DeviceContext
│   ├── hooks/                  # useContentList, useFavorites, usePageTitle, useWeather, useClockTick
│   ├── lib/                    # prisma, api-helpers, validation, auth (placeholder)
│   ├── styles/                 # color.ts (token), theme.ts (MUI), css/
│   ├── types/                  # card.types, section.types
│   ├── utils/                  # cloudflare-bucket, get-learning-post, resolve-locale
│   └── proxy.ts                # Middleware (log truy cập)
└── docs/                       # Tài liệu
```

---

## Database (Prisma)

```bash
# Sau khi đổi prisma/schema.prisma
npm run db:generate           # tạo lại client

# Áp migration
npm run db:migrate:deploy     # production / CI (không tương tác)
# hoặc local dev:
npm run db:migrate

# Seed lại nội dung mẫu
npm run db:seed
```

Schema gồm 2 model: `User` và `Learning`, đặt trong Postgres schema **`littlehouse`** (DB có thể dùng chung với app khác ở schema `public`). `DATABASE_URL` dùng kết nối **pooled** (Supabase 6543) lúc runtime; `DIRECT_URL` dùng kết nối **trực tiếp** (5432) cho lệnh migrate.

---

## Triển khai

1. Tạo Pull Request và merge vào nhánh chính (`main`).
2. **Vercel** tự động build & deploy khi PR được merge.
3. Nhớ khai báo đầy đủ biến môi trường trong Vercel (đặc biệt `DATABASE_URL`, các biến R2/Cloudinary, và `NEXT_PUBLIC_GA_MEASUREMENT_ID` nếu muốn bật analytics).

---

## Tài liệu

- [`docs/design_philosophy.md`](docs/design_philosophy.md) — Hệ thiết kế Lumen (màu, typography, spacing, radius, layout, motion).
- [`docs/ENV_SETUP.md`](docs/ENV_SETUP.md) — Hướng dẫn cấu hình biến môi trường.
- [`docs/MDX_EDITOR.md`](docs/MDX_EDITOR.md) — Kiến trúc & tối ưu hiệu năng của MDX editor.
- `CLAUDE.md` — Ghi chú kiến trúc cho Claude Code / dev mới.
