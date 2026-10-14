# Bài tập: làm lại layout màn làm bài (học sinh) và màn soạn (giáo viên) — thiết kế (D-425)

- **Ngày:** 2026-10-14
- **Trạng thái:** ĐÃ CÀI — READY FOR EXTERNAL AUDIT (2026-10-14)
- **Nhánh việc:** `feat/assignment-layout-redesign` (tách từ `master` @ `193a4fb2`)
- **Plan thi hành:** `docs/superpowers/plans/2026-10-14-assignment-layout-redesign.md`
- **Người thi hành:** Antigravity, theo `docs/agent-handbook/ANTIGRAVITY.md`
- **Review sau khi xong:** Claude Opus, đủ 4 vai Tech Lead/PM/BA/QA (D-409)
- **Bản thiết kế đã duyệt:** https://claude.ai/artifact/H4K3dPULdtWxbYNHq3t3Ec (canvas 4 màn, riêng tư
  — Antigravity không mở được; spec này mô tả đủ để làm mà không cần nó)
- **Nối tiếp:** D-256 (bài tập nhiều câu), D-420→424 (câu CHOICE), D-317/318 (báo lỗi 3 tầng),
  D-393 (cổng layout), D-213 (test theo hành vi đủ vai)

---

## 0. Đọc trước khi làm

1. **§8 Bẫy đã biết** liệt kê những chỗ code hiện tại sẽ **hỏng im lặng** hoặc làm **vỡ hàng loạt
   test** nếu làm theo cách hiển nhiên. Đọc §8 trước dòng code đầu tiên.
2. Spec là nguồn chuẩn cho **cái gì**; plan là nguồn chuẩn cho **thứ tự và cách**. Mâu thuẫn ⇒
   **spec thắng**, ghi `Ruling:` vào ledger.
3. §10 không còn câu hỏi mở. Gặp tình huống spec không nói ⇒ theo `ANTIGRAVITY.md` §7.

## 1. Bối cảnh — 5 lỗi owner báo, nguyên nhân đã đọc trong code

| #   | Owner thấy                                                                     | Nguyên nhân (đã đọc tận mắt)                                                                                                                                                               |
| --- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Form mở khoá hiện **"Incorrect password"** tiếng Anh trên giao diện tiếng Việt | `src/lib/access-unlock.ts:116` trả `jsonError(403, "Incorrect password")`; `UnlockForm.tsx:67` qua `serverErrorMessage` — câu văn xuôi đi thẳng ra màn hình (`resolve-field-error.ts:62`). |
| 2   | Nhãn **"Bài làm của bạn"** đứng ngay khi học sinh mới bắt đầu, nghe như đã nộp | `AssignmentSubmit.tsx:407` bọc form trong `GroupCard label={t("courses.assignment.yourWork")}`.                                                                                            |
| 3   | **"Thông tin bài học"** thật ra là mục tiêu / hướng dẫn giáo viên viết         | `LessonInstructions.tsx:36` dùng chung `courses.player.instructionsTitle` cho mọi loại bài.                                                                                                |
| 4   | Ô **"Điểm tối đa"** và **"Hạn chót nộp bài"** lệch nhau, "nhảy lung tung"      | `AssignmentConfigPanel.tsx:385` dùng `labelPlacement="above"` (nhãn trên, ô MUI medium cao 56px); `:397` `ModernDateTimePicker` chỉ có nhãn nổi trên viền (ô cao 48px).                    |
| 5   | (tìm thêm khi đọc code) Chip **"100 bài tập"**                                 | `AssignmentSubmit.tsx:367` ghép `maxPoints` với nhãn loại bài `courses.player.type.assignment`. Đúng phải là "100 điểm".                                                                   |

## 2. Quyết định của owner (2026-10-14)

1. **Tổng điểm tự cộng.** Bài có câu hỏi ⇒ Tổng điểm = tổng điểm các câu, **chỉ đọc**. Bài không có
   câu hỏi ⇒ vẫn gõ tay như cũ (rubric so với số này).
2. **Đáp án tham khảo hiện dưới từng câu** — **sửa bởi D-427:** chỉ khi bài đã chấm hoặc đã đóng (học
   sinh hết sửa được); học viên tự do (`selfCheckOnly`) thấy ngay sau khi nộp; khi ẩn có dòng báo
   `courses.assignment.answerKeyAfterGrading`. Tab "Gợi ý" ở rail bên phải
   (`LessonSideRail.tsx`) **giữ nguyên, không sửa**.
