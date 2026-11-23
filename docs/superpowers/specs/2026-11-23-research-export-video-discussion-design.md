# Xuất theo mẫu luận văn: Xem video + Thảo luận có ô — thiết kế

> Ngày: 2026-11-23 · Trạng thái: CHỜ owner duyệt · Nối tiếp D-461 (Mã học sinh theo lớp)

## 1. Vì sao

Giáo viên (gói **Ultra**) gửi tệp mẫu `MAU-TEP-XUAT-NGOINHANHO.xlsx` (11 trang tính minh chứng luận
văn). Sau khi hỏi lại, giáo viên **chỉ cần 2 trang**:

- `5_C_Video` — xem video theo đoạn.
- `9_D_Muc52` — mục 5.2: tóm tắt, câu hỏi gửi lớp, nhật ký, số phút tự học em tự ghi. Mục này là
  **phần thảo luận** của khoá (owner xác nhận).

Bài 7 mở lúc **02/12/2026**. Hệ thống chỉ ghi được dữ liệu từ lúc bản này lên production; lượt xem
trước đó không khôi phục được (`access.log` không có tỉ lệ xem, chỉ giữ 30 ngày). **Phải deploy
trước 02/12/2026.**

Theo mô hình sản phẩm: đây là tầng **Moodle** (báo cáo hoạt động của giáo viên trong lớp của mình).
Xuất vẫn đi qua cổng `gradebook_export` hiện có (Ultra, theo tier chủ khoá); ghi nhận dữ liệu **không
gate theo tier**.

### 1.1 Hiện trạng (đã đọc code)

| Cột mẫu                         | Hiện có                                                                                                                                                                      |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mã HS, Họ tên, Lớp              | ✅ `ClassStudentCode` (D-461), `User.name`, `Class.title`                                                                                                                    |
| Đã xem hết / Xem xong lúc       | ⚠ `LessonProgress.COMPLETED`/`completedAt` chỉ ghi khi em **bấm "Hoàn thành & tiếp"** (`LessonPane.tsx:383`) — xem hết mà không bấm thì không có gì                         |
| Tỉ lệ đã xem                    | ❌ vị trí xem xa nhất chỉ ở `localStorage` (`VideoLessonPlayer.tsx:40`)                                                                                                     |
| Số lần xem lại                  | ❌ `video-play` chỉ đo băng thông gộp cho chủ khoá, chỉ video Bunny (`api/lessons/[id]/video-play/route.ts`)                                                                |
| Câu chèn đúng lần đầu           | ❌ `quiz/check` không lưu gì; chỉ câu **bắt buộc** mới gọi nó (`VideoLessonPlayer.tsx:927`); câu không bắt buộc không lên server; `/quiz/submit` chỉ giữ điểm cao nhất (D-466) |
| 4 ô của mục 5.2                 | ❌ `DiscussionMessage.body` là một ô chữ tự do                                                                                                                              |

## 2. Mục tiêu · Không làm · Phản mục tiêu

**Mục tiêu**

1. Ghi nhận việc xem của **mọi** bài VIDEO (YouTube, Vimeo, upload — đa phần giáo viên dùng YouTube):
   vị trí xem xa nhất, lần đầu xem đủ 100%, số lần xem lại, lần trả lời đầu của mỗi câu chèn.
2. Bài DISCUSSION có thể bật **ô cấu trúc** do giáo viên khai (chữ / số). Bài đăng gốc của học sinh
   điền từng ô; cả lớp thấy cả bài như thảo luận thường (owner chọn (a)).
3. File Sổ điểm .xlsx thêm 2 sheet: **Xem video** và **Thảo luận có ô**, cột đúng thứ tự mẫu.

**Không làm**

- Không đổi luật hoàn thành bài (`LessonProgress`, nút "Hoàn thành & tiếp", chứng chỉ). Cột "Xem xong
  lúc" lấy từ dữ liệu ghi nhận mới, không từ `completedAt`.
- 9 trang tính còn lại của mẫu.
- Cờ tài khoản thử — owner bỏ. Cột "Loại tài khoản" vẫn giữ, luôn ghi `HS` (quy ước 6 của mẫu: không
  đổi cột giữa các lần xuất) — _controller chốt_.
