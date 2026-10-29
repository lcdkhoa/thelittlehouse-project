# 4. Ghi danh học (Enrollment)

> Cơ chế xác định "ai được xem khoá học nào" (public/private/invite), "ai đã ghi danh", "học tới đâu", và "module nào đang khoá" — nền tảng của course player.

## Vai trò trong hệ thống

Enrollment là lớp trung gian giữa **quyền xem khoá học** (course visibility) và **theo dõi tiến độ học** (progress). Nó trả lời 3 câu hỏi độc lập nhưng liên quan chặt:

1. **Ai được xem nội dung khoá học?** — `Visibility` (DRAFT/PRIVATE/PUBLIC) + `CourseInvite` (allowlist email cho PRIVATE) + `Enrollment` (đã ghi danh thì luôn xem được, kể cả invite bị thu hồi).
2. **Module nào đang khoá với người này?** — `ModuleUnlock` (mật khẩu) + `availableFrom/availableUntil` trên `Module` (lịch), tách hoàn toàn khỏi logic ghi danh.
3. **Học viên đã học tới đâu?** — `LessonProgress` (trạng thái từng bài) + `Enrollment.lastLessonId` (con trỏ resume) + cấp chứng chỉ khi hoàn thành 100%.

Liên quan trực tiếp: **02-xac-thuc** (ai là `viewer`), **03-phan-quyen-rbac** (`requirePermission` cho thao tác ghi/xoá invite), **06-goi-cuoc-va-tinh-nang** (giới hạn `max_students_per_course` theo tier giáo viên).

## Model / Schema liên quan

File nguồn: `prisma/schema.prisma`.

| Model            | Field chính                                                                                                                                                     | Path                                                                        |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `Course`         | `visibility` (`DRAFT`\|`PRIVATE`\|`PUBLIC`), `ownerId`                                                                                                          | `prisma/schema.prisma:340` (field), enum tại `prisma/schema.prisma:277-283` |
| `CourseInvite`   | `courseId+email` unique, `invitedBy`, **không có field hết hạn**                                                                                                | `prisma/schema.prisma:360-372`                                              |
| `Module`         | `passwordHash`, `availableFrom`, `availableUntil` (gating, null = mở)                                                                                           | `prisma/schema.prisma:424-427`                                              |
| `ModuleUnlock`   | `moduleId+userId` unique, `unlockedAt`                                                                                                                          | `prisma/schema.prisma:630-642`                                              |
| `Enrollment`     | `userId+courseId` unique, `lastLessonId` (resume). **Cert đã tách khỏi đây** — xem model `Certificate` và **09-chung-chi**                                      | `prisma/schema.prisma` (model `Enrollment`)                                 |
| `LessonProgress` | `userId+lessonId` unique, `status` (`IN_PROGRESS`\|`COMPLETED` — **không có `NOT_STARTED` trong enum**, đó là giá trị suy ra ở tầng đọc khi thiếu row), `score` | `prisma/schema.prisma:575-592`, enum `ProgressStatus` tại `266-271`         |
| `QuizAttempt`    | `score`, `passed` — lịch sử mỗi lần nộp quiz (dùng cho `quiz_retries`, xem 06)                                                                                  | `prisma/schema.prisma:594-607`                                              |

**Lưu ý khác biệt với `docs/enrollment.md`:** doc gốc mô tả `Enrollment` chỉ có `id/userId/courseId/enrolledAt/lastLessonId`. Bản demo cũ từng thêm `certUrl`/`certIssuedAt` (Phase 9/D-46), nhưng **hệ thống chứng chỉ đã được làm lại (D-124)**: hai cột đó đã bị bỏ, cert nay là model riêng `Certificate` (xem **09-chung-chi**). `ProgressStatus` cũng không có giá trị `NOT_STARTED` như doc ngụ ý ở bảng "Điều khiển UI" — `NOT_STARTED` chỉ là default suy ra khi không tìm thấy `LessonProgress` row (`src/utils/get-course-player.ts:159`), không phải giá trị lưu trong DB.

## Luồng xử lý chính

### 4.1 Ghi danh thủ công (public course, có giới hạn sức chứa theo tier giáo viên)