3. **Tiêu đề câu = dòng đầu của đề bài**; các dòng sau hiện nhỏ bên dưới. **Không đổi schema.**
4. **Màn hẹp:** hàng thông tin tự xuống dòng.
5. **Duyệt mở rộng component dùng chung `ModernDateTimePicker`** bằng prop `labelPlacement`
   (mặc định giữ hành vi cũ).
6. **Duyệt sửa `LessonPane.tsx`** (file chịu lực layout) đúng **một** chỗ: truyền tiêu đề riêng cho
   panel hướng dẫn của bài ASSIGNMENT. Kèm nghĩa vụ chạy `npm run test:layout` (§8.6).
7. **Vai:** Antigravity thi hành; Claude Opus review 4 vai như các đợt trước.

## 3. Phạm vi

### 3.1 Làm

**Học sinh (trình phát `/courses/<slug>/learn?lesson=<id>`, bài ASSIGNMENT):**

- Panel hướng dẫn đổi tiêu đề thành **"Hướng dẫn của giáo viên"** (chỉ bài ASSIGNMENT; VIDEO /
  AUDIO / DISCUSSION giữ "Thông tin bài học").
- **Hàng thông tin** 4 ô thay cho chip: Tổng điểm · Hạn nộp · Số câu (chỉ khi có câu hỏi) · Trạng
  thái (Chưa nộp / Quá hạn / Đã đóng / Đã nộp / Đã chấm / Cần sửa). Lưới tự xuống dòng ở màn hẹp.
- **Bỏ nhãn "Bài làm của bạn".**
- **Mỗi câu là một thẻ riêng:** ô số thứ tự, tiêu đề (dòng đầu đề bài) dạng heading, phụ đề (các
  dòng sau), điểm của câu (ẩn khi 0 điểm).
- **Tình huống** hiện như lời kể: ô tròn có icon người + bong bóng màu vàng rơm (`warning.50`), nhãn
  "Tình huống".
- **Gợi ý thu gọn:** nút "Xem gợi ý" / "Ẩn gợi ý" (`aria-expanded`), mặc định đóng.
- **Thanh nộp dính đáy** vùng cuộn của bài: "x/y câu đã trả lời" + thanh tiến độ + nút Nộp bài.
  Không hiện khi chỉ-xem (giáo viên xem trước / xem player của chính mình).
- **Sau khi nộp:** dưới bài làm của từng câu, khung **"Đáp án tham khảo của giáo viên"** (bài mẫu +
  giải thích) — chỉ khi câu đó có đáp án và server đã mở khoá.

**Giáo viên (`/teach/lessons/<id>`, panel Cài đặt bài tập):**

- **Lưới 3 cột thẳng hàng**, mọi nhãn ở trên, hai ô có khung cùng cao 40px: Tổng điểm · Hạn nộp ·
  Nộp trễ. Màn hẹp: 1 cột.
- **Tổng điểm** (có câu hỏi): ô chỉ đọc "N điểm" + dòng phụ "Tự cộng từ điểm của K câu."; payload
  PUT gửi `maxPoints` = tổng đó. Không có câu hỏi: ô số gõ tay như cũ.
- **Danh sách câu bên trái** (số, tiêu đề dòng đầu, kiểu · điểm, nút Thêm câu) + **khung soạn một
  câu bên phải**, thay cho các thẻ thu gọn/mở rộng. Màn hẹp: danh sách nằm trên.
