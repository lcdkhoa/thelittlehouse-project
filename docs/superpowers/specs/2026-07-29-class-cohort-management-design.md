# Quản lý Lớp học (Class/Cohort) — thiết kế

**Ngày:** 2026-07-29
**Trạng thái:** Thiết kế đã chốt, chưa triển khai
**Thay thế:** trục tính phí `max_active_students` theo cửa sổ 30 ngày (D-269 → D-272)

**Pha 3 (2026-10-29):** xem `2026-10-29-class-phase3-multi-class-schedule-design.md` — thay Đ6/§3.4/§4 (lịch tương đối) bằng ghi đè theo lớp; Đ10 đã bị D-307 rút lại.

---

## 1. Vấn đề

### 1.1 Trần sĩ số hiện tại đo sai thứ

`max_students_per_course` đếm **thô số hàng `Enrollment` của một khóa**
(`src/app/api/courses/[id]/enroll/route.ts:104`) — không lọc theo tiến độ, không lọc theo
hoạt động, không lọc theo trạng thái hoàn thành. Học viên đã học xong 100%, nhận chứng chỉ,
hai năm không đăng nhập vẫn **chiếm một chỗ vĩnh viễn**. Đây là con số **tích luỹ**, không
bao giờ giảm trừ khi xoá hàng `Enrollment`.

Hệ quả: dạy cùng một khóa cho kỳ học thứ hai là chạm trần, dù lớp thật vẫn nhỏ. Đường thoát
duy nhất hiện có là gỡ từng học viên một qua `RemoveStudentButton`
(`src/app/teach/classroom/[courseId]/students/RemoveStudentButton.tsx:48`) — 40 lần bấm cho
một lớp 40 em.

### 1.2 Cửa sổ 30 ngày cũng sai, theo hướng ngược lại

`max_active_students` (D-272) đếm distinct học viên có `LessonProgress` được chạm trong 30
ngày (`src/lib/usage-metering.ts:36`, `ACTIVE_WINDOW_DAYS = 30`). Nhưng **độ dài khóa học
không cố định**:

| Khóa           | Cửa sổ 30 ngày gây ra                                                                                                            |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| APTIS 4 tháng  | Học viên nghỉ ôn thi 5 tuần → biến mất khỏi số đếm dù vẫn là học sinh của lớp. Số ghế nhảy loạn, giáo viên không giải thích được |
| Cấp tốc 1 tuần | Học 7 ngày nhưng chiếm ghế 30 ngày → đếm dư ~4 lần                                                                               |

Không có con số nào (30/45/60) đúng cho cả hai. **Tham số thời gian là sai lầm gốc** — thứ
quyết định "em này còn là học sinh của tôi không" là **giáo viên**, không phải đồng hồ.

### 1.3 Toàn bộ lịch trong hệ thống là ngày tuyệt đối

- `Module.availableFrom / availableUntil` — ngày cố định, dùng chung mọi học viên
  (`src/lib/module-gating.ts:43-44`)
- `Assignment.dueAt` — ngày cố định, dùng chung
- `LiveSession.startsAt` — ngày cố định, dùng chung

`Course` **không có** trường ngày nào (không có ngày khai giảng, không có kỳ học).

Hệ quả: mở lại khóa cho kỳ sau phải sửa tay từng module + từng hạn nộp (khóa APTIS 12
module + 20 bài tập = ~32 ngày phải nhập lại). **Đây là lý do thật khiến giáo viên đi clone
khóa**, nặng hơn cả chuyện trần sĩ số. Và hai lớp song song cùng giáo trình (lớp sáng /
lớp tối) là bất khả thi.

### 1.4 Lỗ hổng đang mở: lời mời cho xem toàn bộ nội dung

`canViewCourse` cho người **được mời** xem trọn khóa `PRIVATE` mà **không cần ghi danh**
(`src/lib/course-access.ts:29`, và `getLessonGate` dùng cùng luật `:258-261`). Mời 200 email
= 200 người học, chiếm **0 ghế**. Mọi hàng rào sức chứa hiện tại **lách được hoàn toàn bằng
lời mời**.

### 1.5 Giáo viên không thể tự thêm học sinh

`CourseInvite` chỉ là danh sách email được phép (`prisma/schema.prisma:577-589`, không có
trạng thái chấp nhận). `Enrollment` **chỉ được tạo từ session của chính học viên**
(`enroll/route.ts:107`, `userId: user.id`). Giáo viên cầm danh sách lớp 40 em không nhập
vào được.

---

## 2. Định hướng đã chốt

Nền tảng đi theo **mô hình Moodle/LMS** (giáo viên quản lý lớp chặt), **không** theo mô hình
MOOC/Coursera. Sản phẩm thực tế đã đi hướng này từ lâu — `RosterTable`, `GradingQueue`,
`FallingBehindPanel`, `StudentJourney`, sổ điểm đều là công cụ quản lý lớp; trần đếm-ghi-danh
-tích-luỹ là mảnh Coursera cuối cùng còn sót lại.

### Các quyết định nền

| #   | Quyết định                                                                                                                                                                                   |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Đ1  | `Course` = **giáo trình**. Thêm đối tượng `Class` = **lớp** (roster riêng, lịch riêng, sổ điểm riêng). Một giáo trình → nhiều lớp                                                            |
| Đ2  | Mỗi khóa **luôn** có đúng một lớp `OPEN` (học tự do) sinh tự động, cộng 0..n lớp `MANAGED` do giáo viên tạo. Mọi `Enrollment` thuộc đúng một lớp                                             |
| Đ3  | **Tiền gắn với DỊCH VỤ, không gắn với VISIBILITY.** Học viên tự học không tốn ghế; học viên trong lớp quản lý tốn 1 ghế. Công khai hay riêng tư là chuyện nội dung, không liên quan tính phí |
| Đ4  | **Bỏ mọi tham số thời gian khỏi công thức tính ghế.** Ghế = số học viên trong các lớp MANAGED đang mở                                                                                        |
| Đ5  | Trần **chặn** theo ghế đồng thời; **thêm** một chỉ số lượt cộng dồn chỉ để **hiển thị**, không chặn (phương án (c))                                                                          |
| Đ6  | Lịch: **S3** — giáo trình mang **độ lệch ngày**, lớp mang **ngày khai giảng**, cho phép ghi đè từng mốc ở pha sau                                                                            |
| Đ7  | `Class.scheduleAnchor = CLASS_START \| ENROLLMENT` có ngay từ đầu (mở đường cho lớp ghi danh cuốn chiếu)                                                                                     |
| Đ8  | Kết thúc lớp mặc định = **cho xem lại** (chuyển về lớp OPEN), có tuỳ chọn gỡ hẳn                                                                                                             |
| Đ9  | Học viên tự do **nộp được bài dạng chữ để tự đối chiếu đáp án mẫu**; không tải file, không vào hàng chờ chấm, không có giáo viên chấm                                                        |
| Đ10 | **Khoá module theo lịch chỉ áp dụng cho lớp MANAGED.** Muốn nhỏ giọt nội dung cho cả người tự học thì phải để khóa PRIVATE và mở lớp. Không đảo lại được ở pha sau                           |
| Đ11 | Học lại kỳ sau: thêm hành động **"Đặt lại tiến độ"**, tách riêng khỏi **"đặt lại mốc lịch"** — hai công tắc độc lập                                                                          |
| Đ12 | Kỳ tính lượt cộng dồn = **kỳ thanh toán của gói** (không dùng lại kỳ theo tháng của băng thông)                                                                                              |
| Đ13 | Ngày ship: tài khoản vượt trần **bị chặn ngay** (không ân hạn tự động), bù lại có **cơ chế admin cấp thêm ghế có hạn**                                                                       |

---

## 3. Mô hình dữ liệu

### 3.1 `Class`

```prisma
enum ClassKind      { OPEN MANAGED }
enum ClassStatus    { ACTIVE ENDED }
enum ScheduleAnchor { CLASS_START ENROLLMENT }

model Class {
  id           String         @id @default(cuid())
  courseId     String
  course       Course         @relation(fields: [courseId], references: [id], onDelete: Cascade)
  kind         ClassKind      @default(MANAGED)
  status       ClassStatus    @default(ACTIVE)
  title        String?        // null = lớp OPEN (UI render nhãn i18n, không lưu chuỗi)
  note         String?
  startsAt     DateTime?      // null cho lớp OPEN
  endsAt       DateTime?      // tuỳ chọn, dùng để gợi ý "đến hạn kết thúc"
  anchor       ScheduleAnchor @default(CLASS_START)
  createdById  String?
  enrollments  Enrollment[]
  liveSessions LiveSession[]
  createdAt    DateTime       @default(now())
  updatedAt    DateTime       @updatedAt

  @@index([courseId, status])
  @@map("classes")
  @@schema("littlehouse")
}
```

