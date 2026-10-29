# Lớp học pha 3 — Nhiều lớp song song + lịch/mật khẩu riêng theo lớp

**Ngày:** 2026-10-29
**Trạng thái:** Thiết kế đã chốt với owner (phiên 2026-10-29), chưa triển khai
**Nối tiếp:** `docs/superpowers/specs/2026-07-29-class-cohort-management-design.md` (pha 1 + 2 đã ship, D-288 → D-294)
**Thay thế một phần spec gốc:** Đ6 / §3.4 / §4 (lịch tương đối S3) — xem §2.

---

## 1. Vấn đề

Giáo viên hỏi owner: _"có một lớp rồi thì không tạo lớp mới được"_. Đây là giới hạn **cố ý của pha 2**:

- UI: `ClassBar.tsx:84,356` ẩn nút "Tạo lớp" khi khoá đã có một lớp `MANAGED` `ACTIVE`.
- Server: `createManagedClass` (`class-lifecycle.ts:64-67`) trả `409 CLASS_ACTIVE_EXISTS`.
- Spec gốc §7 dời "nhiều lớp" sang pha 3 và buộc nó đi cùng "lịch tương đối": hạn nộp tuyệt đối dùng chung
  ⇒ lớp khai giảng muộn bị từ chối bài theo hạn của lớp trước (`submissions/route.ts:131`, khi `allowLate=false`).

Owner xác nhận giáo viên thật có **cả hai** kịch bản: lớp sáng/chiều **cùng lịch**, và lớp **khai giảng khác tháng**
dùng chung giáo trình. Cả hai phải được phục vụ.

## 2. Quyết định đã chốt (owner, 2026-10-29)

| #     | Quyết định |
| ----- | ---------- |
| P3-1  | **Gỡ giới hạn số lớp `MANAGED` `ACTIVE` mỗi khoá.** Không thêm feature key (spec gốc §3.7): trần ghế tài khoản đã chặn tổng học sinh. |
| P3-2  | **Lịch theo lớp = Cách C: mỗi lớp tự đặt ngày riêng cho từng mốc.** KHÔNG làm offset tương đối (Đ6/§3.4/§4 của spec gốc bị thay). Không có cột `scheduleMode`, không có `offsetFromDays`. |
| P3-3  | **Mốc lớp chưa đặt riêng thì KẾ THỪA ngày của khoá** (giá trị trong trình soạn bài). Sửa ngày khoá thì mọi lớp chưa đặt riêng đi theo. |
| P3-4  | **Có nút "Dời toàn bộ lịch của lớp N ngày"** ngay trong pha 3 — công cụ nhập nhanh, ghi ghi-đè = ngày khoá + N. |
| P3-5  | **Bốn loại mốc đặt riêng được theo lớp:** mở/đóng Chương + Nhóm + Bài (`availableFrom/Until`), hạn nộp bài tập (`Assignment.dueAt`), buổi live thuộc lớp (`LiveSession.classId`), **mật khẩu** khoá Chương/Nhóm/Bài. |
| P3-6  | **Phát hành hai đợt, một spec, hai plan.** Đợt 1 = nhiều lớp song song (§3). Đợt 2 = lịch + mật khẩu theo lớp (§4). |
| P3-7  | Bỏ ô "Mốc lịch" (`anchor`) khỏi form tạo/sửa lớp. Cột `Class.anchor` giữ trong DB, không migration; không code nào đọc nó để tính lịch (đã grep 2026-10-29). Đ7 của spec gốc thành vô hiệu. |
| P3-8  | Thêm học sinh bằng email mà em đó **đang ở một lớp `MANAGED` `ACTIVE` khác** ⇒ **từ chối** với lý do `IN_OTHER_CLASS`. Chuyển lớp là hành động **riêng, tường minh** ("Chuyển sang lớp…"). |
| P3-9  | Nhắc buổi live **không hiện** cho người đã rời lớp đó. Thông báo lớp khác (kể cả gửi tới lớp đã `ENDED`) giữ nguyên luật pha 2. |

**Spec gốc bị lỗi thời ở hai điểm, phải đọc spec này thay thế:**