- Tách luồng thảo luận theo lớp (hiện mọi lớp của khoá thấy chung). Chỉ lọc theo lớp khi **xuất**.
- Trang `4_B_TungCau` cho câu chèn — dữ liệu theo từng câu vẫn được lưu để làm sau.

**Phản mục tiêu** (chạy được mà dính là hỏng)

- Trình phát giật, dừng, hoặc báo lỗi cho học sinh vì ghi nhận lỗi. Ghi nhận luôn best-effort, im lặng.
- Một client sửa tay request mà nhảy được lên "đã xem 100%" ngay lập tức.
- Lần trả lời đầu của câu chèn bị ghi đè bởi lần sau.
- Học sinh tự xoá được bài đăng có ô (mất minh chứng).
- Giáo viên, co-teacher, admin xem thử bị ghi như học sinh.
- Câu chèn mid-video lộ đáp án (giữ nguyên luật của `quiz/check`).

## 3. Quyết định đã chốt (owner, 2026-11-23)

| #   | Quyết định                                                                                                                         |
| --- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | Mỗi "đoạn video" là **một bài VIDEO riêng** (4 đoạn = 4 bài).                                                                       |
| Q2  | Ghi nhận cho mọi video, không phân biệt YouTube hay upload.                                                                        |
| Q3  | **Xem lại** chỉ đếm sau khi em đã xem đủ 100%. Chưa đủ 100% thì chưa có lần xem lại nào.                                           |
| Q4  | Mục 5.2: 4 ô riêng (3 chữ + 1 số). Cả bài hiện cho cả lớp.                                                                          |
| Q5  | Video: **Cách 1** — một dòng tổng hợp cho mỗi cặp học sinh × bài video (không ghi log sự kiện).                                   |
| Q6  | Thảo luận: ô do giáo viên khai trên bài; bài đăng lưu giá trị từng ô; vẫn sinh `body` chữ ghép.                                    |
| Q7  | Không có tài khoản thử.                                                                                                            |

## 4. Các cách đã cân nhắc

**Video**

| Cách                                              | Đánh giá                                                                                                                                                               |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Bảng tổng hợp học sinh × bài — ĐÃ CHỌN**     | Dữ liệu nhỏ, xuất không phải tính lại, khớp cột mẫu. Đúng nguyên tắc tối thiểu hoá (Luật 91). Mất khả năng hỏi "xem vào buổi nào".                                     |
| 2. Log mọi sự kiện, tính lúc xuất                 | Linh hoạt cho câu hỏi mới; dữ liệu lớn gấp chục lần, khó kiểm chứng cách tính, giữ nhiều dữ liệu hành vi của trẻ vị thành niên hơn mức cần.                           |
| 3. Thêm cột vào `LessonProgress`                  | Bảng dùng khắp nơi (gating, chứng chỉ, guest cũ); câu chèn vẫn cần bảng riêng. Loại.                                                                                   |

**Thảo luận**

| Cách                                               | Đánh giá                                                                     |
| -------------------------------------------------- | ---------------------------------------------------------------------------- |
| **Ô khai trên bài + giá trị trên bài đăng — CHỌN** | Một lượt = một bài đăng = một dòng xuất. Thread vẫn đọc như thường.          |
| Mỗi ô một bài đăng gắn nhãn                        | Thread rối, một lượt bị tách 4 dòng rời. Loại.                               |
| Bài tập nhiều câu (D-256) + thảo luận riêng        | Không cần code mới cho 3 ô, nhưng owner đã chốt đây là thảo luận. Loại.      |

## 5. Mô hình dữ liệu

