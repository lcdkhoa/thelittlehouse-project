# Cột thời gian hoàn thành khoá học (không tính kiểm tra tổng kết) — Design

**Ngày:** 2026-11-28 · **Decision:** D-473 (controller ghi sau khi merge) · **Owner chốt:** 2026-11-28

## 1. Bối cảnh

Thầy hướng dẫn của giáo viên (luận văn, lớp 12B4) đề xuất thêm vào báo cáo một cột **tổng thời gian hoàn
thành khoá học**. Thời gian của **phần kiểm tra cuối bài** (ví dụ module "6 · KIỂM TRA TỔNG KẾT BÀI HỌC")
phải **tính riêng**, không cộng vào tổng.

Owner chốt (2026-11-28):

- **Cách C:** giáo viên **chọn module kiểm tra tổng kết ngay trong hộp thoại xuất**. Không đổi DB, không
  thêm cờ cho module.
- **Xuất cả hai nghĩa** của "thời gian hoàn thành" để tăng chi tiết:
  (a) tổng số phút thực sự làm; (b) khoảng thời gian trên lịch, từ lúc bắt đầu đến lúc xong.

Mô hình sản phẩm: tầng **Moodle** (báo cáo hoạt động lớp của giáo viên). Cổng `gradebook_export` giữ
nguyên (Ultra, tier chủ khoá, D-219).

### 1.1 Hiện trạng (đã đọc code 2026-11-28)

| Dữ kiện                                          | Nguồn                                                                                                                                                                                          |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Số giây thực làm, mỗi em × mỗi bài, mọi loại bài | `LessonActivity.activeSeconds` (`prisma/schema.prisma:1541`), ghi bởi `useLessonActivity` trong `LessonPane.tsx:148`; chỉ học sinh thật đã ghi danh, không preview/giáo viên/mô phỏng/bài khoá |
| Lần mở đầu tiên                                  | `LessonActivity.firstOpenedAt` — **chỉ có từ `prod-v1.19.0-2026` (2026-11-24 15:27 +07)**                                                                                                      |
| Lần chạm đầu tiên (cả dữ liệu cũ)                | `LessonProgress.createdAt`                                                                                                                                                                     |
| Giờ hoàn thành                                   | `LessonProgress.completedAt` (status `COMPLETED`). Bài tập: **mỗi lần nộp lại đẩy `completedAt` lên** (`submissions/route.ts:296`)                                                             |
| Bài tuỳ chọn                                     | `Lesson.optional` hoặc `Quiz.required === false` (cùng luật `isOptional` ở `research-export-progress.ts:63`)                                                                                   |
| Sheet đích                                       | "Tiến độ học tập" (`progress`), mỗi em một dòng, `classroom-excel.ts:293-347`, nằm trong 5 sheet mặc định                                                                                      |
| Hộp thoại xuất                                   | `src/app/teach/components/ExportSheetsDialog.tsx`, gọi từ `GradebookView.tsx:438`, trang `src/app/teach/classroom/[courseId]/gradebook/page.tsx`                                               |
| Route xuất                                       | `GET /api/courses/[id]/gradebook/export?format=xlsx&class=&sheets=`                                                                                                                            |

## 2. Mục tiêu · Không làm

**Mục tiêu**

1. Hộp thoại xuất có ô chọn **"Phần kiểm tra tổng kết"**: "Không tách" hoặc một module của khoá.
2. Sheet "Tiến độ học tập" có thêm 5 cột (§3), tính theo module đã chọn.
3. Lựa chọn module được nhớ theo **từng khoá** trên trình duyệt của giáo viên.

**Không làm**

- Không thêm cột/cờ vào `Module` hay bảng nào; không migration.
- Không đổi cách ghi `LessonActivity` (nhịp 30 giây, ngưỡng 45 giây).
- Không đổi các cột cũ của sheet "Tiến độ học tập" (`colCompleted`/`colTotalLessons` vẫn đếm mọi bài).
- Không đổi sheet "Tiến độ theo mục" và các sheet nghiên cứu khác.
- Không bù dữ liệu thời gian cho giai đoạn trước 2026-11-24 15:27.

## 3. Năm cột mới — sheet "Tiến độ học tập"

Thêm **sau** cột `colStatus`, theo thứ tự. Gọi **T** = tập bài thuộc module kiểm tra đã chọn (rỗng khi
"Không tách"); **H** = mọi bài khác của khoá; **H\*** = các bài **bắt buộc** trong H.

