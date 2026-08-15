# Bài tập viết nhiều câu (APTIS Writing) — thiết kế

- **Ngày:** 2026-07-26
- **Decision Log:** sẽ ghi thành **D-255** (bug ẩn form nộp bài) và **D-256** (bài tập nhiều câu + tab Gợi ý)
- **Trạng thái:** đã được owner chấp thuận từng quyết định trong phiên brainstorming; chưa viết code

## 1. Bối cảnh

Khách hàng dạy luyện thi APTIS Writing. Đề thi có 4 phần, mỗi phần một dạng:

| Phần   | Dạng                                                            | Ánh xạ sang hệ thống                               |
| ------ | --------------------------------------------------------------- | -------------------------------------------------- |
| Part 1 | Nhiều câu hỏi ngắn, mỗi câu một ô, 1–5 từ                       | 1 bài tập, nhiều câu `SHORT`                       |
| Part 2 | Một bài viết, giới hạn 20–30 từ, có định dạng                   | 1 bài tập, một câu `LONG`                          |
| Part 3 | Như Part 2 nhưng nhiều câu trong một bài                        | 1 bài tập, nhiều câu `LONG`                        |
| Part 4 | Đề chung (khối stimulus) + nhiều câu con, giới hạn từ khác nhau | Đề chung ở **thân bài**, các câu con là câu `LONG` |

Owner mô hình hóa **mỗi Part = một module + một lesson `ASSIGNMENT`** (đã xác nhận trên dữ liệu thật: module "Part 1" chứa lesson "Writing" trong khóa `on-tap-thi-aptis-writing-tuan-1`).

### Hai vấn đề tách biệt

**(A) Bug — form nộp bài bị ẩn im lặng.** Truy vấn DB read-only xác nhận lesson "Writing" là `ASSIGNMENT` nhưng **không có row `Assignment`**. Chuỗi nhân quả:

1. `GET /api/lessons/[id]/submissions` trả `assignment: null` khi thiếu row (`src/app/api/lessons/[id]/submissions/route.ts:33-35`).
2. `AssignmentSubmit` gặp `!assignment` và không có lỗi ⇒ `return null` (`src/app/courses/components/AssignmentSubmit.tsx:138-147`).
3. Học sinh (đã đăng nhập, đã enroll) thấy đề bài rồi trống trơn, không một dòng thông báo. Giáo viên cũng không biết mình thiếu bước cấu hình.

**(B) Feature — bài tập hiện chỉ có một ô tự do.** `Assignment` không có khái niệm câu con, giới hạn số từ, hay đáp án mẫu. Model chỉ có `maxPoints / dueAt / allowLate / submissionTypes / maxFileSizeMB / maxFiles / rubric`.

## 2. Quyết định nền tảng: mở rộng ASSIGNMENT, không mở rộng QUIZ

Owner đã cân nhắc và loại hướng "thêm question type `WRITING` vào QUIZ". Lý do:

| Việc cần có                         | QUIZ                                  | ASSIGNMENT                     |
| ----------------------------------- | ------------------------------------- | ------------------------------ |
| Nhiều câu + đề chung                | ✅ `GROUP` có `stimulus` + `children` | ❌                             |
| Editor soạn nhiều câu, media, LaTeX | ✅ `QuizEditor`                       | ❌                             |
| Giải thích từng câu                 | ✅ `Question.explanation`             | ❌                             |
| **Giáo viên chấm điểm + nhận xét**  | ❌ quiz chấm máy tức thì              | ✅ `SubmissionsManager`        |
| Trả bài để sửa, nộp lại             | ❌                                    | ✅ `SUBMITTED/GRADED/RETURNED` |
| Rubric                              | ❌                                    | ✅ `Assignment.rubric`         |

Yêu cầu **giáo viên chấm** là nửa đắt nhất, và chỉ ASSIGNMENT có sẵn. Chọn QUIZ sẽ phải xây mới toàn bộ màn hình chấm **và** sửa ngữ nghĩa `score/passed/completion` đang giả định "máy chấm xong ngay" (`quiz/submit/route.ts:114-117`) — rủi ro hồi quy cao. Ngoài ra bài viết vốn hợp mô hình assignment (nộp một lần, có deadline, giáo viên phê, cho sửa lại) hơn mô hình quiz (làm lại nhiều lượt, có đồng hồ, đạt 70% thì qua).

**Hệ quả có ý thức:** không thể trộn câu trắc nghiệm với câu viết trong cùng một bài. Nếu về sau cần, sẽ mở một epic riêng cho hướng QUIZ.

## 3. Dữ liệu

### 3.1 `Assignment.questions` (cột JSON mới, nullable)

```ts
questions: {
  id: string;              // ổn định, sinh khi soạn; là khóa của bài làm và của điểm
  prompt: string;          // đề của câu
  inputKind: "SHORT" | "LONG";
  minWords?: number;
  maxWords?: number;
  maxPoints: number;
  sample?: string;         // đáp án gợi ý
  explanation?: string;    // giải thích
}[] | null
```

