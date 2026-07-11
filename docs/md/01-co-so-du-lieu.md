# 1. Cơ sở dữ liệu & Prisma

> Toàn bộ metadata của nền tảng (auth, khoá học, tiến độ, gói cước, thanh toán) nằm trong một schema Postgres riêng (`littlehouse`) truy cập qua Prisma 7 + driver adapter `pg`; nội dung bài học (Tiptap JSON) không nằm trong DB mà ở Cloudflare R2.

## Vai trò trong hệ thống

Đây là lớp lưu trữ trung tâm mà mọi module khác đều phụ thuộc vào:

- **Auth/RBAC** (`02-xac-thuc`, `03-phan-quyen-rbac`) dùng `User`, `Account`, `Session`, `Verification` — schema bắt buộc theo convention của Better Auth.
- **Ghi danh học** (`04-ghi-danh-hoc`) dùng `Course → Module → Section → Lesson`, `Enrollment`, `LessonProgress`, `ModuleUnlock`.
- **Block editor** (`05-block-editor`) chỉ dùng DB để lưu **metadata** của `Lesson` (loại bài, thứ tự, quy tắc hoàn thành...); nội dung bài Reading thực sự nằm ở R2, không phải cột trong bảng nào.
- **Gói cước/tính năng** (`06-goi-cuoc-va-tinh-nang`) dùng `Plan`, `Feature`, `PlanFeature`, `PlanPrice`.
- **Thanh toán** (`07`, `08`) dùng `Order`, `SubscriptionEvent`.
- **Vận hành** dùng `AdminAuditLog`, `Notification*`, `DeviceLoginRequest`.

File nguồn duy nhất định nghĩa cấu trúc: `prisma/schema.prisma:1`.

## Model / Schema liên quan

Toàn bộ model khai báo `@@schema("littlehouse")` + `@@map("<tên_bảng_snake_case>")` (`prisma/schema.prisma:20`, và mỗi model, ví dụ `prisma/schema.prisma:69`). Lý do: **DB Postgres (Supabase) này dùng chung với một app khác** (`prisma/schema.prisma:18-19`) — tách bảng vào schema Postgres riêng (`littlehouse`, khác `public`) để không đụng tên bảng/namespace với app kia, dù chạy trên cùng một instance/connection string.

Nhóm theo domain (field liệt kê chỉ những cái quan trọng nhất, không đầy đủ):