| #   | Khoá i18n                                                | Tiêu đề vi                                                   | Giá trị                                                                                                                 | Ô trống khi                                               |
| --- | -------------------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| 11  | `colStudyMinutes` (có T) / `colStudyMinutesAll` (T rỗng) | "Số phút học (không tính kiểm tra tổng kết)" / "Số phút học" | `round(Σ activeSeconds trên H / 60)` — cộng **giây** rồi mới làm tròn                                                   | em không có dòng `LessonActivity` nào trên H              |
| 12  | `colStudyStartedAt`                                      | "Bắt đầu học lúc"                                            | sớm nhất trong {`LessonActivity.firstOpenedAt`, `LessonProgress.createdAt`} trên H; định dạng `formatDateTime` (giờ VN) | không có cả hai                                           |
| 13  | `colStudyFinishedAt`                                     | "Xong phần học lúc"                                          | muộn nhất `LessonProgress.completedAt` trên H\*, **chỉ khi mọi bài H\* đều `COMPLETED`**                                | còn bài H\* chưa xong, hoặc H\* rỗng                      |
| 14  | `colStudySpanHours`                                      | "Thời gian hoàn thành (giờ)"                                 | `(cột 13 − cột 12)` tính bằng giờ, số thực làm tròn 1 chữ số thập phân, kiểu **number** trong Excel                     | cột 12 hoặc 13 trống; hiệu âm ⇒ cũng để trống             |
| 15  | `colFinalTestMinutes`                                    | "Số phút kiểm tra tổng kết"                                  | `round(Σ activeSeconds trên T / 60)`                                                                                    | T rỗng, hoặc em không có dòng `LessonActivity` nào trên T |

Quy ước:

- Ô trống = **chuỗi rỗng** `""` (giống `timeCell` của sheet nghiên cứu), không phải `"—"` và không phải `0`.
  Lý do: trống nghĩa là "không có dữ liệu", khác với 0 phút.
- Cột 11 & 15 là `number`, căn giữa như các cột số cũ (`row.getCell(c).alignment`).
- `completedAt` null trên dòng `COMPLETED` (dữ liệu cũ) ⇒ coi bài đó là **chưa có giờ xong**: cột 13 trống.
- Cột 12 dùng `LessonProgress.createdAt` làm dự phòng để học sinh học trước 24/11 vẫn có giờ bắt đầu.

### 3.1 Logic thuần

File mới `src/lib/study-time.ts` (thuần, **không** `server-only`, không Prisma), kèm `study-time.test.ts`:

```ts
export type StudyTimeLesson = { id: string; moduleId: string; required: boolean };
export type StudyTimeActivity = { lessonId: string; firstOpenedAt: Date; activeSeconds: number };
export type StudyTimeProgress = {
  lessonId: string;
  status: string; // ProgressStatus
  completedAt: Date | null;
  createdAt: Date;
};
export type StudyTimeResult = {
  studyMinutes: number | null; // cột 11
  studyStartedAt: Date | null; // cột 12
  studyFinishedAt: Date | null; // cột 13
  studySpanHours: number | null; // cột 14
  finalTestMinutes: number | null; // cột 15
};
export function computeStudyTime(input: {
  lessons: StudyTimeLesson[];
  finalTestModuleId: string | null;
  activities: StudyTimeActivity[]; // của MỘT học sinh
  progress: StudyTimeProgress[]; // của MỘT học sinh
}): StudyTimeResult;
```

Dòng activity/progress có `lessonId` không thuộc `lessons` ⇒ bỏ qua.

## 4. Route

`GET /api/courses/[id]/gradebook/export` nhận thêm query **`finalModule`** (tuỳ chọn, chỉ đường `xlsx`):

- Vắng hoặc chuỗi rỗng ⇒ `null` ("Không tách").
- Có giá trị ⇒ phải là `Module.id` **của chính khoá này** (`prisma.module.findFirst({ where: { id,
courseId }, select: { id: true } })`). Không thấy ⇒ `400` `errors.gradebookExport.finalModuleNotFound`.
  Kiểm tra sau mọi cổng hiện có (auth, tier, class) — thứ tự lỗi cũ không đổi.
- Truyền vào `buildClassroomWorkbook(..., { finalTestModuleId })`.
- Sheet `progress` không được chọn ⇒ tham số vẫn được kiểm hợp lệ nhưng không có tác dụng.

`buildClassroomWorkbook` chỉ nạp thêm dữ liệu khi `progress` được chọn:

- mở rộng `select` lesson sẵn có thêm `moduleId`, `optional`, `quiz.required`;
- `prisma.lessonActivity.findMany` (`userId`, `lessonId`, `firstOpenedAt`, `activeSeconds`) và
  `prisma.lessonProgress.findMany` (`userId`, `lessonId`, `status`, `completedAt`, `createdAt`), cả hai
  lọc `userId in memberIds` và `lessonId in` bài của khoá; bỏ qua query khi `memberIds` rỗng.

## 5. Giao diện

`ExportSheetsDialog`:

- Prop mới `modules: { id: string; title: string }[]` (thứ tự `sortOrder`) và `courseId: string`.
  `onExport(sheets, finalModuleId: string | null)`.
- Ngay dưới nhóm "Sổ điểm", **chỉ hiện khi ô `progress` đang tích**: một `ModernTextField` `select`,
  `id="export-final-module"`, nhãn "Phần kiểm tra tổng kết (tính thời gian riêng)", helper "Thời gian các
  bài trong module này không cộng vào số phút học." Lựa chọn: "Không tách" (giá trị `""`) + mỗi module
  hiện `"<số thứ tự 1-based>. <title>"`.
- Khoá ẩn đi (bỏ tích `progress`) không xoá lựa chọn; nhưng gửi đi thì **chỉ gửi khi `progress` được
  chọn**.
- Nhớ theo khoá: `localStorage["lh.gradebookExportFinalModule.<courseId>"]`, đọc khi mở hộp thoại, ghi khi
  bấm Xuất; id lưu không còn trong `modules` ⇒ "Không tách". Mọi truy cập storage trong `try/catch`.
- Khoá không có module nào ⇒ ẩn ô chọn.

`GradebookView`: prop mới `modules` (mặc định `[]`), truyền xuống hộp thoại; `handleExport` nối
`&finalModule=<encodeURIComponent(id)>` khi có id. Lỗi 400 hiện qua đường `serverErrorText` sẵn có.

Trang `gradebook/page.tsx`: nạp `prisma.module.findMany({ where: { courseId }, select: { id, title },
orderBy: { sortOrder: "asc" } })` trong `Promise.all` sẵn có, truyền `modules`.

Chữ mới vào **cả** `vi.ts` và `en.ts`: `teach.gradebook.exportDialog.finalModule.{label,helper,none}`,
`teach.gradebook.excel.{colStudyMinutes,colStudyMinutesAll,colStudyStartedAt,colStudyFinishedAt,colStudySpanHours,colFinalTestMinutes}`,
`errors.gradebookExport.finalModuleNotFound`.

## 6. Vai & quyền (D-213)

Không thêm nhánh theo vai. Route giữ nguyên: owner / co-teacher được chấp nhận / admin (admin bỏ qua cổng
tier); học sinh 403. Test: một test route chứng minh `finalModule` của **khoá khác** ⇒ 400 (chống IDOR)
cho người có quyền; các test vai hiện có phải còn xanh.

## 7. Rủi ro đã biết (ghi trong Decision Log, không sửa ở đây)

1. Trước 2026-11-24 15:27 không có số phút ⇒ cột 11/15 trống hoặc thấp với Bài 6.
2. Số phút cộng cả thời gian **xem lại sau khi đã xong**.
3. Mỗi lần vào bài mất tối đa ~30 giây cuối; thời gian ở tab khác không được tính.
4. Nộp lại bài tập đẩy `completedAt` ⇒ cột 13/14 phản ánh lần nộp cuối.
5. Cột 11 có thể lệch vài phút so với tổng cột "Số phút thực sự làm" của sheet "Tiến độ theo mục" (sheet đó
   làm tròn từng mục).

## 8. Pháp lý

Không thu thập dữ liệu mới; chỉ tổng hợp `LessonActivity` đã được owner chốt ghi nhận ở spec 2026-11-24 §10
(R-05 mở rộng theo quyết định owner). Cột mới không chứa thông tin định danh mới. Không sửa sổ pháp lý.

## 9. Tiêu chí chấp nhận

- Xuất với "Không tách": cột 11 = tổng mọi bài, tiêu đề "Số phút học", cột 15 trống.
- Xuất với module 6: cột 11 không gồm bài module 6; cột 15 = số phút module 6.
- Em chưa xong hết bài bắt buộc ngoài module 6 ⇒ cột 13, 14 trống; cột 11, 12 vẫn có số nếu có dữ liệu.
- Bài tuỳ chọn chưa làm không chặn cột 13.
- `finalModule` của khoá khác ⇒ 400 với key `errors.gradebookExport.finalModuleNotFound`.
- Lựa chọn module được nhớ khi mở lại hộp thoại cùng khoá; khoá khác không bị ảnh hưởng.