```prisma
/// Ghi nhận xem một bài VIDEO của một học sinh (tổng hợp, KHÔNG log sự kiện — Q5).
model VideoWatch {
  id               String    @id @default(cuid())
  userId           String
  user             User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  lessonId         String
  lesson           Lesson    @relation(fields: [lessonId], references: [id], onDelete: Cascade)
  durationSec      Float     // thời lượng video (xem §6.2)
  maxWatchedSec    Float     @default(0) // vị trí xem LIÊN TỤC xa nhất (server giới hạn tốc độ tăng — §6.3)
  fullWatchedAt    DateTime? // lần ĐẦU đạt 100% (trừ dung sai) — "Xem xong lúc"; không bao giờ đổi lại
  rewatchCount     Int       @default(0)
  lastSessionId    String?   // id lượt mở bài gần nhất (client sinh mỗi lần mount trình phát)
  lastBeatAt       DateTime? // mốc server của nhịp gần nhất — dùng giới hạn tốc độ
  createdAt        DateTime  @default(now()) // lần đầu bấm phát
  updatedAt        DateTime  @updatedAt

  @@unique([userId, lessonId])
  @@index([lessonId])
  @@map("video_watches")
  @@schema("littlehouse")
}

/// Lần trả lời ĐẦU TIÊN của một học sinh với câu chèn THỨ n của một bài video. Ghi một lần, không ghi đè.
/// KHÔNG có FK tới Question (xem ghi chú dưới).
model CheckpointFirstAnswer {
  id          String   @id @default(cuid())
  userId      String
  user        User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  lessonId    String
  lesson      Lesson   @relation(fields: [lessonId], references: [id], onDelete: Cascade)
  ordinal     Int      // thứ tự câu chèn trong video, 1-based, xếp theo atSeconds rồi sortOrder
  questionId  String   // ảnh chụp id lúc trả lời — chỉ để tra cứu, KHÔNG phải khoá
  atSeconds   Int      // ảnh chụp mốc giây lúc trả lời
  correct     Boolean
  answeredAt  DateTime @default(now())

  @@unique([userId, lessonId, ordinal])
  @@index([lessonId])
  @@map("checkpoint_first_answers")
  @@schema("littlehouse")
}
```

**Vì sao khoá theo thứ tự câu, không theo `questionId` (builder check, 2026-11-23).** `PUT
/api/lessons/[id]/quiz` xoá rồi tạo lại **mọi** câu hỏi mỗi lần lưu (`quiz/route.ts:343`), và khôi phục
backup cũng vậy (`course-backup-restore.ts:281`) ⇒ mỗi lần giáo viên sửa một lỗi chính tả, mọi câu nhận
id mới. FK `onDelete: Cascade` sẽ xoá sạch lần trả lời đầu của cả lớp; không FK mà khoá theo id thì cột
K trống sau mỗi lần sửa. Khoá theo **thứ tự câu chèn trong video** sống qua việc sửa nội dung câu. Rủi ro
còn lại: giáo viên **chèn thêm / xoá / dời** câu chèn sau khi học sinh đã trả lời ⇒ thứ tự lệch. Chấp
nhận (giáo viên hiếm khi sửa cấu trúc video giữa đợt); ghi trong §13 — _controller chốt_. Sửa đường lưu
quiz thành cập nhật tại chỗ là việc lớn hơn ở editor dùng chung, không làm trong đợt này.

Thêm cột:

- `Lesson.discussionFields Json?` — `null`/`[]` = thảo luận thường. Shape
  `[{ id: string, label: string, kind: "TEXT" | "NUMBER" }]`, tối đa 8 ô, `label` 1–100 ký tự.
- `DiscussionMessage.fields Json?` — `{ [fieldId]: string | number }`. Chỉ bài đăng gốc (không phải
  trả lời) trong bài có ô.

Migration viết tay, áp bằng `npm run db:migrate:deploy` lên DB dùng chung **trước** khi tag (deploy
không chạy migration).

## 6. Quy tắc — Xem video

### 6.1 Ai được ghi

Chỉ học sinh thật: `assertLearner` + đã có `Enrollment` (D-151) + `getLessonGate` xem được + không
khoá + bài là `VIDEO`. Chủ khoá / co-teacher / admin / chế độ xem thử (`preview`) **không gửi và
không được ghi**. Sai điều kiện ⇒ server trả lỗi bình thường; client nuốt lỗi.

### 6.2 Endpoint

`POST /api/lessons/[id]/video-watch` với body (zod ở `src/lib/validation.ts`):

```ts
{ sessionId: string,            // client sinh khi trình phát mount (1 lượt mở bài)
  event: "play" | "beat" | "ended",
  position: number,             // giây, vị trí xem liên tục xa nhất theo BỘ ĐẾM GHI NHẬN (§6.2a)
  duration: number,             // giây, player.getDuration()
  fromEnded?: boolean }         // chỉ với "play": phát lại sau khi video đã chạy hết
```