```mermaid
sequenceDiagram
  participant U as Học viên (browser)
  participant API as POST /api/courses/[id]/enroll
  participant CA as getCourseViewAccess()
  participant DB as Postgres (transaction Serializable)

  U->>API: click "Ghi danh khoá học"
  API->>CA: kiểm tra visibility + invite + enrolled hiện có
  CA-->>API: canView?
  alt Không xem được (DRAFT không phải owner, hoặc PRIVATE chưa được mời)
    API-->>U: 404 Course not found
  else Đã có Enrollment (re-enroll) HOẶC là owner/admin
    API->>DB: enrollment.upsert() (không giới hạn)
    API-->>U: 201 Enrollment
  else Lần đầu ghi danh, không phải owner/admin
    API->>DB: resolve effectiveTier(owner) → limit = getLimitForTier(tier, max_students_per_course)
    API->>DB: transaction Serializable: count enrollments hiện tại
    alt count >= limit
      DB-->>API: null (rollback)
      API-->>U: 403 "This class has reached its capacity"
    else còn chỗ
      DB->>DB: create Enrollment
      API-->>U: 201 Enrollment
    end
  end
```

Các bước, theo file:dòng:

1. `POST /api/courses/[id]/enroll` — `src/app/api/courses/[id]/enroll/route.ts:19` — `requireAuth` lấy `user`.
2. `getCourseViewAccess(courseId, user)` — `src/lib/course-access.ts:105` — trả `canView` dựa trên `canViewCourse()` (`src/lib/course-access.ts:20`): PUBLIC → ai cũng xem; DRAFT → chỉ owner/admin; PRIVATE → owner/admin, email có trong `CourseInvite`, hoặc đã có `Enrollment`.
3. Nếu chưa có `Enrollment` và người ghi danh không phải owner/admin → tính `effectiveTier` của **chủ khoá học** (`src/lib/subscription-core.ts:55`, coi tier hết hạn = free) rồi lấy hạn mức qua `getLimitForTier(ownerTier, FEATURES.MAX_STUDENTS_PER_COURSE)` (`src/lib/entitlements.ts:115`).
4. Đếm + tạo trong 1 transaction `isolationLevel: "Serializable"` (`src/app/api/courses/[id]/enroll/route.ts:59-69`) để hai request ghi danh đồng thời không cùng vượt hạn mức (race condition).
5. Vượt hạn mức → `403 "This class has reached its capacity"` (plain 403, không phải `FEATURE_LOCKED` — học viên không sửa được gói của giáo viên nên không có upsell).
6. Owner/admin/re-enroll → `prisma.enrollment.upsert` không giới hạn (`src/app/api/courses/[id]/enroll/route.ts:76-81`).

### 4.2 Auto-enroll khi mở bài học / khi hoàn thành bài học

```mermaid
flowchart TD
  A[User mở 1 lesson] --> B["POST /api/lessons/[id]/resume"]
  B --> C{getLessonGate: canView && !locked?}
  C -- không --> D["404 / 403"]
  C -- có, nhưng isOwnerOrAdmin --> E["200 tracked:false — KHÔNG enroll"]
  C -- có, là học viên thường --> F["enrollment.upsert lastLessonId=lessonId"]

  G[User bấm Đánh dấu hoàn thành] --> H["POST /api/lessons/[id]/progress"]
  H --> I{getLessonGate + validate}
  I -- QUIZ && status=COMPLETED --> J["400 — quiz phải nộp qua quiz/submit"]
  I -- hợp lệ --> K["$transaction: upsert LessonProgress + upsert Enrollment(lastLessonId)"]
  K --> L{status == COMPLETED?}
  L -- có --> M["checkAndIssueCert(userId, courseId)"]
  L -- không --> N[Trả progress]
```

1. `src/app/api/lessons/[id]/resume/route.ts:17` — gọi `getLessonGate()` (`src/lib/course-access.ts:139`), nếu `gate.isOwnerOrAdmin` thì **không** auto-enroll (owner/admin xem preview khoá của mình không bị tính là học viên) — `src/app/api/lessons/[id]/resume/route.ts:26`.
2. `src/app/api/lessons/[id]/progress/route.ts:17` — chặn client tự khai `status: COMPLETED` cho lesson `QUIZ` (phải qua `quiz/submit` để tránh bỏ qua chấm điểm/`passingScore`/giới hạn `quiz_retries`) — dòng 33-34.
3. Ghi `LessonProgress` + cập nhật `Enrollment.lastLessonId` atomic trong 1 `$transaction` (`src/app/api/lessons/[id]/progress/route.ts:40-54`).
4. Nếu `status === COMPLETED` → gọi `checkAndIssueCert(user.id, courseId)` (`src/lib/cert-service.ts:43`) — ngoài kiểm tra 100% lesson bắt buộc (`optional: false`) còn thêm guard: khoá đã bật cert + chủ khoá còn tier Ultra; nếu đủ thì tạo bản ghi `Certificate` (snapshot + mã công khai), sinh PDF, upload R2, gửi thông báo TRANSACTIONAL. Idempotent (return sớm nếu đã có `Certificate`). Chi tiết đầy đủ ở **09-chung-chi**.

