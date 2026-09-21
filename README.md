# 🏡 Ngôi Nhà Nhỏ | Online Education Platform

> Nền tảng học trực tuyến (EdTech) song ngữ **Việt / Anh** — một **LMS cho giáo viên, kiểu Moodle** (lớp học & danh sách lớp, sổ điểm, ngân hàng câu hỏi, khoá module theo mật khẩu/lịch) khoác **lớp giao diện người học kiểu Coursera** (danh mục khoá, trang giới thiệu, course player, chứng chỉ), bán theo mô hình **SaaS cho từng giáo viên**. Cấu trúc **Khoá học → Module → Bài học**, soạn bài bằng trình biên tập block WYSIWYG (Tiptap), có auth/RBAC và bảng quản trị.

Giao diện theo hệ thiết kế **Lumen** (sáng, premium, tối ưu cho việc đọc/học) — chi tiết tại [`docs/design_philosophy.md`](docs/design_philosophy.md).  
Tài liệu kiến trúc: [`docs/learning-platform-redesign.md`](docs/learning-platform-redesign.md); nhật ký quyết định (Decision Log): [`docs/changelogs.html`](docs/changelogs.html).

---

## Tính năng chính

| Vai trò   | Đường dẫn                       | Mô tả                                                                                    |
| --------- | ------------------------------- | ---------------------------------------------------------------------------------------- |
| Khách     | `/`                             | Landing (thời tiết + mascot); đã đăng nhập → redirect `/courses`                         |
| Học viên  | `/courses`, `/courses/[slug]`   | Danh sách khoá & course player (sidebar module, progress, reading/video/quiz/discussion) |
| Giáo viên | `/teach`                        | Soạn khoá, module, bài học; block editor Tiptap; cấu hình gating (mật khẩu, lịch mở)     |
| Admin     | `/admin`                        | Quản lý user, khoá học, broadcast thông báo, xem/reset tiến độ học                       |
| Mọi user  | `/account`, `/login`, `/signup` | Tài khoản, thiết bị, tuỳ chọn thông báo; đăng nhập email/OAuth/magic link/QR             |

- **Auth:** Better Auth — vai trò `admin` > `teacher` > `student`; xác minh email bắt buộc.
- **Nội dung:** metadata trên PostgreSQL, thân bài reading (ProseMirror JSON) trên Cloudflare R2.
- **Thông báo:** chuông inbox + Supabase Realtime (fallback polling).
- **i18n:** Vi/En, mặc định **vi**, lưu cookie — `src/i18n/`.

---

## Công nghệ

| Lớp       | Công nghệ                                                                      |
| --------- | ------------------------------------------------------------------------------ |
| Framework | **Next.js 16** (App Router) + **React 19** + **TypeScript**                    |
| UI        | **MUI 9** + Emotion · hệ thiết kế **Lumen**                                    |
| Font      | Be Vietnam Pro (display) · Lexend (body) · JetBrains Mono (code) — `next/font` |
| Soạn thảo | **Tiptap v3** (`src/components/BlockEditor/`) — JSON → `renderDoc`             |
| Auth      | **Better Auth** + Prisma adapter · Upstash Redis (rate limit, tuỳ chọn)        |
| Database  | **PostgreSQL** (Supabase) qua **Prisma 7** (`@prisma/adapter-pg`)              |
| Lưu trữ   | **Cloudflare R2** (thân bài JSON) · **Cloudinary** (ảnh)                       |
| Realtime  | **Supabase Realtime** (thông báo) — JWT mint từ Better Auth                    |
| Email     | Adapter `src/lib/email/` — console (dev) / Resend (prod)                       |
| Analytics | Google Analytics 4 (`react-ga4`) — tuỳ chọn                                    |
| Deploy    | **Vercel**                                                                     |

---

## Yêu cầu

- **Node.js 24** trở lên
- PostgreSQL (khuyến nghị Supabase)
- **Bắt buộc để chạy app:** `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`
- **Bắt buộc để xem/soạn nội dung bài đọc:** biến Cloudflare R2
- Tuỳ chọn: Cloudinary (upload ảnh), OAuth, Resend, Upstash, Supabase Realtime, GA4

---

## Cài đặt & chạy

```bash
# 1. Cài dependencies (postinstall tự chạy prisma generate)
npm install

# 2. Tạo file môi trường rồi điền giá trị
cp .env.sample .env.local

# 3. Áp migration
npm run db:migrate:deploy

# 4. (Tuỳ chọn) Promote tài khoản admin — đăng ký trước với email trong ADMIN_EMAIL
npm run db:seed

# 5. Chạy dev server → http://localhost:3000
npm run dev
```