- **play**: lúc bấm phát (mỗi lần chuyển sang trạng thái phát).
- **beat**: khoảng 15 giây một lần **khi đang phát**, cộng một lần lúc tạm dừng và lúc rời trang
  (`visibilitychange`/`pagehide`, `fetch(..., { keepalive: true })`).
- **ended**: khi video chạy hết.
- Rate limit theo user (gợi ý 30/60s, tên `video-watch`). Vượt ⇒ 429, client bỏ qua.
- Thời lượng: video Bunny lấy `MediaAsset.durationSec` (server). YouTube/Vimeo/file ngoài: lấy từ
  client ở lần ghi đầu, các lần sau chỉ cập nhật khi dòng đang có `durationSec = 0`.

### 6.2a Bộ đếm ghi nhận ở client (builder check, 2026-11-23)

`maxWatchedRef` hiện có **chỉ tăng khi chế độ chống tua bật** (`strict = watchEnforced && !completed &&
…`, `VideoLessonPlayer.tsx:239`). Bài MANUAL, WATCH_END không bắt buộc, hoặc bài đã hoàn thành ⇒ giá
trị đứng yên ⇒ server sẽ ghi 0% và không bao giờ có `fullWatchedAt`, không đếm được xem lại. Vì vậy:

- Thêm **một bộ đếm riêng cho ghi nhận**, luôn chạy với mọi bài VIDEO, **không bao giờ chặn tua**. Dùng
  cùng luật "phát liên tục" (`CONTINUOUS_STEP_SEC`): chỉ tăng khi vị trí mới cách mốc ≤ 2 giây. Nghĩa
  của "Tỉ lệ đã xem" = **đã xem liên tục từ đầu tới đâu**; đoạn đến bằng cách tua thì không tính —
  _controller chốt_.
- Bộ đếm **được mồi từ server**: phản hồi của `play` trả `maxWatchedSec` hiện có; client lấy
  `max(mốc hiện tại, giá trị server)`. Nhờ vậy em xem tiếp ở lượt mở bài sau vẫn cộng dồn.
- Bộ đếm chống tua cũ giữ nguyên hành vi. Khoá `localStorage` của nó (`lh:maxWatched:${lessonId}`)
  hiện **không theo người dùng** ⇒ trên máy dùng chung ở trường, em này kế thừa mốc của em kia. Sửa
  thành khoá theo cả `userId` trong đợt này (lỗi cùng vùng code, nhỏ).

### 6.3 Chống nhảy cóc

Server **không** tin `position` thẳng. `maxWatchedSec` mới =
`max(cũ, min(position, cũ + (now − lastBeatAt) × 2 + 20))` (tốc độ phát tối đa 2×, dung sai 20 giây),
và không vượt `durationSec`. Dòng mới tạo (chưa có `lastBeatAt`) chỉ nhận tối đa 20 giây. Hệ quả: muốn
"xem đủ" phải mất ít nhất ~nửa thời lượng video theo đồng hồ server.

Đây vẫn là dữ liệu client gửi (không đo được YouTube phía server) — ghi rõ trong ghi chú Decision Log.

### 6.4 Xem đủ 100% và xem lại

- **Xem đủ** = `maxWatchedSec / durationSec × 100 ≥ 100 − WATCH_THRESHOLD_TOLERANCE_PCT` (dùng đúng
  hằng số dung sai của `VideoLessonPlayer`, chuyển sang module dùng chung nếu cần). Lần đầu đạt ⇒ đặt
  `fullWatchedAt = now`, không bao giờ đổi lại.
- **Xem lại** (Q3, đề xuất đã nói với owner): khi `fullWatchedAt` **đã có từ trước request này**, một
  `play` được +1 nếu `sessionId ≠ lastSessionId` (lượt mở bài mới) **hoặc** `fromEnded = true` (phát lại
  sau khi chạy hết). Tạm dừng rồi phát tiếp trong cùng lượt mở bài: không tính. Luôn cập nhật
  `lastSessionId = sessionId`.
- Lượt mở bài mà em đạt 100% lần đầu: các lần tạm dừng/phát tiếp trong lượt đó không tính; phát lại
  sau khi chạy hết thì tính.