**Ràng buộc "đúng một lớp OPEN mỗi khóa"** thực hiện bằng `Course.openClassId String? @unique`
(FK trỏ ngược), **không** dùng partial unique index — Prisma không khai báo được partial index
nên sẽ báo drift, còn cột `@unique` thì Prisma biết đầy đủ và tra cứu thẳng không cần quét
`kind`. Đổi lại là FK vòng Course↔Class, phải tạo hai bước trong cùng một transaction.

### 3.2 `Enrollment` — thêm 3 cột

```prisma
classId       String     // NOT NULL (sau pha contract)
class         Class      @relation(fields: [classId], references: [id])
classJoinedAt DateTime   // mốc cho anchor = ENROLLMENT
completedAt   DateTime?  // tốt nghiệp khóa; KHÔNG tham gia công thức ghế
@@index([classId])
```

**Giữ nguyên `@@unique([userId, courseId])`** ⇒ một học viên ở **tối đa một lớp** của một khóa.

`classJoinedAt` nằm trên `Enrollment` (không phải đọc `ClassMembership`) là **có chủ ý**:
`getLessonGate` vốn đã select `enrollments` (`course-access.ts:237`), nên mốc lấy được **không
tốn thêm một lượt đọc nào**. `getLessonGate` bị gọi ở mỗi lần xem bài / ghi tiến độ / phát
video — thêm round-trip ở đó là thêm vào toàn hệ thống.

`completedAt` **đóng băng**: đã set thì không bao giờ xoá, kể cả khi giáo viên thêm bài bắt
buộc mới. Nó **khác** `isCourseComplete` tính động (`src/lib/cert-service.ts:28`) — hai định
nghĩa cùng tồn tại; `completedAt` dùng cho hiển thị/thống kê, `isCourseComplete` dùng cho cấp
chứng chỉ và chặn tự huỷ ghi danh.

`completedAt` được ghi ở **3 nơi**, **độc lập với đường chứng chỉ**: `progress/route.ts:62`,
`quiz/submit/route.ts:259`, `submissions/route.ts:194`. Không được treo vào
`checkAndIssueCert` vì hàm đó early-return khi khóa không bật chứng chỉ hoặc chủ khóa không
đủ tier (`cert-service.ts:56-72`) ⇒ chỉ khóa Ultra có chứng chỉ mới sinh ra người tốt nghiệp,
đúng nhóm khách đang đau (Free/Premium) thì không được gì.

### 3.3 `ClassMembership` — lịch sử, không FK

```prisma
model ClassMembership {
  id        String    @id @default(cuid())
  classId   String    // id trần, KHÔNG quan hệ FK
  courseId  String
  ownerId   String?   // snapshot chủ khóa; nullable vì Course.ownerId là onDelete: SetNull
  userId    String
  joinedAt  DateTime  @default(now())
  leftAt    DateTime?

  @@index([classId, userId])
  @@index([ownerId, joinedAt])
  @@map("class_memberships")
  @@schema("littlehouse")
}
```

Ghi thêm (append-only). **Không có quan hệ FK** — theo đúng tiền lệ `AdminAuditLog`
(`prisma/schema.prisma:591-595`, cố ý denormalized "so entries survive user/course deletion").
Nếu để cascade, xoá lớp là xoá luôn lịch sử tính tiền ⇒ bộ đếm lượt cộng dồn tụt về 0, một
đường lách hợp lệ.

**Phân vai rõ ràng:**

| Bảng                 | Dùng cho                                          |
| -------------------- | ------------------------------------------------- |
| `Enrollment.classId` | **gating + đếm ghế** (ai đang ở đâu ngay lúc này) |
| `ClassMembership`    | **roster, sổ điểm, tính lượt** (ai đã từng ở đâu) |

Roster và sổ điểm **luôn** lấy danh sách từ `ClassMembership`, **không bao giờ** từ
`Enrollment.classId` — nếu không, lớp đã kết thúc (học viên đã chuyển sang OPEN) sẽ có sổ
điểm **rỗng**, giáo viên mất sạch hồ sơ kỳ vừa dạy.

```
lớp ACTIVE → memberships có leftAt IS NULL
lớp ENDED  → toàn bộ memberships của lớp
```

### 3.4 Lịch tương đối

```prisma
enum ScheduleMode { ABSOLUTE RELATIVE }

Module.scheduleMode     ScheduleMode @default(ABSOLUTE)
Module.offsetFromDays   Int?
Module.offsetUntilDays  Int?
Assignment.dueOffsetDays Int?
LiveSession.classId     String?   // THÊM; giữ nguyên courseId
```

**Công tắc `scheduleMode` là bắt buộc, không trộn hai chế độ.** Nếu để ưu tiên từng trường,
một module có `offsetFromDays` mới nhưng còn `availableUntil` cũ đã qua sẽ **khoá vĩnh viễn**
mà không lỗi nào bắn ra. `ABSOLUTE` là mặc định ⇒ mọi khóa đang chạy **không đổi hành vi**.

`LiveSession` **giữ `courseId`** và chỉ _thêm_ `classId` nullable. Đổi tên cột sẽ đẩy mọi
buổi live đang có vào lớp OPEN — mà lớp OPEN theo thiết kế không hiển thị buổi live ⇒ dữ liệu
**im lặng biến mất khỏi giao diện**. `classId = null` nghĩa là "buổi học của cả khóa" (dữ liệu
cũ vẫn hiện).

**Offset phải qua gate `module_access_lock`** trên tier **chủ khóa** (`requireFeatureForTier`),
**chỉ chặn khi bật, không chặn khi xoá** — giống mọi gate khác trong repo. Nếu không, giáo
viên Free có ngay tính năng khoá module theo lịch mà Premium đang phải trả tiền.

### 3.5 Khóa cộng đồng

```prisma
enum CommunityStatus { NONE PENDING APPROVED REJECTED }

Course.communityStatus CommunityStatus @default(NONE)
Course.communityAt     DateTime?
Course.communityById   String?
```

Chủ khóa xin, admin duyệt, ghi `AdminAuditLog` (`resource="community_course"`, pattern D-156).
Khóa `APPROVED` thì lượt xem video **không trừ vào hạn mức băng thông của chủ khóa**.

### 3.6 Cấp thêm ghế (ngoại lệ của admin)

```prisma
User.bonusSeats          Int       @default(0)
User.bonusSeatsExpiresAt DateTime?
```

`PATCH /api/admin/users/[id]/seats` nhận `{ seats, days, reason }`, ghi `AdminAuditLog`
(`resource="seat_grant"`). Bắt chước nguyên `grantTierByAdmin`:

1. **`days` bắt buộc, không có giá trị vĩnh viễn** — đúng lý do D-184 tồn tại.
2. **Không vào `FEATURE_REGISTRY`**, không vào `Plan`/`PlanFeature`, không lên `/admin/plans`.
   Đây là **ngoại lệ**, không phải giá trị gói.
3. **Hết hạn không đuổi ai** — trần chỉ chặn lúc nhận thêm người.
4. **Giáo viên nhìn thấy được** ở `/teach/usage`: `60 + 40 (ngoại lệ, hết hạn 30/09)`,
   i18n vi + en.

Cộng vào **cả hai** trần (mỗi lớp và tài khoản) cùng một số — hai giá trị gốc vốn bằng nhau
(15/60/200) nên cộng cùng số giữ chúng bằng nhau.

### 3.7 Feature key — giữ tên, đổi nghĩa

| Key                       | Nghĩa cũ                                   | Nghĩa mới                                  |
| ------------------------- | ------------------------------------------ | ------------------------------------------ |
| `max_students_per_course` | ghi danh tích luỹ 1 khóa                   | **ghế trong 1 lớp MANAGED**                |
| `max_active_students`     | distinct hoạt động 30 ngày, toàn tài khoản | **tổng ghế trong mọi lớp MANAGED đang mở** |

Giữ nguyên key ⇒ **không migration cho `Feature`/`PlanFeature`, không đụng seed**
(`npm run db:seed` đã được ghi nhận là mìn), `scripts/check-feature-sync.ts` vẫn xanh. Chỉ
sửa nhãn i18n (vi + en) và comment trong registry.

**Nợ có ý thức:** `max_students_per_course` là cái tên nói dối — nó đếm theo lớp. Chấp nhận
nợ tên để tránh rủi ro migration. Ghi lại ở đây để phiên sau không tưởng là nhầm lẫn.

**Không thêm feature key mới.** Số lớp mỗi khóa không bị giới hạn — trần tài khoản đã chặn
tổng ghế, thêm một trần nữa chỉ tạo ma sát mà không bảo vệ thêm gì.

---

## 4. Engine quy đổi lịch

### 4.1 Hàm thuần, một chỗ duy nhất

`src/lib/class-schedule-core.ts` — thuần, không `prisma`, không `server-only`.

