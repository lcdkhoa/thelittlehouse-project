# Design System v2 — Proposal (Bước 1: docs-first)

> **Status: RESOLVED 2026-07-03 — owner chọn Hướng B "Nhà Nhỏ" (D-126).**
> Spec chính thức: **`docs/design_philosophy.md` (v2)** — file này chỉ còn giá trị lịch sử
> (bối cảnh, audit, 3 hướng ứng viên). Direction Book (mockup 3 hướng, light+dark):
> https://claude.ai/code/artifact/e4fbf39c-4929-416d-aad6-9d2bfa8a072b. Decision: D-125/D-126.

## 1. Bối cảnh & quyết định đã chốt (2026-07-03)

- Owner chọn **bản sắc thị giác mới hoàn toàn** (không tiến hoá Lumen).
- "Thay đổi theo yêu cầu khách hàng" = 2 cấp theming:
  1. **Owner-level**: đổi theme toàn site bằng **một file** (`src/styles/brand.config.ts`).
  2. **Teacher-level**: giáo viên premium tùy biến khoá học (accent/banner/nền player),
     gate bằng feature `customize_appearance` hiện có — một feature bán gói.
  - **Không** làm white-label multi-tenant.
- Redesign cả 3 khu, thứ tự: **học sinh (catalog+player) → giáo viên (/teach+editor) → bán hàng (/pricing+upsell)**.
- Quy trình: docs + mockup duyệt trước, code sau, từng phase.

## 2. Vấn đề của hệ hiện tại (audit 2026-07-03)

| #   | Vấn đề                                                                                                            | Bằng chứng                                                                                                                  |
| --- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| F1  | Token 1 tầng — không có tầng semantic, component gọi thẳng primitive (`indigo[600]`, `neutral.100`)               | `src/styles/color.ts` (272 dòng) trộn ramp + MUI mapping                                                                    |
| F2  | ~178 mã hex rò rỉ trong 26 file ngoài `color.ts`                                                                  | nặng nhất: `Header/*` (~15), `ActionButton` (8), `CoursesIndexClient` (6), `Callout`, `MathNode`, `email/templates.ts` (17) |
| F3  | Theme là object tĩnh (`lightTheme`/`darkTheme`) — không đổi runtime được, teacher-theming sẽ phải re-create theme | `src/styles/theme.ts:302-303`                                                                                               |
| F4  | Hạ tầng bán gói đã sẵn (`FEATURE_REGISTRY`, `customize_appearance` premium+) — chỉ cần mở van tùy biến            | `src/configs/features.ts`, D-121                                                                                            |

## 3. Kiến trúc token 3 tầng (direction-agnostic — áp dụng cho mọi hướng)

```
Tầng 1 PRIMITIVE  brand.config.ts   ramp 50→950, fonts, space, radius, shadow, motion
        │         (file duy nhất owner sửa khi đổi thương hiệu)
        ▼
Tầng 2 SEMANTIC   semantic.ts       surface.{page,card,raised,overlay} · text.{primary,secondary,muted,link,inverse}
        │                           action.{primary,primary-hover,secondary,danger} · border.{subtle,strong,focus}
        │                           feedback.{success,warning,error,info} — có bản light + dark
        │                           → xuất thành CSS variables qua MUI 9 cssVariables/colorSchemes
        ▼
Tầng 3 COMPONENT  (tối thiểu)       player.chrome.* · editor.toolbar.* · plan.ultra.* — tham chiếu tầng 2
```

Quy tắc:

- **Component chỉ được đọc tầng 2/3** (qua `theme.vars.palette.*` hoặc token export) — không bao giờ hex, không bao giờ primitive trực tiếp.
- Dark mode = tráo giá trị tầng 2 qua `data-color-scheme` attribute (MUI 9 `colorSchemes`) — không re-render, không SSR flash.
- **Teacher theming** = ghi đè một **whitelist** biến CSS (`--lh-accent-*`, banner, player bg) scoped vào root của player. Giá trị validate server-side (palette cho sẵn hoặc hex đã kiểm contrast) — không cho inject CSS tự do. Lưu trong `CourseSetting` (mở rộng).
- Email templates + cert generator (`cert-generator.ts`) đọc màu từ `brand.config.ts` (không hardcode) để đổi thương hiệu là đổi cả email/PDF.

### Hiệu năng / bảo mật

- Font self-host qua `next/font` (không CDN runtime — nhanh, không rò rỉ IP người học). Mọi font chọn phải phủ subset `vietnamese` (next/font sẽ fail build nếu khai subset không tồn tại — safety net).
- CSS variables: đổi theme không tạo lại Emotion theme object, không re-render cây React.
- Không thêm dependency mới ngoài font.

## 4. Ba hướng bản sắc (chờ chọn)

|                           | A · **Gốm**                                               | B · **Nhà Nhỏ**                                             | C · **Mực Tím** (khuyến nghị)                                   |
| ------------------------- | --------------------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------- |
| Chất liệu                 | Men lam Bát Tràng: cobalt trên trắng sứ, accent hồng chín | Tên "littlehouse": xanh thông, giấy linen, đỏ son, rơm vàng | Mực tím bút máy học trò: tím đậm, phấn hồng, phấn vàng, giấy vở |
| Primary                   | `#2B50C7`                                                 | `#1F5C43`                                                   | `#5633AE`                                                       |
| Fonts (display/body/mono) | Archivo / Plus Jakarta Sans / IBM Plex Mono               | Lora (serif) / Nunito Sans / IBM Plex Mono                  | Bricolage Grotesque / Manrope / IBM Plex Mono                   |
| Mạnh                      | Tin cậy phụ huynh, contrast tốt                           | Bản sắc gắn tên thương hiệu, gold=Ultra tự nhiên            | Cân bằng Gen-Z + premium, câu chuyện marketing sẵn              |
| Yếu                       | Gần họ xanh Lumen cũ → ít "mới"                           | Serif hơi "người lớn" với HS                                | Cần kỷ luật neutral; phấn hồng chỉ dùng badge/chip              |

Chi tiết swatch + mockup light/dark: xem Direction Book artifact.

## 5. Roadmap

| Phase | Nội dung                                                                                                                                 | Ghi chú                                  |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| 0     | Finalize spec hướng được chọn: ramp 50→950, semantic map, type scale, kiểm contrast AA; viết lại `design_philosophy.md` v2; Decision Log | docs only                                |
| 1     | Nền móng token: `brand.config.ts` + tầng semantic + MUI 9 `cssVariables`; alias token cũ→mới để UI chạy như cũ; dọn 178 hex rò rỉ        | **không đổi giao diện**; build/lint xanh |
| 2     | Học sinh: Landing, /courses, course detail, player                                                                                       | mặt tiền premium                         |
| 3     | Giáo viên: /teach, BlockEditor toolbar, LessonEditor drawer, QuizEditor                                                                  | tinh gọn, focus-mode                     |
| 4     | Bán hàng: /pricing, UpgradeModal, lock badge; nâng `customize_appearance` thành bộ tùy biến khoá học (accent+banner+nền)                 | feature bán gói                          |

Nguyên tắc mỗi phase: light/dark đạt AA, `prefers-reduced-motion`, i18n vi/en cho mọi chữ, không thêm dependency, build + lint xanh.