### 6.5 Câu chèn — lần trả lời đầu

- **Mọi** câu chèn (`atSeconds ≠ null`), bắt buộc hay không, khi em bấm xác nhận lần đầu trong lượt
  mở bài, client gửi câu trả lời lên server để chấm bằng `gradeQuestion` (cùng helper với
  `quiz/check`). Server tính `ordinal` từ danh sách câu chèn **hiện tại** của bài, rồi
  `createMany … skipDuplicates` theo `@@unique([userId, lessonId, ordinal])` ⇒ chỉ lần đầu được giữ.
- Câu **bắt buộc**: gộp vào `quiz/check` hiện có (thêm bước ghi; hành vi trả `{correct}` không đổi).
- Câu **không bắt buộc**: gọi một đường ghi riêng (hoặc `quiz/check` với cờ `recordOnly`) — **không**
  được làm thay đổi UI hiện tại (không hiện đúng/sai mid-video, không chặn video). Lỗi mạng: bỏ qua.
- Không bao giờ trả đáp án.
- Cùng luật "ai được ghi" ở §6.1 (xem thử của giáo viên: chấm như cũ, không ghi).

## 7. Quy tắc — Thảo luận có ô

- **Giáo viên khai ô** trong `LessonEditor` cho bài DISCUSSION: thêm / sửa nhãn / đổi thứ tự / chọn
  loại. **Xoá một ô đã có câu trả lời ⇒ bị chặn** (lỗi tầng 1), để không mất dữ liệu đã nộp —
  _controller chốt_. Đổi nhãn được (giá trị gắn với `id`, không với nhãn).
- **Bài đăng gốc** trong bài có ô: form hiện từng ô có nhãn thay cho ô soạn tự do. Mọi ô **bắt buộc**;
  `TEXT` 1–2000 ký tự; `NUMBER` số nguyên 0–9999. Lỗi theo 3 tầng (D-317→324), lỗi một ô = tầng 1.
  Ảnh đính kèm giữ như cũ (tuỳ chọn).
- Server sinh `body` = các dòng `"<nhãn>: <giá trị>"` theo thứ tự ô, để thông báo và mọi chỗ đang đọc
  `body` không đổi. Thread hiện bài có ô thành các đoạn có nhãn (đọc `fields` + nhãn hiện hành của bài).
- **Trả lời** (reply) luôn là chữ tự do như cũ.
- **Không có sửa bài** (hiện chỉ có DELETE). Em gõ sai thì **đăng lại**; file xuất giữ cả hai dòng
  (đúng quy ước 2 của mẫu: mỗi lượt một dòng, không ghi đè); đội dạy xoá dòng sai nếu muốn. Không thêm
  route sửa trong đợt này — _controller chốt_.
- Chủ khoá / co-teacher / admin đăng bài gốc trong bài có ô: được đăng chữ tự do (thông báo, hướng dẫn)
  — chỉ học sinh bị buộc điền ô — _controller chốt_.
- **Xoá**: học sinh **không** tự xoá được bài gốc có `fields`. Đội dạy (chủ khoá, co-teacher ACCEPTED)
  và admin vẫn xoá được (kiểm duyệt). Trả lời và bài ở thảo luận thường: giữ nguyên luật hiện tại.
- Vẫn sanitize khi render (load `rbac`).

## 8. Xuất (`buildClassroomWorkbook`)

Hai sheet thêm vào sau 3 sheet hiện có. Tên sheet và tiêu đề cột qua i18n
`teach.gradebook.excel.*` (vi + en). Chuỗi qua `sanitizeExcelText`; giờ `dd/mm/yyyy hh:mm` theo
`EXPORT_TIME_ZONE`.

**Cột chung A–E:** Mã HS · Họ tên · Lớp (`Class.title`) · Loại tài khoản (luôn `HS`) · Bài.
"Bài" = số đứng đầu tên module (`/^\s*(?:bài\s*)?(\d+)/i`, ví dụ "Bài 7: …" → 7); không có ⇒ thứ tự
module trong khoá (1-based) — _controller chốt_.

**Sheet Xem video** — **mọi** em của lớp × **mọi** bài VIDEO của khoá (em chưa xem vẫn có dòng, quy
ước 4 của mẫu), xếp theo Mã HS rồi thứ tự bài:

| Cột                          | Giá trị                                                                                                                       |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| F Đoạn video                 | thứ tự của bài VIDEO trong module (1, 2, 3…), theo cùng thứ tự với rail của trình phát                                        |
| G Đã xem hết đoạn            | `Có` nếu `fullWatchedAt` có, ngược lại `Chưa`                                                                                 |
| H Tỉ lệ đã xem (%)           | `round(min(maxWatchedSec / durationSec, 1) × 100)`; chưa có dòng ⇒ 0                                                         |
| I Xem xong lúc               | `fullWatchedAt`; trống nếu chưa                                                                                               |
| J Số lần xem lại             | `rewatchCount`; chưa có dòng ⇒ 0                                                                                              |
| K Câu hỏi chèn: đúng lần đầu | bài không có câu chèn ⇒ trống. Có câu sai ở lần đầu ⇒ 0. Mọi câu đã trả lời và đều đúng lần đầu ⇒ 1. Còn câu chưa trả lời, chưa câu nào sai ⇒ trống |

Thêm một cột cuối **Tên bài** (tiêu đề bài video) để giáo viên đối chiếu — đặt sau K nên không làm lệch
vị trí cột của mẫu — _controller chốt_.

**Sheet Thảo luận có ô** — mỗi bài đăng gốc có `fields` của một em trong lớp là một dòng (một em đăng
nhiều lần ⇒ nhiều dòng; quy ước 2 của mẫu), ở mọi bài DISCUSSION có ô của khoá:

`A–E` · `F Nộp lúc` (`createdAt`) · một cột cho mỗi ô (nhãn ô làm tiêu đề; nhiều bài có ô cùng nhãn
⇒ chung cột; thứ tự theo lần xuất hiện đầu) · cột cuối **Tên mục** (tiêu đề bài thảo luận). Ô `NUMBER`
ghi dạng số.

Lọc theo lớp: chỉ `userId ∈ getClassMemberIds(classId)` (luồng thảo luận dùng chung cho mọi lớp).

Phân quyền xuất: giữ nguyên route `GET /api/courses/[id]/gradebook/export` và cổng
`requireFeatureForTier(ownerTier, GRADEBOOK_EXPORT)`.

### 8.1 Điền bù từ dữ liệu cũ (owner chốt 2026-11-23)

Một số bài đang dạy thật trước khi bản này lên production (đo 2026-11-23: khoá "BÀI 6…", lớp 12B4 —
1 bài VIDEO luật MANUAL, 37 em COMPLETED; 4 bài DISCUSSION, 94 bài đăng gốc chữ tự do). Owner chốt:
**điền thẳng vào file xuất chính**, ô nào là số ước tính thì ghi kèm hậu tố **"(ước tính)"** ngay trong
ô (không ở tiêu đề cột — cùng một cột có em đo thật và em ước tính). Hậu tố là i18n
(`teach.gradebook.excel.estimatedSuffix`).

Sheet **Xem video** — chỉ điền ô mà dữ liệu đo thật (`VideoWatch`) chưa trả lời được, từ
`LessonProgress` của (em, bài):

| Cột | Điền bù khi | Giá trị |
| --- | --- | --- |
| G Đã xem hết | `VideoWatch.fullWatchedAt` trống **và** `LessonProgress.status = COMPLETED` | `Có (ước tính)` |
| H Tỉ lệ đã xem | Không có `VideoWatch` **và** COMPLETED **và** bài luật `WATCH_END` | `≥X (ước tính)`, X = `effectiveThreshold` |
| I Xem xong lúc | `VideoWatch.fullWatchedAt` trống **và** COMPLETED có `completedAt` | `dd/mm/yyyy hh:mm (ước tính)` |
| J Số lần xem lại | Không có `VideoWatch` | **trống** (không có dữ liệu, không đoán) |
| K Câu chèn đúng lần đầu | Không có `CheckpointFirstAnswer` | **trống** (`LessonProgress.score` là điểm CAO NHẤT, không phải lần đầu) |

Bài luật MANUAL: H để trống (COMPLETED không chứng minh đã xem). Em không có cả `VideoWatch` lẫn
`LessonProgress` ⇒ giữ như cũ `Chưa · 0 · '' · 0 · ''`.