```ts
resolveModuleWindow(input: {
  klass:      { kind: ClassKind; startsAt: Date | null; anchor: ScheduleAnchor };
  classJoinedAt: Date | null;   // từ Enrollment; null = khách vãng lai
  module:     { scheduleMode: ScheduleMode;
                offsetFromDays: number | null; offsetUntilDays: number | null;
                availableFrom: Date | null; availableUntil: Date | null };
  override?:  { availableFrom: Date | null; availableUntil: Date | null } | null; // pha 5
}): { availableFrom: Date | null; availableUntil: Date | null }
```

Thứ tự quyết định:

```
1. klass.kind === OPEN       → { null, null }      // lớp tự học: không khoá lịch (Đ10)
2. override (pha 5)          → dùng luôn
3. scheduleMode === RELATIVE → mốc + offset
       mốc = anchor === CLASS_START ? klass.startsAt : classJoinedAt
       mốc == null            → { null, null }      // fail-OPEN, xem 4.3
4. scheduleMode === ABSOLUTE → availableFrom / availableUntil (ngày tuyệt đối)
```

`resolveAssignmentDue(...)` tương tự cho `dueOffsetDays` / `dueAt`.

`computeModuleLock` (`src/lib/module-gating.ts`) **không đổi một dòng nào** — nó vẫn nhận cặp
ngày đã tính. Người gọi chạy resolver trước rồi truyền vào. Engine lịch không biết gì về
mật khẩu; engine khoá không biết gì về lớp.

### 4.2 Múi giờ

- `availableFrom` → **00:00:00** giờ Việt Nam của ngày đã cộng
- `availableUntil`, `dueAt` → **00:00:00 của ngày HÔM SAU**, so sánh bằng `<` (biên mở)

Dùng **offset cố định `+07:00`**, **không** dùng `Intl`. Việt Nam **không có DST** (UTC+7 cố
định) nên cộng offset cố định là chính xác tuyệt đối và tránh trò format-rồi-parse vốn dễ sai
ở ranh giới ngày.

Mốc kết thúc là **biên mở** (00:00 hôm sau, so `<`) chứ không phải `23:59:59` — mốc
`23:59:59.000` để hở nửa giây cuối ngày vì `computeModuleLock` so `now > availableUntil`.

**Nợ có ý thức:** hằng số `+07:00` cứng. Nền tảng đang đa thương hiệu (D-154) nhưng cả hai
thương hiệu đều ở VN. Giả định này gãy nếu phục vụ nước có DST.

### 4.3 Fail-OPEN

Khi mốc thiếu, resolver trả `{null, null}` (module mở). Đây là **gating học tập, không phải
bảo mật** — khoá nhầm cả lớp khỏi bài học tệ hơn nhiều so với mở sớm một module. Quy tắc
fail-closed của repo áp cho entitlement/quyền, không áp cho lịch.

Fail-OPEN là **lưới an toàn cuối cùng**, không phải hành vi thường gặp: `startsAt` là
**bắt buộc** (chặn ở zod trong `src/lib/validation.ts`) khi `anchor = CLASS_START` và khóa có
ít nhất một module `RELATIVE`.

### 4.4 Khách vãng lai & học viên tự do

- **Guest Mode** (D-233): không có `Enrollment` ⇒ `classJoinedAt = null`, lớp = OPEN ⇒ nhánh
  1 ⇒ không khoá. Hành vi hiện tại không hồi quy.
- **Học viên tự do**: ở lớp OPEN ⇒ cũng nhánh 1.

### 4.5 Cưỡng chế dùng resolver

**Không đổi tên cột.** Đổi `availableFrom` → `availableFromAbs` sẽ (a) làm hỏng file backup
**khách Ultra đã tải về** vì `course-backup-schema.ts` dùng tên trường tường minh, và (b) đòi
expand/contract 4 bước cho **mỗi** cột vì migration không nguyên tử với deploy Vercel.

Thay vào đó: **các helper dùng chung ngừng trả ngày thô.** `getLessonGate`,
`get-course-player.ts`, `get-course.ts` chỉ trả cặp ngày **đã quy đổi**. Chỗ nào cần bản thô
phải chủ động tự query — và chỉ còn hai nơi _đúng_ là phải thấy bản thô: màn soạn bài
(`CourseEditor`) và backup. Cưỡng chế bằng "dữ liệu không tới nơi" thay vì "đổi tên cho gãy":
vẫn là lỗi biên dịch ở nơi tiêu thụ, mà không migration, không đụng backup.

**Cần xác minh khi triển khai:** hiện có **39 file** chạm `availableFrom|availableUntil`. Phải
rà xem bao nhiêu chỗ đọc thẳng model thay vì đọc qua helper; con số đó quyết định khối lượng
thật của pha 3.

---

## 5. Luồng & phân quyền

### 5.1 Ai tiêu ghế

`POST /api/courses/[id]/enroll` **không còn kiểm tra sức chứa**. Toàn bộ khối gate hiện có
(`enroll/route.ts:61-113`) bị **xoá**. Ghi danh tự do luôn vào lớp OPEN, luôn miễn phí.

Ghế bị tiêu ở **đúng hai chỗ mới**:

| Hành động                          | Endpoint                              | Tiêu ghế |
| ---------------------------------- | ------------------------------------- | -------- |
| Giáo viên nhận học viên vào lớp    | `POST /api/classes/[id]/members`      | ✅       |
| Học viên chấp nhận lời mời vào lớp | `POST /api/class-invites/[id]/accept` | ✅       |
| Ghi danh tự do                     | `POST /api/courses/[id]/enroll`       | ❌       |
| Guest Mode                         | —                                     | ❌       |

Cả hai chỗ tiêu ghế đếm + tạo trong **một transaction `Serializable`**, đúng khuôn đang dùng.

### 5.2 Công thức

```sql
-- ghế đang dùng của một chủ khóa (trần tài khoản)
COUNT(Enrollment e
      JOIN Class  c  ON e.class_id  = c.id  AND c.kind = 'MANAGED' AND c.status = 'ACTIVE'
      JOIN Course co ON c.course_id = co.id AND co.owner_id = :ownerId)

-- ghế của một lớp (trần mỗi lớp) — CHỈ áp cho lớp MANAGED
COUNT(Enrollment WHERE class_id = :classId)
```

**Lớp OPEN không có trần sĩ số.** Trần mỗi lớp chỉ được kiểm ở hai endpoint tiêu ghế (5.1),
mà cả hai đều chỉ nhắm lớp MANAGED. Ghi danh tự do không đi qua bất kỳ phép kiểm sức chứa nào.

Trần hiệu dụng:

```ts
effectiveSeatLimit = getLimitForTier(ownerTier, key) + (bonusSeatsExpiresAt > now ? bonusSeats : 0);
```

**Xoá hẳn:** `countActiveStudents`, `claimActiveStudentWarning`, `ACTIVE_WINDOW_DAYS`, và khối
cảnh báo trong route enroll. `OwnerUsage.activeNotifiedPct` giữ cột nhưng ngừng ghi.
`usage-metering.ts` co lại chỉ còn băng thông + lưu trữ.

**Lượt cộng dồn (chỉ hiển thị):** distinct `userId` trong `ClassMembership` có `joinedAt` nằm
trong **kỳ thanh toán hiện tại của chủ khóa** — suy từ đơn `Order` PAID gần nhất +
`PlanPrice.term` (D-284), **fallback theo năm dương lịch** khi chưa có đơn nào. Cần helper
`currentBillingPeriod(userId)`. **Không** dùng lại `periodKey` theo tháng của băng thông.

### 5.3 Hai lỗi khác nhau cho cùng một luật — cố ý

| Ai chạm trần                | Trả về                                                   | Vì sao                                                                             |
| --------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **Học viên** chấp nhận mời  | `403` trơn, không upsell                                 | Học viên không sửa được gói của giáo viên (giữ tinh thần `enroll/route.ts:95,113`) |
| **Giáo viên** thêm học viên | `FEATURE_LOCKED` + `limit`/`current` qua `requireWithin` | Giáo viên sửa được — hiện CTA nâng gói tại chỗ                                     |

### 5.4 Giáo viên thêm học viên

Một ô nhập email, hệ thống tự rẽ:

```
email đã có tài khoản   → tạo Enrollment ngay, tiêu ghế, gửi thông báo cho học viên
email chưa có tài khoản → tạo ClassInvite (PENDING), CHƯA tiêu ghế
```

**Ghế chỉ bị tiêu khi chấp nhận, không phải khi mời** — nếu không, giáo viên "giữ chỗ" bằng
200 lời mời không ai nhận và trần thành vô nghĩa.

Thêm thẳng học viên đã có tài khoản **không cần em đó đồng ý trước** (có thông báo, và em tự
rời được) — khớp thực tế dạy học VN, giáo viên cầm sẵn danh sách lớp.