Luồng mặc định:

- Chưa đăng nhập: `/` → Landing.
- Đã đăng nhập: `/` → redirect `/courses`.
- Logo header link về `/` (`HOME`).

> Cấu hình biến môi trường chi tiết: [`docs/ENV_SETUP.md`](docs/ENV_SETUP.md) · Auth: [`docs/auth.md`](docs/auth.md).

---

## Biến môi trường (tóm tắt)

| Nhóm       | Biến chính                                                          | Bắt buộc                          |
| ---------- | ------------------------------------------------------------------- | --------------------------------- |
| App        | `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_GA_MEASUREMENT_ID`              | ✅ APP_URL ở prod, GA ❌          |
| Database   | `DATABASE_URL`, `DIRECT_URL`                                        | ✅                                |
| Auth       | `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `ADMIN_EMAIL` (seed admin) | ✅\*                              |
| OAuth      | `GOOGLE_*`, `MICROSOFT_*`, `NEXT_PUBLIC_AUTH_*`                     | ❌                                |
| Email      | `EMAIL_PROVIDER`, `RESEND_API_KEY`, `EMAIL_FROM`                    | ❌ (dev: `console`)               |
| R2         | `CLOUDFLARE_R2_BUCKET`, endpoint, access key, secret                | ✅ (nội dung bài)                 |
| Cloudinary | `CLOUDINARY_*`                                                      | ❌ (upload ảnh)                   |
| Redis      | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`                | ❌                                |
| Realtime   | `NEXT_PUBLIC_SUPABASE_*`, `SUPABASE_JWT_SECRET`                     | ❌ (thiếu → polling)              |
| Cron       | `CRON_SECRET`                                                       | ✅ trên Vercel (dọn notification) |

\* `BETTER_AUTH_*` bắt buộc khi bật auth (mặc định đã bật). Widget thời tiết **không cần** API key.

**Soát trước khi deploy (D-401):** `npm run check:env` đọc `.env.local` (hoặc file truyền vào:
`npm run check:env -- .env.prod`) và đối chiếu với `src/lib/env-requirements.ts` — danh sách duy
nhất về biến nào cần, đọc ở đâu, và luồng nào hỏng nếu thiếu. Trên máy chạy thật, container in
cùng báo cáo đó ra log lúc khởi động (`[env-check]`), `/api/health` trả cờ `config`, và
`deploy/deploy.sh` dừng với mã lỗi khi cờ là `incomplete`.

---

## Scripts

| Lệnh                        | Mô tả                                                |
| --------------------------- | ---------------------------------------------------- |
| `npm run dev`               | Dev server (localhost:3000)                          |
| `npm run build`             | Build production                                     |
| `npm run start`             | Chạy bản build                                       |
| `npm run lint`              | ESLint toàn repo                                     |
| `npm run format`            | Prettier (ghi đè); `format:check` để chỉ kiểm tra    |
| `npm run db:generate`       | Tạo lại Prisma Client sau khi đổi schema             |
| `npm run db:migrate`        | `prisma migrate dev` — local, tương tác              |
| `npm run db:migrate:deploy` | Áp migration (CI/production)                         |
| `npm run db:seed`           | Promote `ADMIN_EMAIL` thành admin (`prisma/seed.ts`) |
| `npm run db:studio`         | Prisma Studio                                        |
| `npm run db:reset`          | Reset + migrate + seed (xoá dữ liệu)                 |

> Chưa cấu hình test runner. Sau khi sửa schema: `db:generate` + migration. Migration phá bảng có dữ liệu có thể cần viết tay SQL — xem `CLAUDE.md`.

---

## Kiến trúc

### Phân cấp nội dung

```
Course
 ├─ Module
 │   ├─ Section (tuỳ chọn — nhóm bài trong module)
 │   └─ Lesson (Reading · Video · Quiz · Discussion)
 └─ ...
```

### Lưu trữ

| Dữ liệu                                                          | Nơi lưu                                          |
| ---------------------------------------------------------------- | ------------------------------------------------ |
| Metadata khoá/module/bài, quiz, discussion, progress, enrollment | PostgreSQL (`littlehouse` schema)                |
| Thân bài Reading (block JSON)                                    | R2: `courses/<courseId>/lessons/<lessonId>.json` |
| Ảnh / file upload                                                | Cloudinary / R2                                  |

### Phân quyền

Mọi API ghi đi qua `requirePermission(req, action, resource)` (`src/lib/auth.ts`). Admin-only dùng `requireAdmin`. Chi tiết RBAC: [`docs/auth.md`](docs/auth.md).

### Giao diện & shell

