# 9. Chứng chỉ hoàn thành (Certificates)

> Cấp chứng chỉ có thương hiệu, xác thực được, cho học viên khi hoàn thành 100% khoá học. Tính năng gate theo tier **Ultra của chủ khoá**. Hai đường tạo mẫu: **dựng sẵn** (vẽ bằng code) và **tự tải lên** (ảnh/PDF + đặt anchor). Thu hồi chỉ do admin.

## Vai trò trong hệ thống

Thay thế bản cert demo cũ (1 ảnh `sample_cert.jpg` cứng + đặt tên bằng biến môi trường, chỉ vẽ tên). Hệ thống mới tách 4 khối:

1. **Cấu hình theo khoá** (`CourseCertConfig`) — giáo viên bật/tắt, chọn mẫu + thương hiệu (dựng sẵn) hoặc tải template + anchor (tự tải).
2. **Bộ sinh** (`src/lib/cert-generator.ts`) — 2 chiến lược: `renderBuiltin` (vẽ layout bằng pdf-lib) và `drawCustom` (overlay text/QR lên file tải lên), dùng chung helper font/QR.
3. **Bản đã cấp** (`Certificate`) — snapshot bất biến + mã công khai + file R2, phục vụ tải về và xác thực.
4. **Trang xác thực công khai** `/verify/<code>`.

Liên quan: **04-ghi-danh-hoc** (trigger cấp cert nằm trên hook hoàn thành lesson/quiz), **06-goi-cuoc-va-tinh-nang** (feature `course_certificate` gate theo tier chủ khoá — cùng mô hình `max_students_per_course`), **03-phan-quyen-rbac** (revoke của admin), **01-co-so-du-lieu** (3 model mới).

## Model / Schema liên quan

File nguồn: `prisma/schema.prisma`.

| Model                   | Field chính                                                                                                                                                                                                                                                              | Path                       |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------- |
| `CourseCertConfig`      | `courseId` unique (1:1 Course), `enabled`, `language` (vi\|en), `mode` (builtin\|custom); builtin: `templateId`/`accentColor`/`logoKey`/`signatureKey`/`issuerName`/`issuerTitle`; custom: `uploadKey`/`uploadType` (image\|pdf)/`anchors` (JSON, toạ độ chuẩn hoá 0..1) | `prisma/schema.prisma:423` |
| `Certificate`           | `code` unique (mã công khai `LH-XXXX-XXXX`), `userId+courseId` unique, snapshot `studentName`/`courseTitle`/`issuerName`/`language`, `fileKey` (R2), `issuedAt`, `revoked`/`revokedAt`/`revokedById`                                                                     | `prisma/schema.prisma:449` |
| `CertRevocationRequest` | `certificateId`, `requestedById`, `reason`, `status` (pending\|approved\|rejected), `resolvedById`/`resolvedAt` (id user dạng scalar, không relation — như `AdminAuditLog.actorId`)                                                                                      | `prisma/schema.prisma:477` |

**Đã bỏ** `Enrollment.certUrl`/`certIssuedAt` (dữ liệu demo) — migration `prisma/migrations/20260703000000_course_certificates/`. Vì drop cột nên **hand-author SQL** rồi `npm run db:migrate:deploy` (xem quy tắc migration ở **01**). Hệ quả: các "huy hiệu hoàn thành" ở My Learning + trang khoá học nay suy ra từ tiến độ bài học (`computeCourseProgress().percent === 100`, `src/utils/course-progress.ts:14`), **không** còn dựa vào sự tồn tại của cert (vì cert nay có điều kiện).

## Luồng xử lý chính

### 9.1 Tự động cấp cert khi hoàn thành 100%

```mermaid
flowchart TD
  A[Hoàn thành 1 lesson/quiz] --> B["checkAndIssueCert(userId, courseId)"]
  B --> C{Đã có Certificate?}
  C -- rồi --> Z[return - idempotent]
  C -- chưa --> D{CourseCertConfig.enabled?}
  D -- không --> Z
  D -- có --> E{Chủ khoá còn tier Ultra?}
  E -- không --> Z
  E -- có --> F{Hoàn thành 100% lesson bắt buộc?}
  F -- chưa --> Z
  F -- rồi --> G[snapshot + sinh code + render PDF]
  G --> H[upload R2 + tạo Certificate + notify học viên]
```

Theo file:dòng:

1. Trigger giữ nguyên: `src/app/api/lessons/[id]/progress/route.ts:57-59` (khi `status===COMPLETED`) và `src/app/api/lessons/[id]/quiz/submit/route.ts:186`.
2. `checkAndIssueCert` (`src/lib/cert-service.ts:43`), guard theo thứ tự: đã có `Certificate` (idempotent) → `CourseCertConfig.enabled` → tier hiệu lực của **chủ khoá** (`effectiveTier` + `hasFeatureForTier(ownerTier, FEATURES.COURSE_CERTIFICATE)`, `src/lib/entitlements.ts:137`) → 100% lesson bắt buộc (`isCourseComplete`, `src/lib/cert-service.ts:22`, đếm lại từ server).
3. Snapshot `studentName`/`courseTitle`/`issuerName`/`language`, sinh `code` (`generateCertCode`, `src/lib/cert-code.ts:13`, Crockford base32, retry nếu trùng), render, tạo row `Certificate` rồi upload PDF (`uploadCertPdf`, `src/utils/cert-storage.ts`), gửi notification TRANSACTIONAL.
4. Toàn bộ bọc try/catch — lỗi render/upload không làm hỏng response hoàn thành bài (`src/lib/cert-service.ts`).