- **Đ10** ("lớp OPEN không bị khoá lịch") đã bị **D-307 rút lại**. Lịch khoá MỌI người học. Spec này không có nhánh "OPEN ⇒ mở hết".
- **§5.7** ("chuyển lớp giữ `classJoinedAt`"): với Cách C không có lịch nào tính theo `classJoinedAt`, nên việc giữ
  hay đặt lại mốc này không đổi hành vi nào. `admitToClass` tiếp tục đặt `classJoinedAt = now`.

---

## 3. Đợt 1 — Nhiều lớp song song

### 3.1 Tạo lớp

- `createManagedClass` bỏ phép đếm và bỏ `CLASS_ACTIVE_EXISTS`. Bỏ luôn transaction `Serializable` (nó chỉ tồn tại để
  chặn đua đếm-rồi-tạo). Bấm hai lần đã bị chặn bởi trạng thái `pending` của nút trong `ClassBar`.
- `ClassBar` hiện nút "Tạo lớp" mọi lúc khi `canManage`. Form tạo/sửa không còn ô `anchor`; PATCH sửa lớp **không gửi**
  `anchor` ⇒ giá trị cũ giữ nguyên (`classUpdateSchema` là `.partial()`).
- Lớp mặc định khi không có `?class=`: giữ `listClasses` — `MANAGED ACTIVE` mới cập nhật nhất trước.

### 3.2 Ghế khi chuyển lớp

`assertSeatsAvailable` nhận thêm `addingToAccount?: number` (mặc định = `adding`):

- `adding` = số người **mới vào lớp đích** ⇒ so với trần **mỗi lớp**.
- `addingToAccount` = số người **mới tiêu ghế tài khoản** ⇒ so với trần **tài khoản**. Người đi từ một lớp `MANAGED`
  `ACTIVE` khác (cùng chủ, cùng khoá) không tiêu thêm ghế tài khoản.
- Không nhận thêm ai ở cả hai trần (`adding <= 0 && addingToAccount <= 0`) ⇒ không kiểm gì (giữ luật cũ: tài khoản
  đang vượt trần vẫn sửa/gỡ/kết thúc được).

Áp cho cả hai chỗ tiêu ghế: `admitToClass` và `acceptClassInvite`.

### 3.3 Chặn kéo học sinh lặng lẽ khỏi lớp khác (P3-8)

`admitToClass` nhận `allowTransfer: boolean`.

- `allowTransfer = false` (mặc định — ô email, panel "Học tự do"): người đang ở lớp `MANAGED` `ACTIVE` **khác** bị loại
  khỏi lô, trả trong `inOtherClass: { userId, classId, classTitle }[]`. Người còn lại vẫn được nhận.
- `allowTransfer = true` (hành động "Chuyển sang lớp…"): chuyển như hôm nay.
- `POST /api/classes/[id]/members` nhận `transfer?: boolean`, map `inOtherClass` thành
  `rejected[]` với `reason: "IN_OTHER_CLASS"` + `classTitle`.
- Học sinh **tự chấp nhận** lời mời vào lớp B khi đang ở lớp A: vẫn chuyển (chính học sinh đồng ý).

Hệ quả chuyển lớp (giữ nguyên cơ chế pha 2): đóng `leftAt` ở lớp cũ, mở membership ở lớp mới; tiến độ, bài nộp,
lượt mở khoá đi theo người; sổ điểm lớp cũ giữ dòng lịch sử.

### 3.4 UI chuyển lớp

- `RosterTable` thêm mục menu dòng **"Chuyển sang lớp…"** khi lớp đang xem là `MANAGED` `ACTIVE` và có ≥ 1 lớp
  `MANAGED` `ACTIVE` khác.
- `TransferClassDialog`: chọn lớp đích, câu xác nhận nêu lớp đi → lớp đến, gọi
  `POST /api/classes/{đích}/members { userIds: [id], transfer: true }`. Lỗi ghế ⇒ banner tầng 2 (luật form 3 tầng).
- `AdmitByEmailField` hiện cảnh báo `IN_OTHER_CLASS` kèm tên lớp hiện tại của từng em.