| Domain   | Model                                                           | Field chính                                                                                                                                                       | Path                               |
| -------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Auth     | `User`                                                          | `id`, `email`, `role` (admin\|teacher\|student), `tier`, `tierExpiresAt`                                                                                          | `prisma/schema.prisma:32`          |
| Auth     | `Account`, `Session`, `Verification`                            | theo convention Better Auth                                                                                                                                       | `prisma/schema.prisma:190,211,228` |
| Billing  | `Plan`                                                          | `key` (free\|premium\|ultra), `rank`                                                                                                                              | `prisma/schema.prisma:79`          |
| Billing  | `Feature`                                                       | `key`, `valueType` (boolean\|number\|enum)                                                                                                                        | `prisma/schema.prisma:97`          |
| Billing  | `PlanFeature`                                                   | `planId+featureId` unique, `enabled`, `value`                                                                                                                     | `prisma/schema.prisma:116`         |
| Billing  | `PlanPrice`                                                     | `planId+interval` unique, `amount`                                                                                                                                | `prisma/schema.prisma:132`         |
| Billing  | `Order`                                                         | `orderCode` unique, `status` (PENDING→PAID\|FAILED\|EXPIRED\|CANCELED), `provider`                                                                                | `prisma/schema.prisma:148`         |
| Billing  | `SubscriptionEvent`                                             | `type` (GRANT\|RENEW\|UPGRADE\|DOWNGRADE\|EXPIRE\|ADMIN)                                                                                                          | `prisma/schema.prisma:174`         |
| Course   | `Category`                                                      | `slug`, `name` (Json localized), `group`                                                                                                                          | `prisma/schema.prisma:308`         |
| Course   | `Course`                                                        | `slug`, `visibility` (DRAFT\|PRIVATE\|PUBLIC), `categoryId`, `level`, `ownerId`                                                                                   | `prisma/schema.prisma:323`         |
| Course   | `CourseInvite`                                                  | `courseId+email` unique                                                                                                                                           | `prisma/schema.prisma:360`         |
| Course   | `Module`                                                        | `passwordHash`, `availableFrom/Until` (gating)                                                                                                                    | `prisma/schema.prisma:417`         |
| Course   | `Section`                                                       | nhóm bài trong module (tuỳ chọn)                                                                                                                                  | `prisma/schema.prisma:484`         |
| Course   | `Lesson`                                                        | `type` (READING\|VIDEO\|QUIZ\|DISCUSSION\|ASSIGNMENT), `completionRule`                                                                                           | `prisma/schema.prisma:553`         |
| Course   | `Quiz`, `Question`, `QuestionOption`                            |                                                                                                                                                                   | `prisma/schema.prisma:616,633,658` |
| Course   | `Assignment`                                                    | 1:1 với `Lesson` (như `Quiz`); `maxPoints`, `dueAt`, `allowLate`, `submissionTypes[]`, `rubric` (Json) — bài tập giáo viên chấm tay (Phase 11)                    | `prisma/schema.prisma:679`         |
| Progress | `Submission`                                                    | `assignmentId+userId` unique (1 bài nộp/học viên); `status` (SUBMITTED\|GRADED\|RETURNED), `grade`, `rubricScores`, `feedback`, `attachments` (Json)              | `prisma/schema.prisma:704`         |
| Progress | `Enrollment`                                                    | `userId+courseId` unique, `lastLessonId` (cert đã tách sang model `Certificate`)                                                                                  | `prisma/schema.prisma:555`         |
| Cert     | `CourseCertConfig`, `Certificate`, `CertRevocationRequest`      | cấu hình cert per-khoá / bản cert đã cấp (mã công khai) / hàng đợi thu hồi — xem **09**                                                                           | `prisma/schema.prisma:423,449,477` |
| Progress | `LessonProgress`                                                | `userId+lessonId` unique, `status`, `score`                                                                                                                       | `prisma/schema.prisma:575`         |
| Progress | `QuizAttempt`                                                   | `score`, `passed`                                                                                                                                                 | `prisma/schema.prisma:594`         |
| Progress | `DiscussionMessage`                                             | self-relation `parentId` (reply)                                                                                                                                  | `prisma/schema.prisma:609`         |
| Progress | `ModuleUnlock`                                                  | `moduleId+userId` unique                                                                                                                                          | `prisma/schema.prisma:630`         |
| Ops      | `CourseSetting`                                                 | tuỳ chỉnh hiển thị/khoá học per-user                                                                                                                              | `prisma/schema.prisma:394`         |
| Ops      | `AdminAuditLog`                                                 | append-only, unified audit trail (`resource` discriminator + `targetId`/`targetLabel`, D-156 — folded in the narrow course-backup log), `action`, `detail` (Json) | `prisma/schema.prisma:544`         |
| Ops      | `Notification`, `NotificationReceipt`, `NotificationPreference` | fan-out-on-read                                                                                                                                                   | `prisma/schema.prisma:668,700,720` |
| Ops      | `DeviceLoginRequest`                                            | QR cross-device login                                                                                                                                             | `prisma/schema.prisma:737`         |

Enum quan trọng: `LessonType`, `SubmissionStatus`, `QuestionType`, `ProgressStatus`, `Visibility`, `CourseLevel`, `NotificationType`, `NotificationAudience` (`prisma/schema.prisma:250-303`).

### Sơ đồ quan hệ (rút gọn theo domain)

```mermaid
erDiagram
  User ||--o{ Course : owns
  User ||--o{ Enrollment : enrolls
  User ||--o{ Order : places
  User ||--o{ SubscriptionEvent : "tier history"
  User ||--o{ Account : "oauth/password"
  User ||--o{ Session : "login session"

  Plan ||--o{ PlanFeature : "per-plan value"
  Feature ||--o{ PlanFeature : "typed catalog"
  Plan ||--o{ PlanPrice : "monthly/yearly"
  Order }o--|| User : "belongs to"

  Course ||--o{ Module : "has"
  Module ||--o{ Section : "groups"
  Module ||--o{ Lesson : "has"
  Section ||--o{ Lesson : "groups (optional)"
  Lesson ||--o| Quiz : "if QUIZ"
  Quiz ||--o{ Question : "has"
  Question ||--o{ QuestionOption : "has"
  Lesson ||--o| Assignment : "if ASSIGNMENT"
  Assignment ||--o{ Submission : "per-learner"
  Submission }o--|| User : "submitter"
  Course ||--o{ CourseInvite : "PRIVATE allowlist"
  Category ||--o{ Course : classifies

  Course ||--o{ Enrollment : "learner joins"
  Enrollment }o--|| User : "learner"
  Lesson ||--o{ LessonProgress : "per-user progress"
  Lesson ||--o{ QuizAttempt : "per-user attempts"
  Lesson ||--o{ DiscussionMessage : "per-lesson thread"
  Module ||--o{ ModuleUnlock : "unlocked-for-user"
```