- `null` hoặc `[]` ⇒ bài tập tự do **đúng như hiện nay**. Tương thích ngược tuyệt đối, không phải chuyển đổi bài cũ.
- Khi có câu: `Assignment.maxPoints` **phải** bằng `Σ questions[].maxPoints`; server trả 400 nếu lệch — đúng luật `rubricValid` đang dùng cho rubric (`AssignmentConfigPanel.tsx`).
- **Rubric và câu loại trừ nhau:** bài có câu thì ẩn rubric, và ngược lại. Câu **đóng luôn vai trò** tiêu chí chấm.
- Additive + nullable ⇒ migration chỉ thêm cột, không drop gì.

### 3.2 Bài làm trong R2

Hiện tại `courses/<courseId>/submissions/<assignmentId>/<userId>.json` chứa **một** doc ProseMirror (`src/utils/submission-content.ts:15-20`). Đổi thành:

```ts
{ answers: { [questionId]: string | ProseMirrorDoc } }
```

- Câu `SHORT` lưu **chuỗi thuần**; câu `LONG` lưu **doc ProseMirror**.
- Đọc phải nhận **cả hai** định dạng: một doc trần (bài cũ) ⇒ hiểu là bài tự do; có khóa `answers` ⇒ bài nhiều câu. Không cần script chuyển đổi.

### 3.3 Điểm từng câu

Tái dùng `Submission.rubricScores` (`[{ title, score }]`) vì `SubmissionsManager` đã có sẵn cơ chế `effectiveGrade = tổng điểm tiêu chí` (`SubmissionsManager.tsx:95-96`).

**Sửa một khiếm khuyết sẵn có:** hiện khớp theo `title` (`SubmissionsManager.tsx:109-110`), nên hai câu trùng đề sẽ đè điểm nhau. Thêm `questionId` vào từng phần tử và khớp theo nó, `title` giữ lại để đọc cho người.

## 4. Soạn bài (giáo viên)

`AssignmentConfigPanel` thêm khối **"Các câu hỏi"**: thêm / xóa / sắp xếp; mỗi câu có đề bài, kiểu ô (ngắn / dài — **giáo viên chọn từng câu**), số từ tối thiểu–tối đa, điểm, đáp án gợi ý, giải thích.

Đề chung của cả Part (khối stimulus) vẫn viết ở **thân bài** bằng block editor — không thêm field mới, vì owner đã và đang làm đúng cách đó.

Khối rubric bị ẩn khi danh sách câu không rỗng.

## 5. Học sinh làm bài

`AssignmentSubmit` render danh sách câu theo thứ tự:

- Câu `SHORT` ⇒ ô một dòng, không định dạng.
- Câu `LONG` ⇒ `SubmissionEditor` (đã có, thanh công cụ đúng như ảnh tham khảo).
- Bộ đếm **"Số từ 24/30"** hiện dưới ô bất cứ khi nào câu có `maxWords`, **kể cả câu `SHORT`** (Part 1 giới hạn 1–5 từ nên vẫn cần đếm). Câu không đặt giới hạn thì không hiện gì. Vượt giới hạn ⇒ đổi màu cảnh báo **nhưng vẫn nộp được** — giáo viên trừ điểm khi chấm. Không chặn gõ, không chặn nút nộp.
- Nộp **một lần cho cả bài** (một `Submission`, giữ nguyên luồng hiện tại).

Luật "phải có text hoặc ít nhất một file" (`submissions/route.ts:98`) định nghĩa lại cho bài nhiều câu: **ít nhất một câu có nội dung**.

## 6. Tab "Gợi ý" ở sidebar

Thêm tab thứ tư vào `LessonSideRail` (cạnh Phụ đề / Ghi chú / Tệp, `LessonSideRail.tsx:58-72`), chỉ xuất hiện với lesson `ASSIGNMENT` có ít nhất một câu mang `sample` hoặc `explanation`.

**Điều kiện mở khóa:** `đã nộp` **HOẶC** `đã đóng hạn` (`dueAt` đã qua và `allowLate = false`). Giáo viên / co-teacher / admin xem được ngay, không cần nộp.

**Bảo mật:** server **không gửi** `sample`/`explanation` xuống client khi chưa đủ điều kiện mở — tách khỏi payload cấu hình câu. Không thể xem trộm bằng DevTools. Trước khi mở, tab vẫn hiện nhưng khóa kèm dòng "nộp bài xong mới xem được".

## 7. Chấm bài (giáo viên)

`SubmissionsManager` khi bài có câu: hiển thị bài làm **theo từng câu**, mỗi câu một ô điểm, tổng tự cộng qua cơ chế `effectiveGrade` đã có. Đáp án gợi ý hiện cạnh mỗi câu để giáo viên tham chiếu. Nhận xét chung + "trả bài để sửa" giữ nguyên.