### 3.5 Buổi live theo lớp

- `LiveSession.classId String?` FK → `Class`, `onDelete: Cascade`. `null` = buổi của cả khoá (mọi buổi cũ).
- `POST/PATCH` nhận `classId?: string | null`. Lớp phải thuộc đúng khoá (S4), là `MANAGED`, và **chưa `ENDED`** khi gán.
- `GET /api/courses/[id]/sessions`: nhân sự thấy tất cả (kèm `classId`); học sinh thấy `classId = null` + buổi của lớp
  em đang ở (`Enrollment.classId`).
- Nhắc 30 phút: hàng nhắc mang `classId` của buổi ⇒ chỉ lớp đó thấy.
- `LiveSessionsPanel` (trong `CourseEditor`, tab lớp học) thêm ô chọn "Cả khoá / tên lớp" và nhãn lớp trên mỗi buổi.

### 3.6 Nhắc buổi live với người đã rời lớp (P3-9)

- Thêm cột thật `Notification.liveSessionId String?` (FK → `LiveSession`, `onDelete: Cascade`), backfill từ
  `data->>'liveSessionId'` cho hàng còn buổi tồn tại. Tra cứu / xoá nhắc chuyển sang cột này.
- `getNotificationScope` tách `memberClassIds` thành `activeClassIds` (có membership `leftAt IS NULL`) và
  `formerClassIds` (chỉ còn membership đã rời).
- Luật hiển thị nhánh lớp: lớp đang ở ⇒ thấy mọi thông báo; lớp đã rời ⇒ thấy thông báo có `liveSessionId IS NULL`.
- **Vì sao cột thật, không lọc JSON:** lọc phủ định trên đường dẫn JSON sinh `NOT (…)` mà với hàng thiếu khoá cho
  `NULL` ⇒ loại nhầm mọi thông báo thường. `IS NULL` trên cột thật không có bẫy đó.

---

## 4. Đợt 2 — Lịch + mật khẩu riêng theo lớp

### 4.1 Dữ liệu

```prisma
model ClassScheduleOverride {
  id             String    @id @default(cuid())
  classId        String    // FK Class, Cascade
  moduleId       String?   // FK Module, Cascade  ┐
  sectionId      String?   // FK Section, Cascade ├ ĐÚNG MỘT khác null (kiểm ở app)
  lessonId       String?   // FK Lesson, Cascade  ┘
  windowSet      Boolean   @default(false)
  availableFrom  DateTime?
  availableUntil DateTime?
  dueSet         Boolean   @default(false)  // chỉ có nghĩa ở hàng lessonId (Assignment 1-1 với Lesson)
  dueAt          DateTime?
  passwordSet    Boolean   @default(false)
  passwordHash   String?
  updatedById    String?
  createdAt / updatedAt
  @@unique([classId, moduleId]) @@unique([classId, sectionId]) @@unique([classId, lessonId])
}
```

Ba trạng thái cho mỗi nhóm trường:

| Cờ `*Set` | Giá trị | Nghĩa |
| --------- | ------- | ----- |
| `false`   | (bỏ qua) | Theo khoá |
| `true`    | khác null | Lớp đặt giá trị riêng |
| `true`    | null    | Lớp **bỏ** mốc / mật khẩu này (dù khoá có) |

Không dùng `upsert` theo khoá kép có cột nullable — ghi bằng `findFirst` rồi `update`/`create` trong một transaction.

### 4.2 Ai thấy lịch nào

| Người xem | Lịch |
| --------- | ---- |
| Học sinh trong lớp `MANAGED` (đang `Enrollment.classId` ở lớp đó) | Khoá + ghi đè của lớp |
| Học sinh tự do (lớp `OPEN`), khách `?share=`, người chưa ghi danh | Khoá (vẫn khoá họ — D-307) |
| Owner / co-teacher ACCEPTED / admin | Bỏ qua mọi khoá; màn soạn bài luôn thấy **giá trị của khoá** |
| Nhân sự đang mô phỏng học sinh (`?simulate=1`) | Lịch của khoá (giới hạn đã biết) |