Sheet **Thảo luận có ô** — thêm cột **"Nội dung chữ tự do (chưa tách ô)"** ngay trước cột Tên mục.
Sheet lấy MỌI bài DISCUSSION của khoá (không chỉ bài có ô); tin gốc của em trong lớp mà `fields`
trống ⇒ một dòng, `body` (sanitize) vào cột này, các cột ô để trống. Đây là chữ nguyên văn, không gắn
"(ước tính)".

Không dùng `access.log` (mục đích vận hành, R-10).

## 9. Phân quyền (D-213 — kiểm đủ vai)

| Vai                 | Bị ghi xem video / câu chèn | Khai ô thảo luận | Đăng bài có ô       | Xoá bài gốc có ô      | Thấy 2 sheet mới khi xuất |
| ------------------- | --------------------------- | ---------------- | ------------------- | --------------------- | ------------------------- |
| Học sinh            | Có                          | Không            | Phải điền đủ ô      | **Không**             | —                         |
| Chủ khoá            | Không                       | Có               | Được đăng chữ tự do | Có                    | Có (Ultra)                |
| Co-teacher ACCEPTED | Không                       | Theo quyền sửa bài hiện tại | Được đăng chữ tự do | Có | Theo gate xuất hiện tại   |
| Admin               | Không                       | Có               | Được đăng chữ tự do | Có                    | Có                        |

## 10. Pháp lý

> ⚖️ **Cảnh báo pháp lý — ghi nhận xem video + thảo luận có ô + xuất cho luận văn**
>
> - Thêm theo dõi hành vi học tập (mức xem, số lần xem lại, câu trả lời đầu) của học sinh phổ thông,
>   phần lớn **dưới 18 tuổi** → Luật 91/2025 Đ.9, Đ.11 (tối thiểu hoá, theo mục đích) [TT]; Đ.24 + Luật
>   Trẻ em Đ.33 [KT] — **mở rộng R-05** (chưa có cổng tuổi, chưa có đồng ý của cha mẹ). Đã chọn Cách 1
>   (chỉ số tổng hợp) để thu tối thiểu. Thêm dòng vào sổ §2.2.
> - Mục đích **luận văn** là mục đích của giáo viên. Privacy §3 hiện ghi giáo viên là bên kiểm soát dữ
>   liệu học tập trong lớp của họ ⇒ việc xin đồng ý của học sinh/cha mẹ cho nghiên cứu là trách nhiệm
>   của giáo viên (thường qua nhà trường). Nền tảng chỉ cung cấp công cụ. [TT]
> - Privacy §2 liệt kê "tiến độ, bài làm, điểm số, ghi chú và thảo luận" — có thể chưa đủ rõ cho
>   "mức xem video và câu trả lời trong video". Sửa chữ ⇒ vi + en cùng lúc, đổi `LEGAL_EFFECTIVE_DATE`;
>   R-09 (bắt đồng ý lại) vẫn mở.
> - Xuất dữ liệu người khác → chỉ cột cần cho việc (không thêm email vào 2 sheet mới); owner/admin
>   theo gate hiện tại; ghi vào §2.2.
> - Nội dung người dùng tạo (thảo luận) → R-15 không đổi (đã có xoá; chưa có nút báo cáo).
> - **Owner đã quyết (2026-11-23):** (1) **không** sửa privacy §2 trong đợt này; (2) **không** thêm dòng
>   nhắc về đồng ý nghiên cứu ở hộp thoại xuất. R-05 vẫn mở như cũ; đợt này ghi thêm dòng vào sổ §2.2
>   và §9 (lịch sử), không đổi trạng thái R-05.

## 11. Mã nguồn dự kiến (builder có thể đổi tên)

- `src/lib/video-watch.ts` (thuần): tính `maxWatchedSec` có giới hạn tốc độ, xem đủ, quyết định +1 xem
  lại, giá trị cột K. `src/lib/video-watch-service.ts` (`server-only`): upsert trong transaction.
