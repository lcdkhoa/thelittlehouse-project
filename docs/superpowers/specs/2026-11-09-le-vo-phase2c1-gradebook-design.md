# Đợt 2c-1 "Lề vở": Sổ điểm của lớp và nhãn `/teach/courses`

- **Ngày:** 2026-11-09
- **Trạng thái:** owner chốt chia 2c thành 2c-1 (Sổ điểm) và 2c-2 (Soạn khoá). Owner duyệt spec 2026-11-09.
- **Spec tổng:** `docs/superpowers/specs/2026-11-03-ui-revamp-le-vo-design.md` mục 6 (đợt 2).
- **Thiết kế:** board `Gradebook` — bản tải về `public/artifacts/Sổ điểm của lớp-html/Gradebook.dc.html`.
- **Nhánh:** `feat/le-vo-phase2-teacher-desk`, chồng tiếp trên 2b. Không merge (owner: cả epic xong mới merge).
- **Implementer:** OrcaRouter (owner 2026-11-09: OrcaRouter chạy được thì thay agy). Xem mục 8.

## 1. Mục tiêu

Giáo viên mở tab Sổ điểm của một lớp và đọc được ngay: điểm từng bài, bài nào chờ chấm, em nào thiếu bài, điểm trung bình
và tiến độ. Từ đây giáo viên bấm "Chấm N bài" để vào màn Chấm.

## 2. Hiện trạng đã đo

- Tab Sổ điểm: `src/app/teach/classroom/[courseId]/gradebook/page.tsx`. Lớp `OPEN` hiện trạng thái rỗng (dòng 34–43). Trang
  20 học sinh (dòng 16). Ô điểm Bài tập trỏ `/teach/grading` (dòng 76).
- Bảng: `src/app/teach/components/GradebookView.tsx`.
  - Cột học sinh có avatar + tên + email (dòng 170–189).
  - Ô điểm hiện `score/max`, tô màu theo % (dòng 214–223). Ô `SUBMITTED`/`RETURNED` hiện chip cảnh báo (dòng 202–206).
  - Chip liêm chính (D-182) và chip lượt nghe (D-251) mở `IntegrityDetailDialog` (dòng 231–267).
  - Cột trung bình là **phần trăm** (dòng 272–296).
  - Nút xuất Excel khoá theo tier **chủ khoá** (D-219, dòng 117–118, 349–365).
  - Nhánh `embedded = false` (breadcrumb + tiêu đề, dòng 300–344) là code chết: caller duy nhất là tab Sổ điểm, luôn truyền
    `embedded`; `/teach/courses/[id]/gradebook` chỉ còn chuyển hướng.
- Thang điểm: Bài kiểm tra `max = 100`, Bài tập `max = maxPoints` (`src/lib/gradebook.ts:87`).
- Hạn nộp: chỉ Bài tập có `dueAt`. Lớp có thể đè hạn (`classOverrides`, `dueSet`). Luật "quá hạn của một lớp" nằm ở
  `resolveOverdueBatches` (`src/lib/teacher-hub.ts:332`).
- Tiến độ: `getCourseProgress(courseId, { classId })` (`src/lib/course-progress.ts:50`), tab Học sinh đã dùng
  (`students/page.tsx:83`).
- Đầu trang lớp (tên khoá, `ClassBar`, các tab) nằm ở `classroom/[courseId]/layout.tsx`, dùng chung cho 5 tab.
- Hàng đợi: `getSubmittedLessonsQueue` (`teacher-hub.ts:233`) lọc theo `memberIds` + **mọi** khoá của giáo viên, không lọc
  theo một khoá.
- Nhãn "Bảng điều khiển": khoá `teach.dashboard.eyebrow` (`vi.ts:2048`), dùng ở `src/app/teach/courses/page.tsx:93`.

## 3. Quyết định

| #   | Quyết định                                                                                                                                                                                                                                                                                       | Ai chốt                     |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------- |
| 1   | Bảng theo board: cột Học sinh, mỗi bài chấm điểm một cột, cột Trung bình, cột Tiến độ. Cột Học sinh chỉ có tên, là link tới `/teach/classroom/[courseId]/students/[userId]` (giữ `?class=`). Bỏ avatar và email.                                                                                  | Board                       |
| 2   | Ô điểm là con số theo ngôn ngữ (vi `8,5`, en `8.5`), không tô màu theo %. Điểm tối đa ghi một lần ở đầu cột (dòng nhỏ `/10`), không lặp trong từng ô. Ô Bài tập vẫn là link tới màn Chấm. Chip liêm chính và chip lượt nghe giữ nguyên.                                                             | Board + người viết spec     |
| 3   | Ô không có điểm: `SUBMITTED` ⇒ chữ mờ "Chờ chấm"; `RETURNED` ⇒ chữ mờ "Đã trả"; chưa nộp và đã quá hạn ⇒ "Thiếu" màu `error.dark`; còn lại ⇒ "—". Ô Bài tập có trạng thái vẫn là link.                                                                                                                | Board                       |
| 4   | "Thiếu" chỉ cho Bài tập có hạn. Hạn = hạn của lớp đang chọn nếu lớp đè hạn, không thì hạn của khoá (cùng luật `resolveOverdueBatches`, không viết luật thứ hai). Áp cho cả lớp `ENDED`, vì sổ điểm là hồ sơ. Nhắc nộp (D-439) chỉ áp lớp `ACTIVE`; khác nhau có chủ đích. Bài kiểm tra không bao giờ "Thiếu". | Người viết spec             |
| 5   | Trung bình theo **thang 10**, một chữ số thập phân, theo ngôn ngữ: trung bình của `score / max` trên các ô có điểm, nhân 10. Dưới bảng có chú thích: "Điểm trung bình tính trên các bài đã chấm. Bài thiếu chưa được tính." File Excel không đổi.                                                     | Owner (2026-11-09)          |
| 6   | Tiến độ: thanh + `%` = số bài hoàn thành / tổng số bài, lấy từ `getCourseProgress` như tab Học sinh, để hai tab không lệch nhau.                                                                                                                                                                    | Board                       |
| 7   | Trên bảng có một hàng nút: "Xuất Excel" (giữ khoá D-219) và "Chấm N bài" (nút chính) khi N > 0. N = số bài `SUBMITTED` của học sinh lớp đang chọn **trong khoá này**. Đích = `/teach/grading/<lessonId>` của bài nộp cũ nhất. Không có lớp được chọn ⇒ không có hai nút.                             | Board                       |
| 8   | Bỏ nhánh `embedded = false` và prop `embedded` của `GradebookView` (code chết, mục 2).                                                                                                                                                                                                              | Người viết spec             |
| 9   | `/teach/courses` bỏ nhãn "Bảng điều khiển". Xoá khoá `teach.dashboard.eyebrow` ở `vi.ts` và `en.ts` nếu không còn chỗ dùng.                                                                                                                                                                        | Owner (memory 2c)           |

