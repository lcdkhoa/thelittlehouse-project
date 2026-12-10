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

## Epic dài — Trình soạn bài kiểu Word (ghi nhận 2026-12-08, chưa chốt hướng)

Nguồn: giáo viên nhắn owner. Họ muốn canh chỉnh ảnh theo ý (responsive web + điện thoại), có
Layout Options như Word, kéo thả ảnh tự do, bảng biểu, biểu đồ, đồ thị, và import từ Word.

- **Ràng buộc gốc:** lưu toạ độ tự do thì không responsive được. Kéo thả phải **snap** vào vị trí
  có ngữ nghĩa (trái/phải đoạn văn, giữa hai khối, cột); dữ liệu lưu quan hệ, không lưu toạ độ.
- **Ánh xạ Layout Options:** In line → ảnh trong dòng (chưa có); Square → float (đã có, nhưng
  gắn cứng với canh trái/phải); Tight/Through → gộp vào Square; Top and Bottom → ảnh khối (đã
  có); Behind text → khối có ảnh nền; In front of text → không làm.
- **Thứ tự đề xuất:** (1) bảng đầy đủ (hiện chỉ có `insertTable` 3×3 ở `Toolbar.tsx`) + ảnh
  kiểu Word (tay nắm, Layout Options, kéo thả có snap); (2) khối cột + khối ảnh nền; (3) import
  Word qua `mammoth` (đã có, chỉ giữ cấu trúc ngữ nghĩa), gate bằng khoá `FEATURE_REGISTRY` để
  free/phí tuỳ gói; (4) biểu đồ số liệu → đồ thị hàm số (repo chưa có thư viện biểu đồ);
  (5) khối "Bảng vẽ" toạ độ % trong khung tỉ lệ cố định, chỉ khi vẫn cần.
- **Mỗi khối mới chạm 4 nơi:** node editor, `case` trong `renderDoc.tsx`, backup/restore, các
  luồng đọc JSON bài học (đếm từ, xuất nghiên cứu). NodeView mới phải test vòng render (D-477).
- **Trước khi spec:** xin 2–3 file Word bài giảng thật để đo mammoth; làm prototype kéo thả cho
  giáo viên dùng thử.

## Món cũ chưa làm (không phải tính năng mới)

- **Trang FAQ / hướng dẫn sử dụng**: i18n `teach.quiz.import.hint` vẫn trỏ tới
  `/teach/help/quiz-import` — một route **chưa từng được xây**, tức link chết trong sản phẩm.
- **Khoá cứng thanh tua video**: follow-up còn mở của D-143 (chống tua tới).
- **Teacher hub đợt 2 (D-257)**: màn **xem lại bài trắc nghiệm của học sinh chưa từng tồn tại**
  (không có route `attempts/[id]`) — giáo viên hiện không xem lại được bài học sinh đã làm.
- **Thay `exceljs` (2026-12-08)**: 4.4.0 phát hành lần cuối 12-2024, là nguồn của cả 6 lỗ
  `npm audit` (unzipper Zip Slip, archiver/glob). Tạm vá bằng `overrides`. Thay thế đề xuất:
  `write-excel-file` (chỉ ghi, MIT, còn bảo trì). Code chỉ GHI xlsx (`addWorksheet`/`addRow`/
  `getCell`/`alignment`/`font`/`fill`/độ rộng cột/`views` frozen) — spike phải xác nhận cố định
  CỘT (`xSplit: 4` ở `src/lib/classroom-excel.ts`). Loại: fork `@protobi/exceljs` vẫn kéo
  unzipper 0.10; `xlsx` (SheetJS) trên npm còn lỗ, tô màu cần bản Pro.

## Hạ tầng — đo tải & profiling (ghi nhận 2026-12-10, D-481, chưa làm)

Owner lo app không tải nổi khi người học, bài giảng và người online tăng. Chưa có mục tiêu tải nên
chưa đo. Khi có số (học viên online giờ cao điểm; số người vào **cùng một bài kiểm tra trong cùng
một phút**), làm theo thứ tự — mốc tạm nếu owner chưa có số: 500 online, 200 vào bài cùng phút.

1. **Mốc từ dữ liệu sẵn có** (2–3 ngày): `access.log` production đã ghi `durMs` mỗi request ⇒ p50/p95/
   p99 theo route; Supabase Query Performance (`pg_stat_statements`) ⇒ query chậm nhất.
2. **Load test k6** (1–1,5 tuần) trên môi trường có **DB riêng** (Docker Postgres hoặc project
   Supabase riêng) với dữ liệu giả theo quy mô mục tiêu. **Không bao giờ chạy vào production** (DB
   dùng chung, dữ liệu thật, quota Upstash). Bốn kịch bản: khách duyệt catalog; học viên học bài
   (heartbeat 30 s, tiến độ); cả lớp vào bài kiểm tra cùng phút rồi nộp; giáo viên mở sổ điểm + xuất Excel.
3. **Profiling dưới tải** (3–5 ngày): `node --cpu-prof` / clinic.js, độ trễ event loop, log query chậm
   của Prisma ⇒ 5 điểm nghẽn lớn nhất có số đo.
4. **Sửa theo số đo.** Ứng viên đọc từ code (chưa đo): 1 container / 1 tiến trình Node trên máy 4 nhân
   (chạy 3–4 bản app — session đã ở Upstash nên app không giữ trạng thái); PDF chứng chỉ / Excel / docx
   chạy trong request (dời sang worker); 0 chỗ cache cho catalog; heartbeat 30 s mỗi học viên;
   `PrismaPg` không đặt `max` (mặc định 10); giới hạn kết nối + Realtime theo gói Supabase; 1 máy 1 AZ.

Tách BE/FE (NestJS + React SPA) **không** nằm trong danh sách sửa: nó không tăng tải chịu được (D-481).

## Nền móng cho mọi món trên — ĐÃ XONG

Trước khi thêm loại thứ 10, hai đợt dọn đã đặt lưới an toàn:

- **D-281** — 12 chỗ rẽ nhánh theo loại **câu hỏi** gom về `QUESTION_TYPE_SPECS`.
- **D-282** — chỗ thứ 13 (`isDirty`, nay so sánh cấu trúc toàn draft) và bảng tiêu chí hoàn thành
  theo loại **bài học** (`rulesForType` → `Record<LessonType, …>`).

Nghĩa là: thêm một loại câu hỏi hoặc một loại bài học mà quên khai ở đâu đó nay là **lỗi biên
dịch**, không còn là bài học im lặng không lưu được. Cứ thêm loại mới, trình biên dịch sẽ chỉ
đường.
