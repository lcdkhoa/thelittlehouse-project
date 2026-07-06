# Multi-brand white-label (D-154) — "Học Vui Online" trên cùng một hệ thống

**Ngày:** 2026-07-06 · **Trạng thái:** Approved (Q&A với owner 2026-07-06)

## 1. Bài toán

Một khách hàng (thực chất là **một teacher tier Ultra** trên hệ thống) trả phí để có branding
riêng: landing page riêng (login nhúng trong hero, mascot cú xanh), bảng màu xanh dương,
font tròn thân thiện trẻ em, logo/mascot/tên site riêng ("Học Vui Online"), email + chứng chỉ
mang brand của họ. **Tính năng, business logic, RBAC không đổi.**

## 2. Quyết định đã chốt (Q&A owner)

| #   | Câu hỏi                  | Quyết định                                                                                                                                  |
| --- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Mô hình triển khai       | **Chung hết** — một app, một DB, một codebase; khách chỉ là "skin" khác. Khách là teacher Ultra do owner cấp.                               |
| 2   | Brand switch dựa vào gì  | **Hostname** — domain riêng của khách trỏ về cùng Vercel project; middleware đọc `Host` → skin toàn site.                                   |
| 3   | Landing khác cấu trúc    | **Landing per-brand** — component riêng theo design khách (login form nhúng hero), dùng chung logic auth/i18n/theme.                        |
| 4   | Phạm vi nhận diện        | Màu + logo + mascot + tên site + **font riêng** + **email theo brand** + **certificate theo brand**.                                        |
| 5   | User gắn brand?          | **Có** — `User.brandId` set server-side lúc signup theo hostname (để email/cert ra đúng brand).                                             |
| 6   | Billing trên brand khách | **Ẩn toàn bộ** (/pricing, /upgrade, upsell). Khách "không đụng tới thanh toán". Học viên của khách đi qua owner-tier gating có sẵn (D-152). |
| 7   | Catalog                  | **Chung** — học viên trên skin khách thấy toàn bộ catalog public.                                                                           |

## 3. Kiến trúc

### 3.1 Brand registry — code-owned (`src/brands/`)

```
src/brands/
  types.ts        # BrandConfig interface
  registry.ts     # BRANDS map, DEFAULT_BRAND_ID, resolveBrandIdFromHost(host)
  nha-nho.ts      # brand mặc định (identity hiện tại, trích nguyên trạng)
  hoc-vui.ts      # brand khách hàng
```

`BrandConfig` (thuần data, client-safe — KHÔNG import server-only):

- `id`, `hostnames: string[]` (allowlist tuyệt đối, so khớp exact, bỏ port),
- `siteName`, `siteTitle`,
- `palette`: 7 ramps tầng-1 (primary/accent/premium/neutral/success/error/info)
  **+ `tuned`**: các giá trị hand-tuned mà `semantic.ts` đang hardcode (dark mains,
  text inks, dark backgrounds/divider/table…) — tách ra data để tầng 2 thành hàm thuần,
- `fonts`: family stacks (CSS var names `--font-display/body/mono` GIỮ NGUYÊN giữa các
  brand — mỗi request chỉ apply class font của brand active nên không đụng nhau),
- `assets`: `logo`, `favicon`, `ogImage`, `mascot` (đường dẫn dưới `public/brands/<id>/`),
- `email`: `{ brandName, footer }` (chỉ 3 email auth — verification/magic-link/reset;
  email admin/billing LUÔN là brand gốc vì billing là của owner),
- `flags`: `{ billing: boolean }`,
- `landing`: key chọn Landing component (`"nha-nho" | "hoc-vui"`).

**Bảo mật:** brand config nằm 100% trong code — khách không upload asset/sửa theme
runtime (không có API nào ghi brand). Host lạ (preview URL, IP, localhost) → brand mặc định.

### 3.2 Resolution — `src/proxy.ts` (middleware hiện có)

Proxy đọc `Host` header → `resolveBrandIdFromHost` → set header `x-brand` forward xuống
(cùng chỗ đang set `x-pathname`). Server code đọc brand qua helper
`getRequestBrand()` (`src/brands/server.ts`, dùng `headers()`), fallback default.
**Không bao giờ đọc brand từ cookie/body/query** — chỉ từ Host đã qua allowlist.