Ghi chú: sơ đồ trên chỉ vẽ FK/quan hệ chính, bỏ field. Chi tiết đầy đủ luôn tra `prisma/schema.prisma` — đó là nguồn sự thật cuối cùng, tài liệu này có thể lỗi thời.

## Luồng xử lý chính

Luồng ở đây là **cách một truy vấn Prisma đi từ code tới Postgres**, không phải một API nghiệp vụ — vì Database là hạ tầng nền, không có "flow nghiệp vụ" riêng.

```mermaid
flowchart TD
    A["Route handler / server code\ngọi prisma.xxx.findMany(...)"] --> B["src/lib/prisma.ts\nsingleton PrismaClient\n(cache trên globalThis)"]
    B --> C{"NODE_ENV === production?"}
    C -->|"dev: đã có instance trên globalThis"| D["Tái dùng client cũ\n(sống sót qua hot-reload)"]
    C -->|"chưa có / production"| E["createPrismaClient()\nnew PrismaPg({connectionString: DATABASE_URL})"]
    E --> F["PrismaClient({ adapter, log })"]
    D --> G["Query chạy qua pooled connection\n(Supabase PgBouncer, port 6543)"]
    F --> G
    G --> H[("Postgres schema \"littlehouse\"")]

    subgraph CLI["Prisma CLI (migrate/seed/studio) — process riêng"]
      I["prisma.config.ts\nloadEnv('.env.local')"] --> J["datasource.url = env(\"DIRECT_URL\")"]
      J --> K["Kết nối trực tiếp\n(port 5432, không qua PgBouncer)"]
      K --> H
    end
```

Các bước, kèm file:dòng xử lý:

1. Bất kỳ server code nào (route handler, lib) import `prisma` từ `src/lib/prisma.ts:40` — đây là **instance duy nhất** dùng chung toàn app.
2. `src/lib/prisma.ts:24-28` đọc `DATABASE_URL` (pooled, port 6543); thiếu biến này → `throw` ngay khi import module (fail-fast lúc khởi động, không phải lúc query).
3. `src/lib/prisma.ts:20-22,40-44` cache client trên `globalThis.prisma`: dev mode Next.js hot-reload sẽ re-evaluate module nhiều lần, nếu không cache sẽ tạo client mới mỗi lần → rò rỉ connection pool. Production luôn tạo mới (không set lại `globalForPrisma.prisma`) vì mỗi lambda/instance chỉ evaluate module một lần.
4. `createPrismaClient()` (`src/lib/prisma.ts:32-38`) khởi tạo `PrismaPg({ connectionString })` (driver adapter `@prisma/adapter-pg`) rồi truyền vào `new PrismaClient({ adapter, log })` — đây là cách Prisma 7 tách "URL kết nối" ra khỏi `schema.prisma` (không còn field `url` trong `datasource db` runtime).
5. Song song, khi chạy lệnh CLI (`prisma migrate dev`, `prisma db seed`, `prisma studio`), Prisma không dùng `src/lib/prisma.ts` — nó dùng `prisma.config.ts:9-20`: `loadEnv({ path: ".env.local" })` nạp env thủ công (vì CLI chạy ngoài tiến trình Next), rồi `datasource.url = env("DIRECT_URL")` trỏ tới **direct connection** (port 5432) vì DDL (`ALTER TABLE`, tạo/xoá bảng...) cần một kết nối phiên dài hạn, không qua pgbouncer transaction-pooling.
6. Kết quả: hai đường dẫn kết nối độc lập tới cùng một Postgres — runtime luôn pooled (6543), migration luôn direct (5432). Không bao giờ dùng `DIRECT_URL` cho traffic runtime (sẽ hết connection nhanh dưới tải serverless) và không dùng `DATABASE_URL` (pooled) cho migration (PgBouncer transaction mode có thể chặn advisory lock mà `prisma migrate` cần).