### 5.5 Vá lỗ hổng 1.4

Tách quyền xem làm hai mức:

```ts
canViewOverview; // trang giới thiệu khóa: hero, mô tả, giảng viên
canViewContent; // bài học thật
```

`PRIVATE`: `canViewOverview` = được mời **hoặc** đã ghi danh; `canViewContent` = **chỉ khi đã
ghi danh**.

**Chuyển đổi không ai mất quyền:** mỗi `CourseInvite` hiện có mà email **đã có tài khoản** →
tạo `Enrollment` vào **lớp OPEN**. Họ giữ nguyên quyền xem đang có, tốn **0 ghế**, lỗ lách
biến mất. Invite của email chưa có tài khoản thì bỏ (chưa từng truy cập được gì). Sau đó
`CourseInvite` được `ClassInvite` thay thế.

### 5.6 Kết thúc lớp

`PATCH /api/classes/[id]` với `{ status: "ENDED", mode: "review" | "remove" }`, mặc định
`review`. Trong một transaction:

1. `Class.status = ENDED`
2. `mode=review` → chuyển toàn bộ `Enrollment.classId` sang `course.openClassId`;
   `mode=remove` → xoá `Enrollment` (giữ nguyên `LessonProgress`/`Submission` như
   `DELETE /enroll` đang làm)
3. Đóng `ClassMembership.leftAt` **hàng loạt** (cập nhật theo lô, không lặp từng người — lớp
   có thể 200 người)
4. Ghế trả về **ngay**

Idempotent: gọi lại trên lớp đã `ENDED` trả `409`, không side-effect.

**Lớp OPEN không bao giờ được đổi tên / kết thúc / xoá** → `403`.
**Lớp MANAGED đã có `ClassMembership` chỉ được ENDED, không được xoá** → `409`.

### 5.7 Nhận vào lớp ≠ chuyển lớp

| Hành động                     | `classJoinedAt`       | Tiến độ              |
| ----------------------------- | --------------------- | -------------------- |
| **Nhận vào lớp** (mới)        | `= now`               | giữ nguyên           |
| **Chuyển lớp** (đang học dở)  | **giữ nguyên** mốc cũ | giữ nguyên           |
| **Đặt lại tiến độ** (học lại) | (công tắc riêng)      | xem phạm vi bên dưới |

**"Đặt lại tiến độ" xoá chính xác những gì** (phải nói rõ, nếu không sẽ có nhánh xử lý mâu
thuẫn): `LessonProgress`, `QuizAttempt`, `ModuleUnlock`, và `Enrollment.completedAt = null`,
**tất cả trong phạm vi khóa đó**. Phải xoá `QuizAttempt` vì `Quiz.maxAttempts` (D-226) đếm
theo số lần đã làm — giữ lại thì học viên học lại sẽ không làm được bài kiểm tra nào.
**Không** xoá `Submission` (bài đã nộp + điểm giáo viên đã chấm là hồ sơ, không phải tiến độ)
và **không** xoá `LessonNote`. Hành động này ghi `AdminAuditLog`
(`resource="progress_reset"`) vì nó phá dữ liệu học tập.

Nếu không tách, học viên xin chuyển từ lớp sáng sang lớp tối giữa kỳ sẽ bị **khoá lại những
module đã học** (với `anchor = ENROLLMENT`, lịch chạy lại từ ngày 0).

### 5.8 Phân quyền

Thêm `"class"` vào union `Resource` trong `src/lib/auth.ts`; mọi thao tác ghi đi qua
`requirePermission`.

| Thao tác                    | Chủ khóa | Trợ giảng (ACCEPTED) | Admin |
| --------------------------- | -------- | -------------------- | ----- |
| Tạo / sửa / kết thúc lớp    | ✅       | ✅                   | ✅    |
| Thêm / gỡ / chuyển học viên | ✅       | ✅                   | ✅    |
| Đặt lại tiến độ học viên    | ✅       | ✅                   | ✅    |
| Xin duyệt khóa cộng đồng    | ✅       | ❌                   | ✅    |
| Duyệt khóa cộng đồng        | ❌       | ❌                   | ✅    |
| Cấp thêm ghế                | ❌       | ❌                   | ✅    |

Trần luôn giải trên tier **chủ khóa** (`requireFeatureForTier`) kể cả khi trợ giảng là người
bấm — đúng luật D-203/D-219.

### 5.9 Học viên tự do được gì

|                                                   | Tự học (OPEN)     | Trong lớp (MANAGED) |
| ------------------------------------------------- | ----------------- | ------------------- |
| Xem bài, video, tài liệu                          | ✅                | ✅                  |
| Trắc nghiệm tự chấm, tiến độ, ghi chú, highlight  | ✅                | ✅                  |
| Khoá module theo lịch / mật khẩu                  | ❌ (mở hết)       | ✅                  |
| Hạn nộp bài                                       | ❌ (chỉ hiển thị) | ✅                  |
| Nộp bài **dạng chữ để tự đối chiếu đáp án mẫu**   | ✅                | ✅                  |
| Tải file đính kèm khi nộp                         | ❌                | ✅                  |
| Vào hàng chờ chấm, được giáo viên chấm + nhận xét | ❌                | ✅                  |
| Dòng trong sổ điểm / roster                       | ❌                | ✅                  |
| Thông báo của lớp, buổi live                      | ❌                | ✅                  |
| Chứng chỉ                                         | ❌                | ✅                  |
| **Tốn ghế**                                       | **0**             | **1**               |

Lằn ranh này **tự cưỡng chế**: muốn né phí thì phải bỏ roster + sổ điểm + chấm bài — đúng
những thứ khiến giáo viên dùng nền tảng thay vì Google Drive.

---

## 6. Ảnh hưởng lên bề mặt hiện có

| Vùng                                                             | Thay đổi                                                                                                                                                      |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `buildGradebook` / `getCourseProgress` / `getCourseLessonStats`  | thêm phạm vi lớp, lấy danh sách từ `ClassMembership`                                                                                                          |
| Roster `/teach/classroom/[courseId]/*`                           | bộ chọn lớp qua `?class=<id>`; ẩn khi khóa chỉ có 1 lớp. **Không** thêm segment `[classId]` (D-283 vừa dọn route xong)                                        |
| `Notification`                                                   | thêm `classId String?`. `null` = **dữ liệu cũ**; thông báo mới **bắt buộc** có `classId` (chặn ở zod). Người học tự do không nhận thông báo lớp               |
| `checkAndIssueCert`                                              | chỉ cấp cho học viên trong lớp MANAGED                                                                                                                        |
| `owner-transfer-core.ts:165`                                     | `enrollmentCount` thô → kiểm **hai** thứ: mỗi lớp ≤ trần-mỗi-lớp của người nhận, **và** tổng ghế sau chuyển ≤ trần tài khoản của họ                           |
| `course-backup-*`                                                | mang `scheduleMode` + offset (**nội dung soạn thảo**); **không** mang `Class`/roster (nguyên tắc D-155 "no learner data"). Restore gọi `getOrCreateOpenClass` |
| `get-course-player` / `get-course` / `PlayerRail` / `LessonPane` | nhận cặp ngày **đã quy đổi**                                                                                                                                  |
| `CourseEditor` module                                            | công tắc `ABSOLUTE/RELATIVE` + ô nhập offset; gate bằng **`useOwnerFeature`** (D-219), **không** phải `useFeature`                                            |
| `submissions/route.ts`                                           | hạn nộp quy đổi theo lớp **trước khi từ chối bài muộn** ⚠️ chỗ nguy hiểm nhất                                                                                 |
| `/teach/usage`                                                   | bỏ dòng "học sinh hoạt động 30 ngày"; hiện **cả hai** trần (ghế tài khoản + trần mỗi lớp) + dòng lượt trong kỳ + ngoại lệ đang có                             |
| `EnrollCta.tsx:154`                                              | nhánh xử lý 403 sức chứa thành **code chết** — phải sửa, nếu không hiện thông điệp sai                                                                        |
| `AttentionPanel` / `GradingQueue` / `FallingBehindPanel`         | gộp **liên lớp**, không chỉ liên khoá (D-283)                                                                                                                 |
| `/my-learning`                                                   | hiện tên lớp                                                                                                                                                  |
| `enroll/route.ts`                                                | **xoá** khối sức chứa `:61-113`                                                                                                                               |
| `usage-metering.ts`                                              | xoá `countActiveStudents`, `claimActiveStudentWarning`                                                                                                        |
| `/admin/users`                                                   | thêm bộ lọc "đang vượt trần" (phục vụ ngày ship pha 2)                                                                                                        |

---

## 7. Chia pha