### 4.3 Module gating (mật khẩu / lịch) — tách khỏi logic ghi danh

`computeModuleLock()` (`src/lib/module-gating.ts:20`) là hàm thuần (pure), nhận `passwordHash`, `availableFrom/Until`, `isUnlocked` (đã có `ModuleUnlock` row chưa), `isOwnerOrAdmin`:

- Owner/admin → luôn `locked: false` (bypass mọi gating, dùng để preview/soạn bài).
- `availableFrom` trong tương lai → lock, `reasons: ["schedule_before"]`.
- `availableUntil` đã qua → lock, `reasons: ["schedule_after"]`.
- Có `passwordHash` mà chưa `isUnlocked` → lock, thêm `"password"`.
- Các lý do **cộng dồn** (mảng `reasons`), không loại trừ nhau — một module có thể vừa khoá lịch vừa khoá mật khẩu.

Mở khoá mật khẩu: `POST /api/modules/[id]/unlock` (`src/app/api/modules/[id]/unlock/route.ts:19`) — rate-limit 10 lần/5 phút theo `user.id:moduleId` (`enforceRateLimit`, dòng 26-30), so mật khẩu bằng `verifyModulePassword` (timing-safe + scrypt), rồi `moduleUnlock.upsert` (idempotent). **Không có endpoint "mở khoá theo lịch"** — lịch chỉ được kiểm tra read-only trong `computeModuleLock`, không có unlock record; qua mốc thời gian là tự mở, không qua được thì không có cách bypass (trừ owner/admin).

`getLessonGate()` (`src/lib/course-access.ts:139`) gộp cả 2 tầng gating (course-level `canView` + module-level `lock`) cho 1 lesson, dùng chung bởi route `resume`, `progress`, và content route đọc R2.

### 4.3b Khoá gộp 3 tầng: chương → nhóm → bài (D-410)

Mật khẩu + lịch không chỉ ở `Module` mà cả `Section` (nhóm) và `Lesson` (bài): mỗi tầng có `passwordHash`, `availableFrom`, `availableUntil` (nullable) và bảng mở khoá riêng — `ModuleUnlock` (`prisma/schema.prisma:1507`), `SectionUnlock` (`:1521`), `LessonUnlock` (`:1535`), mỗi bảng unique `(đích, userId)` và cascade.

- **Hàm tính**: `computeAccessLock()` (`src/lib/module-gating.ts:118`) nhận danh sách tầng ngoài → trong (dựng bằng `lessonLockTiers()`, `:100`), gọi `computeModuleLock()` cho từng tầng và trả tầng **ngoài cùng** đang khoá, kèm `scope` + `targetId` để UI biết gọi route mở khoá nào. Bài khoá khi **bất kỳ** tầng nào khoá; mở chương **không** mở nhóm (id đã mở của cả ba loại cùng nằm trong một `Set`, cuid không trùng giữa các bảng).
- **Điểm chặn phía server**: `getLessonGate()` (`src/lib/course-access.ts:317`) trả `lock: AccessLock` — 16 route lesson dùng nó nên được bảo vệ mà không phải sửa từng route. `loadUnlockedIds()` (`:279`) gộp ba bảng unlock + cookie mô phỏng cho các nơi tính hàng loạt (player, guest-progress). **Chỗ đọc R2 trực tiếp** `src/app/courses/[slug]/learn/page.tsx` không đi qua `getLessonGate` nên tự kiểm `current.lesson.lock`.
- **Mở khoá**: `POST /api/{modules|sections|lessons}/[id]/unlock` là ba route mỏng gọi `handleUnlock()` (`src/lib/access-unlock.ts:72`) — cùng rate-limit 10 lần/5 phút, cùng nhánh mô phỏng (`?simulate=1`, cookie phiên, không ghi DB).
- **Ghi cấu hình**: `resolveLockWrite()` (`src/lib/access-lock-write.ts`) dùng chung cho chương/nhóm/bài; cổng `module_access_lock` tính trên tier **chủ khoá**, chỉ khi **bật** (đặt mật khẩu mới, hoặc mốc lịch từ null sang có giá trị) — gỡ khoá không bao giờ bị gác.
- **Không lộ hash**: mọi response của nhóm/bài đi qua `serializeLockable()` (`src/utils/get-course.ts`) → `hasPassword`, không `passwordHash`.
- **Phần phụ**: "đặt lại tiến độ" xoá cả ba bảng unlock; backup mang các cột khoá (optional cho file cũ); chuyển quyền sở hữu đếm khoá ở cả ba tầng vào `hasModuleLock`.

