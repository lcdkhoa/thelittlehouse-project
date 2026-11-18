# 📋 Course Enrollment — Feature Reference

> **Rà 2026-11-16 (D-455) — file viết trước epic Lớp học; các điểm sau đã đổi:**
>
> - Ghi danh gắn với **lớp**: `POST /api/courses/[id]/enroll` gọi `getOrCreateOpenClass` để đưa học viên vào lớp `OPEN` của khoá; sức chứa tính theo ghế của lớp `MANAGED` (D-288). Mô hình: `learning-platform-redesign.md` §1.3.
> - Vai `teacher` **không** ghi danh được (`assertLearner`, D-150).
> - `canViewCourse()` không còn được export. Dùng `canViewOverview` / `canViewContent` / `getCourseViewAccess` / `getLessonGate` trong `src/lib/course-access.ts`.
> - Luật phân quyền: skill `rbac`. Phần còn lại của file chưa được đối chiếu lại từng dòng.

> **Trạng thái:** Living document. Cập nhật mỗi khi có thay đổi liên quan đến Enrollment.
> Xem thêm: Decision Log D-41 (visibility), D-35 (preview), D-42 (admin) trong [`learning-platform-redesign.md`](./learning-platform-redesign.md).

---

## 1. Mô hình dữ liệu

Bảng `enrollments` trong Postgres (quản lý qua Prisma):

| Cột            | Kiểu     | Mô tả                                                        |
| -------------- | -------- | ------------------------------------------------------------ |
| `id`           | cuid     | PK                                                           |
| `userId`       | string   | FK → `users.id`                                              |
| `courseId`     | string   | FK → `courses.id`                                            |
| `enrolledAt`   | DateTime | Thời điểm ghi danh lần đầu                                   |
| `lastLessonId` | string?  | Resume pointer — bài học cuối người dùng đang học (nullable) |

**Constraint:** `@@unique([userId, courseId])` — mỗi user chỉ có một enrollment trên mỗi course.

---

## 2. Các cách tạo Enrollment

Tất cả đều dùng `prisma.enrollment.upsert` (idempotent — ghi danh nhiều lần không tạo bản ghi trùng).

### 2.1 Thủ công — nút "Ghi danh khoá học"

- **Trigger:** User nhấn nút "Ghi danh khoá học" trong player.
- **Component:** `src/app/courses/components/LessonActions.tsx` — hàm `enroll()`
- **API:** `POST /api/courses/[id]/enroll` → `src/app/api/courses/[id]/enroll/route.ts`
- **Logic:** Kiểm tra `getCourseViewAccess()` → upsert enrollment → trả về bản ghi.
- **Điều kiện hiển thị nút:** `!enrolled && !preview` (ẩn khi đã ghi danh hoặc đang xem preview).

### 2.2 Auto-enroll khi mark complete

- **Trigger:** User nhấn "Đánh dấu hoàn thành" (hoặc quiz tự submit).
- **API:** `POST /api/lessons/[id]/progress` → `src/app/api/lessons/[id]/progress/route.ts`
- **Logic:** Dùng `prisma.$transaction([upsert LessonProgress, upsert Enrollment])` — atomic.
  Vừa ghi tiến độ vừa auto-enroll (nếu chưa có) và cập nhật `lastLessonId`.

### 2.3 Auto-enroll khi mở bài học (resume tracking)

- **Trigger:** User mở xem bất kỳ bài học nào.
- **API:** `POST /api/lessons/[id]/resume` → `src/app/api/lessons/[id]/resume/route.ts`
- **Logic:** Lightweight — chỉ upsert Enrollment + cập nhật `lastLessonId`. Không tạo LessonProgress.
- **Ngoại lệ:** Owner/Admin xem khóa học của mình **không bị auto-enroll** (cờ `gate.isOwnerOrAdmin`).

---

## 3. Vai trò trong hệ thống

### 3.1 Kiểm soát truy cập (Access Control)

Hàm trung tâm: `canViewCourse()` trong `src/lib/course-access.ts`.

```
PUBLIC  → bất kỳ ai
DRAFT   → owner / admin
PRIVATE → owner / admin / invited email / enrolled learner  ← enrollment mở khóa
```

`enrolled` được truyền vào `canViewCourse()` như một trong ba điều kiện để xem khóa PRIVATE.
Mirrored trong `courseListWhere()` (`src/utils/get-course.ts`) cho query listing.

### 3.2 Resume / "Tiếp tục học"

`Enrollment.lastLessonId` → được đọc trong `getCoursePlayerData()` (`src/utils/get-course-player.ts`)
và trả về là `resumeLessonId` → player tự điều hướng user đến đúng bài cuối đã học.

### 3.3 Điều khiển UI trong player

| Trạng thái      | Nút hiển thị                                                                     |
| --------------- | -------------------------------------------------------------------------------- |
| Chưa ghi danh   | **"Ghi danh khoá học"** (outlined) + "Đánh dấu hoàn thành" (nếu không phải quiz) |
| Đã ghi danh     | Chỉ hiện **"Đánh dấu hoàn thành"** / "Đã hoàn thành"                             |
| Preview (owner) | Không hiện nút ghi danh; mark-complete chỉ lưu local state, không gọi API        |