- **Khung soạn chia nhóm:** Đề bài (câu hỏi + điểm cạnh nhau, tình huống, dòng phụ "Dòng đầu là tiêu
  đề câu…") · Cách trả lời (kiểu + giới hạn + cấu hình CHOICE như cũ) · Gợi ý (giữ nguyên ô) ·
  **Đáp án tham khảo** (khung riêng, icon khoá, dòng "Học sinh chỉ thấy phần này sau khi nộp bài.").
- Lỗi lưu chỉ thẳng một câu ⇒ khung soạn **tự chuyển** sang câu đó.

**Mở khoá (form mật khẩu của chương / nhóm / bài):**

- Sai mật khẩu ⇒ lỗi **tầng 1**: viền đỏ + helper text dưới ô Mật khẩu, đúng locale.

### 3.2 KHÔNG làm (YAGNI)

- Không đổi luật mở đáp án `hintsUnlocked` (`src/lib/assignment-questions.ts:376`).
- Không đổi schema Prisma, không migration, không thêm key `FEATURE_REGISTRY`.
- Không sửa `LessonSideRail.tsx` (file chịu lực layout; tab Gợi ý giữ nguyên).
- Không làm nút "Xem như học sinh" trong khung soạn (đã có Xem trước + Mô phỏng ở trình phát).
- Không dịch các câu tiếng Anh **khác** của route mở khoá (`"... is not password protected"`, 404,
  rate-limit) — ghi là rủi ro còn mở.
- Không đổi control "Học sinh nộp bằng" (ToggleButtonGroup TEXT/FILE giữ nguyên).
- Không lưu nháp.

## 4. Dữ liệu

### 4.1 Câu hỏi public — thêm cờ `hasAnswerKey`

`PublicAssignmentQuestion` (`src/lib/assignment-questions.ts:74`) thêm `hasAnswerKey?: boolean`.
`stripQuestionHints` đặt `hasAnswerKey: !!(q.sample || q.explanation)` — **cùng điều kiện** với bộ lọc
của route hints (`src/app/api/lessons/[id]/assignment/hints/route.ts`, dòng lọc `withHints`).

Cờ chỉ nói **có** đáp án, không lộ nội dung. Route hints đã công khai điều này qua `available`.

Payload của giáo viên (`role: "teacher"`) vẫn là cả hàng — có `sample`/`explanation` thật, không có
cờ. Vì vậy client dùng một hàm đọc cả hai hình dạng (§4.2).

### 4.2 Hàm thuần mới trong `assignment-questions.ts`

| Hàm                                    | Hợp đồng                                                                                                    |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `splitPrompt(prompt): { title, rest }` | Đổi `\r\n`→`\n`, `trim`; tách ở `\n` đầu tiên. Không có `\n` ⇒ `rest: null`. `rest` rỗng sau trim ⇒ `null`. |
| `questionHasAnswerKey(q): boolean`     | `true` nếu `q.hasAnswerKey === true`, **hoặc** `q.sample` / `q.explanation` khác rỗng (payload giáo viên).  |

## 5. Server

### 5.1 `src/lib/access-unlock.ts`

Sai mật khẩu ⇒ `throw new DomainError("UNLOCK_PASSWORD_INCORRECT", 403, "password")` (đang ở trong
`try`; `handleApiError` dòng cuối file đổi nó thành `{ success:false, error:"UNLOCK_PASSWORD_INCORRECT",
field:"password" }`, status 403 — `src/lib/api-helpers.ts`, nhánh `DomainError`). Ba route
`/api/{modules,sections,lessons}/[id]/unlock` dùng chung lib này nên cùng được sửa.

### 5.2 Không route nào khác đổi hành vi

`GET /submissions` và `GET /assignment` tự nhận cờ `hasAnswerKey` qua `stripQuestionHints`. Test route
so `toEqual` trên câu public có thể cần thêm trường này vào object kỳ vọng — **chỉ** trường này.

## 6. Giao diện — chi tiết

### 6.1 Thứ tự khối của màn học sinh (bài ASSIGNMENT, chưa nộp)

```
[Panel "Hướng dẫn của giáo viên" — LessonInstructions, thu gọn được]
[Banner xem trước / mô phỏng — có sẵn ở LessonPane, không đổi]
[AssignmentFacts: Tổng điểm | Hạn nộp | Số câu | Trạng thái]
[Banner lỗi form (tầng 2), nếu có]
[Thẻ câu 1] [Thẻ câu 2] …   (hoặc SubmissionEditor nếu bài kiểu cũ không có câu)
[Dropzone tệp, nếu cho nộp tệp]
[Thanh dính đáy: "x/y câu đã trả lời" + LinearProgress | Nộp bài]
```

Sau khi nộp: `AssignmentFacts` (trạng thái "Đã nộp"/…) rồi `StatusCard` như cũ; trong `StatusCard`
mỗi câu là `{số}. {tiêu đề}` + `AssignmentAnswerView` + **`AssignmentAnswerKey`** (mới).

### 6.2 Đếm "đã trả lời"

`answeredCount = questions.filter(q => answerHasContent(answers[q.id])).length` — **cùng hàm** server
dùng để quyết định "có bài làm" (`AssignmentSubmit.tsx:35` đã import). Không tự viết lại "rỗng là gì".

### 6.3 Lấy đáp án sau khi nộp — một đường cho mọi vai

> **D-427:** `enabled` còn thêm điều kiện `answerKeyUnderQuestions({ graded, closed, selfCheckOnly })`
> (`src/lib/assignment-questions.ts`). Đây chỉ là luật HIỂN THỊ; route `/hints` và `hintsUnlocked` không đổi.

Hook `useAssignmentAnswerKey(lessonId, enabled, reloadKey)` gọi `GET /api/lessons/<id>/assignment/hints`.
`enabled = !!submission && !editing && questions.some(questionHasAnswerKey)`; `reloadKey =
submission.submittedAt` (nộp lại ⇒ tải lại). Route `locked`, lỗi mạng, `success:false` ⇒ map rỗng,
**không toast** (bài làm vẫn hiện đủ; tab rail vẫn còn).

Vì sao một đường: học sinh và giáo viên-mô-phỏng phải thấy **cùng** kết quả (D-213); route đã tự
quyết mở khoá theo vai (`hintsUnlocked`: giáo viên luôn mở, học sinh mở khi đã nộp).

### 6.4 Giáo viên — lưới 3 cột

| Cột       | Có câu hỏi                                                                         | Không có câu hỏi                                                          |
| --------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Tổng điểm | `ModernField` nhãn "Tổng điểm" + hộp chỉ-đọc cao 40px + helper "Tự cộng…"          | `ModernTextField` "Điểm tối đa", `labelPlacement="above"`, `size="small"` |
| Hạn nộp   | `ModernDateTimePicker` `labelPlacement="above"` `size="small"` (cả hai trường hợp) | như trái                                                                  |
| Nộp trễ   | `ModernField` nhãn "Nộp trễ" + `ModernToggle` "Nhận bài nộp sau hạn"               | như trái                                                                  |

### 6.5 `ModernDateTimePicker` — prop mới

`labelPlacement?: "notched" | "above"`, mặc định `"notched"` (9 chỗ đang dùng không đổi). `"above"`:
nhãn là `<Typography component="span" id={labelId} variant="subtitle2">` **ngoài** trigger, phía
trên, `mb: 0.75` (khớp `ModernTextField` "above", `ModernTextField/index.tsx:146,156`); trigger giữ
`aria-labelledby={labelId}`; nhãn nổi không render.

## 7. i18n (bắt buộc cả `vi.ts` và `en.ts`; chạy `npm run test:i18n`)

| Key                                          | vi                                                         | en                                                                       |
| -------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------ |
| `errors.domain.UNLOCK_PASSWORD_INCORRECT`    | Mật khẩu chưa đúng. Hãy kiểm tra lại với giáo viên.        | Incorrect password. Check it with your teacher.                          |
| `courses.player.assignmentInstructionsTitle` | Hướng dẫn của giáo viên                                    | Teacher's instructions                                                   |
| `courses.assignment.facts.totalPoints`       | Tổng điểm                                                  | Total points                                                             |
| `courses.assignment.facts.points`            | {count} điểm                                               | {count} points                                                           |
| `courses.assignment.facts.due`               | Hạn nộp                                                    | Due                                                                      |
| `courses.assignment.facts.noDue`             | Không có hạn                                               | No due date                                                              |
| `courses.assignment.facts.questions`         | Số câu                                                     | Questions                                                                |
| `courses.assignment.facts.questionCount`     | {count} câu                                                | {count} questions                                                        |
| `courses.assignment.facts.status`            | Trạng thái                                                 | Status                                                                   |
| `courses.assignment.statusKind.notSubmitted` | Chưa nộp                                                   | Not submitted                                                            |
| `courses.assignment.statusKind.overdue`      | Quá hạn                                                    | Overdue                                                                  |
| `courses.assignment.statusKind.closed`       | Đã đóng                                                    | Closed                                                                   |
| `courses.assignment.statusKind.submitted`    | Đã nộp                                                     | Submitted                                                                |
| `courses.assignment.statusKind.graded`       | Đã chấm                                                    | Graded                                                                   |
| `courses.assignment.statusKind.returned`     | Cần sửa                                                    | Needs changes                                                            |
| `courses.assignment.questionPoints`          | {count} điểm                                               | {count} points                                                           |
| `courses.assignment.scenarioLabel`           | Tình huống                                                 | Scenario                                                                 |
| `courses.assignment.showHint` / `hideHint`   | Xem gợi ý / Ẩn gợi ý                                       | Show hint / Hide hint                                                    |
| `courses.assignment.answerKeyTitle`          | Đáp án tham khảo của giáo viên                             | Teacher's reference answer                                               |
| `courses.assignment.answerKeyAfterGrading`   | Đáp án tham khảo sẽ hiện dưới từng câu sau khi giáo viên chấm bài. | The reference answers appear under each question once your teacher grades this work. |
| `courses.assignment.answerKeyNote`           | Đây là bài mẫu để em tự đối chiếu. Điểm do giáo viên chấm. | Use it to check your own work. Your teacher gives the grade.             |
| `courses.assignment.answeredProgress`        | {answered}/{total} câu đã trả lời                          | {answered}/{total} questions answered                                    |
| `teach.assignment.totalPoints`               | Tổng điểm                                                  | Total points                                                             |
| `teach.assignment.totalPointsAuto`           | Tự cộng từ điểm của {count} câu.                           | Sum of the points of {count} questions.                                  |
| `teach.assignment.questionSumZero`           | Tổng điểm các câu phải lớn hơn 0.                          | The questions' points must add up to more than 0.                        |
| `teach.assignment.lateTitle`                 | Nộp trễ                                                    | Late work                                                                |
| `teach.assignment.lateAccept`                | Nhận bài nộp sau hạn                                       | Accept work after the due date                                           |
| `teach.assignment.questionsSummary`          | {count} câu · {points} điểm                                | {count} questions · {points} points                                      |
| `teach.assignment.groupPrompt`               | Đề bài                                                     | Question                                                                 |
| `teach.assignment.groupAnswer`               | Cách trả lời                                               | How learners answer                                                      |
| `teach.assignment.groupAnswerKey`            | Đáp án tham khảo                                           | Reference answer                                                         |
| `teach.assignment.answerKeyHelper`           | Học sinh chỉ thấy phần này sau khi nộp bài.                | Learners see this only after they submit.                                |
| `teach.assignment.promptHelper`              | Dòng đầu là tiêu đề câu. Các dòng sau hiện nhỏ bên dưới.   | The first line is the question title. Other lines show smaller under it. |
| `teach.assignment.questionList`              | Danh sách câu hỏi                                          | Question list                                                            |

**Xoá** (sau khi grep chắc không còn chỗ dùng): `courses.assignment.yourWork`;
`teach.assignment.questionSum`, `questionSumError`, `expandQuestion`, `collapseQuestion`,
`expandAll`, `collapseAll` (**chỉ trong khối `teach.assignment`** — khối quiz cùng tên ở
`en.ts:~3077` giữ nguyên); `teach.assignment.allowLate` nếu hết chỗ dùng.

## 8. Bẫy đã biết (đã đọc code, không phải đoán)

1. **Test `AssignmentSubmit` xếp hàng `fetch` theo thứ tự** (`mockResolvedValueOnce`, ~30 chỗ, và
   `toHaveBeenCalledTimes`). Một request mới **vô điều kiện** sẽ ăn mất response của request kế tiếp
   và làm vỡ hàng loạt. Đó là lý do có cờ `hasAnswerKey` (§4.1): fixture cũ không có cờ ⇒ không gọi
   hints ⇒ test cũ không đổi hành vi.
2. **Hook phải đứng trước mọi `return` sớm** của `AssignmentSubmit` (dòng 181-214 có 4 `return`).
   `questions` được tính **sau** các `return` đó ⇒ trong điều kiện của hook phải đọc
   `assignment?.questions ?? []`, không dùng biến `questions`.
3. **`Your work` là mốc "đã tải xong" của 26 test** (`findByText("Your work")`) và một test phủ định
   (`AssignmentSubmit.test.tsx:353`). Thay bằng `findByText("Total points")` (hàng thông tin luôn hiện
   khi assignment đã tải, mọi chế độ). Test phủ định: đọc ý của nó rồi assert cái thay thế (nút Nộp
   bài không có) — đừng xoá.
4. **Zod `maxPoints` có `.min(1)`** (`validation.ts`, `assignmentSchema`). Tổng tự cộng = 0 (mọi câu 0
   điểm) ⇒ PUT bị 400. Client phải chặn trước bằng banner `questionSumZero`, **không** disable nút Lưu.
5. **Route PUT vẫn kiểm Σ điểm câu = `maxPoints`.** Vì vậy payload phải ghi đè `maxPoints:
effectiveMaxPoints` **sau** `...cfg`, không phải trước.
6. **`LessonPane.tsx` là file chịu lực layout** (`scripts/check-layout-guard.ts`). Owner duyệt đúng
   một thay đổi (§2.6). Sửa xong ⇒ `npm run test:layout` (cần app đang chạy + `LAYOUT_PLAYER_URL` là
   link `?share=` của khoá `qa-layout`; **không commit token**). Không có điều kiện chạy ⇒ **dừng, báo
   owner**. Test layout đỏ ⇒ đi rà, **cấm** sửa assertion (D-390→392).
7. **`position: sticky` chết im lặng** nếu một tổ tiên giữa thanh nộp và vùng cuộn có `overflow`
   khác `visible`/`clip`. Vùng cuộn là `[data-testid="lesson-scroll"]` (`LessonPane.tsx:437-447`,
   `overflowY: auto`); hộp con của nó (`:449-461`) có `zoom` nhưng không có `overflow`. jsdom **không**
   đo được điều này — phải đo trên trình duyệt thật (plan Task 11). Không dính ⇒ **không** sửa
   `LessonPane`; bỏ `position: sticky`, ghi số đo, báo owner.
8. **`ModernTextField` "above" mặc định cao 56px** (MUI medium); picker medium 48px. Ba ô chỉ thẳng
   hàng khi cùng `size="small"` (TextField 40px; picker `minHeight: 40`, `ModernDateTimePicker/index.tsx:790`).
9. **Kiểu nhãn của `ModernField`** phải khớp `subtitle2` của `ModernTextField` "above". Đọc
   `src/components/ModernField/index.tsx` trước; khác ⇒ ghi `Ruling:` và báo, **không** tự sửa
   `ModernField` (component dùng chung chưa được duyệt sửa).
10. **Test nhãn ô của panel giáo viên** truy theo nhãn ("Question prompt", "Points", "Option 1",
    "Include an explanation box", "Max characters"…). Khi chuyển code sang `AssignmentQuestionEditor`
    **không đổi nhãn ô nào**; chỉ thêm tiêu đề nhóm.
11. **`id` trong hàng lặp mang chỉ số** (`assignment-q${i}-…`). Editor chỉ render một câu nhưng
    vẫn dùng `index` thật của câu đó — giữ nguyên các id cũ.
12. **Chế độ mô phỏng (`simulate`, D-349):** nộp thử dựng submission cục bộ, không request ghi. Hook
    hints là request **đọc** ⇒ được phép; route trả mở khoá cho chủ khoá ⇒ giáo viên thấy đáp án sau
    khi nộp thử, khớp trải nghiệm học sinh.
13. **`warning` = ramp vàng rơm** (`theme.ts:225`, `withRamp(c.warning, ramps.premium)`), nên
    `warning.50` / `warning.100` / `warning.dark` là màu hợp lệ cho bong bóng tình huống. Không dùng hex.

## 9. Kiểm thử — theo HÀNH VI, đủ vai (D-213)

### Lib — `src/lib/assignment-questions.test.ts`

`splitPrompt` (một dòng, nhiều dòng, CRLF, rest rỗng); `questionHasAnswerKey` (cờ public true/false,
payload giáo viên có `sample`, có `explanation`, không có gì); `stripQuestionHints` có `hasAnswerKey`
đúng và **vẫn** không chứa chữ của đáp án (`JSON.stringify` không chứa `sample`).

### API — `access-unlock.test.ts`, `modules/[id]/unlock/route.test.ts`

Sai mật khẩu ⇒ 403, `error: "UNLOCK_PASSWORD_INCORRECT"`, `field: "password"`, không ghi DB.

### Component / hook

- `UnlockForm`: locale vi, sai mật khẩu ⇒ ô `aria-invalid`, helper (qua `aria-describedby`) là câu
  tiếng Việt; không có chuỗi tiếng Anh / mã thô; không `refresh`.
- `AssignmentFacts`: bảng `assignmentStatusKind` đủ 6 trạng thái; "100 điểm" không chứa "bài tập".
- `AssignmentQuestionField`: heading = dòng đầu; phụ đề; điểm (ẩn khi 0); gợi ý đóng → mở.
- `AssignmentAnswerKey`: rỗng ⇒ không render; chỉ giải thích ⇒ không nhãn bài mẫu.
- `useAssignmentAnswerKey`: disabled ⇒ 0 request; mở ⇒ map; locked / lỗi mạng ⇒ rỗng; reloadKey đổi ⇒
  tải lại.
- `AssignmentSubmit`: đáp án hiện dưới đúng câu; câu không key ⇒ **đúng 1** request; bộ đếm câu;
  chỉ-xem ⇒ không thanh nộp.
- `ModernDateTimePicker`: "above" ⇒ nhãn ngoài trigger, phía trên, trigger vẫn có tên; mặc định ⇒
  nhãn trong trigger.
- `LessonInstructions`: tiêu đề mặc định / tiêu đề truyền vào; thu gọn.
- Panel giáo viên: Tổng điểm chỉ-đọc = Σ, PUT gửi Σ; tổng 0 ⇒ banner, 0 request; xoá hết câu ⇒ ô gõ
  tay quay lại; lỗi ở câu 2 ⇒ khung soạn chuyển sang câu 2.
- `AssignmentQuestionList`, `AssignmentQuestionEditor`: test riêng (file mới).

### Vai

| Vai                 | Màn học sinh                                                        | Màn soạn                                     |
| ------------------- | ------------------------------------------------------------------- | -------------------------------------------- |
| student             | form + thanh nộp; sau nộp có đáp án nếu câu có key                  | không vào được                               |
| teacher-owner       | player chỉ-xem: không thanh nộp, không gọi hints (không submission) | đủ chức năng                                 |
| co-teacher ACCEPTED | như owner (`submissions/route.ts:61` trả `role:"teacher"`)          | như owner; gate rubric vẫn `useOwnerFeature` |
| admin               | như owner (`isOwnerOrAdmin`)                                        | như owner                                    |
| owner mô phỏng      | form mở; nộp thử ⇒ thấy đáp án như học sinh                         | —                                            |

### Cổng trước khi báo xong

G1–G9 trong `ANTIGRAVITY.md` §6, **cộng** `npm run test:layout` (vì đụng `LessonPane.tsx`) và phép đo
trình duyệt của plan Task 11.

## 10. Câu hỏi mở — KHÔNG CÒN

Owner đã trả lời mọi điểm ở §2 (2026-10-14). Gặp tình huống mới ⇒ `ANTIGRAVITY.md` §7.

## 11. Tiêu chí chấp nhận theo vai

1. **Học sinh, locale vi:** mở bài tập có 2 câu ⇒ thấy "Hướng dẫn của giáo viên", hàng "Tổng điểm /
   100 điểm" (không "bài tập"), thẻ "1" + tiêu đề lớn, bong bóng "Tình huống", nút "Xem gợi ý"; không
   có chữ "Bài làm của bạn"; thanh dưới "0/2 câu đã trả lời" dính đáy khi cuộn.
2. **Học sinh nộp** ⇒ trạng thái "Đã nộp"; dưới câu có đáp án thấy "Đáp án tham khảo của giáo
   viên"; câu không có đáp án không có khung đó.
3. **Giáo viên** mở trang soạn ⇒ ba nhãn Tổng điểm / Hạn nộp / Nộp trễ cùng một hàng, hai ô cùng
   `top` và cùng cao 40px; đổi điểm một câu ⇒ Tổng điểm đổi theo; Lưu ⇒ server nhận `maxPoints` = Σ.
4. **Giáo viên** bấm câu 2 ở danh sách ⇒ khung soạn hiện câu 2; câu 2 có lỗi khi Lưu ⇒ tự chuyển sang
   câu 2.
5. **Học sinh, locale vi**, nhập sai mật khẩu nhóm bài ⇒ "Mật khẩu chưa đúng. Hãy kiểm tra lại với
   giáo viên." dưới ô, viền đỏ, không banner tiếng Anh. Locale en ⇒ câu tiếng Anh tương ứng.
6. **co-teacher ACCEPTED** và **admin** thấy màn soạn và player giống chủ khoá.