## Điểm vào API / route liên quan

Chủ đề này không có route HTTP riêng (nó là hạ tầng), nhưng có "điểm vào" ở tầng script/CLI:

| Lệnh                        | File cấu hình                                                                        | Mô tả                                                                                                                                               |
| --------------------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run db:generate`       | `prisma/schema.prisma`                                                               | Sinh lại Prisma Client (`@prisma/client`) sau khi sửa schema — bắt buộc trước khi TypeScript thấy field mới.                                        |
| `npm run db:migrate`        | `prisma.config.ts`                                                                   | `prisma migrate dev` — tương tác (interactive), tạo + áp dụng migration mới, từ chối chạy non-interactive nếu sẽ làm mất dữ liệu ở bảng không rỗng. |
| `npm run db:migrate:deploy` | `prisma.config.ts`                                                                   | `prisma migrate deploy` — áp dụng migration đã có sẵn, non-interactive (dùng cho CI/production, và cho migration viết tay).                         |
| `npm run db:seed`           | `prisma/seed.ts` (qua `tsx`, khai báo `migrations.seed` trong `prisma.config.ts:13`) | Seed dữ liệu (ví dụ promote `ADMIN_EMAIL` thành admin).                                                                                             |
| `npm run db:studio`         | `prisma.config.ts`                                                                   | Mở Prisma Studio (GUI xem/sửa data) qua `DIRECT_URL`.                                                                                               |
| `npm run db:reset`          | `prisma.config.ts`                                                                   | `prisma migrate reset` — xoá sạch DB, chạy lại toàn bộ migration + seed. **Phá huỷ dữ liệu**, chỉ dùng ở dev/staging.                               |

Tất cả script khai báo tại `package.json:13-18`.

## Best practice đã áp dụng

- **Schema Postgres riêng (`@@schema("littlehouse")`) thay vì database riêng** — cho phép chia sẻ một Postgres instance (chi phí thấp hơn) với app khác mà không đụng tên bảng, không cần quản lý thêm một cluster (`prisma/schema.prisma:18-20`).
- **Driver adapter pattern (Prisma 7)** — URL kết nối tách khỏi `schema.prisma`, do `prisma.config.ts` (CLI) và `src/lib/prisma.ts` (runtime) tự cấp; nhờ vậy runtime và CLI có thể trỏ tới hai kết nối khác nhau (pooled vs direct) mà không cần hai file schema.
- **Cache `PrismaClient` trên `globalThis`** (`src/lib/prisma.ts:20-23,40-44`) — sống sót qua hot-reload dev của Next.js, tránh mở hàng chục connection dư thừa mỗi lần code đổi.
- **Tách pooled (runtime) vs direct (migration)** — pooled URL (PgBouncer, `?pgbouncer=true`) chịu tải nhiều lambda/serverless đồng thời; direct URL phục vụ DDL cần session dài hạn/advisory lock mà PgBouncer transaction-mode không hỗ trợ tốt.
- **`@@map` snake_case cho tên bảng thật** trong khi model TypeScript dùng PascalCase — giữ quy ước Prisma (model PascalCase) tách khỏi quy ước SQL (bảng snake_case) mà không phải đổi tên ở code.
- **Migration là file SQL có version, không phải "đồng bộ schema trực tiếp" (`db push`)** — mọi thay đổi schema đều để lại lịch sử áp dụng được lại (`prisma/migrations/<timestamp>_<name>/migration.sql`), audit được và replay được trên môi trường khác.
- **Fail-fast khi thiếu `DATABASE_URL`** (`src/lib/prisma.ts:26-28`) — lỗi hiện ngay lúc import module thay vì lúc query đầu tiên chạy giữa chừng một request.

## Rủi ro / lưu ý khi mở rộng hoặc tự xây lại

- **`prisma migrate dev` từ chối chạy non-interactive khi migration sẽ làm mất dữ liệu ở bảng không rỗng** (kể cả với `--create-only`). Đây là hành vi cố ý của Prisma để tránh xoá nhầm dữ liệu production, nhưng gây kẹt trong môi trường agent/CI không có TTY. Cách xử lý (đã dùng thực tế, xem `prisma/migrations/20260622073907_retire_learning/migration.sql`): tự viết file `prisma/migrations/<timestamp>_<name>/migration.sql` theo đúng thứ tự Prisma sinh ra (`-- DropForeignKey` trước, `-- DropTable`/`ALTER` sau), rồi chạy `npm run db:migrate:deploy` để áp dụng non-interactive. Timestamp phải tăng dần và chưa tồn tại; format thư mục phải khớp các migration khác để Prisma nhận diện là "migration đã áp dụng" đúng thứ tự.
- **Đừng bao giờ dùng `db push`** (không có trong script, nhưng dễ bị agent tương lai gõ tay) — nó bỏ qua lịch sử migration, dễ làm lệch schema giữa các môi trường và không để lại audit trail.
- **Race điều kiện double-apply ở `Order.appliedAt`** (`prisma/schema.prisma:162`) không phải lỗi của tầng DB, nhưng minh hoạ nguyên tắc: các bảng billing cần cột "guard" tường minh (không chỉ dựa vào transaction) vì IPN có thể gọi lại nhiều lần — xem `07-thanh-toan-thu-cong.html`/`08-thanh-toan-tu-dong.html`.
- **`onDelete` khác nhau có chủ đích, đọc kỹ trước khi đổi**: phần lớn quan hệ dùng `Cascade` (xoá `User`/`Course`/`Module` kéo theo dữ liệu con), nhưng `Course.categoryId` và `DiscussionMessage.userId` dùng `SetNull` (không muốn xoá category/xoá user thì mất luôn bài viết/thảo luận), `Section → Lesson` cũng `SetNull` (xoá section chỉ đưa bài về "ungrouped", không xoá bài — xem comment tại `prisma/schema.prisma:443-447`).
- **`tier` là string thô trên `User`, không phải FK tới `Plan`** (`prisma/schema.prisma:45`, `81`) — validate ở tầng code (`FEATURES`/`entitlements`), không có ràng buộc DB đảm bảo `user.tier` luôn khớp một `Plan.key` đang tồn tại. Nếu xoá/đổi `key` của một `Plan` mà quên migrate dữ liệu `User.tier` tương ứng, user sẽ "mồ côi" tier âm thầm (không lỗi DB, chỉ sai logic).
- **Nội dung bài học không nằm trong bảng nào** — `Lesson` chỉ có metadata; JSON Tiptap thực ở R2 (`courses/<courseId>/lessons/<lessonId>.json`, xử lý tại `src/utils/lesson-content.ts:13`). Xoá một `Lesson` trong DB (cascade từ Module/Course) **không tự xoá file R2 tương ứng** trừ khi code gọi rõ ràng — kiểm tra logic xoá ở `05-block-editor.html` trước khi viết migration xoá hàng loạt.
- **Không có test runner** cho tầng DB (không migration test tự động) — mọi thay đổi schema nên được review thủ công đối chiếu với `prisma/migrations/` hiện có trước khi deploy.
- **`DIRECT_URL` không nên lộ ra ngoài môi trường CLI/CI** — nó là kết nối không qua pooler, số lượng kết nối đồng thời tới Postgres bị giới hạn cứng (Supabase); dùng nó cho runtime traffic sẽ hết connection rất nhanh.

## Tham chiếu chéo

- `docs/html/00-tong-quan.html` — mục lục toàn bộ blueprint.
- `docs/html/02-xac-thuc.html` — chi tiết các model `User/Account/Session/Verification` được Better Auth dùng thế nào.
- `docs/html/05-block-editor.html` — chi tiết luồng lưu/đọc nội dung Tiptap JSON ở R2 (phần "tách nội dung" chỉ nhắc lướt ở đây).
- `docs/html/06-goi-cuoc-va-tinh-nang.html` — chi tiết `Plan/Feature/PlanFeature/PlanPrice` và cách resolve giá trị.
- `docs/html/07-thanh-toan-thu-cong.html`, `docs/html/08-thanh-toan-tu-dong.html` — chi tiết vòng đời `Order`/`SubscriptionEvent`.
- `CLAUDE.md` (gốc repo) — mục "Commands", "Environment", "Migrations note", "Prisma client".
- `docs/ENV_SETUP.md` §2 — biến môi trường DB đầy đủ, có bảng giải thích bắt buộc/không.
- `.env.sample` — template biến môi trường (phần Database/Cloudflare R2/Cloudinary còn hiệu lực).
