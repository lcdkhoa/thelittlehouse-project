# Xuất đủ mẫu luận văn (11 trang) + ghi nhận dữ liệu còn thiếu — thiết kế

> Ngày: 2026-11-24 · Trạng thái: CHỜ owner duyệt · Builder check xong (5 câu: 3 controller chốt, 2 owner trả lời §13) · Nối tiếp D-467 (2 trang Xem video + Thảo luận có ô)
> và D-468. Nhánh `feat/research-export-full` (từ `master` `1c17db29`).

## 1. Vì sao

Giáo viên Ultra (khoá "BÀI 6…", lớp 12B4; mỗi bài một khoá) dùng file Sổ điểm làm minh chứng luận văn
theo mẫu `MAU-TEP-XUAT-NGOINHANHO.xlsx` (11 trang dữ liệu + 1 trang hướng dẫn). D-467 chỉ làm 2 trang
(`5_C_Video`, Thảo luận có ô). Đối chiếu file xuất thật ngày 2026-11-24
(`so-diem-bai-6-…-12b4-20261124.xlsx`) với mẫu: thiếu 9 trang, 3 sheet cũ không theo mẫu. Owner chọn
**phương án C — làm hết** (2026-11-24), gồm cả phần **ghi nhận dữ liệu** mà hệ thống chưa có.

**Hạn cứng:** Bài 7 mở **02/12/2026**. Dữ liệu ghi nhận (thời gian làm, số lần vào, lượt nộp, ô phản
tư) chỉ có từ lúc bản ghi nhận lên production; lỡ hạn là mất dữ liệu Bài 7 vĩnh viễn. Phần **xuất**
đọc dữ liệu đã lưu nên có thể lên sau.

Mô hình sản phẩm: tầng **Moodle** (báo cáo hoạt động trong lớp của giáo viên). Xuất giữ cổng
`gradebook_export` (Ultra, theo tier chủ khoá, D-219). Ghi nhận **không gate theo tier**.

### 1.1 Hiện trạng (đã đọc code 2026-11-24)

| Trang mẫu | Hiện có | Thiếu |
| --- | --- | --- |
| `1_DanhMucMuc` | dữ liệu có: `Lesson.title/optional/availableFrom`, `Assignment.dueAt` (+ lịch riêng lớp `resolveDueAt`, `class-schedule-core.ts:78`), `Quiz.maxAttempts/poolSize` | sheet |
| `2_A_TienDo` | `Tien-do-hoc-tap` = 1 dòng tổng / em | dòng em × mục × lượt; mở lần đầu; số phút; số lần vào (**không lưu**) |
| `3_B_KiemTra` | `Lich-su-kiem-tra` (email, điểm %, "Bắt đầu lúc" = "—" vì `startedAt` chỉ có ở bài thi giới hạn giờ) | cột chung, số câu đúng/tổng, ô "Trước khi em làm lại" (**không có**) |
| `4_B_TungCau` | `QuizAttempt.answers` lưu đáp án mỗi lượt theo id câu | sheet; mỗi lần lưu bài (`PUT quiz`, `quiz/route.ts:343-374`) xoá-tạo lại **mọi** câu + phương án với id mới ⇒ lượt cũ của bài đã sửa không chấm lại theo id được |
| `5_C_Video` | ✅ D-467 | — |
| `6_D_BaiNop` | `Submission` + R2 `courses/<c>/submissions/<a>/<u>.json` + `attachments` | sheet; **nộp lại ghi đè** (DB `@@unique([assignmentId,userId])`, R2 cùng khoá, nộp lại sau RETURN **xoá** `grade/feedback/gradedAt` — `submissions/route.ts:229-241`) |
| `7_D_KeHoach14`, `8_D_GhiChep22`, `9_D_Muc52`, `11_D_TuDG63` | Thảo luận có ô (D-467) và Bài tập nhiều câu SHORT/LONG/CHOICE (D-420) lưu câu trả lời theo câu | sheet theo mục |
| `10_D_SanPham6` | điểm ở `Bang-diem` | bài làm, tệp, góp ý bản 1 (bị xoá khi nộp lại), "Lý do sửa" (**không có**) |

## 2. Mục tiêu · Không làm · Phản mục tiêu

**Mục tiêu**

1. **Ghi nhận** (đợt 1, phải lên prod trước 02/12):
   - thời gian thực sự ở trong bài + số lần vào + lần mở đầu, cho mọi loại bài;
   - **mỗi lần nộp bài tập là một bản** không bị ghi đè (nội dung, tệp, điểm, góp ý của bản đó);
   - ô tuỳ chọn "Trước khi em làm lại" (bài kiểm tra) và "Lý do sửa" (nộp lại bài tập), giáo viên bật
     từng bài;
   - ảnh chụp kết quả từng câu của mỗi lượt kiểm tra lúc nộp.
