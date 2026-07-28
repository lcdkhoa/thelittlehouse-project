# Backlog tính năng — mở rộng năng lực giảng dạy

> Sổ ghi ý tưởng để **lôi ra làm dần**, không phải cam kết. Lập 2026-07-28 (phiên rà nợ + D-281).
> Nguồn sự thật cho quyết định vẫn là `docs/changelogs.html`; file này chỉ là hàng chờ.
>
> Bối cảnh: nền tảng đang bám rất sát **APTIS** (Writing nhiều câu D-256, Multiple Matching D-249,
> gap fill D-253, chống gian lận audio D-250, ORDERING D-254). Hiện có **6 loại bài**
> (READING/VIDEO/AUDIO/QUIZ/DISCUSSION/ASSIGNMENT) và **9 loại câu hỏi**.

## Ưu tiên 1 — lỗ hổng lớn nhất: SPEAKING

APTIS có 4 kỹ năng; **Speaking hoàn toàn không tồn tại**. Đã grep toàn bộ `src/`: không một chỗ nào
dùng `MediaRecorder` — học viên không thể ghi âm câu trả lời.

Nền móng đã sẵn đến mức bất thường, nên đây là món **giá trị cao / công sức trung bình**:

- `Assignment.questions` + `Submission.rubricScores` (D-256) đã đúng khuôn "nhiều câu, giáo viên
  chấm từng câu" ⇒ về cơ bản chỉ cần thêm **một kiểu ô trả lời = ghi âm** bên cạnh short/long box.
- R2 đã nhận upload bài nộp; `AudioLessonPlayer` + đếm lượt nghe (D-250) đã có.
- Cần thêm: `MediaRecorder` → upload R2, đồng hồ đếm ngược mỗi câu (đặc trưng APTIS Speaking),
  giáo viên nghe lại trong sổ điểm.
- Quyết định cần chốt với owner: mở rộng `ASSIGNMENT` (như D-256 đã chọn cho Writing) hay thêm
  loại bài `SPEAKING` riêng.

## Ưu tiên 2 — các loại câu hỏi mới

Xếp theo tỉ lệ giá-trị / công-sức:

| Đề xuất                                               | Vì sao                                                                                       | Công sức   |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------- | ---------- |
| **Dictation (chép chính tả)**                         | Ghép AUDIO + FILL_BLANK; giới hạn lượt nghe D-250 đã có sẵn. Rất phổ biến khi dạy tiếng Anh. | Thấp       |
| **Highlight-in-passage** (chọn câu/từ trong đoạn văn) | Dạng APTIS Reading kinh điển; nay phải giả lập bằng trắc nghiệm.                             | Trung bình |
| **Hotspot / dán nhãn lên ảnh**                        | Kéo nhãn vào vùng ảnh; hạ tầng kéo-thả đã có từ CLASSIFICATION/ORDERING.                     | Trung bình |

## Ưu tiên 3 — loại bài học mới

| Đề xuất                            | Vì sao                                                                                                                                                      | Công sức   |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| **Bài LIVE trong trình phát**      | `LiveSession` đã có model + nhắc lịch nhưng **không phải một bài học** ⇒ buổi live nằm ngoài dòng chảy khóa học.                                            | Thấp       |
| **Flashcard / lặp lại ngắt quãng** | Loại bài học viên quay lại **mỗi ngày**, khác hẳn bài chỉ xem một lần. Đòn bẩy giữ chân người học.                                                          | Trung bình |
| **Đề thi thử (mock exam)**         | Gom nhiều quiz thành một bài thi **một đồng hồ chung, nhiều phần**. Hiện 1 quiz = 1 bài học nên không mô phỏng được đề APTIS trọn vẹn. Đây là thứ bán được. | Cao        |

## Ưu tiên 4 — giảm tải cho giáo viên

- **Chấm chéo (peer review)** trên bài tập — giảm tải chấm bài viết.
- **AI hỗ trợ soạn bài (Phase 14, D-135)**: đã có spec nhưng **chưa có code** — `src/lib/ai/` không
  tồn tại, `ai_generations_per_month` chưa có trong `FEATURE_REGISTRY`.

## Món cũ chưa làm (không phải tính năng mới)

- **Trang FAQ / hướng dẫn sử dụng**: i18n `teach.quiz.import.hint` vẫn trỏ tới
  `/teach/help/quiz-import` — một route **chưa từng được xây**, tức link chết trong sản phẩm.
- **Khoá cứng thanh tua video**: follow-up còn mở của D-143 (chống tua tới).
- **Teacher hub đợt 2 (D-257)**: màn **xem lại bài trắc nghiệm của học sinh chưa từng tồn tại**
  (không có route `attempts/[id]`) — giáo viên hiện không xem lại được bài học sinh đã làm.

## Nền móng cho mọi món trên — ĐÃ XONG

Trước khi thêm loại thứ 10, hai đợt dọn đã đặt lưới an toàn:

- **D-281** — 12 chỗ rẽ nhánh theo loại **câu hỏi** gom về `QUESTION_TYPE_SPECS`.
- **D-282** — chỗ thứ 13 (`isDirty`, nay so sánh cấu trúc toàn draft) và bảng tiêu chí hoàn thành
  theo loại **bài học** (`rulesForType` → `Record<LessonType, …>`).

Nghĩa là: thêm một loại câu hỏi hoặc một loại bài học mà quên khai ở đâu đó nay là **lỗi biên
dịch**, không còn là bài học im lặng không lưu được. Cứ thêm loại mới, trình biên dịch sẽ chỉ
đường.