| Pha                               | Nội dung                                                                                                                                                                                                                                                                                                | Ship độc lập                                                                                           |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| **1. Nền tảng**                   | Schema + migration 3 PR; backfill; `getOrCreateOpenClass` nối vào create / **backup-restore** / seed                                                                                                                                                                                                    | ✅ **Hành vi người dùng không đổi.** Mục đích: kiểm chứng migration trên production trước khi xây tiếp |
| **2. Vòng đời lớp + ghế**         | **Tối đa 1 lớp MANAGED/khóa**; kết thúc lớp; thêm/gỡ/chuyển; đặt lại tiến độ; `ClassInvite`; công thức ghế mới; vá 1.4 + chuyển `CourseInvite`; roster/sổ điểm theo `ClassMembership`; usage 2 con số; **cấp thêm ghế + bộ lọc "đang vượt trần" ở `/admin/users`** (bắt buộc có sẵn ngày ship, xem 8.1) | ✅ Giải bài toán tính phí + tái sử dụng khóa theo kỳ                                                   |
| **3. Nhiều lớp + lịch tương đối** | Gỡ giới hạn 1 lớp **cùng lúc** với `scheduleMode`/offset/`anchor`/resolver/múi giờ + `submissions` theo lớp + UI soạn bài                                                                                                                                                                               | ✅ Chấm dứt việc phải clone khóa                                                                       |
| **4. Khóa cộng đồng + chống rác** | `communityStatus` + admin duyệt + miễn trừ băng thông; ngưỡng nội dung tối thiểu để đặt PUBLIC; trần số khóa PUBLIC cho tài khoản chưa trả phí; nút báo cáo                                                                                                                                             | ✅ Bảo vệ lời hứa "học miễn phí"                                                                       |
| **5. Sau**                        | `ClassScheduleOverride` (S3 đầy đủ), thảo luận theo lớp, course rating                                                                                                                                                                                                                                  | —                                                                                                      |

**Vì sao "nhiều lớp" phải đi cùng "lịch tương đối" (pha 3, không tách):** hạn nộp là **đường
ghi** — nó từ chối bài của học sinh. Cho phép 2 lớp MANAGED khi ngày vẫn tuyệt đối nghĩa là
lớp tối bị từ chối bài nộp theo hạn của lớp sáng. Lớp song song **bắt buộc** phải có lịch riêng.

**Pha 1 không phải giá trị giao được** — nó là đầu cầu migration. Không để nó nằm im nhiều
tháng: trong khoảng giữa pha 1 và pha 2 tồn tại hai khái niệm roster song song.

---

## 8. Migration & triển khai

### 8.1 Backfill: vào lớp MANAGED, KHÔNG vào lớp OPEN

> ⚠️ **Đây là điểm dễ sai nhất của cả epic.**

Mỗi khóa đang có ≥1 ghi danh được tạo một lớp **MANAGED** tên "Lớp mặc định", **toàn bộ ghi
danh vào đó**. Lớp OPEN vẫn sinh ra nhưng **rỗng**.

Nếu backfill vào lớp OPEN thì ngày pha 2 lên: ghế đang dùng của **mọi** giáo viên = 0, học
sinh thật rơi hết vào diện "học tự do", mất roster + sổ điểm + chứng chỉ + thông báo. Đó không
phải chuyển đổi dữ liệu, đó là mất tính năng hàng loạt.

`classJoinedAt` backfill = `Enrollment.enrolledAt`. `ClassMembership` sinh một hàng tương ứng
cho mỗi ghi danh.

**Hệ quả đã chấp nhận (Đ13):** ghế-đang-dùng nhảy lên bằng số ghi danh tích luỹ hiện tại. Khóa
200 ghi danh trên gói Premium (60) **vượt trần ngay hôm ship**. Không ai bị đá ra (trần chỉ
chặn lúc nhận thêm người), nhưng họ không thêm được học viên mới cho tới khi bấm "Kết thúc
lớp". Cần: thông báo trước + nút "Kết thúc lớp" nổi bật ngày đầu + `/admin/users` lọc được
ai đang vượt trần + admin cấp thêm ghế cho trường hợp có lý do.

### 8.2 Ba PR merge tuần tự

`prisma migrate dev` **refuses to run non-interactively** khi migration làm rơi bảng không
rỗng ⇒ viết tay SQL dưới `prisma/migrations/<timestamp>_<name>/migration.sql`, áp bằng
`npm run db:migrate:deploy` (theo mục Migrations note của CLAUDE.md).

**Merge vào `master` là Vercel tự deploy.** Nên "expand → deploy → contract" **không phải 3
bước trong một PR** — nó là **3 PR merge tuần tự**, có chạy migration thủ công xen giữa:

| PR    | Nội dung                                                                                                                     | Migration chạy khi nào                |
| ----- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| **1** | `Class`, `ClassMembership`, `Course.openClassId`; `Enrollment.classId` **nullable**, `classJoinedAt` nullable, `completedAt` | **trước** khi merge PR 1              |
| **2** | Code đọc/ghi `classId`, `getOrCreateOpenClass`, script backfill; chạy backfill                                               | backfill chạy **sau** khi deploy PR 2 |
| **3** | `SET NOT NULL` cho `classId`, `classJoinedAt`                                                                                | **sau** khi xác nhận backfill sạch    |

Gộp làm một = production 500 trong khoảng giữa. Repo chưa từng làm quy trình này — phải theo
checklist, không làm tắt.

### 8.3 Đường tạo khóa phải sinh lớp OPEN

Khóa lọt ra mà không có lớp OPEN thì lần ghi danh tự do đầu tiên sẽ nổ.

**Đã xác minh bằng grep toàn repo (2026-07-29): chỉ có ĐÚNG MỘT chỗ tạo `Course` —**
`src/app/api/courses/route.ts:61`.

- `course-backup-restore` (D-155) **không** tạo khóa: `restoreCourseBackup(courseId, backup)`
  nhận sẵn `courseId` và chỉ diff-sync module/lesson/quiz/assignment **bên trong** một khóa đã
  tồn tại (`src/lib/course-backup-restore.ts:105`).
- `prisma/seed.ts` **không** tạo khóa (chỉ seed admin, categories, plans/features/prices).

Nên chỉ cần sửa một chỗ. Vẫn thêm helper phòng thủ `getOrCreateOpenClass(courseId)` để dùng
cho dữ liệu lệch và cho các đường tạo khóa **sau này**, nhưng không phải vì restore/seed.

---

## 9. Lỗi

| Tình huống                                                           | Mã                                   |
| -------------------------------------------------------------------- | ------------------------------------ |
| Lớp đầy, **học viên** chấp nhận mời                                  | `403` trơn                           |
| Hết ghế (lớp hoặc tài khoản), **giáo viên** thêm                     | `FEATURE_LOCKED` + `limit`/`current` |
| Thêm người vào lớp đã `ENDED`                                        | `409`                                |
| Sửa / xoá / kết thúc lớp **OPEN**                                    | `403`                                |
| Xoá lớp MANAGED đã có lịch sử                                        | `409`                                |
| Kết thúc lớp đã `ENDED`                                              | `409`                                |
| Tạo lớp `CLASS_START` thiếu `startsAt` khi khóa có module `RELATIVE` | `400` (zod)                          |
| Cấp thêm ghế thiếu `days` hoặc `reason`                              | `400` (zod)                          |

Tất cả đi qua `handleApiError` — không thêm cơ chế lỗi mới.

---

## 10. Kiểm thử

Ngưỡng ~70% trên code mới (D-234). **D-213 bắt buộc**: mỗi đơn vị rẽ theo vai trò phải phủ đủ
`student` / `teacher-owner` / `co-teacher ACCEPTED` / `admin`, assert **hành vi quan sát được**,
không assert lời gọi mock.

### 10.1 Hàm thuần — phủ bằng bảng (`it.each`)

- `class-schedule-core`: 2 `kind` × 2 `anchor` × 2 `scheduleMode` × override có/không ×
  mốc null/không
- **Ranh giới múi giờ**: mốc 23:30 và 00:30 giờ VN phải ra đúng ngày — chỗ chắc chắn sai nếu
  không test
- Lõi đếm ghế: lớp `ENDED` không tính, lớp `OPEN` không tính, khóa của người khác không tính,
  `bonusSeats` hết hạn không tính

### 10.2 Hành vi

- ⚠️ **Nộp bài muộn theo lớp** — cùng một bài tập: học viên lớp A bị từ chối, lớp B nộp được.
  **Bài test quan trọng nhất của cả epic.**
- **Kết thúc lớp** — ghế trả về ngay; học viên vẫn xem được bài; mất chấm bài; sổ điểm của lớp
  ENDED **vẫn đầy đủ** (lấy từ `ClassMembership`); chạy trên lớp 200 người là cập nhật theo lô
