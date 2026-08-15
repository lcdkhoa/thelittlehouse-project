# Khu quản lý tập trung cho giáo viên (Teacher Hub) — thiết kế

**Ngày:** 2026-07-26 · **Trạng thái:** đã duyệt thiết kế + mockup, chưa viết code
**Mockup chuẩn (bắt buộc bám theo):** `docs/superpowers/specs/2026-07-26-teacher-hub-mockup.html`
(bản published: https://claude.ai/code/artifact/49b42546-713b-4ed5-8fff-4b39a8fd8a46)

> Owner đã chốt: **giao diện và bố cục trong mockup là chuẩn**. Khi hiện thực, mọi màn hình phải
> khớp mockup về cấu trúc, thứ tự khối, cột bảng và ngôn ngữ nhãn. Lệch thì sửa code, không sửa
> mockup — trừ khi owner đồng ý đổi.

## 1. Vấn đề

Các mặt dành cho giáo viên đang rời rạc và thiếu lối vào (khảo sát 2026-07-26, đọc code thật):

| Sự thật                                                          | Bằng chứng                                                                                                                                                                      |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Trang bài nộp chỉ có **một** lối vào duy nhất                    | `src/app/teach/components/AssignmentConfigPanel.tsx:265` — nút trong trang sửa lesson; grep toàn `src/app` không còn link nào khác                                              |
| Sổ điểm chỉ vào được từ trang **soạn thảo**                      | `src/app/teach/components/CourseEditor.tsx:718-726`                                                                                                                             |
| Ô điểm trong sổ điểm không bấm sang bài nộp được                 | `GradebookView.tsx:82-147` — `onClick` chỉ có trên chip liêm chính (`:112`) và chip lượt nghe (`:133`)                                                                          |
| Roster học sinh không bấm được, không có trang chi tiết học sinh | `students/components/StudentsTable.tsx:44-106`                                                                                                                                  |
| Breadcrumb trang bài nộp cụt, không về được khóa                 | `SubmissionsManager.tsx:321-328`                                                                                                                                                |
| **Nộp bài tự luận không bắn thông báo** cho giáo viên            | `src/app/api/lessons/[id]/submissions/route.ts` không có `notification`; trong khi nộp quiz thì có — `api/lessons/[id]/quiz/submit/route.ts:271`                                |
| `/teach/students` **bỏ sót co-teacher**                          | `students/page.tsx:40` scope `{ ownerId }` thuần, trong khi `/teach` (`page.tsx:42-50`) và gradebook (`gradebook/page.tsx:28` → `isCourseTeacher`) đều tính co-teacher ACCEPTED |
| Không có nơi nào đếm "bao nhiêu bài chưa chấm"                   | Không API nào trả; `buildGradebook` có `status` (`gradebook.ts:237`) nhưng chỉ để hiện chip trong ô                                                                             |

Với bài viết nhiều câu (D-256) giáo viên phải chấm rất thường xuyên ⇒ đây là nút thắt.

## 2. Quyết định đã chốt với owner

1. **Hướng C** — gộp về một chỗ, không chỉ nối link.
2. **Hai tầng**: `/teach/classroom` (điều phối cross-course) → `/teach/classroom/[courseId]` (chi tiết một lớp).
   Lý do không gộp sổ điểm cross-course: ma trận điểm về bản chất theo khóa (`buildGradebook(courseId)`,
   `src/lib/gradebook.ts:95`), mỗi khóa có tập bài khác nhau.
3. **Tầng 2 có 4 tab**: Tổng quan · Bài học · Học sinh · Sổ điểm.
4. **Hàng đợi gồm a + b + d + e**, bỏ c và f:
   - (a) `Submission.status = SUBMITTED` — chờ chấm
   - (b) `Submission.status = RETURNED` — đã trả lại, chờ nộp lại
   - (d) `QuizAttempt.integrity.risk = high` — cảnh báo liêm chính
   - (e) quá hạn chưa nộp (`Assignment.dueAt`, `prisma/schema.prisma:1032`)
   - bỏ (c) "quiz điểm thấp" — là nhận định, không phải việc tồn đọng
   - bỏ (f) "ngừng học" — không có căn cứ nào trong repo để đặt ngưỡng ngày
5. **Đợt 1 không redirect route cũ.** Đổi mọi nút bấm trỏ vào hub, route cũ vẫn sống nhưng không
   còn lối vào. Đợt 2 mới redirect + xóa, sau khi owner dùng thật và xác nhận đủ.
6. **Bố cục tầng 1 = phương án A** (hàng đợi toàn chiều ngang).

## 3. Nguyên tắc thiết kế

- **Hub là nơi _quản lý_; `/teach/courses/[id]` vẫn là nơi _soạn_.** Không nuốt trang soạn thảo.
- **"Cần chấm" và "Cần chú ý" là hai khối tách rời.** Mục (e) không bao giờ tự hết (không có cơ chế
  "đã bỏ qua" trong `Submission`); trộn chung thì hàng đợi không về 0 và giáo viên sẽ ngừng tin nó.
- **Di cư, không viết lại.** `GradebookView` và `SubmissionsManager` được dùng lại nguyên trạng.
- **Hai đường vào, một màn chấm.** `Bài học → bài → bài nộp` và `Học sinh → em → bài` cùng mở một
  ngăn kéo chấm; chỉ khác breadcrumb.

## 4. Kiến trúc route

Tất cả dùng **course id** (nhất quán với `/teach/courses/[id]`), không dùng slug — URL trong mockup
chỉ là minh họa.

| Route                                            | Nội dung                                                       | Ghi chú                  |
| ------------------------------------------------ | -------------------------------------------------------------- | ------------------------ |
| `/teach/classroom`                               | Tầng 1: 4 ô thống kê · Cần chấm · Cần chú ý · Các lớp đang dạy | Server component         |
| `/teach/classroom/[courseId]`                    | Tầng 2 · Tổng quan                                             |                          |
| `/teach/classroom/[courseId]/lessons`            | Tầng 2 · Bài học                                               |                          |
| `/teach/classroom/[courseId]/lessons/[lessonId]` | Bài nộp của một bài + ngăn kéo chấm                            | Bọc `SubmissionsManager` |
| `/teach/classroom/[courseId]/students`           | Tầng 2 · Học sinh                                              |                          |
| `/teach/classroom/[courseId]/students/[userId]`  | Chi tiết một học sinh                                          | **Mới hoàn toàn**        |
| `/teach/classroom/[courseId]/gradebook`          | Tầng 2 · Sổ điểm                                               | Bọc `GradebookView`      |

`TeachNav.tsx` (`:18-35`) đổi thành 4 tab: **Khóa học · Lớp học · Ngân hàng câu hỏi · Media**.
Tab "Học viên" bị gỡ (route `/teach/students` vẫn sống, chỉ mất lối vào).

Layout dùng chung `src/app/teach/classroom/[courseId]/layout.tsx`: breadcrumb + page header + 4 tab,
để 4 tab con không mỗi cái tự dựng lại chrome.

## 5. Tầng dữ liệu

### 5.1 Lib mới `src/lib/course-progress.ts` (server-only)

Tách logic tiến độ đang nằm rải trong `students/page.tsx:95-127` thành lib dùng chung.

```ts
getCourseProgress(courseId, userIds?): {
  totalLessons: number;
  byUser: Map<userId, { completed: number; lastLessonId: string | null }>;
  byModule: { moduleId, title, sortOrder, totalLessons, completedByUsers: number }[];
}
```

Bốn nơi dùng: card lớp ở tầng 1, "Lớp đang tắc ở đâu" (Tổng quan), "Đường đi trong khóa" (chi tiết
học sinh), và `/teach/students` cũ sau khi refactor.

### 5.2 Lib mới `src/lib/teacher-hub.ts` (server-only)

```ts
getTeacherCourseIds(user): string[]        // owner ∪ co-teacher ACCEPTED; admin = tất cả
getGradingQueue(user, { courseId?, take, skip }): QueueItem[]   // (a) + (b)
getAttentionItems(user, { courseId? }): AttentionItem[]         // (d) + (e)
getCourseLessonStats(courseId): LessonStat[]                    // cột của tab Bài học
getStudentDetail(courseId, userId)                              // chi tiết một học sinh
```

**Chi phí truy vấn — ràng buộc bắt buộc:**

- Tầng 1 **không được** gọi `buildGradebook` cho từng lớp (`gradebook.ts:95` là O(học sinh × hạng mục)).
  Card lớp chỉ dùng `count` + `getCourseProgress`.
- (e) ở tầng 1 chỉ là **con số gộp**: `count(enrollment của khóa) − count(submission của assignment)`,
  cho các assignment đã quá `dueAt`. **Clamp ≥ 0** — học sinh rời lớp sau khi đã nộp sẽ làm hiệu số âm.
- Danh sách **tên ai chưa nộp** chỉ tính ở tầng 2, khi đã khoanh vào một khóa/một bài.
- `Submission` có `@@unique([assignmentId, userId])` (`schema.prisma:1075`) nên đếm submission = đếm
  số học sinh riêng biệt, không cần `distinct`.

### 5.3 API

**Đợt 1 không thêm route API nào.** Các trang là server component đọc thẳng qua lib (đúng khuôn
`gradebook/page.tsx` và `students/page.tsx` hiện có). Phần client tương tác dùng lại API sẵn có:

- `GET /api/lessons/[id]/submissions` (`route.ts:33`) — danh sách bài nộp cho ngăn kéo
- `GET /api/submissions/[id]` · `PATCH /api/submissions/[id]` — mở và chấm
- `GET /api/courses/[id]/gradebook/export` — xuất CSV, vẫn gate `gradebook_export` (Ultra)
- `GET /api/courses/[id]/audio-plays` — timeline lượt nghe (tải lười trong `IntegrityDetailDialog`)

### 5.4 Thông báo khi có bài nộp (bắt buộc, nếu không hub chỉ hoạt động khi giáo viên chủ động mở)

- `POST /api/lessons/[id]/submissions` (`route.ts:86`) tạo `Notification` cho **owner + co-teacher
  ACCEPTED**, `ctaUrl = /teach/classroom/<courseId>/lessons/<lessonId>`. Theo đúng khuôn đang dùng ở
  `api/lessons/[id]/quiz/submit/route.ts:271` (đọc code đó trước, không tự chế shape).
- Chỉ bắn khi nộp **lần đầu hoặc nộp lại**, không bắn khi teacher chấm.
- `ctaUrl` của thông báo quiz (`quiz/submit/route.ts:271`) đổi từ `/teach/courses/[id]/gradebook`
  sang `/teach/classroom/[id]/gradebook`.

## 6. Đặc tả từng màn hình

Mọi chi tiết bố cục lấy từ mockup. Dưới đây chỉ ghi phần **hành vi và nguồn dữ liệu**.

### 6.1 Tầng 1 — `/teach/classroom` (bố cục A)

Thứ tự khối, từ trên xuống:

1. **Page header** — tiêu đề "Lớp học của tôi", dòng phụ đếm lớp/học viên, nút "Lọc theo khóa" (URL param `course`).
2. **4 ô thống kê** — Bài chờ chấm (đỏ) · Chờ nộp lại (vàng) · Cảnh báo liêm chính (vàng) · Quá hạn chưa nộp (xanh).
3. **Panel "Cần chấm"** — danh sách phẳng, mặc định **cũ nhất trước**, hiện 5 dòng + nút "Xem cả N mục".
   Mỗi dòng: avatar · tên học sinh — tên bài · tên lớp · số câu hoặc số tệp · chip trạng thái · tuổi · nút Chấm.
   Vạch màu bên trái: xanh lake = chờ chấm, vàng straw = đã trả lại.
4. **Panel "Cần chú ý"** — (d) và (e), chip "Không phải việc bắt buộc" ở header.
5. **Panel "Các lớp đang dạy"** — card lưới: tên · số học viên · tiến độ lớp + thanh · chip tồn đọng ·
   chip "Đồng giảng" khi tôi là co-teacher chứ không phải chủ khóa.

### 6.2 Tầng 2 · Tổng quan

- 4 ô: Tiến độ TB lớp · Bài chờ chấm · Điểm TB · Em đang tụt lại.
- **"Lớp đang tắc ở đâu"**: thanh tiến độ theo module (`getCourseProgress().byModule`), module có
  tỉ lệ tụt mạnh nhất so với module trước gắn chip "Điểm nghẽn".
- **"Việc của lớp này"**: `getGradingQueue` lọc theo `courseId`, 3 dòng + link sang tab Bài học.
- **"Em đang tụt lại"**: xếp hạng theo **% hoàn thành trong lớp**, KHÔNG phải "lâu không học" —
  đây là điểm phân biệt với mục (f) đã bỏ.
- Nút "Soạn nội dung" → `/teach/courses/[id]`.

### 6.3 Tầng 2 · Bài học

Bảng, một dòng một hạng mục chấm điểm (`getGradebookItems()`, `gradebook.ts:61`), cộng **ba cột tổng
hợp mới**: Đã nộp · Chưa chấm · Chưa nộp · Điểm TB · Hạn nộp.

- Dòng **QUIZ**: cột "Chưa chấm" hiện chip `tự chấm` (không phải 0 — 0 hàm ý có việc phải làm);
  vẫn hiện chip cảnh báo liêm chính ở cột cuối.
- Cột **Chưa nộp** chỉ có nghĩa khi assignment có `dueAt`; không có hạn ⇒ **để trống**, không hiện 0
  (0 sẽ nói dối là "ai cũng nộp rồi").
- Bấm dòng → `/teach/classroom/[courseId]/lessons/[lessonId]`.

### 6.4 Màn chấm bài — `lessons/[lessonId]`

- Bảng bài nộp + **`SubmissionsManager` di cư nguyên trạng**: chấm theo từng câu khớp `questionId`,
  đáp án mẫu cạnh bài làm, cảnh báo lệch tổng điểm (D-256).
- **Thêm mới: nút ↑ ↓ "bài trước / bài sau"** trong header ngăn kéo. Đây là cải thiện lớn nhất cho
  công việc hằng ngày — chấm 5 bài liên tiếp không phải đóng/mở lại từng em.
  Điều hướng chạy trong danh sách đang lọc, dừng ở hai đầu (không vòng).
- Breadcrumb đủ 4 cấp. Khi vào từ trục Học sinh, breadcrumb đổi thành
  _Lớp học › Lớp › Học sinh › Tên em_, **ngăn kéo giữ nguyên**.

### 6.5 Tầng 2 · Học sinh

Roster của riêng khóa. So với `StudentsTable.tsx`: thêm cột **Điểm TB** và **Chưa nộp**, và **hàng
bấm được**. Nút "Gỡ khỏi lớp" chuyển vào trang chi tiết — thao tác hủy enrollment không nên nằm cách
một cú trượt chuột với thao tác xem bài.

### 6.6 Chi tiết học sinh — `students/[userId]` (mới hoàn toàn)

- 4 ô: Tiến độ · Điểm TB · Bài chờ bạn chấm · Quá hạn chưa nộp.
- **Bảng bài chấm điểm được**: `buildGradebook(courseId, { userIds: [x] })` — đường này đã có sẵn
  (`gradebook.ts:103`, vốn dùng cho học sinh xem hàng của chính mình). Dòng "Chờ chấm" tô nền vàng
  và có nút Chấm.
- **"Đường đi trong khóa"**: timeline theo module từ `getCourseProgress`. Module bị khóa hiện chip 🔒
  (mật khẩu / lịch mở / `ModuleUnlock`) để không nhầm "em này lười" với "em này chưa được mở khóa".
- **Riêng tư:** chỉ hiện dữ liệu **trong phạm vi khóa này**; hoạt động của em đó ở lớp giáo viên khác
  không bao giờ lộ sang — giữ đúng nguyên tắc đang ghi ở `students/page.tsx:24-29`.

### 6.7 Tầng 2 · Sổ điểm

`GradebookView` di cư nguyên trạng. **Thay đổi hành vi duy nhất:** ô điểm trở thành `<button>`.

- Ô của bài **tự luận** → mở ngăn kéo chấm của đúng (học sinh × bài) đó.
- Ô của **trắc nghiệm** → mở `IntegrityDetailDialog` sẵn có (báo cáo liêm chính + lượt nghe + thời
  gian từng câu). **Không** mở "bài thi đã chấm": đã kiểm tra, **màn hình đó chưa tồn tại** — không có
  route `attempts/[id]` nào, `QuizAttempt` chỉ được đọc trong `buildGradebook` và luồng nộp bài. Dựng
  màn xem lại bài trắc nghiệm của học sinh là việc riêng, hoãn sang đợt 2.
- Chip 🎧 lượt nghe và chip rủi ro giữ nguyên, không đụng.
- Dòng chú thích dưới bảng: "Bấm vào bất kỳ ô điểm nào để mở bài làm của em đó".

## 7. Phân quyền (bắt buộc phủ đủ vai)

| Vai                     | Hành vi                                                                                                                                                                              |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Owner**               | Thấy toàn bộ hub cho khóa mình sở hữu                                                                                                                                                |
| **Co-teacher ACCEPTED** | Thấy y hệt owner ở mọi mặt _quản lý_; card lớp gắn chip "Đồng giảng". Các thứ owner-only sẵn có (sao lưu, chứng chỉ, giám sát) **không** nằm trong hub nên không phát sinh nhánh mới |
| **Co-teacher PENDING**  | Không vào được hub (chỉ `/teach/courses/[id]` hiện màn chấp nhận lời mời — `courses/[id]/page.tsx:51-67`)                                                                            |
| **Admin**               | Bypass, thấy tất cả khóa (nhất quán `admin-bypasses-all-security`)                                                                                                                   |
| **Student / guest**     | `notFound()`; `/teach/*` vốn đã bị layout chặn                                                                                                                                       |

Mọi trang gọi `isCourseTeacher(user.id, courseId)` + admin bypass, đúng khuôn `gradebook/page.tsx:28`.
**Kèm theo: sửa `students/page.tsx:40`** từ `{ ownerId }` sang cùng scope owner ∪ co-teacher ACCEPTED.

## 8. Entitlements / i18n

- **Không thêm feature key mới.** Hub miễn phí cho mọi tier. Cổng duy nhất giữ nguyên:
  `gradebook_export` (Ultra) trên nút Xuất CSV.
- Không có migration Prisma — hub chỉ đọc, cột duy nhất ghi mới là `Notification` (bảng đã có).
- **i18n bắt buộc vi + en** cho toàn bộ chuỗi mới, nhóm khóa `teach.classroom.*`. Không hardcode.

## 9. Ngoài phạm vi đợt 1

- Redirect / xóa `/teach/students`, `/teach/courses/[id]/gradebook`, `/teach/lessons/[id]/submissions` → **đợt 2**.
- Nút **"Nhắn tin"** trong mockup chi tiết học sinh: **không làm** — hệ thống chưa có nhắn tin 1-1
  (chỉ có `DiscussionMessage` theo bài và thông báo theo khóa). Bỏ nút khỏi bản hiện thực.
- Nút **"Mời học viên"** ở tab Học sinh: nối vào luồng mời sẵn có (`/api/courses/[id]/invites`); nếu
  không dùng lại được gọn thì hoãn sang đợt 2 chứ không viết luồng mời mới.
- **Màn xem lại bài trắc nghiệm đã nộp của một học sinh** (đáp án em đó chọn vs đáp án đúng): chưa
  từng tồn tại trong hệ thống, không dựng ở đợt 1.
- Mục (c) quiz điểm thấp và (f) học sinh ngừng học: đã loại, không làm.
- Danh sách "ai chưa nộp" ở tầng 1: cố ý chỉ để con số; danh sách tên ở tầng 2.

## 10. Rủi ro và bẫy đã biết

1. **Chi phí truy vấn tầng 1.** Cấm gọi `buildGradebook` theo vòng lặp qua các khóa. Nếu cần điểm TB
   cho card lớp thì phải là một phép aggregate riêng, không phải dựng cả ma trận.
2. **Hiệu số "chưa nộp" có thể âm** khi học sinh rời lớp sau khi đã nộp ⇒ clamp ≥ 0.
3. **`GradebookItem.assignmentId` có thể null** (`gradebook.ts:83`) với dữ liệu cũ dù D-255 đã bảo đảm
   mỗi lesson ASSIGNMENT có một `Assignment`. Mọi chỗ dùng phải chịu được null, không `!`.
4. **Điểm quiz là phần trăm, điểm assignment là điểm số** (`gradebook.ts:86`) — trộn hai thang khi
   tính "Điểm TB" sẽ ra số sai. Dùng đúng cách `GradebookView.tsx:154-166` đang làm: quy về % rồi mới TB.
5. **Thông báo có thể ồn.** Mỗi bài nộp một thông báo, giống đường quiz. Nếu lớp đông thì đây là chỗ
   cần xem lại ở đợt 2 (gộp theo bài), không tối ưu sớm ở đợt 1.
6. **`SubmissionsManager` và `GradebookView` đang có test cũ.** Di cư sẽ làm đường import đổi; việc
   test đang tạm dừng nhưng không được xóa test để cho qua.

## 11. Cổng chất lượng

Theo `CLAUDE.md`: việc test đang **tạm dừng**. Cổng trước khi push là **`npm run build` + `npm run lint`**,
cả hai phải xanh. Không viết test mới, không chạy suite, không hạ `coverage-baseline.json`.

Đóng phiên: thêm entry Decision Log mới vào `docs/changelogs.html` và cập nhật `MEMORY.md`.