### 9.2 Sinh PDF: mẫu dựng sẵn vs tự tải lên

`renderCertificate(config, data)` (`src/lib/cert-generator.ts:130`) rẽ nhánh theo `config.mode`:

- **builtin** — chọn 1 trong 3 draw fn (`src/lib/cert-templates/{classic,modern,elegant}.ts`) qua registry (`CERT_TEMPLATE_IDS`, `src/lib/cert-generator.ts:125`; metadata UI ở `src/configs/cert-templates.ts`). Vẽ viền/tiêu đề/tên/khoá/ngày/chữ ký/QR bằng pdf-lib; nhúng font từ `public/fonts` (Be Vietnam Pro Regular/Bold + Dancing Script). Tên học viên: `pickNameFont` dùng script cho `en`, Be Vietnam Pro Bold cho `vi` (Dancing Script thiếu dấu tiếng Việt).
- **custom** — `drawCustom` (`src/lib/cert-custom.ts:36`): PDF → `embedPdf` trang 1 (giữ vector) / ảnh → `embedPng`/`embedJpg`, rồi overlay text + QR theo `anchors` (toạ độ chuẩn hoá × kích thước trang; `y` top-down đảo sang bottom-up).
- QR sinh bằng `qrcode` trỏ về `${NEXT_PUBLIC_APP_URL}/verify/<code>`.

### 9.3 Thu hồi (admin-only) + yêu cầu của giáo viên

```mermaid
sequenceDiagram
  participant T as Giáo viên
  participant API as POST .../revoke-request
  participant AD as Admin
  participant DB as DB + email/notification

  T->>API: chọn cert + lý do
  API->>DB: tạo CertRevocationRequest(pending) + email + notify tất cả admin
  AD->>DB: PATCH /api/admin/certificates/[code]/revoke {approve|reject}
  alt approve
    DB->>DB: Certificate.revoked=true + AdminAuditLog + notify học viên
  else reject
    DB->>DB: request=rejected + AdminAuditLog
  end
```

1. Giáo viên **không** revoke trực tiếp — gửi yêu cầu: `src/app/api/courses/[id]/certificate/revoke-request/route.ts` (tạo `CertRevocationRequest`, `sendEmail` + `createTransactionalNotification` cho mọi admin).
2. Admin xử lý ở `/admin/certificates` (`src/app/admin/certificates/page.tsx` + `RevocationQueue.tsx`) → `PATCH /api/admin/certificates/[code]/revoke/route.ts`: approve → `Certificate.revoked=true` + `AdminAuditLog` + notify học viên; reject → chỉ đóng request. Cả hai chạy trong `$transaction`.
3. `/verify/<code>` (`src/app/verify/[code]/page.tsx`) hiển thị "Đã thu hồi"; route tải về trả **410** khi revoked (`src/app/api/account/certs/[courseId]/route.ts`).

## Điểm vào API / route liên quan

| Method  | Path                                           | File                                                           | Mô tả                                                   |
| ------- | ---------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------- |
| GET/PUT | `/api/courses/[id]/certificate`                | `src/app/api/courses/[id]/certificate/route.ts`                | Đọc/lưu config (gate `requireCertOwner`)                |
| POST    | `/api/courses/[id]/certificate/preview`        | `src/app/api/courses/[id]/certificate/preview/route.ts`        | Render thử với config chưa lưu → PDF inline             |
| POST    | `/api/courses/[id]/certificate/upload`         | `src/app/api/courses/[id]/certificate/upload/route.ts`         | Upload logo/signature (PNG) hoặc template (png/jpg/pdf) |
| GET     | `/api/courses/[id]/certificate/template-url`   | `src/app/api/courses/[id]/certificate/template-url/route.ts`   | Presigned URL template cho trình đặt anchor             |
| GET     | `/api/courses/[id]/certificate/issued`         | `src/app/api/courses/[id]/certificate/issued/route.ts`         | Danh sách cert đã cấp + cờ `requestPending`             |
| POST    | `/api/courses/[id]/certificate/revoke-request` | `src/app/api/courses/[id]/certificate/revoke-request/route.ts` | Giáo viên gửi yêu cầu thu hồi → email/notify admin      |
| PATCH   | `/api/admin/certificates/[code]/revoke`        | `src/app/api/admin/certificates/[code]/revoke/route.ts`        | Admin approve/reject; audit-log; notify học viên        |
| GET     | `/api/account/certs/[courseId]`                | `src/app/api/account/certs/[courseId]/route.ts`                | Presigned tải PDF (404 chưa cấp, **410** revoked)       |
| GET     | `/verify/[code]` (page)                        | `src/app/verify/[code]/page.tsx`                               | Trang xác thực công khai (không auth)                   |