### 3.4 Progress tracking

Enrollment là prerequisite để LessonProgress có ý nghĩa. Hai bảng phối hợp:

- `enrollments.lastLessonId` → "đang ở đâu"
- `lesson_progress.status` → "đã làm gì" (`NOT_STARTED` / `IN_PROGRESS` / `COMPLETED`)

Reset tiến độ (admin action) **chỉ xóa `LessonProgress`, giữ nguyên Enrollment**
(xem `POST /api/admin/courses/[id]/reset-progress`).

### 3.5 Quản trị (Admin)

- Trang `/admin/courses/[id]` hiển thị danh sách học viên đã ghi danh + `enrolledAt`.
- Union với `LessonProgress` để phòng edge case có progress nhưng chưa có enrollment.

### 3.6 Analytics

- GA4 event `course_enroll` fire qua `trackCourseEnroll()` trong `src/components/Analytic/utils.ts`.
- Event type: `GA4Event.COURSE_ENROLL` trong `src/components/Analytic/types.ts`.
- Chỉ fire khi ghi danh **thủ công** (nhấn nút); auto-enroll không fire event.

### 3.7 Account / Communication Preferences

- `GET /api/account/courses` → `src/app/api/account/courses/route.ts`
  Trả về danh sách khóa học đã ghi danh (dùng trong tab Communication Preferences `/account`).
- Empty state khi chưa ghi danh khóa nào: "Bạn chưa ghi danh khóa học nào."

---

## 4. Luồng hoàn chỉnh (Happy Path)

```
User chưa ghi danh, vào /courses/<slug>
  │
  ├─ getCoursePlayerData()       → enrolled = false, resumeLessonId = null
  │
  ├─ LessonActions render        → hiện nút "Ghi danh khoá học"
  │
  ├─ User click "Ghi danh"
  │   └─ POST /api/courses/<id>/enroll
  │       ├─ getCourseViewAccess() — kiểm tra quyền xem
  │       └─ enrollment.upsert()
  │
  ├─ router.refresh()            → server re-render
  │   └─ getCoursePlayerData()   → enrolled = true
  │
  ├─ LessonActions render        → nút "Ghi danh" biến mất
  │
  ├─ User mở bài học
  │   └─ POST /api/lessons/<id>/resume
  │       └─ enrollment.upsert({ lastLessonId })   ← resume pointer cập nhật
  │
  └─ User mark complete
      └─ POST /api/lessons/<id>/progress
          ├─ lessonProgress.upsert({ status: COMPLETED })
          └─ enrollment.upsert({ lastLessonId })   ← atomic trong $transaction
```

---

## 5. Các file liên quan

| File                                           | Vai trò                                      |
| ---------------------------------------------- | -------------------------------------------- |
| `src/app/api/courses/[id]/enroll/route.ts`     | API endpoint ghi danh thủ công               |
| `src/app/api/lessons/[id]/progress/route.ts`   | Auto-enroll khi mark complete                |
| `src/app/api/lessons/[id]/resume/route.ts`     | Auto-enroll + resume pointer khi mở bài      |
| `src/app/api/account/courses/route.ts`         | Danh sách khóa học đã ghi danh               |
| `src/app/courses/components/LessonActions.tsx` | UI nút ghi danh / mark complete              |
| `src/lib/course-access.ts`                     | `canViewCourse()` — access control trung tâm |
| `src/utils/get-course-player.ts`               | Đọc enrollment + resumeLessonId cho player   |
| `src/components/Analytic/utils.ts`             | `trackCourseEnroll()` — GA4 event            |

---

## 6. Lưu ý quan trọng / Gotchas

> **[IMPORTANT] Preview mode:** Owner/Admin có thể xem khóa học mà KHÔNG bị enroll.
> Kiểm tra `gate.isOwnerOrAdmin` trong `resume/route.ts` trước khi upsert.

> **[WARNING] Enrollment ≠ Progress:** Reset tiến độ admin chỉ xóa `LessonProgress`,
> enrollment vẫn còn. Đừng dùng `enrollment` để kiểm tra xem user đã làm bài hay chưa —
> dùng `lessonProgress.status`.

> **[NOTE] Upsert idempotent:** Tất cả các con đường đều dùng `upsert`. Gọi nhiều lần
> không tạo bản ghi trùng — an toàn khi retry.

> **[NOTE] PRIVATE course — thu hồi truy cập:** Sau khi enroll, user được giữ quyền xem
> dù invite bị thu hồi (vì `canViewCourse` check `enrolled` OR `invited`). Để thu hồi hoàn
> toàn cần xóa enrollment thủ công — **chưa có UI/API** cho thao tác này (tính đến 2026-06-24).

---

_Cập nhật lần cuối: 2026-06-24. Xem D-68 trong [`learning-platform-redesign.md`](./learning-platform-redesign.md) để biết ngữ cảnh ban đầu._