### 3.3 Theming — theme factory (không còn singleton)

- `semantic.ts` → `buildSemantic(brand)` (tham số hoá ramps + tuned; giá trị Nhà Nhỏ giữ
  **bit-identical**). `semanticCssVars(brand, mode)` tương tự.
- `theme.ts` → `createBrandTheme(brandId)` memoized per brand. Typography scale/spacing/
  radius/motion **dùng chung** (kỷ luật design không đổi); font families đọc qua CSS vars
  nên tự đúng theo brand.
- `ThemeRegistry` nhận `brandId` prop (thread từ `layout.tsx` → `Providers`). Một request =
  một brand = một theme instance → MUI cssVariables SSR đúng giá trị brand, **không cần
  scope `[data-brand]` cho MUI vars**. Vẫn gắn `data-brand` lên `<html>` làm hook cho CSS thuần.
- **`BrandProvider`** (context client, trong Providers): `{ id, siteName, assets, flags }`
  - hook `useBrand()` — cho Header logo, upsell gating, Landing…
- `color.ts` `tokens` giữ nguyên = ramps brand **mặc định** (chỉ còn dùng bởi code
  server-side brand gốc: email admin). **24 chỗ `tokens.*[shade]` trong 7 file client
  migrate sang palette paths** (`theme.palette.primary[100]`, `"neutral.200"`…) — palette đã
  merge full ramp qua `withRamp` nên resolve thành CSS var đúng brand.

### 3.4 Fonts (next/font — khai báo tĩnh)

`layout.tsx` khai báo cả 2 bộ ở module scope:

- Nhà Nhỏ: Lora / Nunito Sans / IBM Plex Mono (như hiện tại).
- Học Vui: **Baloo 2** (display, có subset `vietnamese`) / **Nunito** (body, subset
  `vietnamese`) / IBM Plex Mono (chung).

Cả hai bộ set CÙNG tên var (`--font-display`, `--font-body`, `--font-mono`); chỉ class của
brand active được gắn lên `<html>` → browser không tải font của brand kia (font chỉ
download khi CSS thực dùng).

### 3.5 Metadata / favicon per-brand

`page-metadata.ts`: `rootMetadata` → `buildRootMetadata(brand)` (title template + default
theo brand). `layout.tsx` dùng `generateMetadata()` (đọc brand từ headers) thay export tĩnh;
favicon link theo `brand.assets.favicon`.

### 3.6 Auth trên 2 domain (Better Auth)

- `trustedOrigins`: build từ registry hostnames (+ env cho preview) — thiếu là CSRF chặn
  login trên domain khách; đây là config **bắt buộc**.
- `baseURL` giữ nguyên (domain gốc). **Link trong 3 email auth được rewrite origin** sang
  host của brand tại `sendVerificationEmail`/`sendResetPassword`/`sendMagicLink` (đọc
  request host qua `getRequestBrand()`): app phục vụ cả 2 domain nên token verify ở
  domain nào cũng hợp lệ, và cookie session được set đúng domain khách.
- Cookie session per-domain (không share giữa 2 domain) — chấp nhận, đúng kỳ vọng.
- Social login (Google/Microsoft): redirect URI đăng ký theo domain gốc; trên domain
  khách v1 **ẩn nút social** (flag brand) — đăng ký OAuth cho domain khách là việc sau.

### 3.7 DB — `User.brandId`

- Prisma: `brandId String? @map("brand_id")` trên `User` (null = brand gốc) + index không
  cần (chỉ đọc theo user). Migration **hand-authored** (migrate dev đang hỏng — D-153):
  `ALTER TABLE "littlehouse"."user" ADD COLUMN "brand_id" TEXT;` → áp bằng `db:migrate:deploy`.
- Capture: `databaseHooks.user.create.before` (chỗ đang clamp role) đọc host từ ctx request
  → `brandId` nếu khác default. `additionalFields` khai báo `input: false` — client không
  bao giờ tự set được (giống `tier`).
- Social signup cũng qua hook này → brand vẫn đúng.

### 3.8 Email + certificate theo brand

- 3 template auth nhận `brand` param (name + màu primary từ palette brand). Resolve:
  theo request host lúc gửi (signup/reset diễn ra trên domain nào thì brand đó) — khớp
  `user.brandId` vì cùng nguồn.