2. **Xuất** (đợt 2): hộp thoại xuất cho **tích chọn từng sheet**; thêm các sheet theo mẫu; trang có ô
   **tự sinh theo mục** (mỗi bài Thảo luận có ô / Bài tập có câu hỏi = một sheet).

**Không làm**

- Không đổi luật hoàn thành bài, chứng chỉ, chấm điểm, thứ tự hiển thị câu.
- Không đổi cột/thứ tự của 5 sheet hiện có (giáo viên khác đang dùng). Sheet mẫu mới đứng riêng.
- Không tải hàng loạt tệp đính kèm thành ZIP (máy Oracle 1 GB RAM; bài nộp lớp 45 em có thể vài trăm MB).
  File xuất ghi **tên tệp theo quy ước mẫu** + đường dẫn tải từng tệp.
- Không dùng `heartbeat` để chống hoàn thành giả (issue #4) — chỉ để nền dữ liệu cho việc đó sau.
- Không điền bù "(ước tính)" cho số phút / số lần vào / mở lần đầu của dữ liệu cũ (không có nguồn nào
  đáng tin); ô để trống.
- Câu chèn video vào trang `3_B_KiemTra`: đã có ở cột K của Xem video, không lặp lại.
- Không sửa trang privacy / không thêm hộp đồng ý (owner chốt lại 2026-11-24, như D-467; xem §10).

**Phản mục tiêu** (chạy được mà dính là hỏng)

- Trình phát chậm, giật, báo lỗi vì ghi nhận. Ghi nhận luôn best-effort, im lặng.
- Một client gửi request tay mà cộng được hàng giờ "thời gian làm".
- Nội dung, tệp, điểm hay góp ý của một bản đã nộp bị mất khi em nộp lại.
- Giáo viên / co-teacher / admin xem thử bị tính như học sinh.
- Ô phản tư chặn học sinh (owner chốt: **tuỳ chọn**, bỏ trống vẫn làm/nộp được).
- Hộp thoại xuất mặc định làm file của giáo viên khác đổi khác so với hôm nay.
- Xuất làm sập server (đọc R2 không giới hạn song song, giữ cả file trong RAM quá lớn).

## 3. Quyết định đã chốt (owner, 2026-11-24)

| # | Quyết định |
| --- | --- |
| Q1 | Phạm vi **C**: mọi trang của mẫu + mọi dữ liệu còn thiếu. |
| Q2 | Hộp thoại xuất hiện **danh sách sheet có ô tích**; tích sheet nào xuất sheet đó. |
| Q3 | Trang có ô **tự sinh theo mục**: mỗi bài Thảo luận có ô / Bài tập có câu hỏi = một sheet; cột = nhãn ô / câu hỏi. Không ánh xạ cứng tên trang mẫu. |
| Q4 | "Số phút thực sự làm" / "Số lần vào mục" đo bằng **nhịp khi bài đang hiển thị**. |
| Q5 | "Trước khi em làm lại" và "Lý do sửa": **giáo viên bật từng bài, học sinh tuỳ chọn điền**. |

## 4. Các cách đã cân nhắc

- **Nơi xuất:** (a) luôn gộp mọi sheet vào file — file nặng, chậm cho mọi giáo viên; (b) **hộp thoại tích
  chọn** ⇐ owner chọn; (c) nút xuất riêng "mẫu nghiên cứu" — hai đường gần trùng nhau.
- **Trang có ô:** tự sinh theo mục ⇐ chọn; ánh xạ cứng tên trang mẫu — gãy khi giáo viên đặt khác,
  chỉ dùng cho một luận văn.
- **Đo thời gian:** nhịp 30 giây khi tab hiển thị, server tự tính khoảng ⇐ chọn; giờ mở → giờ rời — tab
  mở qua đêm ra hàng trăm phút; dùng `access.log` — sai mục đích (R-10).
- **Lượt nộp:** bảng `SubmissionVersion` ảnh chụp từng lần nộp, `Submission` giữ là bản hiện hành (mọi
  đường chấm/xem hiện có không đổi) ⇐ chọn; bỏ `@@unique` để `Submission` thành nhiều dòng — vỡ mọi
  chỗ đang `findUnique` theo cặp (chấm, player, gradebook, readiness…).
- **Từng câu:** ảnh chụp kết quả lúc nộp (`QuizAttempt.questionResults`) + chấm lại dữ liệu cũ theo câu
  hiện hành ⇐ chọn; chỉ chấm lại lúc xuất — sai khi giáo viên đã sửa câu.

## 5. Mô hình dữ liệu (một migration hand-author, đợt 1)

```prisma
model LessonActivity {            // @@map("lesson_activities"), @@schema("littlehouse")
  id            String   @id @default(cuid())
  userId        String   // FK User, onDelete Cascade
  lessonId      String   // FK Lesson, onDelete Cascade
  firstOpenedAt DateTime
  lastOpenedAt  DateTime          // mốc "open" gần nhất (để gộp lượt vào)
  lastBeatAt    DateTime          // mốc tính khoảng của nhịp kế tiếp
  visitCount    Int      @default(1)
  activeSeconds Int      @default(0)
  @@unique([userId, lessonId])
  @@index([lessonId])
}

model SubmissionVersion {         // @@map("submission_versions")
  id             String   @id @default(cuid())
  submissionId   String   // FK Submission, onDelete Cascade
  versionNo      Int      // 1, 2, 3… theo thứ tự nộp
  submittedAt    DateTime
  contentKey     String?  // khoá R2 của nội dung bản này; null = bản chỉ có tệp
  attachments    Json?    // ảnh chụp danh sách tệp lúc nộp
  revisionReason String?  // ≤ 2000 ký tự, chỉ khi bài bật askRevisionReason và versionNo ≥ 2
  grade          Int?     // ảnh chụp điểm / góp ý chấm CHO BẢN NÀY
  rubricScores   Json?
  feedback       String?
  gradedAt       DateTime?
  gradedById     String?
  @@unique([submissionId, versionNo])
}

// Thêm cột:
// Quiz.askRetakeReflection        Boolean @default(false)
// QuizAttempt.retakeReflection    String?   // ≤ 2000 ký tự
// QuizAttempt.questionResults     Json?     // ảnh chụp từng câu lúc nộp (§6.4)
// Assignment.askRevisionReason    Boolean @default(false)
```

**Điền bù trong migration:** mỗi `Submission` hiện có ⇒ một `SubmissionVersion` `versionNo = 1`, chép
`submittedAt/attachments/grade/rubricScores/feedback/gradedAt/gradedById`, `contentKey` = khoá R2 cũ
`courses/<c>/submissions/<a>/<u>.json` (SQL `INSERT … SELECT`, ghép khoá từ `Lesson.module.courseId`).
Nội dung bản nộp **trước** lần ghi đè gần nhất đã mất; không khôi phục được.

## 6. Quy tắc ghi nhận

### 6.1 Ai được ghi

Như `video-watch` (D-467): chỉ **học sinh** của khoá (`assertLearner`, có enrollment). Admin, chủ khoá,
co-teacher ACCEPTED, giáo viên xem thử ⇒ 403/204 im lặng, không ghi. Ô phản tư: chỉ học sinh viết cho
lượt/bản của chính mình.

### 6.2 Nhịp thời gian — `POST /api/lessons/[id]/activity`

Body `{ kind: "open" | "beat" }`. Server dùng **giờ server**, không nhận số giây từ client.

- `open`: tạo dòng nếu chưa có (`firstOpenedAt = lastOpenedAt = lastBeatAt = now`, `visitCount = 1`).
  Đã có: nếu `now − lastOpenedAt ≥ 10 phút` ⇒ `visitCount + 1` (tải lại trang / qua lại nhanh không tính
  là lần vào mới) — _controller chốt_. Luôn đặt `lastOpenedAt = lastBeatAt = now`.
- `beat`: `delta = now − lastBeatAt`. `delta ≤ 45 giây` ⇒ `activeSeconds += delta`; lớn hơn (tab bị ẩn,
  máy ngủ, mất mạng) ⇒ cộng 0. Luôn đặt `lastBeatAt = now`. Một update nguyên tử (SQL tính trong câu lệnh
  hoặc transaction) để hai nhịp đồng thời không cộng đôi.
- Client: hook dùng chung gắn ở nơi render **mọi** loại bài trong trình phát `/learn`. Gửi `open` khi bài
  được mở (đổi bài trong rail cũng là `open` cho bài mới); khi `document.visibilityState === "visible"`
  gửi `beat` mỗi **30 giây**; tab ẩn thì ngừng; hiện lại thì gửi `beat` ngay rồi tiếp tục nhịp (khoảng ẩn
  > 45 giây tự bị bỏ). Lỗi mạng/4xx/5xx: nuốt im lặng, không thử lại dồn.
- Rate limit theo user (cùng cơ chế các route ghi khác — load `rbac`); vượt ⇒ 429 im lặng phía client.
- Giới hạn tự nhiên: tối đa ~45 giây cộng cho mỗi 30 giây đồng hồ — client gửi dồn nhịp cũng không vượt
  thời gian thực.

### 6.3 Lượt nộp bài tập

Trong `POST /api/lessons/[id]/submissions` (giữ mọi luật hiện có: hạn, GRADED khoá, enrollment):

0. **Một bản = một lần POST nộp thành công**, kể cả nộp lại khi còn SUBMITTED (chưa chấm) — đúng quy ước 2
   của mẫu ("mỗi lượt nộp là một dòng, không ghi đè") — _controller chốt_.
1. Tính `versionNo = (bản lớn nhất hiện có) + 1` **trong transaction** (hiện `existing` đọc ngoài
   transaction, `submissions/route.ts:207`, và R2 ghi trước transaction, dòng 216). Hai lần nộp đồng thời
   không được trùng `versionNo` (dựa vào `@@unique([submissionId, versionNo])` + thử lại, hoặc khoá dòng);
   khoá R2 `v<n>.json` ghi sau khi đã có số bản. Thứ tự cụ thể: builder chọn, nhưng plan phải có test.
2. Ghi nội dung vào khoá **theo bản** `courses/<c>/submissions/<a>/<u>/v<n>.json` **và** khoá cũ (bản hiện
   hành — mọi chỗ đọc hiện nay không đổi). Bản 1 điền bù đang trỏ khoá cũ: trước khi ghi đè khoá cũ ở lần
   nộp bản 2, **chép** nội dung khoá cũ sang `v1.json` và cập nhật `contentKey` bản 1. Bất biến: **nội
   dung của một bản không bao giờ bị ghi đè**.
3. Tạo `SubmissionVersion` trong **cùng transaction** với `submission.upsert` (ảnh chụp `attachments`,
   `revisionReason`).
4. Tệp đính kèm đã tải lên giữ nguyên (hiện route không xoá tệp cũ — giữ như vậy).
5. **Chấm điểm** (`PATCH /api/submissions/[id]` và mọi đường chấm/trả lại): ghi `grade/rubricScores/
   feedback/gradedAt/gradedById` lên **bản mới nhất** đồng thời với `Submission`. Nộp lại sau RETURN vẫn
   xoá điểm trên `Submission` như cũ, nhưng điểm/góp ý của bản trước nằm lại ở `SubmissionVersion`.
6. `revisionReason`: chỉ nhận khi `askRevisionReason = true` và `versionNo ≥ 2`; trim, ≤ 2000 ký tự, rỗng
   ⇒ null; quá dài ⇒ lỗi tầng 1 (field `revisionReason`).

### 6.4 Lượt kiểm tra

- `questionResults` ghi lúc nộp (cả bài thường và bài thi), từ chính kết quả `gradeQuestion` đang tính:
  mảng theo **thứ tự câu trong trình soạn** (`Question.sortOrder`), mỗi phần tử
  `{ questionId, order, type, chosen, correct, isCorrect }` — `chosen`/`correct` là **chữ hiển thị**
  (ví dụ chữ cái phương án theo thứ tự trong trình soạn, không theo thứ tự đã xáo; nội dung điền; cặp
  nối…). Dạng hiển thị cho từng loại câu: builder chọn, nhưng SINGLE/MULTI/TRUE_FALSE bắt buộc là chữ
  cái / Đúng-Sai như mẫu. Câu GROUP: một phần tử cho mỗi câu con (`order` dạng `3.1`). Không lộ đáp án
  cho học sinh (chỉ đọc ở xuất của giáo viên).
- `retakeReflection`: khi `Quiz.askRetakeReflection = true` và em đã có ≥ 1 lượt đã chấm, màn hình bắt
  đầu lượt mới hiện ô chữ tuỳ chọn "Trước khi làm lại, em đã ôn/sửa gì?" (i18n). Gửi kèm `/quiz/start`
  (bài thi) hoặc `/quiz/submit` (bài thường), lưu lên lượt đó. ≤ 2000 ký tự; trống ⇒ null.
- "Bắt đầu lúc" (không đổi dữ liệu): bài thi = `startedAt`; bài thường = `createdAt − durationSeconds`
  kèm hậu tố "(ước tính)" (thời lượng do trình duyệt báo).

### 6.5 Bật/tắt ở trình soạn

- `Quiz.askRetakeReflection`: công tắc `ModernToggle` trong phần cài đặt bài kiểm tra.
- `Assignment.askRevisionReason`: công tắc trong cài đặt bài tập.
- Không gate tier (không phải tính năng trả phí). Ai sửa được bài thì bật được (luật quyền hiện có).
- **Sao lưu/khôi phục khoá** (`course-backup-*`): mang 2 cờ này theo (cùng chỗ đang mang `Quiz.*` /
  `Assignment.*`). Dữ liệu học sinh không vào backup (như hiện nay).

### 6.6 Đặt lại tiến độ & xoá

- `resetLearnerProgress` (D-468) xoá thêm `LessonActivity` của em trong khoá đó (cùng transaction).
  `Submission` hiện không bị reset ⇒ `SubmissionVersion` cũng không.
- Xoá tài khoản / xoá khoá / xoá bài: cascade DB. **Hiện không có đường nào xoá object R2 của bài nộp**
  (`deleteSubmissionContent`, `submission-content.ts:53`, không có nơi gọi) — đó là R-07 đang mở. Đợt này
  **không** làm dọn R2 (R-07 giữ mở); chỉ bảo đảm mọi khoá mới nằm dưới tiền tố
  `courses/<c>/submissions/<a>/<u>/` để việc dọn R-07 sau này xoá theo tiền tố là đủ — _controller chốt_.

## 7. Xuất

### 7.1 Hộp thoại

Nút "Xuất Excel" ở `GradebookView` mở hộp thoại (dùng dialog dùng chung — load `component-reuse`) gồm
danh sách sheet có ô tích, chia 2 nhóm:

| Nhóm | Sheet (id) | Mặc định lần đầu |
| --- | --- | --- |
| Sổ điểm | Bảng điểm (`gradebook`), Tiến độ học tập (`progress`), Lịch sử kiểm tra (`attempts`) | ✓ |
| Mẫu nghiên cứu | Xem video (`video`), Thảo luận có ô (`discussion`) | ✓ |
| Mẫu nghiên cứu | Danh mục mục (`catalog`), Tiến độ theo mục (`itemProgress`), Kiểm tra từng lần (`quizAttempts`), Từng câu (`quizQuestions`), Bài nộp (`submissions`), Trang theo mục (`perItem` — một ô tích sinh nhiều sheet) | ☐ |

- Mặc định lần đầu = đúng 5 sheet đang xuất hôm nay. Lựa chọn nhớ theo trình duyệt (`localStorage`).
- Có nút "Chọn tất cả / Bỏ chọn". Bấm Xuất khi không tích gì ⇒ lỗi tầng 2 (`ModernAlert`), nút không bị
  disable (quy ước form).
- Request: `GET …/gradebook/export?format=xlsx&class=<id>&sheets=gradebook,progress,…`. Server lọc theo
  allowlist id; id lạ bị bỏ; **không có `sheets`** ⇒ 5 sheet mặc định (tương thích ngược). Sau lọc rỗng
  ⇒ 400 key i18n.
- Đang xuất ⇒ nút loading; lỗi ⇒ snackbar như hiện nay. Cảnh báo ngắn khi tích `submissions` /
  `perItem`: "Có thể mất vài chục giây".

### 7.2 Quy ước chung cho các sheet mẫu mới

- Cột chung **A–E**: Mã HS · Họ tên · Lớp · Loại tài khoản (`HS`) · Bài (`unitNumber`, D-467). **Không có
  Email** (tối thiểu hoá, §10).
- Thời gian `dd/mm/yyyy hh:mm`, giờ VN (`EXPORT_TIME_ZONE`). Chuỗi qua `sanitizeExcelText`. Ô chữ dài
  hơn 32 000 ký tự ⇒ cắt + hậu tố "…(đã cắt)".
- **Mã mục** = số dạng `N.N…` ở đầu tiêu đề bài (`/^\s*(\d+(?:\.\d+)+)/`); **Tên mục** = phần còn lại đã
  trim. Không có số ⇒ Mã mục trống, Tên mục = cả tiêu đề.
- Học sinh: thành viên lớp (`getClassMemberIds`), xếp theo `sortResearchUsers` (Mã HS trước).
- Bài: thứ tự `sortResearchLessons`. Bỏ bài đã xoá.
- Cột thêm ngoài mẫu luôn đặt **sau** cột cuối của mẫu.

### 7.3 Từng sheet

**Danh mục mục (`catalog`)** — một dòng / bài: Bài · Mã mục · Tên mục · Bắt buộc/Tự chọn
(`Lesson.optional`; QUIZ thêm `Quiz.required = false` ⇒ Tự chọn) · Loại mục (i18n theo `LessonType`;
DISCUSSION có ô ⇒ "thảo luận có ô"; ASSIGNMENT có câu hỏi ⇒ "bài tập nhiều câu") · Số lượt được nộp
(QUIZ `maxAttempts`, trống = "không giới hạn"; ASSIGNMENT "không giới hạn"; khác trống) · Mở lúc (lịch
riêng lớp nếu có, rồi `Lesson` → `Section` → `Module.availableFrom`) · Hạn nộp (`resolveDueAt` theo lớp) ·
Số câu (QUIZ: `poolSize` nếu có, ngược lại số câu).

**Tiến độ theo mục (`itemProgress`)** — mọi em × mọi bài × mỗi lượt (em chưa làm vẫn có **một** dòng,
Trạng thái "chưa làm"). Lượt: QUIZ = từng `QuizAttempt` đã chấm; ASSIGNMENT = từng `SubmissionVersion`;
loại khác = 1. Cột theo mẫu: A–E · Mã mục · Tên mục · Bắt buộc/Tự chọn · Lượt · Mở mục lần đầu lúc
(`LessonActivity.firstOpenedAt`) · Nộp/hoàn thành lúc (lượt: giờ nộp; loại khác: `LessonProgress.
completedAt`) · Hạn nộp · Trạng thái (`chưa làm` / `đang làm` / `đã nộp` / `đã chấm` / `hoàn thành`) · Số
phút thực sự làm (`round(activeSeconds/60)`) · Số lần vào mục (`visitCount`). Hai cột cuối là số **của cả
bài**, chỉ ghi ở dòng lượt 1, dòng lượt sau để trống (cộng cột không bị đếm đôi) — _controller chốt_.
Không có `LessonActivity` ⇒ trống.

**Kiểm tra từng lần (`quizAttempts`)** — mỗi lượt đã chấm một dòng: A–E · Mã bài KT (mã mục) · Lần làm ·
Bắt đầu lúc (§6.4) · Nộp lúc · Số câu đúng · Tổng số câu · Trước khi em làm lại (chữ). Số câu: từ
`questionResults`. Lượt cũ (không có `questionResults`): chấm lại `answers` theo id câu hiện hành (lượt
rút đề: chỉ các câu trong `servedQuestions`); bài đã lưu lại sau khi em làm (id đổi hết) ⇒ ghép **theo vị
trí** (`Question.sortOrder`) **chỉ khi mọi câu là FILL_BLANK** (đáp án là chữ em gõ), ô ghi kèm "(ước
tính)". Còn lại ⇒ **để trống**: có câu dạng chọn hoặc GROUP (lưu lại tạo id phương án mới, đáp án cũ không
còn trỏ được — review v1 F2), số câu lệch, hoặc lượt rút đề có câu đã phát không còn — _controller chốt,
D-469_.
Không đổi đường lưu của trình soạn quiz trong đợt này (`questionResults` từ nay đã đủ). Cột thêm: Điểm (%).