- Lớp `OPEN` **không** có ghi đè (ghi vào ⇒ `403 CLASS_OPEN_IMMUTABLE`).
- Lớp `ENDED`: xem được, không sửa (`409 CLASS_ALREADY_ENDED`). Học sinh đã về `OPEN` nên theo lịch khoá.
- Nhân sự không bao giờ nhận ghi đè (bộ nạp trả map rỗng khi `isOwnerOrAdmin`), kể cả admin có ghi danh.

### 4.3 Một chỗ áp ghi đè, cưỡng chế bằng lỗi biên dịch

- `src/lib/class-schedule-core.ts` (thuần): kiểu `ClassOverride`, `ClassOverrideMap`, `applyLockOverride`,
  `resolveDueAt`, `shiftDate`, `planShift`.
- `lessonLockTiers(input, overrides)` — tham số **bắt buộc**. Mọi chỗ tính khoá bài phải sửa mới biên dịch được:
  `course-access.ts` (`getLessonGate`), `get-course-player.ts`, `get-course.ts`, `api/modules/[id]`,
  `api/courses/[id]/attachments`, `api/courses/[id]/guest-progress`.
- Khoá cấp chương/nhóm gọi thẳng `computeModuleLock` ở `get-course-player.ts:279,356`, `get-course.ts:93`,
  `api/modules/[id]/route.ts:48` ⇒ bọc hàng qua `applyLockOverride` trước khi truyền.
- `getLessonGate` lấy ghi đè **trong cùng truy vấn** qua quan hệ lọc
  `classOverrides: { where: { class: { kind: "MANAGED", enrollments: { some: { userId } } } } }` ở ba tầng. Không thêm
  vòng gọi DB. Trả thêm `lessonOverride: ClassOverride | null` cho route bài tập.
- `handleUnlock` so mật khẩu với hash **của lớp** khi `passwordSet` (hash null ⇒ "không có mật khẩu" 400). Mô phỏng ⇒ hash khoá.

### 4.4 Hạn nộp

- `POST /api/lessons/[id]/submissions` chặn trễ theo `resolveDueAt(assignment.dueAt, gate.lessonOverride)`.
  **Chỗ nguy hiểm nhất** — test bắt buộc ba ca: theo khoá / lớp đặt hạn / lớp bỏ hạn.
- `GET …/submissions` (học sinh) và `GET …/assignment` (học sinh) trả `dueAt` đã quy đổi ⇒ `AssignmentSubmit`
  không cần sửa.
- `teacher-hub.ts`:
  - `getCourseLessonStats(courseId, { classId })` dùng hạn của lớp đó.
  - `getAttentionItems` (mục quá hạn) tính theo **(bài tập, lớp `MANAGED`)**, rồi gộp về một dòng mỗi bài:
    `count` = Σ thiếu bài, `totalStudents` = Σ thành viên các lớp đã quá hạn, `dueAt` = hạn sớm nhất. Thành viên
    lớp lấy theo `getClassMemberIds` (ACTIVE ⇒ đang mở; ENDED ⇒ tất cả).
  - `getStudentDetail` dùng ghi đè của lớp em đó đang ở cho cả hạn nộp và cờ "module khoá".

### 4.5 Màn "Lịch lớp"

- Tab mới thứ năm trong `ClassroomTabs`: `/teach/classroom/[courseId]/schedule?class=…`.
- Lớp `OPEN`: empty state giải thích "lịch của lớp tự học là lịch trong trình soạn bài".
- Cây chương → nhóm → bài. Mỗi dòng: cột "Theo khoá" (xám) + cột "Lớp này" + cột mật khẩu (có/không/theo khoá) +
  hạn nộp (chỉ bài tập).
- Hộp thoại sửa: ba khối độc lập (Mở/đóng · Hạn nộp · Mật khẩu), mỗi khối có lựa chọn
  "Theo khoá / Đặt riêng / Bỏ cho lớp này". Ngày dùng `ModernDateTimePicker mode="datetime"`.