## 8. Sửa bug (A) — ba lớp phòng thủ

Đây là bug do **thiếu dữ liệu**, nên vá ở cả ba tầng:

1. Lesson được tạo hoặc đổi type thành `ASSIGNMENT` ⇒ **tự tạo row `Assignment` mặc định**.
2. **Backfill** các lesson `ASSIGNMENT` đang thiếu row (lesson "Writing" của owner nằm trong nhóm này).
3. `AssignmentSubmit` **không bao giờ `return null` im lặng** nữa: thiếu cấu hình ⇒ học sinh thấy thông báo, giáo viên thấy cảnh báo kèm link tới panel cấu hình.

Ghi chú: lesson đổi từ `ASSIGNMENT` sang type khác thì **giữ** row `Assignment` — đổi lại không mất cấu hình. Không xóa.

## 9. Gói cước

**Miễn phí, không thêm key nào vào `FEATURE_REGISTRY`** — theo tiền lệ ORDERING (D-254). Số lượng bài tập đã bị giới hạn bởi `max_assignments_per_course` sẵn có.

## 10. Edge case & behavior ẩn (bắt buộc xử lý)

| #   | Tình huống                                                  | Xử lý                                                                                                                                                                                                                                                                                                                                        |
| --- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Giáo viên sửa/xóa câu **sau khi** học sinh đã nộp           | Bài làm mồ côi theo `questionId` phải hiện kèm nhãn "câu đã bị xóa". **Tuyệt đối không nuốt mất bài của học sinh.**                                                                                                                                                                                                                          |
| 2   | Sửa `maxPoints` của câu **sau khi** đã chấm                 | Hiện cảnh báo lệch tổng; **không** tự ghi đè điểm đã chấm                                                                                                                                                                                                                                                                                    |
| 3   | Quá hạn, `allowLate = false`, học sinh chưa nộp             | Vẫn mở gợi ý (hết hạn thì không còn gì phải bảo vệ)                                                                                                                                                                                                                                                                                          |
| 4   | Bài bị `RETURNED` để sửa, gợi ý đã mở                       | Giữ mở — đã nộp là đã mở. Hành vi có ý thức, không phải sơ suất                                                                                                                                                                                                                                                                              |
| 5   | Guest / link chia sẻ                                        | Bài tập đã bị khóa (`LessonPane.tsx:823`); tab Gợi ý **không được lộ** qua đường này                                                                                                                                                                                                                                                         |
| 6   | Giáo viên xem thử (preview) / co-teacher / admin            | Xem gợi ý được ngay; nếu theo luật "nộp mới xem" thì giáo viên tự khóa chính mình                                                                                                                                                                                                                                                            |
| 7   | Đếm số từ: dán HTML, xuống dòng, dấu câu, tiếng Việt có dấu | Một hàm đếm **duy nhất**, có test riêng. Chỉ dùng để hiển thị ⇒ không ảnh hưởng điểm                                                                                                                                                                                                                                                         |
| 8   | Câu ngắn lưu chuỗi, câu dài lưu doc                         | Zod union nhận cả hai; nếu không sẽ 400 mà không rõ lý do                                                                                                                                                                                                                                                                                    |
| 9   | Bài cũ (một ô tự do), `questions` rỗng                      | Đi **nguyên** đường cũ: một `SubmissionEditor`, rubric bình thường                                                                                                                                                                                                                                                                           |
| 10  | Sao lưu / phục hồi khóa học                                 | **Đã kiểm chứng và giả định ban đầu là SAI:** chỉ `backupAssignmentSchema` tự thừa hưởng (`course-backup-schema.ts:77`), còn `course-backup-export.ts:87-96` **và** `course-backup-restore.ts:250-258` đều liệt kê từng cột ⇒ phải thêm `questions` vào **cả hai**, nếu không phục hồi khóa học sẽ xóa sạch cấu hình câu hỏi mà không báo gì |
| 11  | Ô sổ điểm                                                   | `max` vẫn là `Assignment.maxPoints` (`gradebook.ts:22`) — không đổi                                                                                                                                                                                                                                                                          |
| 12  | Hoàn thành bài học                                          | Nộp bài = hoàn thành, không đổi (`SUBMIT_ASSIGNMENT`, D-135)                                                                                                                                                                                                                                                                                 |

## 11. i18n

Mọi chuỗi mới phải có **cả `vi` và `en`** trong `src/i18n/messages/`. Không hardcode chuỗi trong component.

## 12. Kiểm thử

Theo chỉ thị owner ngày 2026-07-25, **việc viết và chạy test đang tạm dừng**. Cổng chất lượng duy nhất trước khi push: `npm run build` + `npm run lint` (đều phải xanh).

Ngoại lệ cần cân nhắc khi tới bước thực thi: hàm đếm từ và bộ đọc/ghi bài làm hai định dạng là logic thuần, rất rẻ để test và rất dễ sai âm thầm — sẽ đề xuất owner cho phép test riêng hai chỗ đó.