**Từng câu (`quizQuestions`)** — mỗi lượt × mỗi câu: A–E · Mã bài KT · Lần làm · Câu số · Phương án HS
chọn · Đáp án đúng · Đúng/Sai (1/0). Nguồn `questionResults`; lượt cũ ⇒ chấm lại / ghép vị trí theo đúng
luật trên (ô Đúng/Sai kèm "(ước tính)"); không ghép được ⇒ bỏ dòng. Câu con GROUP dạng chọn ghi chữ cái
phương án như câu thường.

**Bài nộp (`submissions`)** — mỗi `SubmissionVersion` của em trong lớp: A–E · Mã mục · Bản/lượt · Nộp
lúc · Nội dung chữ HS gõ (văn bản thuần của bản: bài một ô = chữ của doc; bài nhiều câu = "Câu 1: …"
xuống dòng) · Tên tệp đính kèm (đặt lại theo mẫu `MãHS_B<bài>_<mã mục>_ban<n>[_k].<đuôi>`, nhiều tệp
nối "; ") · Đường dẫn tải tệp (URL trong app, cần giáo viên đăng nhập; **không** URL R2 ký sẵn/công khai
— URL ký sẵn hết hạn sau 1 giờ). Hiện không có route tải từng tệp (`GET /api/submissions/[id]` trả JSON URL
ký 1 giờ, chỉ tệp bản hiện hành) ⇒ **route mới đợt 2** `GET /api/submissions/[id]/versions/[n]/files/[k]`:
`requireAuth` → đội dạy của khoá (chủ / co-teacher ACCEPTED) hoặc admin, cổng `gradebook_export` theo tier
chủ khoá → chống IDOR (khoá tệp phải nằm trong `attachments` của đúng bản đó) → 302 tới URL ký ngắn hạn.
Giáo viên tải được tệp của **mọi bản** — _controller chốt_. Test đủ 4 vai + khách + học sinh khác. Cột thêm: Điểm · Góp ý của giáo viên · Góp ý lúc · Lý do sửa.