- **Đua ghế** — hai lời chấp nhận đồng thời ở ghế cuối, chỉ một thắng
- **Chuyển lớp giữ `classJoinedAt`; nhận mới thì reset** (5.7)
- **Lỗ 1.4 đã vá** — người được mời vào khóa PRIVATE thấy trang giới thiệu, **không** lấy được
  nội dung bài học
- **Học viên tự do**: nộp được bài chữ, **không** tải được file, **không** xuất hiện trong hàng
  chờ chấm, **không** nhận chứng chỉ
- **Cấp thêm ghế**: nới đúng cả hai trần; hết hạn thì chặn lại nhưng **không đuổi ai**
- **Backfill** — test riêng cho script: khóa không chủ (`ownerId = null`), khóa DRAFT, khóa 0
  ghi danh, `CourseInvite` trỏ tới email không có tài khoản

### 10.3 Bộ test hiện có phải viết lại

Không phải sửa vá — viết lại: `enroll/route.test.ts` (~15 test bám vào khối sức chứa sắp xoá),
`owner-transfer.test.ts`, `owner-transfer-core.test.ts`, `course-access.test.ts`,
`usage-metering.test.ts`, `cert-service.test.ts`, và các test quanh `getLessonGate`.
**~6 bộ.**

---

## 11. Rủi ro & nợ có ý thức

| #   | Nội dung                                                                                                                                                       |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Tên `max_students_per_course` nói dối (đếm theo lớp). Đổi tên để tránh rủi ro migration seed                                                                   |
| R2  | Hằng số múi giờ `+07:00` cứng, gãy nếu phục vụ nước có DST                                                                                                     |
| R3  | Đếm ghế là join 3 bảng trong transaction `Serializable`, chạy ở mỗi lần nhận học viên. Ổn ở quy mô 200; theo dõi nếu lớn lên                                   |
| R4  | Ngày ship pha 2 gây sốc cho tài khoản vượt trần (Đ13) — là việc **vận hành**, không phải code                                                                  |
| R5  | Cấp thêm ghế có thể thành lối mòn bán hàng. Hàng rào: `reason` bắt buộc + audit + màn lọc `seat_grant` ở `/admin/audits`                                       |
| R6  | Roster `/teach/classroom/[courseId]/students` hiện **không phân trang** (`page.tsx:20-36` nạp toàn bộ enrollment + sổ điểm + thống kê). Tích luỹ nhiều kỳ sẽ ì |
| R7  | Chọn lớp bằng `?class=` thay vì segment `[classId]`. Nếu dùng thật thấy vướng thì nâng ở pha sau                                                               |
| R8  | `getLessonGate` vốn đã là truy vấn lồng nhiều tầng; thêm `class` làm nó nặng hơn                                                                               |

---

## 12. Ngoài phạm vi

- **Nhóm trong lớp** (Moodle groups — chia tổ, giao bài theo tổ)
- **Điểm danh** (lớp offline/hybrid)
- **Course rating** — đẩy sang pha 5. Khi làm phải gắn vào `Enrollment` (chỉ người đã học mới
  đánh giá). Rating là công cụ **khám phá**, không phải công cụ **chống rác** — nó bị farm
  bằng tài khoản miễn phí và chỉ đến sau khi đã tốn băng thông
- **Tiến độ theo lớp** — `LessonProgress` giữ khoá `(userId, lessonId)`. Học lại kỳ sau xử lý
  bằng "Đặt lại tiến độ" (Đ11), không đổi khoá
- **Thảo luận theo lớp** — pha 5; tới đó thảo luận vẫn phạm vi khóa như hiện nay

---

## 13. Pha 2 — quyết định chi tiết (2026-07-30)

Phần này chốt những gì §§1–12 để mở, và **ghi đè** §§5–10 ở đúng các điểm nói dưới đây. Viết sau
khi đo dữ liệu production thật, không suy đoán.

### 13.1 Dữ liệu production đo được (2026-07-30)

| Sự thật                                          | Số                                                               |
| ------------------------------------------------ | ---------------------------------------------------------------- |
| Chủ khóa thật                                    | 3, **tất cả `ultra`** (trần 200/lớp, 400/tài khoản)              |
| Lớp MANAGED lớn nhất                             | **7** học viên (7 / 4 / 1 / 1)                                   |
| Ghi danh                                         | 13/13 trong lớp MANAGED/ACTIVE; 13 `ClassMembership`; 0 `leftAt` |
| Lớp MANAGED mỗi khóa                             | đúng 1 ở mọi khóa                                                |
| **`CourseInvite`**                               | **0 hàng**                                                       |
| Trợ giảng ACCEPTED                               | 9                                                                |
| `Submission`                                     | 3, **0 hàng** của người ngoài lớp MANAGED                        |
| `QuizAttempt` / `Certificate` / thông báo COURSE | 53 / 4 / 3                                                       |
| **Dân số**                                       | **15 `teacher` / 7 `student` / 1 `admin`**                       |
| `LessonProgress` không có `Enrollment`           | **21 hàng, 3 tài khoản role `teacher`** (khóa PUBLIC)            |
| `LiveSession`                                    | 0                                                                |

Hai hệ quả trực tiếp:

- **`CourseInvite` rỗng ⇒ chuyển đổi §5.5 là no-op.** Không migration dữ liệu, không ai mất quyền.
- **Không tài khoản nào gần trần** (7 so với 200) ⇒ cú sốc ngày ship của Đ13 **không tồn tại trong
  dữ liệu hiện tại**. Owner vẫn chốt **làm trọn** cấp-thêm-ghế + bộ lọc "đang vượt trần" (hàng rào
  cho khách Free/Premium tương lai).

### 13.2 Phạm vi pha 2 (đã chốt với owner)

Trọn §7 pha 2, **cộng** hai thứ, **trừ** không thứ nào:

1. **Panel "Học tự do"** — bổ sung vào §5.4. Trang roster có một khối liệt kê người đang ở lớp OPEN
   của khóa, checkbox chọn nhiều, một nút "Nhận vào lớp", hiện `còn N ghế`; kiểm trần **một lần cho
   cả lô**, thiếu ghế thì **không nhận ai** (`FEATURE_LOCKED`). Lý do: §5.4 chỉ có ô nhập email, mà
   bắt giáo viên gõ tay email của những em **đã tự ghi danh sẵn trong hệ thống** là vô lý — và sau
   pha 2, người tự ghi danh **không còn xuất hiện trong roster/sổ điểm** cho tới khi được nhận vào lớp.
2. **Đ9 / §5.9 (lằn ranh học viên tự do) kéo vào pha 2** dù §7 không liệt kê. Bắt buộc: khi hàng chờ
   chấm lọc theo thành viên MANAGED, bài nộp của học viên tự do **biến khỏi mắt giáo viên** mà em đó
   vẫn thấy "đã nộp, chờ chấm" — hố dữ liệu im lặng. Nên phải làm trọn lằn ranh cùng lúc: nộp **chữ**
   ✅ (đáp án mẫu tự mở sau khi nộp — `assignment-questions.ts` đã đúng, không sửa), **tải file** ❌
   403, hàng chờ chấm ❌, thông báo cho giáo viên ❌, dòng sổ điểm ❌, chứng chỉ ❌, và UI nói thẳng
   "bài này bạn tự đối chiếu đáp án mẫu, không có giáo viên chấm".

### 13.3 `CourseInvite` KHÔNG bị `ClassInvite` thay thế — **ghi đè §5.5**