- Notification/transactional khác (enroll, invite…): v1 giữ brand gốc (in-app là chính);
  nâng cấp sau nếu khách yêu cầu.
- **Certificate**: brand lấy theo **course owner** (`owner.brandId`) — khoá của khách phát
  cert "Học Vui Online" (tên + màu + logo trong 3 template classic/elegant/modern).

### 3.9 Ẩn billing trên brand khách (`flags.billing === false`)

- `/pricing`, `/upgrade`, `/account/payment`: server-side check brand → `redirect("/courses")`.
- Landing hoc-vui không có pricing section (component riêng).
- Upsell client (`ModernPremiumFeature`, nút nâng cấp, badge premium ở account):
  `useBrand().flags.billing` — render khoá thuần (không CTA) hoặc ẩn.
- **Không phải security boundary** — user vẫn có thể gọi API checkout nếu cố; đây là
  brand hygiene, RBAC/billing server không đổi.

### 3.10 Landing per-brand + LoginForm dùng chung

- Trích logic form từ `/login` thành `src/components/Auth/LoginForm.tsx` (email/password +
  magic link + lỗi + next-redirect; `/login` page dùng lại — zero behavior change).
- `src/components/Landing/HocVui.tsx` (hoặc `brands/hoc-vui/Landing.tsx`): hero 2 cột
  theo design — trái: greeting + mascot + minh hoạ; phải: card `LoginForm`; footer strip
  4 feature. Copy qua i18n (vi+en) theo rule i18n-all-text.
- `app/page.tsx` chọn Landing theo brand; user đã đăng nhập vẫn redirect `DEFAULT_ROUTE`.

## 4. Bảng màu Học Vui (đề xuất — trích từ ảnh design, CHỜ KHÁCH XÁC NHẬN)

Primary xanh dương (#2563EB-family, main 600 ≈ 5.2:1 trên trắng), neutral xám xanh mát
(page bg #F5FAFE), accent cam san hô (600 ≈ 5.4:1), premium vàng amber, success xanh lá
(cỏ), error đỏ, info cyan. Dark scheme: tint sáng hoá từng ramp (pattern như Nhà Nhỏ).
Toàn bộ cặp main/contrastText phải đạt AA — kiểm khi code, ghi hệ số trong comment như
brand gốc.

## 5. Ngoài phạm vi / chờ input

- **Asset thật của khách**: mascot (video webm như `hi.webm` hay ảnh tĩnh?), logo, favicon,
  bảng màu chính thức, tên font chính thức → dùng **placeholder SVG** trong lúc chờ.
- OAuth redirect cho domain khách; brand hoá notification templates; series/instructor
  branding sâu hơn; admin UI quản lý brand (không làm — brand là code).
- Cron/`NEXT_PUBLIC_APP_URL` các email billing: giữ domain gốc.

## 6. Việc vận hành (owner làm khi go-live)

1. Thêm domain khách vào Vercel project.
2. Set env `BRAND_HOSTS_HOC_VUI` (nếu dùng env override) hoặc cập nhật hostnames trong
   `registry.ts` rồi deploy.
3. Chạy migration: `npm run db:migrate:deploy` (thêm `user.brand_id`).
4. Cấp tài khoản teacher + tier Ultra cho khách (quy trình hiện có).

## 7. Rollout

- **Phase 0** — trích identity Nhà Nhỏ vào `src/brands/nha-nho.ts`; shim giữ import cũ;
  zero visual diff.
- **Phase 1** — proxy `x-brand`, `getRequestBrand`, theme factory, BrandProvider, fonts,
  metadata, `data-brand`; migrate 24 chỗ `tokens.*`.
- **Phase 2** — `User.brandId` (schema + migration hand-authored + hook capture),
  email auth theo brand + rewrite origin, cert theo owner brand, `trustedOrigins`.
- **Phase 3** — `hoc-vui.ts` (palette + fonts + assets placeholder), LoginForm extract,
  Landing Học Vui, ẩn billing surfaces, i18n copy.
- **Verify** — lint + build green; test 2 brand bằng host header (dev: map hosts file
  hoặc `?` — dev dùng `localhost` = brand gốc, thêm host alias `hocvui.localhost`).