## 4. Không làm

- Không đổi đầu trang lớp (board đặt tên lớp làm tiêu đề, nhưng `layout.tsx` dùng chung cho 5 tab).
- Không đổi Soạn khoá: đợt 2c-2.
- Không đổi file Excel, không đổi schema, không migration.
- Không bỏ tính năng đang có: chip liêm chính, chip lượt nghe, phân trang, trạng thái rỗng lớp `OPEN`, khoá xuất theo tier chủ khoá.

## 5. Dữ liệu

- `buildGradebook(courseId, { classId, now })` thêm cờ `missing: true` vào ô của học sinh chưa nộp một Bài tập đã quá hạn
  (mục 3 #4). Chỉ tính khi có `classId`. Ô chưa có bản ghi được tạo với `score: null` để mang cờ này. Trường mới chỉ thêm, không đổi
  trường cũ, nên route JSON và Excel đang dùng `buildGradebook` không vỡ.
- Hàm đếm cho nút "Chấm N bài" phải lọc theo **khoá này**. Bẫy: `getSubmittedLessonsQueue` lọc theo mọi khoá của giáo viên, nên
  một học sinh học hai khoá của cùng giáo viên sẽ bị đếm cả bài của khoá kia. Thêm tham số `courseId`, hoặc dùng hàm khác có lọc khoá.
- Thời điểm "bây giờ" do server truyền vào, để test cố định được.

## 6. Test theo vai và chế độ

- Vào tab: chủ khoá, co-teacher `ACCEPTED`, admin xem được; co-teacher `PENDING` và học sinh bị chặn (giữ luật
  `requireClassroomAccess`, có test chốt).
- Xuất Excel: khoá theo tier chủ khoá, không theo tier người xem (co-teacher Ultra trên khoá của chủ Free thấy ổ khoá).
- "Thiếu": hạn khoá đã qua + không đè ⇒ Thiếu; lớp đè hạn muộn hơn chưa tới ⇒ "—"; đã nộp ⇒ không Thiếu; Bài kiểm tra ⇒ không bao
  giờ; lớp `ENDED` ⇒ vẫn tính; không có lớp ⇒ không tính.
- Trung bình: hai bài `8/10` và `45/50` ⇒ `8,5` (vi) / `8.5` (en); không có ô điểm ⇒ "—".
- "Chấm N bài": bài nộp của cùng học sinh ở khoá khác không được đếm; bài của học sinh lớp khác không được đếm; N = 0 ⇒ không có nút.
- Tiến độ trùng con số của tab Học sinh với cùng lớp.

## 7. Tiêu chí xong

- Cổng: lint, typecheck, `test:i18n`, `test:input-labels`, `test:style-literals`, `test:new-files`, `npm test`, build đều exit 0.
- Controller mở tab Sổ điểm trên trình duyệt thật (vai giáo viên) ở 1440px và 390px: bảng cuộn ngang trong khung, trang không tràn
  ngang. Không đụng file chịu lực ⇒ không bắt buộc `test:layout`; đụng thì chạy.
- Review 4 vai (Opus, effort high) sạch hoặc chỉ còn lỗi nhỏ.

## 8. Thi hành với OrcaRouter

- OrcaRouter chỉ nhận một tin nhắn và trả lời một lần. Nó không đọc được repo và không chạy được lệnh.
- Controller gửi spec, plan và **toàn bộ** nội dung các file cần sửa. OrcaRouter trả diff. Controller kiểm bằng
  `git apply --check --recount` rồi mới áp. Controller không tự sửa code; diff hỏng thì gửi lỗi lại cho OrcaRouter.
- Controller chạy mọi cổng và mọi đột biến test. Digest của OrcaRouter không phải chứng cứ.
- Không gửi `.env*`, khoá, mật khẩu, dữ liệu học sinh thật.
- Model: `deepseek/deepseek-v4.1-flash-free`, dự phòng `z-ai/glm-5.3-flash-free`. Đo ngày 2026-11-09: DeepSeek trả 429, GLM
  trả lời được; router `orcarouter/auto` hết quota.