- **Header toàn cục:** overlay trong suốt (`position: fixed`), logo trái, cụm **`UtilityControls`** phải (weather/clock · ngôn ngữ · theme · thông báo · tài khoản). Shell chừa `padding-top: 64px`; nội dung cuộn xuyên qua thanh header.
- **Ẩn header** ở `/` (Landing tự dựng top bar) và `/courses/<slug>` (PlayerShell có chrome riêng).
- Theme sáng/tối: `src/styles/theme.ts`; token Lumen: `src/styles/color.ts` + [`docs/design_philosophy.md`](docs/design_philosophy.md). **Không hardcode** màu/kích thước.

### Song ngữ

Catalog `src/i18n/messages/{vi,en}.ts`. Locale trong cookie (`DEFAULT_LOCALE = vi`). Server đọc cookie ở root layout; client đổi qua `useTranslation()` + `router.refresh()`.

---

## Cấu trúc thư mục

```
littlehouse-project/
├── prisma/
│   ├── schema.prisma          # User, Course, Module, Lesson, Quiz, Progress, Notification, …
│   ├── migrations/
│   └── seed.ts                # Promote ADMIN_EMAIL → admin
├── src/
│   ├── app/
│   │   ├── api/               # courses, lessons, modules, auth, notifications, admin, …
│   │   ├── courses/           # Danh sách + course player
│   │   ├── teach/             # Teacher authoring
│   │   ├── admin/             # Admin console
│   │   ├── account/           # Tài khoản, thiết bị, tuỳ chọn noti
│   │   ├── login|signup|…     # Auth pages
│   │   ├── layout.tsx         # Root layout (fonts, Providers)
│   │   ├── Providers.tsx      # Shell: Header overlay + ClientWrapper
│   │   └── page.tsx           # "/" → Landing hoặc redirect /courses
│   ├── components/
│   │   ├── Header/            # Overlay header + UtilityControls
│   │   ├── BlockEditor/       # Tiptap authoring + renderDoc
│   │   ├── Landing/           # Signed-out landing
│   │   ├── Auth/, AuthGuard/, Modern*
│   │   └── …
│   ├── contexts/              # Auth, Theme, Locale, Snackbar, CourseSettings, …
│   ├── i18n/                  # vi/en messages + server helpers
│   ├── lib/                   # prisma, auth, api-helpers, validation, notifications, email
│   ├── styles/                # color tokens, MUI theme
│   └── utils/                 # cloudflare-bucket, get-course, resolve-locale, …
└── docs/                      # Tài liệu (xem bên dưới)
```

---

## Database (Prisma)

```bash
npm run db:generate           # sau khi đổi schema
npm run db:migrate:deploy     # production / CI
npm run db:migrate            # local dev
```

- Schema Postgres: **`littlehouse`** (DB có thể dùng chung với app khác).
- `DATABASE_URL` = pooled (Supabase 6543) lúc runtime; `DIRECT_URL` = trực tiếp (5432) cho migrate.
- Model chính: `User`, `Course`, `Module`, `Section`, `Lesson`, `Quiz`, `Enrollment`, `LessonProgress`, `DiscussionMessage`, `Notification`, `CourseSetting`, `DeviceLoginRequest`, …

---

## Triển khai

1. Tạo Pull Request và merge vào nhánh **`master`**.
2. **Vercel** tự build & deploy khi PR được merge.
3. Khai báo đủ biến môi trường trên Vercel (`DATABASE_URL`, `BETTER_AUTH_*`, R2, `CRON_SECRET`, …).

---

## Tài liệu

| Tài liệu                                                                   | Nội dung                                      |
| -------------------------------------------------------------------------- | --------------------------------------------- |
| [`docs/learning-platform-redesign.md`](docs/learning-platform-redesign.md) | North star — vision, phasing, roadmap         |
| [`docs/changelogs.html`](docs/changelogs.html)                             | **Decision Log** (D-01 → D-207, searchable)   |
| [`docs/auth.md`](docs/auth.md)                                             | Better Auth, RBAC, schema, email adapter      |
| [`docs/design_philosophy.md`](docs/design_philosophy.md)                   | Hệ thiết kế Lumen (màu, type, layout, motion) |
| [`docs/ENV_SETUP.md`](docs/ENV_SETUP.md)                                   | Biến môi trường                               |
| [`docs/notifications.md`](docs/notifications.md)                           | Hệ thống thông báo in-app                     |
| `CLAUDE.md`                                                                | Ghi chú kiến trúc cho AI / dev mới            |

> Module **Learning** (blog MDX + `/learning`) và tài liệu `docs/MDX_EDITOR.md` đã **retired** — không còn trong codebase.