Không làm: điều kiện "phải hoàn thành X trước" (owner bỏ hẳn, 2026-10-07).

### 4.3c Lịch / mật khẩu theo lớp (D-432, pha 3 đợt 2)

Mỗi lớp `MANAGED` có thể ghi đè cửa sổ mở/đóng, hạn nộp bài tập và mật khẩu của từng chương / nhóm / bài — model `ClassScheduleOverride` (`prisma/schema.prisma:1374`). Ba cờ `*Set` (`windowSet` / `dueSet` / `passwordSet`) phân biệt **kế thừa khoá** / **đặt riêng** / **bỏ cho lớp này** (Cách C; đảo offset S3 của spec gốc).

- **Áp dụng lúc đọc**: `loadViewerOverrides()` (`src/lib/class-schedule.ts:24`) — staff / khách / học tự do (`OPEN`) nhận `NO_OVERRIDES`; học viên trong lớp `MANAGED` nhận map ghi đè của lớp đó. `lessonLockTiers(…, overrides)` (`src/lib/module-gating.ts:105`) bắt buộc tham số thứ hai; `getLessonGate()` (`src/lib/course-access.ts:324`) trả thêm `lessonOverride` để hạn nộp đi qua `resolveDueAt()` (`src/lib/class-schedule-core.ts:78`).
- **Ghi**: `PUT /api/classes/[id]/schedule/[scope]/[targetId]` + `POST …/schedule/shift` (`src/app/api/classes/[id]/schedule/**`) — cùng RBAC `update`/`class` như roster; UI tab **Lịch lớp** (`src/app/teach/classroom/[courseId]/schedule/`).
- **Cổng gói**: bật cửa sổ / mật khẩu riêng đo trên tier **chủ khoá** (`module_access_lock`, D-219); hạn nộp không bị gác; đường gỡ / kế thừa không bị gác.

### 4.4 Tính % tiến độ khoá học

`getCoursePlayerData()` (`src/utils/get-course-player.ts:81`) — không có bảng "progress %" riêng, tính runtime mỗi lần load player:

1. Lấy toàn bộ `lessons` của khoá + `lessonProgress` của user (`src/utils/get-course-player.ts:127-140`).
2. Duyệt từng lesson, `total += 1`, nếu `progressByLesson.get(id) === "COMPLETED"` thì `completed += 1`, đồng thời gom theo `type` (READING/VIDEO/QUIZ/DISCUSSION) vào `byType` cho progress popover (`src/utils/get-course-player.ts:157-182`).
3. Trả `progress.total`/`progress.completed`/`progress.byType` — client tự chia để ra %.

## Điểm vào API / route liên quan