Gate: `requireCertOwner` (`src/lib/cert-config.ts:15`) = `requireAuth` + kiểm ownership + `requireFeature(course_certificate)` (caller = chủ khoá với non-admin; admin bypass). Feature key khai báo tại `src/configs/features.ts:125` (boolean, category Teaching, default false), seed bật ở `ultra` (`prisma/seed-content/plans.ts`).

## UI

- **Giáo viên**: drawer "Chứng chỉ" trong `src/app/teach/components/CourseEditor.tsx` → `CertificateSettings.tsx` (picker mẫu/thương hiệu, ngôn ngữ, live preview, công tắc, danh sách cert đã cấp + nút yêu cầu thu hồi; free/premium thấy panel nâng cấp). Chế độ "Nâng cao" gắn `CertAnchorEditor.tsx` (render nền bằng `pdfjs-dist`, kéo–thả anchor, lưu toạ độ chuẩn hoá).
- **Học viên**: `src/components/Auth/CertificatesSection.tsx` (tải + link verify), nguồn `/api/account/courses`.
- **Admin**: `/admin/certificates` queue.
- i18n: nhóm `certs.*` + `verify.*` + `admin.certificates.*` (vi + en).

## Best practice đã áp dụng

- **Snapshot bất biến**: `Certificate` chụp tên/khoá/đơn vị/ngôn ngữ tại thời điểm cấp — giáo viên đổi template/branding sau này không làm sai cert đã phát.
- **Gate theo tier bên sở hữu** (chủ khoá), không phải học viên — cùng mô hình `max_students_per_course` (xem 04/06); chủ khoá tụt Ultra thì **ngừng cấp mới**, cert cũ vẫn hợp lệ.
- **Toạ độ anchor chuẩn hoá 0..1** thay vì pixel cứng (bản demo dùng ref 1030×722) → co giãn đúng cho mọi kích thước ảnh/PDF.
- **Xác thực là chuẩn ngành**: mã credential + trang `/verify` công khai + QR — biến cert thành tài sản kiểm chứng được, không chỉ là ảnh.
- **Thu hồi tách quyền**: giáo viên chỉ _đề nghị_, admin mới _quyết định_ (audit-log), tránh lạm quyền và giữ dấu vết.
- **Sinh cert không tin client**: `isCourseComplete` đếm lại từ `LessonProgress`; lỗi render bị nuốt để không vỡ luồng hoàn thành.
- **Font nhúng cục bộ** (`public/fonts`, subset) — không gọi mạng lúc render; tên tiếng Việt luôn dùng font có đủ dấu.

## Rủi ro / lưu ý khi mở rộng hoặc tự xây lại

- **Cảnh báo NFT khi build**: `cert-generator.ts` đọc font qua `path.join(process.cwd(), "public/fonts", …)` khiến Turbopack trace rộng (warning, không phải lỗi). Nếu font "mất" trên Vercel, cấu hình `outputFileTracingIncludes` cho các route cert.
- **Khoá toàn bài optional** → `isCourseComplete` trả false vĩnh viễn (requiredTotal=0) → không bao giờ cấp cert (giống lưu ý ở 04).
- **`hasFeatureForTier` chỉ dựng cho non-admin** (isAdmin=false) — dùng cho gate theo tier chủ khoá, không phải cho caller admin.
- **Branding builtin chỉ nhận PNG** (logo/signature) ở route upload; template custom nhận png/jpg/pdf (≤10MB). QR trong custom là 1 anchor — bỏ anchor QR thì không có QR.
- **Preview dùng dữ liệu mẫu** (tên/khoá giả) — không phản ánh tên học viên thật; chỉ để canh layout.
- **Đổi template sau khi đã cấp**: chỉ ảnh hưởng cert **cấp sau**; muốn phát lại cert cũ theo mẫu mới phải xoá `Certificate` (chưa có endpoint re-issue).

## Tham chiếu chéo

- `01-co-so-du-lieu.md` — 3 model mới + quy tắc migration drop-cột.
- `04-ghi-danh-hoc.md` — hook hoàn thành lesson/quiz gọi `checkAndIssueCert`; huy hiệu hoàn thành nay suy từ tiến độ.
- `06-goi-cuoc-va-tinh-nang.md` — feature `course_certificate`, `hasFeatureForTier`, `requireFeature`, mô hình gate theo tier bên sở hữu.
- `03-phan-quyen-rbac.md` — `requireAdmin` cho route revoke; `AdminAuditLog`.
- `docs/superpowers/specs/2026-07-03-course-certificates-design.md` + `docs/superpowers/plans/2026-07-03-course-certificates.md` — spec + plan đầy đủ.
- `docs/learning-platform-redesign.md` — Decision Log **D-124**.