`CourseInvite` không phải danh sách lớp: nó là cơ chế của **`ShareCourseDialog`** ("chia sẻ khóa
riêng tư với email này"). Sau khi vá lỗ 1.4 nó vẫn còn việc chính đáng, và luồng chia sẻ **không mất**:

```
được mời → thấy trang giới thiệu → bấm Ghi danh → vào lớp OPEN → xem nội dung, TỐN 0 GHẾ
```

Giữ nguyên bảng `course_invites`, giữ nguyên `ShareCourseDialog`, giữ nguyên hook signup
(`auth-server.ts:177`). `ClassInvite` là **bảng riêng cho việc riêng**: xếp một email vào một lớp,
chấp nhận thì **tiêu ghế**. Hai khái niệm, hai bảng.

### 13.4 Lát cắt: **1 migration + 1 PR** — **ghi đè §8.2** cho pha 2

Pha 1 cần 3 PR vì `SET NOT NULL` trên cột đang có dữ liệu. Pha 2 **không đổi ràng buộc nào của bảng
cũ** — toàn bộ là bảng/cột thêm mới, nullable hoặc có `DEFAULT` ⇒ code đang chạy trên production
không nhìn thấy gì, không có khoảng 500 nào.

```
1. Áp migration lên production TRƯỚC (an toàn một mình: không ai đọc cột mới)
2. Một nhánh feat/class-lifecycle-phase2 → merge MỘT lần sau khi rà tay
```

```sql
-- enum ClassInviteStatus { PENDING ACCEPTED DECLINED }
CREATE TABLE littlehouse.class_invites (...)  -- FK → classes ON DELETE CASCADE, @@unique([classId, email])
ALTER TABLE littlehouse.users ADD bonus_seats int NOT NULL DEFAULT 0, ADD bonus_seats_expires_at timestamptz;
ALTER TABLE littlehouse.notifications ADD class_id text NULL;  -- FK → classes CASCADE
```

`ClassInvite` **có** FK (khác `ClassMembership`): lời mời vào lớp đã xoá là vô nghĩa; lịch sử tính
tiền thì không được xoá.

**Không cắt nhỏ hơn là có chủ ý** — mọi lát cắt trung gian để lại trạng thái nguy hiểm: công thức
ghế mới mà chưa có nút "Kết thúc lớp" thì giáo viên chạm trần không có đường thoát (§8.1); roster đọc
`ClassMembership` mà chưa có panel "Học tự do" thì không có cách nào đưa học viên vào lớp.

### 13.5 Module mới

| File                          | Việc                                                                                                               | Thuần? |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------ |
| `src/lib/class-seats-core.ts` | `effectiveSeatLimit(planLimit, bonusSeats, expiresAt, now)`, `billingPeriodRange(...)`                             | ✅     |
| `src/lib/class-seats.ts`      | `countOwnerSeats`, `countClassSeats`, `getSeatStatus`, `assertSeatsAvailable`                                      | server |
| `src/lib/class-lifecycle.ts`  | `createManagedClass`, `updateClass`, `endClass`, `deleteClass`, `admitToClass`, `removeFromClass`, `resetProgress` | server |
| `src/lib/class-roster.ts`     | `listClasses`, `getClassMemberIds`, `getOpenLearners`, `hasManagedMembership`                                      | server |

`assertSeatsAvailable` là **chỗ duy nhất** biết luật §5.3: `asStudent: true` ⇒ `AuthError(403)` trơn;
`false` ⇒ `FeatureError` (→ `FEATURE_LOCKED` + `limit`/`current`). Không dùng được
`requireWithinForTier` vì nó không cộng `bonusSeats`, nhưng ném **cùng** `FeatureError` nên
`handleApiError` không đổi.

`requirePermission` **không dùng** tham số `_resource` (`auth.ts:161`, có gạch dưới) ⇒ thêm `"class"`
vào union `Resource` là một dòng, không hành vi. Sở hữu giải bằng `{ courseId }` (team-aware ⇒ trợ
giảng ACCEPTED làm được, đúng §5.8), **không** `requireOwner`.

### 13.6 Endpoint (13 endpoint trên 11 file route)

```
GET/POST   /api/courses/[id]/classes            liệt kê / tạo lớp MANAGED
PATCH      /api/classes/[id]                    sửa, hoặc { status:"ENDED", mode:"review"|"remove" }
DELETE     /api/classes/[id]                    xoá lớp chưa có ClassMembership
POST       /api/classes/[id]/members            { userIds?, emails? }  ⇒ TIÊU GHẾ
DELETE     /api/classes/[id]/members/[userId]   gỡ khỏi lớp → về lớp OPEN
POST       /api/classes/[id]/reset-progress     { userId }
GET/POST   /api/classes/[id]/invites            lời mời của lớp
DELETE     /api/class-invites/[id]              thu hồi (giáo viên)
GET        /api/class-invites                   lời mời đang chờ của CHÍNH tôi
POST       /api/class-invites/[id]/accept       ⇒ TIÊU GHẾ
POST       /api/class-invites/[id]/decline
PATCH      /api/admin/users/[id]/seats          { seats, days, reason } ⇒ audit resource="seat_grant"
```

**`POST members` — cả lô ăn hoặc cả lô bỏ:**

```
ngoài tx: tra class + course + ownerTier + bonusSeats
email → tách: có tài khoản ⇒ nhập userIds; chưa có ⇒ ClassInvite PENDING (0 ghế)
tx Serializable:
  đọc lại class: status≠ACTIVE ⇒ 409 | kind≠MANAGED ⇒ 403
  phân loại userIds: đã trong lớp (bỏ qua) / lớp khác (chuyển) / chưa ghi danh (tạo)
  đếm ghế lớp + ghế tài khoản NGAY TRONG tx
  current + toAdd > trần hiệu dụng ⇒ throw ⇒ rollback cả lô
  Enrollment upsert { classId, classJoinedAt: now }; ClassMembership.createMany; đóng leftAt lớp cũ
sau tx: thông báo từng em (best-effort, không được làm hỏng việc nhận lớp)
```

**Landmine pha 1 tái xuất:** `getOrCreateOpenClass` **tự mở transaction riêng** ⇒ ở `endClass` và
`removeFromClass` phải gọi **trước** khi vào `$transaction`, đúng như `enroll/route.ts:53` đã phải làm.

`endClass` toàn bộ là cập nhật **theo lô** (lớp 200 người): `status=ENDED` →
`enrollment.updateMany(classId → openClassId)` hoặc `deleteMany` →
`classMembership.updateMany(leftAt: now where leftAt: null)`.

**"Tối đa 1 lớp MANAGED" = tối đa 1 lớp MANAGED đang `ACTIVE`.** Lớp `ENDED` không tính — nếu tính
thì kỳ hai không mở được lớp nào, mà đó chính là bài toán epic này đi giải. Vượt ⇒ `409`.

**Hai hành động khác nhau, UI phải nói rõ:**

| Nút                                               | Kết quả                          | Còn xem bài? | Ghế    |
| ------------------------------------------------- | -------------------------------- | ------------ | ------ |
| **Gỡ khỏi lớp** (mới)                             | `classId → OPEN`, `leftAt = now` | ✅           | trả về |
| **Hủy ghi danh** (`RemoveStudentButton`, đang có) | xoá hẳn `Enrollment`             | ❌           | trả về |

### 13.7 Tám luật bắt buộc (rút ra từ đợt phản biện — vi phạm là bug)

| #      | Luật                                                                                                                                                            | Vì sao                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **S1** | `canViewContent = enrolled OR (invited AND role không ghi danh được)` — tức `teacher`/`admin` được mời **vẫn xem nội dung**                                     | `assertLearner` (`auth.ts:206`) ném 403 cho role `teacher` ở route ghi danh ⇒ nếu chỉ cho `enrolled`, giáo viên được mời vào khóa PRIVATE **không xem được và không tự cứu được**; đường vòng duy nhất là trợ giảng, mà `co_teachers_per_course` của free = **0**. Dân số nền tảng là **15 teacher / 7 student** và đã có 3 tài khoản teacher học khóa họ không sở hữu ⇒ hành vi này là thật. Lỗ hổng thật là **`student`** xem nội dung mà không ghi danh — chỉ họ mới chiếm ghế/roster; teacher-role invitee vĩnh viễn 0 ghế, 0 dòng roster, 0 chứng chỉ |
| **S2** | Roster/sổ điểm **phải dedupe theo `userId`** khi đọc `ClassMembership`; ghi thì skip theo membership **đang mở**                                                | Bảng append-only, **không unique**, và chu trình hợp lệ nhận → gỡ → nhận lại tạo 2 hàng cùng `(classId,userId)`. Prisma không khai được partial unique (§3.1) ⇒ **không có hàng rào DB**. Map 1-1 ⇒ một em hiện 2 dòng, `totalStudents` phình                                                                                                                                                                                                                                                                                                              |
| **S3** | Bắt `P2034` (serialization failure): thử lại **một** lần, còn thất bại ⇒ `409` "thử lại"                                                                        | `handleApiError` chỉ map `P2025`/`P2002` ⇒ hôm nay P2034 thành **HTTP 500**. Hai lượt admit đồng thời ở **hai khóa khác nhau của cùng chủ khóa** đều đọc-ghi `enrollments` ⇒ SSI abort một cái. R3 chỉ lo hiệu năng của join này, không lo lỗi của nó                                                                                                                                                                                                                                                                                                      |
| **S4** | Mọi entry point nhận `classId` phải **giải `courseId` TỪ `classId`** rồi mới authorize; trang 404 khi `class.courseId !== params.courseId`                      | Authorize theo `params.courseId` mà đọc theo `classId` client truyền ⇒ IDOR: giáo viên khóa A đọc roster + sổ điểm lớp của khóa B. Áp cả cho `?class=` trên 4 trang                                                                                                                                                                                                                                                                                                                                                                                        |
| **S5** | Pha 2 **không sửa `computeModuleLock` một dòng nào**. Học viên tự do **VẪN bị khoá module theo lịch**                                                           | Nhánh "lớp OPEN ⇒ không khoá" nằm trong `resolveModuleWindow`, là **pha 3**. Dòng "Khoá module theo lịch ❌" của bảng §5.9 **chưa đúng cho tới pha 3** — phải ghi ra kẻo người rà tay báo bug sai. Mặt tốt: pha 2 nhờ vậy không có footgun "nhận em vào lớp giữa kỳ xong khoá mất module em đã học"                                                                                                                                                                                                                                                        |
| **S6** | (a) Khóa chưa có lớp MANAGED ⇒ UI soạn thông báo **khoá lại + giải thích**, không cho bấm Gửi. (b) Lọc `classId` trong `getInbox` **chỉ áp cho nhánh học viên** | (a) `classId` bắt buộc ⇒ gửi cho **0 người**, im lặng. (b) `getVisibleCourseIds` (`notifications.ts:71-86`) gộp enrolled + owned + coTaught; lọc cả ba ⇒ giáo viên **mất lịch sử thông báo của chính mình** trên chuông                                                                                                                                                                                                                                                                                                                                    |
| **S7** | `ClassInvite.accept`: **phải** `assertLearner`; **không** đi qua `getCourseViewAccess.canView`; `POST members` với email role `teacher` trả lỗi gọn             | Thiếu (1) ⇒ teacher accept tạo `Enrollment` mà D-150 cấm. Có (2) ⇒ người được mời vào lớp của khóa PRIVATE chưa có `CourseInvite` bị **404** — chính lời mời là giấy phép, không phải điều kiện                                                                                                                                                                                                                                                                                                                                                            |
| **S8** | Trần ghế **luôn** giải trên tier **chủ khóa**; **admin KHÔNG vượt trần**                                                                                        | D-196 ("admin bypass mọi thứ") là về **quyền**, không phải về trần của người khác. `getLimitForTier(tier, key)` không có cờ admin còn `resolveValue` thì có ⇒ lỡ dùng nhánh `isAdmin` là trần thành vô hạn                                                                                                                                                                                                                                                                                                                                                 |

### 13.8 Bảy luật vừa

1. **Mặc định `?class=`: MANAGED ACTIVE → MANAGED vừa `ENDED` gần nhất → OPEN.** Nếu mặc định rơi
   về OPEN ngay sau khi bấm "Kết thúc lớp" thì sổ điểm **rỗng** và giáo viên tưởng mất sạch điểm cả kỳ.
2. `getCourseLessonStats`: `missing = enrolled − submissions` phải scope **cả hai vế** theo thành
   viên lớp; scope một vế thì số sai và bị `Math.max(0, …)` che.
3. Sổ điểm của học viên tự do **rỗng theo thiết kế** ⇒ UI phải nói lý do, không hiện bảng trống.
4. `bonusSeats` là **gán tuyệt đối** (`seats: 0` = thu hồi), **không** cộng dồn — cộng dồn thì không
   có cách rút lại.
5. Bộ lọc "đang vượt trần" tính ghế cho **toàn bộ** chủ khóa **rồi mới phân trang**.
6. Khóa mồ côi (`ownerId = null`, do `onDelete: SetNull`): trần rơi về `free`/15 — nhánh **có chú
   thích**, không phải crash. Xác minh `effectiveTier(undefined, …)` trả `"free"`.
7. **Gỡ khỏi lớp / kết thúc lớp KHÔNG thu hồi chứng chỉ đã cấp** (chỉ chặn cấp _mới_). Vì
   `hasManagedMembership` đọc cả hàng đã `leftAt`, **từng vào lớp là vĩnh viễn đủ điều kiện nhận chứng
   chỉ** — sai về phía an toàn, cố ý.

### 13.9 Bề mặt đọc phải đổi (đã grep, không suy đoán)

| Chỗ                                                      | Đổi thành                                                                                                                       |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `buildGradebook` (`gradebook.ts:101-108`)                | thêm `{ classId }`; ACTIVE ⇒ `leftAt IS NULL`, ENDED ⇒ **mọi** hàng                                                             |
| `getCourseProgress`, `getCourseLessonStats`              | phạm vi lớp                                                                                                                     |
| `teacher-hub.ts:65,119,138,257,270,283`                  | hàng chờ chấm + `enrolled − submissions` lọc theo thành viên MANAGED                                                            |
| `checkAndIssueCert`                                      | chỉ cấp khi `hasManagedMembership(userId, courseId)`                                                                            |
| `getVisibleCourseIds`/`getInbox` (`notifications.ts:71`) | thông báo có `classId` ⇒ phải là thành viên lớp đó (**trừ** nhánh owner/co-teacher, S6b)                                        |
| `createCourseAnnouncement`                               | `classId` bắt buộc (zod); `null` chỉ còn nghĩa "dữ liệu cũ"                                                                     |
| `owner-transfer-core.ts:165`                             | kiểm **hai** thứ: mỗi lớp ≤ trần-mỗi-lớp, và tổng ghế sau chuyển ≤ trần tài khoản người nhận                                    |
| `students/page.tsx:24` + `RosterTable`                   | roster theo lớp, không `prisma.enrollment.findMany`                                                                             |
| `enroll/route.ts:55-129`                                 | **xoá** khối sức chứa (ghi danh tự do không kiểm gì)                                                                            |
| `usage-metering.ts`                                      | xoá `countActiveStudents`, `claimActiveStudentWarning`, `ACTIVE_WINDOW_DAYS`; `OwnerUsage.activeNotifiedPct` giữ cột, ngừng ghi |
| `EnrollCta.tsx:157`                                      | nhánh `403 → classFull` thành code chết, phải sửa                                                                               |

**Cái giá của "không FK" mà §3.3 chưa nói:** `ClassMembership` không có quan hệ ⇒ **không
`include: { user }` được**. `buildGradebook` hiện lấy học viên qua `Enrollment.user` +
`orderBy: { user: { name } }` + `skip/take` trong **một** truy vấn ⇒ phải tách hai bước:
memberships → `userIds` → `prisma.user.findMany` (sắp xếp + phân trang chuyển sang truy vấn `user`).
Đây là refactor thật, không phải đổi `where`.

### 13.10 Ba chỗ cố ý lệch §§5–10

1. **§5.7 "chuyển lớp giữ `classJoinedAt`" không làm ở pha 2.** Tối đa 1 lớp MANAGED ⇒ không tồn tại
   đường lớp→lớp; `admitToClass` **luôn** đặt `classJoinedAt = now`. §10.2 xếp test này vào pha 2 —
   nó **không test được** cho tới khi pha 3 mở nhiều lớp. Pha 3 phải nhận lại việc này.
2. **§5.5 `CourseInvite` không bị thay thế** (xem 13.3).
3. **§8.2 ba PR không áp cho pha 2** (xem 13.4).

### 13.11 Kiểm thử

Ngưỡng ~70% trên code mới (D-234). **D-213 bắt buộc** đủ 4 vai.

- **Thuần, `it.each`:** `class-seats-core` (bonus hết hạn / còn hạn / 0 / trần 0), `billingPeriodRange`
  (có đơn PAID + `PlanPrice.term` / không đơn nào ⇒ fallback năm dương lịch).
- **Lõi đếm ghế:** lớp `ENDED` không tính, lớp `OPEN` không tính, khóa người khác không tính, cả-lô-
  ăn-hoặc-cả-lô-bỏ, **admin không vượt trần chủ khóa** (S8).
- **`endClass`:** `review` vs `remove`; gọi lại ⇒ 409 không side-effect; lớp OPEN ⇒ 403; **assert
  `updateMany` chạy theo `classId` chứ không lặp từng người**; sổ điểm lớp ENDED **vẫn đầy đủ**.
- **Đua ghế:** hai `accept` đồng thời ở ghế cuối, đúng một thắng; P2034 ⇒ 409 chứ không 500 (S3).
- **Dedupe roster** (S2): nhận → gỡ → nhận lại ⇒ **một** dòng sổ điểm.
- **Lỗ 1.4:** `student` được mời khóa PRIVATE ⇒ trang giới thiệu ✅, nội dung ❌, ghi danh được ✅;
  **`teacher` được mời ⇒ nội dung ✅** (S1 — test này bảo vệ chống chính mình vá quá tay).
- **IDOR** (S4): `classId` của khóa khác ⇒ 404 ở cả route và trang.
- **11 file route × 4 vai** (student / owner / co-teacher ACCEPTED / admin).
- **Viết lại 8 bộ:** `enroll/route.test.ts`, `course-access.test.ts`, `usage-metering.test.ts`,
  `owner-transfer{,-core}.test.ts`, `cert-service.test.ts`, `gradebook.test.ts`,
  `notifications.test.ts`, `teacher-hub.test.ts`.
- **Mốc đỏ có sẵn:** chạy lại 4 file đỏ trên `master` ngay đầu nhánh để tách đỏ-mới khỏi đỏ-cũ
  (`TeachNav` 1, `PricingTable` 3, `entitlements` 2, `course-backup-export` 1).