**Trang theo mục (`perItem`)** — một sheet cho **mỗi** bài DISCUSSION có `discussionFields` và **mỗi**
bài ASSIGNMENT có ≥ 1 câu hỏi. Tên sheet = `<mã mục> <tên mục>` cắt ≤ 31 ký tự, bỏ ký tự cấm
`[]:*?/\`, trùng ⇒ thêm `(2)`. Cột: A–E · Lượt/Bản · Nộp lúc · một cột cho mỗi ô/câu hỏi (nhãn/đề bài,
theo thứ tự hiện hành) · [bài tập: Lý do sửa · Góp ý của giáo viên · Góp ý lúc · Tên tệp đính kèm].
CHOICE ⇒ chữ các phương án đã chọn nối "; " (+ "Khác: …"); NUMBER ⇒ ô số; câu đã xoá mà còn câu trả lời ⇒
thêm cột cuối "(câu đã xoá) <đề cũ hoặc id>". Mỗi bài đăng gốc có ô (thảo luận) / mỗi bản (bài tập) = một
dòng.

### 7.4 Hiệu năng

- Chỉ truy vấn/đọc R2 cho sheet được tích.
- Đọc R2 song song tối đa **8**; một lần xuất đọc mỗi `contentKey` **một lần** (dùng chung cho
  `submissions` và `perItem`).
- Ghi chú đo trong plan: thời gian xuất lớp 12B4 (45 em) với mọi sheet phải < 30 giây trên prod.

## 8. Phân quyền (D-213 — kiểm đủ vai)

| Vai | Bị ghi nhịp / bản / ô phản tư | Bật 2 công tắc | Thấy hộp thoại + xuất |
| --- | --- | --- | --- |
| Học sinh | ✓ (chỉ của mình) | ✗ | ✗ |
| Chủ khoá | ✗ | ✓ | ✓ (Ultra theo tier chủ khoá) |
| Co-teacher ACCEPTED | ✗ | theo quyền sửa bài hiện có | ✓ (theo tier **chủ khoá**, D-219) |
| Admin | ✗ | ✓ | ✓ (bỏ qua gate) |

Route xuất giữ chặn IDOR lớp (`resolveClassForCourse`), OPEN class ⇒ 400.

## 9. Phát hành — hai đợt

- **Đợt 1 — ghi nhận** (§5, §6): migration + 4 luồng ghi + 2 công tắc. **Phải deploy trước 02/12/2026**
  (đích: 30/11 để còn một ngày dự phòng).
- **Đợt 2 — xuất** (§7): chỉ đọc dữ liệu đã lưu, lên sau cũng không mất gì.

**Owner chốt 2026-11-24: giữ luật "chỉ merge khi xong cả epic" — merge + tag MỘT lần.** Hai đợt chỉ là thứ
tự làm trong nhánh. Hệ quả: cả epic phải lên prod trước 02/12 (đích 30/11); trễ thì Bài 7 thiếu dữ liệu
ghi nhận những ngày đầu — owner chấp nhận rủi ro này. Plan làm đợt 1 trước để nếu phải cắt phạm vi thì cắt
phần xuất, không cắt ghi nhận.

## 10. Pháp lý

> ⚖️ **Cảnh báo pháp lý — ghi nhận thời gian học, lượt nộp, ô phản tư; xuất thêm sheet**
>
> - Ghi nhận thời gian ở trong bài + số lần vào của học sinh (đa phần vị thành niên) là **theo dõi hành
>   vi một người** → Luật 91/2025 Đ.9, Đ.11 [TT] — chỉ lưu số **tổng hợp** mỗi em × bài (không log từng
>   nhịp, không IP, không thiết bị); thêm dòng §2.2 sổ pháp lý. **Mở rộng R-05** (học sinh phổ thông, chưa
>   có đồng ý cha mẹ) — đây là khoảng trống P0 đang mở.
> - "Lý do sửa" / "Trước khi em làm lại" là chữ học sinh tự gõ, tuỳ chọn → Đ.9 [TT] — đúng nguyên tắc
>   tối thiểu (không bắt buộc).
> - Xuất dữ liệu người khác → tối thiểu hoá [TT] — sheet mới **không có Email**; chỉ chủ khoá / co-teacher /
>   admin; ghi vào §2.2.
> - Bản nộp cũ + tệp R2 nhiều hơn → R-07 (xoá xuyên R2) — mọi đường xoá phải dọn `v<n>.json`, không để
>   R-07 rộng thêm.
> - **Owner chốt 2026-11-24:** làm ghi nhận thời gian học dù R-05 còn mở; **không sửa trang privacy** (như
>   D-467). Ghi vào sổ pháp lý §2.2 + §9 rằng R-05 rộng thêm theo quyết định của owner.

Cập nhật sổ pháp lý cùng thay đổi: §2.2 (LessonActivity, SubmissionVersion, 2 ô chữ, sheet mới), §9 lịch
sử; sinh lại HTML (`node .claude/skills/legal-compliance/build-html.mjs`).

## 11. Kiểm thử

- Theo CLAUDE.md: file mới có test sibling; ~70% coverage code mới; đột biến từng test mới.
- **Nhịp:** cộng đúng khi `delta ≤ 45`, bỏ khi lớn hơn; gộp lượt vào trong 10 phút; hai nhịp đồng thời
  không cộng đôi; giáo viên/co-teacher/admin không ghi; hook ngừng khi tab ẩn (fake timers +
  `visibilitychange`).
- **Bản nộp:** bản 2 không ghi đè nội dung/tệp/điểm/góp ý bản 1 (cả R2 lẫn DB); chép khoá cũ sang
  `v1.json` đúng một lần; chấm ghi lên bản mới nhất; reason chỉ nhận khi bật + bản ≥ 2; xoá dọn mọi khoá
  bản.
- **Ô phản tư:** bật/tắt; trống vẫn nộp được; lượt đầu không hiện ô.
- **questionResults:** đúng thứ tự trình soạn khi xáo câu/phương án; GROUP; không trả về cho học sinh.
- **Xuất:** mỗi sheet theo cột mẫu; không có `sheets` ⇒ 5 sheet như cũ (test chốt tên + thứ tự); id lạ bị
  bỏ; rỗng ⇒ 400; tên sheet ≤ 31 ký tự, không trùng; em chưa làm có dòng ở `itemProgress`; không cột Email
  ở sheet mới; đủ 4 vai (D-213).
- **Layout (D-393):** đụng file chịu lực của trình phát ⇒ `npm run test:layout` (nạp `.env.local`) và dán
  số đo vào Decision Log.
- **Đo thật (controller):** sau đợt 1 trên prod, mở một bài bằng tài khoản STUDENT_* trên `qa-layout`
  2 phút ⇒ `activeSeconds` ≈ 120 ± 45; sau đợt 2 xuất 12B4 đủ sheet, đo thời gian.

## 12. Rủi ro đã thấy

- `PUT quiz` xoá-tạo lại câu ⇒ lượt cũ chỉ ghép được theo vị trí; giáo viên đổi thứ tự câu sau khi em làm
  ⇒ ghép sai (vì thế ghi "(ước tính)"). Từ nay `questionResults` loại bỏ rủi ro này.
- Lưu lượng nhịp: 45 em × 2 request/phút/lớp đang học — nhỏ, nhưng phải rate-limit và không log từng request
  vào `logEvent`.
- Migration điền bù chạy trên DB dùng chung có dữ liệu thật — controller áp (`db:migrate:deploy`), không
  giao implementer.
- Dữ liệu Bài 6 không có số phút / số lần vào / bản cũ — file Bài 6 vẫn trống các ô đó (không ước tính).
- Hộp thoại mới thay hành vi bấm-là-tải hiện có ⇒ test `GradebookView` cũ phải sửa có chủ đích.

## 13. Owner đã trả lời (2026-11-24)

1. Phát hành: **giữ luật, merge một lần** (§9).
2. Pháp lý: **làm, không sửa privacy** (§10).

## 14. Để builder quyết

- Tên file/hook/component; vị trí gắn hook nhịp (miễn là phủ mọi loại bài trong `/learn`, không gắn ở
  trang preview của giáo viên).
- Dạng hiển thị `chosen/correct` cho MATCHING/CLASSIFICATION/FILL_BLANK/GROUP.
- Tên sheet i18n (vi + en) và chữ trong hộp thoại.
- Cách chạy song song đọc R2 (miễn ≤ 8).
- Cách xử lý tranh chấp khi nộp đồng thời (§6.3 bước 1), miễn có test.