| Method | Path                                     | File                                                        | Mô tả                                                                                                          |
| ------ | ---------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| POST   | `/api/courses/[id]/enroll`               | `src/app/api/courses/[id]/enroll/route.ts:19`               | Ghi danh thủ công; áp `max_students_per_course` cho lần ghi danh đầu tiên (không áp cho owner/admin/re-enroll) |
| GET    | `/api/courses/[id]/invites`              | `src/app/api/courses/[id]/invites/route.ts:19`              | Danh sách email đã mời (PRIVATE course) — owner/admin only                                                     |
| POST   | `/api/courses/[id]/invites`              | `src/app/api/courses/[id]/invites/route.ts:39`              | Thêm email vào allowlist (idempotent), gửi notification nếu email đã có tài khoản                              |
| DELETE | `/api/courses/[id]/invites/[inviteId]`   | `src/app/api/courses/[id]/invites/[inviteId]/route.ts:15`   | Thu hồi 1 lời mời (không thu hồi enrollment đã có)                                                             |
| POST   | `/api/modules/[id]/unlock`               | `src/app/api/modules/[id]/unlock/route.ts:19`               | Xác thực mật khẩu module → tạo `ModuleUnlock`                                                                  |
| POST   | `/api/sections/[id]/unlock`              | `src/app/api/sections/[id]/unlock/route.ts`                 | Mật khẩu nhóm → tạo `SectionUnlock` (D-410, qua `handleUnlock`)                                                |
| POST   | `/api/lessons/[id]/unlock`               | `src/app/api/lessons/[id]/unlock/route.ts`                  | Mật khẩu bài → tạo `LessonUnlock` (D-410, qua `handleUnlock`)                                                  |
| POST   | `/api/lessons/[id]/resume`               | `src/app/api/lessons/[id]/resume/route.ts:17`               | Auto-enroll nhẹ + cập nhật `lastLessonId` khi mở bài                                                           |
| POST   | `/api/lessons/[id]/progress`             | `src/app/api/lessons/[id]/progress/route.ts:17`             | Ghi `LessonProgress`, auto-enroll, trigger cấp chứng chỉ                                                       |
| GET    | `/api/account/courses`                   | `src/app/api/account/courses/route.ts:12`                   | Danh sách khoá đã ghi danh + trạng thái chứng chỉ (tab Certificates/`/account`)                                |
| POST   | `/api/admin/courses/[id]/reset-progress` | `src/app/api/admin/courses/[id]/reset-progress/route.ts:17` | Admin xoá `LessonProgress` (giữ nguyên `Enrollment`), scope theo `userId`/`lessonId`                           |

## Best practice đã áp dụng

- **Tách 2 luồng ghi danh** (public tự-serve vs private cần mời) thay vì gộp logic: `canViewCourse()` là single source of truth cho "xem được không", còn "ghi danh được không" (giới hạn sức chứa) là một lớp kiểm tra riêng chỉ áp cho lần đầu — tránh một hàm khổng lồ vừa lo access vừa lo capacity vừa lo owner-bypass.
- **Giới hạn tài nguyên gắn với tier của bên sở hữu tài nguyên (giáo viên), không phải người dùng cuối** (`max_students_per_course` đọc từ `course.owner.tier`, không phải `enroller.tier`) — đúng mô hình SaaS multi-tenant: hạn mức là chi phí vận hành của giáo viên (server, chấm bài, hỗ trợ), không phải hạn chế lên học viên; vì vậy trả `403` thẳng thay vì `FEATURE_LOCKED` (học viên không có nút "nâng cấp" nào giải quyết được giới hạn của người khác).
- **Đếm + tạo trong transaction `Serializable`** (`src/app/api/courses/[id]/enroll/route.ts:59-69`) để chống race condition khi nhiều học viên ghi danh đồng thời cùng lúc lớp còn 1 chỗ trống — nếu chỉ `count` rồi `create` riêng lẻ (không transaction) sẽ có thể vượt hạn mức.
- **Module gating tách hoàn toàn khỏi Enrollment**: `computeModuleLock()` là hàm thuần, không đụng DB, dễ test và dễ thêm cơ chế khoá mới (vd: theo tier, theo hoàn thành module trước) mà không phải sửa luồng ghi danh.
- **Enrollment ≠ Progress**: reset tiến độ chỉ xoá `LessonProgress`, giữ `Enrollment` — cho phép học lại từ đầu mà không mất lịch sử "đã từng ghi danh"/ngày ghi danh gốc.
- **Idempotent bằng `upsert`** ở mọi điểm ghi (`enroll` owner/re-enroll, `resume`, `progress`, `unlock`, `invite`) — an toàn khi client retry do mất mạng, không tạo bản ghi trùng.
- **Owner/admin không bị auto-enroll** khi preview khoá của chính mình (`gate.isOwnerOrAdmin` check ở `resume/route.ts:26`) — tránh làm nhiễu số liệu học viên thật.
- **Cấp chứng chỉ không tin dữ liệu client**: `isCourseComplete()` luôn đếm lại từ `LessonProgress` trên server (`src/lib/cert-service.ts:26-50`), và lỗi khi sinh PDF/upload bị nuốt (`try/catch`, không throw) để không làm hỏng response ghi tiến độ chính (`src/lib/cert-service.ts:106-110`).

## Rủi ro / lưu ý khi mở rộng hoặc tự xây lại