- `src/app/api/lessons/[id]/video-watch/route.ts` (POST). Ghi câu chèn: sửa `quiz/check/route.ts`.
- `VideoLessonPlayer.tsx`: gửi play / beat / ended / pagehide; gửi lần trả lời đầu cho mọi câu chèn.
  File này **không** nằm trong `scripts/check-layout-guard.ts` (đã kiểm 2026-11-23); `LessonPane.tsx`
  thì có ⇒ nếu phải sửa `LessonPane` thì chạy `npm run test:layout` và dán số đo vào Decision Log.
- `src/lib/discussion-fields.ts` (thuần): parse/validate ô, dựng `body`, kiểm câu trả lời.
  Sửa `api/lessons/[id]/discussion/route.ts`, `api/discussion/[id]/route.ts` (chặn xoá),
  `DiscussionThread.tsx`, `LessonEditor.tsx`, schema PATCH bài học.
- `src/lib/classroom-excel.ts`: 2 sheet mới.
- Skill phải load: `database`, `rbac`, `component-reuse`, `learning-platform`, `legal-compliance`.

## 12. Kiểm thử

- `video-watch.test.ts`: giới hạn tốc độ (nhảy cóc bị cắt; dòng mới tối đa 20s; không vượt thời
  lượng), xem đủ đúng ngưỡng dung sai, `fullWatchedAt` không đổi lần hai, các ca xem lại (trước 100% ⇒ 0;
  lượt mở mới ⇒ +1; tạm dừng/phát tiếp cùng lượt ⇒ 0; `fromEnded` ⇒ +1; lượt đạt 100% lần đầu rồi phát
  lại sau khi hết ⇒ +1), cột K 4 trạng thái.
- Route `video-watch`: 4 vai (học sinh ghi; chủ khoá/co-teacher/admin không ghi), chưa ghi danh,
  bài khoá, bài không phải VIDEO, rate limit.
- Câu chèn: lần đầu sai rồi đúng ⇒ lưu `false`; câu không bắt buộc cũng lưu; không trả đáp án.
- Thảo luận: thiếu ô / số ngoài khoảng ⇒ 400 có `field`; `body` sinh đúng; reply tự do; học sinh xoá
  bài có ô ⇒ 403, đội dạy xoá được; xoá ô đã có câu trả lời ⇒ bị chặn.
- Xuất: em chưa xem vẫn có dòng; lọc theo lớp; cột Bài từ tên module và fallback; chặn công thức.
- Trình phát: lỗi ghi nhận không đổi hành vi phát; chế độ xem thử không gửi.
- Coverage code mới ≥ 70% (D-234).

## 13. Rủi ro đã thấy

- Dữ liệu vẫn do client gửi; §6.3 chỉ chặn nhảy cóc, không chống được script phát giả chậm.
- Nhịp 15 giây: tắt tab đột ngột có thể mất tối đa ~15 giây vị trí (đã có `keepalive` khi `pagehide`).
- Số giáo viên tự đặt tên module khác "Bài N" ⇒ cột Bài thành thứ tự module; giáo viên cần đặt tên
  đúng trước khi xuất.
- Một em xem cùng video trên 2 tab ⇒ hai `sessionId` xen kẽ có thể đếm xem lại nhiều hơn thực tế.
- Giáo viên chèn thêm / xoá / dời câu chèn sau khi học sinh đã trả lời ⇒ `ordinal` lệch, cột K có thể
  sai cho các em đã trả lời trước khi sửa (§5). Cột K tính trên các `ordinal` 1…(số câu chèn hiện tại).
- Em gõ sai bài thảo luận có ô ⇒ đăng lại ⇒ file xuất có 2 dòng; giáo viên phải tự chọn dòng (§7).
- Admin đi qua `assertLearner` ⇒ §6.1 phải loại admin tường minh (builder check).
- Hạn 02/12/2026: nếu không kịp cả hai phần, **làm phần Video trước** (không khôi phục được dữ liệu
  bị lỡ); phần thảo luận lỡ vài ngày thì học sinh vẫn đăng chữ tự do và giáo viên tách tay.

## 14. Để builder quyết

- Ghi câu chèn không bắt buộc: route riêng hay cờ trên `quiz/check`.
- Cách lấy thứ tự bài VIDEO trong module (dùng lại helper sắp xếp của rail).
- Cách client dựng `sessionId`, chu kỳ nhịp chính xác (10–20s).
- UI khai ô trong `LessonEditor` (dùng component dùng chung).