- Nút **"Dời toàn bộ lịch N ngày"**: N nguyên, −365…365, khác 0. Với MỌI mốc **có ngày ở khoá**, ghi đè =
  ngày khoá + N×24h. Lặp lại cùng N cho cùng kết quả (không cộng dồn). **Không** đụng mật khẩu; **không** đụng
  mốc chỉ lớp có. Hộp xác nhận nói rõ hai điều này. Việt Nam không có DST nên cộng 24h là chính xác.
- API (đều `requirePermission(req, "update", "class", { courseId })`, S4 giải `courseId` từ `classId`):
  - `GET /api/classes/[id]/schedule` — cây + giá trị khoá + ghi đè. **Không bao giờ trả hash**, chỉ `hasPassword`.
  - `PUT /api/classes/[id]/schedule/[scope]/[targetId]` — body `{ window?, due?, password? }`, mỗi khối
    `{ mode: "inherit" } | { mode: "set", … } | { mode: "none" }`.
  - `POST /api/classes/[id]/schedule/shift` — `{ days }`.
- Cổng gói: **đặt** ngày mở/đóng hoặc mật khẩu đi qua `resolveLockWrite` (cổng `module_access_lock`, tier **chủ
  khoá**), so với giá trị **hiệu lực hiện tại của lớp**. "Theo khoá" / "Bỏ" không bao giờ bị gác. Hạn nộp không có
  cổng (trình soạn bài cũng không gác `dueAt`). Client dùng `useOwnerFeature` trong `OwnerEntitlementProvider`.

### 4.6 Bề mặt khác

- `owner-transfer.ts` preflight đếm khoá: cộng số ghi đè có `windowSet` với ngày khác null hoặc `passwordSet` với
  hash khác null — người nhận thiếu gói phải được cảnh báo.
- Backup/restore: **không** mang ghi đè (dữ liệu lớp, D-155).
- `PlayerRail.tsx` / `LessonPane.tsx` (file chịu lực layout, D-393): **không sửa**. Ngày đã quy đổi ở
  `get-course-player.ts`. Nếu buộc phải sửa ⇒ chạy `npm run test:layout`, dán số đo vào Decision Log.

---

## 5. Ma trận vai (D-213) — test bắt buộc phủ

| Hành vi | Student | Teacher-owner | Co-teacher ACCEPTED | Admin | Khách `?share=` |
| ------- | ------- | ------------- | ------------------- | ----- | --------------- |
| Tạo lớp thứ hai | 403 | ✅ | ✅ | ✅ | — |
| Chuyển học sinh giữa lớp | 403 | ✅ | ✅ | ✅ (trần vẫn theo tier chủ khoá, S8) | — |
| Thấy buổi live của lớp khác | ❌ | ✅ | ✅ | ✅ | — |
| Sửa lịch lớp | 403 | ✅ | ✅ | ✅ | — |
| Bị khoá theo lịch lớp | ✅ (lớp mình) | ❌ | ❌ | ❌ | theo lịch khoá |
| Mở khoá bằng mật khẩu lớp | ✅ | (bỏ qua khoá) | (bỏ qua khoá) | (bỏ qua khoá) | — |
| Nộp bài theo hạn lớp | ✅ | — | — | — | — |

## 6. Rủi ro đã biết

- Đổi mật khẩu (khoá hoặc lớp) **không** xoá lượt đã mở khoá — giữ hành vi hiện tại.
- Học sinh mở khoá ở lớp A rồi chuyển sang lớp B vẫn giữ lượt mở (lượt mở theo người, không theo lớp).
- `listClasses` chọn lớp `ACTIVE` cập nhật gần nhất làm mặc định; với nhiều lớp, giáo viên có thể phải chọn lại lớp.
- `getAttentionItems` thêm vòng lặp theo lớp: số truy vấn ≈ (số bài quá hạn × số lớp). Vẫn bị chặn trên bởi
  `ATTENTION_SCAN_CAP`.
- Migration của cả hai đợt phải áp **tay** (`npm run db:migrate:deploy`) **trước** khi đánh tag — `deploy.sh` không
  chạy migrate (D-412).

## 7. Không làm trong pha 3

Mô phỏng học sinh theo một lớp cụ thể; lịch riêng từng học sinh; offset tương đối; mang ghi đè vào backup; giới hạn
số lớp theo gói.