- **Thu hồi truy cập PRIVATE course chưa có UI/API**: xoá `CourseInvite` không tước quyền xem nếu người đó đã có `Enrollment` (vì `canViewCourse` chấp nhận `invited OR enrolled`). Muốn thu hồi hoàn toàn phải xoá `Enrollment` thủ công — hiện chưa có endpoint cho việc này (khớp với gotcha đã ghi trong `docs/enrollment.md`, vẫn đúng ở code hiện tại).
- **UI không xử lý lỗi 403 khi vượt hạn mức**: `LessonActions.tsx` gọi `fetch(...)` rồi `router.refresh()` ngay mà **không kiểm tra `res.ok`** (`src/app/courses/components/LessonActions.tsx:67-75`) — nếu enroll trả về 403 (lớp đầy), UI không hiển thị thông báo lỗi nào cho học viên, nút "Ghi danh" vẫn còn nguyên như chưa có gì xảy ra. Cần vá nếu triển khai thật.
- **`CourseInvite` không có hạn hết hạn** (không có field `expiresAt` trong schema) — một lời mời tồn tại vĩnh viễn cho đến khi bị `DELETE` thủ công. Nếu cần invite có TTL (như link mời thông thường) phải tự thêm field và logic lọc.
- **Không phải "mã mời" (code) mà là allowlist theo email** — khác với mô hình "invite code" phổ biến (1 chuỗi ngẫu nhiên dùng chung/one-time). Ưu điểm: không cần phân phối code, người được mời tự nhận ra khi đăng nhập đúng email; nhược điểm: không mời được người không có email cố định trước, và không thể mời "bất kỳ ai có link" (không có cơ chế share-link).
- **Race condition giữa `resume` và `progress`**: cả hai đều `upsert` riêng `Enrollment.lastLessonId` — không xung đột dữ liệu (cùng field, upsert cuối thắng) nhưng thứ tự network không đảm bảo nếu user click rất nhanh giữa 2 bài; chấp nhận được vì đây chỉ là con trỏ "resume", không phải nguồn sự thật cho tiến độ.
- **`isCourseComplete` không tính optional lessons** — nếu một khoá chỉ toàn lesson optional (`requiredTotal === 0`), hàm trả `false` vĩnh viễn, chứng chỉ không bao giờ được cấp. Cần lưu ý khi thiết kế khoá học toàn bài tuỳ chọn.
- **Giới hạn sức chứa chỉ áp dụng cho học viên tự ghi danh (route `enroll`)** — không áp dụng khi admin thêm học viên qua kênh khác (nếu sau này có bulk-invite/bulk-enroll admin) — cần nhớ bọc lại kiểm tra hạn mức ở bất kỳ đường ghi `Enrollment` mới nào, vì nó không nằm trong 1 hàm dùng chung mà lặp lại logic tại chỗ (`src/app/api/courses/[id]/enroll/route.ts:38-73`).
- **`getLessonGate`/`getCourseViewAccess` chạy N+1 tiềm ẩn** nếu gọi lặp trong vòng lặp (mỗi hàm tự query course+invites+enrollments) — dùng đúng chỗ (per-request, 1 lesson/course) là ổn, nhưng đừng gọi trong loop nhiều lesson (dùng `getCoursePlayerData` cho case liệt kê nhiều lesson thay vì gọi `getLessonGate` lặp lại).

## Tham chiếu chéo

- `01-co-so-du-lieu.md` — toàn bộ model/enum liên quan (`Enrollment`, `CourseInvite`, `ModuleUnlock`, `LessonProgress`, `Visibility`).
- `02-xac-thuc` — cách `requireAuth`/`user` (`viewer`) được resolve trước khi vào các hàm access-control ở đây.
- `03-phan-quyen-rbac` — `requirePermission` bảo vệ route tạo/xoá `CourseInvite` (owner/admin only).
- `06-goi-cuoc-va-tinh-nang.md` — chi tiết `FEATURES.MAX_STUDENTS_PER_COURSE`, `resolveValue`, `getLimitForTier`, và vì sao đây là numeric feature thay vì boolean.
- `docs/enrollment.md` — tài liệu gốc (tiếng Việt), là nguồn tham chiếu ban đầu cho luồng ghi danh cơ bản; đã đối chiếu và bổ sung ở trên phần **certificate (D-46)**, **giới hạn sức chứa theo tier (Phase 2 feature gating)**, và **quiz completion bị chặn ở route progress** — các phần này chưa có trong bản `docs/enrollment.md` (cập nhật lần cuối 2026-06-24).
- `docs/learning-platform-redesign.md` — Decision Log D-41 (visibility), D-39 (Section), D-46 (chứng chỉ).
