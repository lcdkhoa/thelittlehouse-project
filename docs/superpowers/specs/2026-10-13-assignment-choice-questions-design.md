# Bài tập: câu hỏi "Chọn phương án + giải thích" — thiết kế (D-420)

- **Ngày:** 2026-10-13
- **Trạng thái:** ĐÃ CÀI — READY FOR EXTERNAL AUDIT (2026-10-14)
- **Nhánh việc:** `feat/assignment-choice-questions` (tách từ `master` @ `72091015`)
- **Plan thi hành:** `docs/superpowers/plans/2026-10-13-assignment-choice-questions.md`
- **Người thi hành:** Antigravity, theo `docs/agent-handbook/ANTIGRAVITY.md`
- **Review sau khi xong:** Claude Opus, đủ 4 vai Tech Lead/PM/BA/QA (D-409)
- **Nối tiếp:** D-256 (bài tập nhiều câu viết), D-255, D-213 (test theo hành vi đủ vai)

---

## 0. Đọc trước khi làm

1. Mục **§9 Bẫy đã biết** liệt kê những chỗ code hiện tại **hỏng im lặng** nếu chỉ thêm loại
   câu mà không sửa đúng chỗ. Đọc §9 trước khi viết dòng code đầu tiên.
2. Spec này là nguồn chuẩn cho **cái gì**. Plan là nguồn chuẩn cho **thứ tự**. Khi plan và spec
   mâu thuẫn, **spec thắng** và bạn ghi một dòng `Ruling:` vào ledger.
3. Mục **§11 Câu hỏi mở** thuộc về owner. Không tự trả lời.

## 1. Bối cảnh

Một khách hàng (giáo viên KHTN 8) gửi file mẫu `Van_dung_sau_gio_hoc_Bai_33_sinh_dong.html`.
File này có 3 nhiệm vụ:

| Nhiệm vụ                   | Học sinh làm gì                                            | Hệ thống hiện tại                                                |
| -------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------- |
| 1. "Hà nên chọn cách nào?" | Đọc tình huống → chọn **1** trong 2 cách → viết lý do      | **Không làm được**                                               |
| 2. "Em giúp Thu nhé!"      | Đọc tình huống → viết câu trả lời; có gợi ý trước khi làm  | Làm được phần viết. **Thiếu** hộp tình huống và gợi ý hiện trước |
| 3. "Việc em sẽ làm"        | Chọn **nhiều** việc + ghi "việc khác" + viết 2 câu trả lời | **Không làm được**                                               |

Sau khi làm xong, học sinh **nộp bài cho giáo viên** và giáo viên chấm.

Hiện trạng (đã đọc code ngày 2026-10-13):

- Câu hỏi của Bài tập chỉ có 2 loại: `SHORT` và `LONG` — `src/lib/assignment-questions.ts:17`.
- Bài kiểm tra (QUIZ) có câu chọn một/chọn nhiều, nhưng QUIZ **chấm tự động** và không có ô viết
  cho giáo viên chấm. Phần "giáo viên chấm" chỉ có ở ASSIGNMENT (đã chốt ở D-256).

## 2. Quyết định của owner (2026-10-13)

| #   | Quyết định                                                                                                          |
| --- | ------------------------------------------------------------------------------------------------------------------- |
| O-1 | **Chấm tay toàn bộ.** Không chấm tự động, kể cả phần chọn. Giáo viên xem xét cả lựa chọn lẫn lời giải thích.        |
| O-2 | Giới hạn độ dài hỗ trợ **cả số ký tự lẫn số từ**, và **chỉ cảnh báo, không chặn nộp** (giữ nguyên tinh thần D-256). |
| O-3 | **Không** làm lưu nháp trong đợt này.                                                                               |
| O-4 | Mở rộng câu hỏi của **ASSIGNMENT**, không dùng QUIZ (nhất quán với D-256).                                          |

## 3. Phạm vi

### 3.1 Làm

1. Loại câu mới `CHOICE` trong `Assignment.questions`: chọn một (radio) hoặc chọn nhiều
   (checkbox), tuỳ chọn ô "phương án khác", tuỳ chọn ô giải thích.
2. Hai field mới cho **mọi** loại câu: `context` (hộp tình huống) và `hint` (gợi ý hiện **trước**
   khi nộp).
3. Giới hạn ký tự `minChars` / `maxChars` cho **mọi** loại câu, cạnh `minWords` / `maxWords` có sẵn.
4. Giáo viên soạn được tất cả những thứ trên trong `AssignmentConfigPanel`.
5. Học sinh làm và nộp được; xem lại được bài đã nộp.
6. Giáo viên / đồng giáo viên / admin thấy đầy đủ lựa chọn + lời giải thích trong màn chấm và chấm
   điểm từng câu như D-256.
7. Sao lưu / phục hồi khoá học giữ nguyên toàn bộ cấu hình câu `CHOICE`.

### 3.2 KHÔNG làm (YAGNI — đừng thêm)

- Chấm tự động, đánh dấu "phương án đúng", tô màu đúng/sai (O-1).
- Lưu nháp, thanh tiến trình X/N, pháo giấy, nút In/PDF (O-3).
- Ảnh/media trên phương án.
- `minSelect` / `maxSelect` cho câu chọn nhiều.
- Bắt buộc trả lời từng câu. Luật nộp của D-256 giữ nguyên: **ít nhất một câu có nội dung HOẶC
  một tệp**.
- Thêm key vào `FEATURE_REGISTRY`. Bài tập nhiều câu đang miễn phí (D-256); loại câu mới cũng vậy.
- Migration DB. Mọi dữ liệu mới nằm trong cột JSON `Assignment.questions` có sẵn và trong thân bài
  nộp trên R2.
- Sửa `LessonSideRail.tsx` (file chịu lực layout — xem §9.7).

## 4. Mô hình dữ liệu

### 4.1 Cấu hình câu hỏi — `Assignment.questions` (JSON)

Viết trong `src/lib/assignment-questions.ts`:

```ts
export const ASSIGNMENT_INPUT_KINDS = ["SHORT", "LONG", "CHOICE"] as const;

/** Giới hạn số phương án của một câu CHOICE — khớp `.min()`/`.max()` của zod. */
export const MIN_CHOICE_OPTIONS = 2;
export const MAX_CHOICE_OPTIONS = 12;

/** Trần cứng phía server cho phần học sinh tự viết trong câu CHOICE (chống lạm dụng). */
export const MAX_CHOICE_OTHER_CHARS = 500;
export const MAX_CHOICE_TEXT_CHARS = 10000;

export interface AssignmentChoiceOption {
  /** Ổn định suốt đời phương án: học sinh lưu id này trong bài nộp. */
  id: string;
  /** Dòng chính, ví dụ "⚡ Cách 1". */
  text: string;
  /** Dòng phụ, ví dụ "Mỗi sáng leo cầu thang…". Không bắt buộc. */
  description?: string;
}

export interface AssignmentChoiceConfig {
  /** true = checkbox (chọn nhiều); false = radio (chọn một). */
  multiple: boolean;
  options: AssignmentChoiceOption[];
  /** true = hiện thêm ô "phương án khác" (một dòng). */
  allowOther: boolean;
  /** Nhãn ô "phương án khác". Rỗng/undefined ⇒ dùng i18n mặc định. */
  otherLabel?: string;
  /** Có giá trị ⇒ hiện ô giải thích với nhãn này. Rỗng/undefined ⇒ không có ô giải thích. */
  explainLabel?: string;
}

export interface AssignmentQuestion {
  id: string;
  prompt: string;
  inputKind: AssignmentQuestionInputKind;
  minWords?: number;
  maxWords?: number;
  minChars?: number; // MỚI
  maxChars?: number; // MỚI
  maxPoints: number;
  /** MỚI — hộp tình huống, hiện TRƯỚC đề câu hỏi. Công khai. */
  context?: string;
  /** MỚI — gợi ý hiện TRƯỚC khi nộp. Công khai (KHÁC `sample`/`explanation`). */
  hint?: string;
  /** MỚI — bắt buộc khi inputKind === "CHOICE", cấm khi khác. */
  choice?: AssignmentChoiceConfig;
  sample?: string; // giữ nguyên: bí mật tới khi hint mở khoá
  explanation?: string; // giữ nguyên: bí mật tới khi hint mở khoá
}
```

**Giới hạn độ dài áp vào "phần học sinh tự viết" của câu:**

| Loại câu | Phần bị đếm                                                                         |
| -------- | ----------------------------------------------------------------------------------- |
| `SHORT`  | chuỗi trả lời                                                                       |
| `LONG`   | văn bản thuần của doc Tiptap                                                        |
| `CHOICE` | ô giải thích (`text`). Câu `CHOICE` **không** có ô giải thích ⇒ bỏ qua mọi giới hạn |

Ô "phương án khác" (`other`) **không** bị đếm.

### 4.2 Câu trả lời trong R2

Thân bài nộp vẫn là `{ answers: { [questionId]: value } }` (D-256, `buildAnswersPayload`). Giá
trị của câu `CHOICE`:

```ts
export interface ChoiceAnswer {
  /** Id phương án đã chọn, THEO THỨ TỰ phương án trong cấu hình (không theo thứ tự bấm). */
  selected: string[];
  /** Nội dung ô "phương án khác". Chỉ có khi cấu hình allowOther = true. */
  other?: string;
  /** Nội dung ô giải thích, chuỗi thuần (không phải doc Tiptap). Chỉ có khi có explainLabel. */
  text?: string;
}
```

Lý do `text` là chuỗi thuần: file mẫu dùng `<textarea>` thường; chuỗi thuần đếm ký tự chính xác
và hiển thị bằng `whiteSpace: "pre-wrap"` như câu `SHORT` hiện tại.

Câu `SHORT`/`LONG`: **giữ nguyên** hình dạng hiện tại (chuỗi / doc). Không đổi.

### 4.3 Hàm thuần mới / sửa trong `assignment-questions.ts`

| Hàm                                                | Hành vi bắt buộc                                                                                                                                                                                                                                                            |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `isChoiceAnswer(v): v is ChoiceAnswer`             | `true` khi `v` là object, không phải mảng, và `Array.isArray(v.selected)`.                                                                                                                                                                                                  |
| `answerWordCount(v)`                               | Như cũ cho chuỗi/doc. `ChoiceAnswer` ⇒ `countWords(v.text ?? "")`.                                                                                                                                                                                                          |
| `answerCharCount(v)` **mới**                       | Đếm ký tự sau khi gộp mọi khoảng trắng thành một dấu cách và `trim()`. Chuỗi ⇒ chính chuỗi đó; doc ⇒ `docToPlainText(doc)`; `ChoiceAnswer` ⇒ `v.text ?? ""`; còn lại ⇒ 0.                                                                                                   |
| `answerHasContent(v)`                              | `ChoiceAnswer` ⇒ `selected.length > 0` **hoặc** `other` có ký tự khác khoảng trắng **hoặc** `text` có ít nhất 1 từ. Chuỗi/doc ⇒ như cũ.                                                                                                                                     |
| `parseQuestions(raw)`                              | Đọc thêm `minChars`, `maxChars`, `context`, `hint`. `inputKind === "CHOICE"` ⇒ giữ `"CHOICE"` và đọc `choice` bằng `parseChoice` (dưới). Giá trị `inputKind` lạ khác ⇒ vẫn về `"SHORT"` như cũ (dữ liệu cũ).                                                                |
| `parseChoice(raw)` **mới, không export cũng được** | Đọc phòng thủ: `multiple`/`allowOther` = `raw.x === true`; `options` = các phần tử có `id` chuỗi khác rỗng và `text` chuỗi; `description`/`otherLabel`/`explainLabel` chỉ nhận chuỗi. `raw` không phải object ⇒ `{ multiple: false, options: [], allowOther: false }`.      |
| `stripQuestionHints(qs)`                           | Liệt kê **tường minh** thêm: `minChars`, `maxChars`, `context`, `hint`, `choice`. `choice` cũng copy tường minh từng field (`multiple`, `options.map(o => ({ id, text, description }))`, `allowOther`, `otherLabel`, `explainLabel`). **Vẫn** bỏ `sample` và `explanation`. |
| `sanitizeAnswer(q, raw)` **mới**                   | Xem §4.4.                                                                                                                                                                                                                                                                   |

### 4.4 `sanitizeAnswer(q, raw)` — làm sạch câu trả lời phía server

Kiểu trả về: `{ ok: true; value: unknown } | { ok: false }`. `value: undefined` nghĩa là "không có
câu trả lời cho câu này".

- `raw === undefined` ⇒ `{ ok: true, value: undefined }`.
- `q.inputKind` là `SHORT` hoặc `LONG` ⇒ `{ ok: true, value: raw }` — **y như hành vi hiện tại**
  (route giữ nguyên giá trị). Không siết thêm trong đợt này.
- `q.inputKind === "CHOICE"`:
  1. `raw` không phải `ChoiceAnswer` (`isChoiceAnswer` false) ⇒ `{ ok: false }`.
  2. Phần tử của `selected` không phải chuỗi ⇒ `{ ok: false }`.
  3. Bỏ id **không có** trong `q.choice.options` (giáo viên vừa xoá phương án) — bỏ im lặng.
  4. Bỏ trùng; sắp lại theo thứ tự `q.choice.options`.
  5. `q.choice.multiple === false` và còn **> 1** id ⇒ `{ ok: false }`.
  6. `other`: `q.choice.allowOther !== true` ⇒ bỏ `other` **bất kể giá trị**. Khi `allowOther ===
true`: `undefined` ⇒ bỏ; không phải chuỗi ⇒ `{ ok: false }`; chuỗi ⇒ `trim()`; rỗng ⇒ bỏ; dài
     hơn `MAX_CHOICE_OTHER_CHARS` ⇒ `{ ok: false }`.
  7. `text`: `q.choice.explainLabel` không có ký tự khác khoảng trắng ⇒ bỏ `text` **bất kể giá
     trị**. Khi có ô giải thích: `undefined` ⇒ bỏ; không phải chuỗi ⇒ `{ ok: false }`; dài hơn
     `MAX_CHOICE_TEXT_CHARS` ⇒ `{ ok: false }`; chỉ toàn khoảng trắng ⇒ bỏ; còn lại giữ **nguyên
     văn, không `trim()`** (giữ xuống dòng của học sinh).
  8. Sau bước 3–7 mà `selected` rỗng, không có `other`, không có `text` ⇒ `{ ok: true, value:
undefined }` (không lưu rác vào R2). Ngược lại trả `{ ok: true, value: { selected, other?,
text? } }` — chỉ chứa key có giá trị (`selected` luôn có mặt, có thể là `[]`).

## 5. Validation (zod) — `src/lib/validation.ts:1087`

Mở rộng `assignmentQuestionSchema`:

```ts
const assignmentChoiceOptionSchema = z.object({
  id: z.string().trim().min(1).max(64),
  text: z.string().trim().min(1, "option text is required").max(500),
  description: z.string().trim().max(1000).optional(),
});

const assignmentChoiceSchema = z.object({
  multiple: z.boolean(),
  options: z.array(assignmentChoiceOptionSchema).min(MIN_CHOICE_OPTIONS).max(MAX_CHOICE_OPTIONS),
  allowOther: z.boolean(),
  otherLabel: z.string().trim().max(200).optional(),
  explainLabel: z.string().trim().min(1).max(200).optional(),
});
```

`explainLabel` có `.min(1)`: chuỗi rỗng không phải cách tắt ô giải thích — tắt là bỏ hẳn field.
`otherLabel` **không** có `.min(1)`: rỗng nghĩa là dùng nhãn i18n mặc định.

Thêm vào object câu hỏi: `minChars` / `maxChars` (`z.number().int().min(0|1).max(20000).optional()`,
cùng khuôn với `minWords`/`maxWords`), `context: z.string().trim().max(2000).optional()`,
`hint: z.string().trim().max(1000).optional()`, `choice: assignmentChoiceSchema.optional()`.

Đổi `.refine(...)` hiện tại thành **một** `.superRefine((q, ctx) => …)` gồm các luật:

| Luật                                                | `path`                  | message                                               |
| --------------------------------------------------- | ----------------------- | ----------------------------------------------------- |
| `minWords > maxWords` (giữ luật cũ, giữ message cũ) | `["minWords"]`          | `"minWords must not exceed maxWords"`                 |
| `minChars > maxChars`                               | `["minChars"]`          | `"minChars must not exceed maxChars"`                 |
| `inputKind === "CHOICE"` mà thiếu `choice`          | `["choice"]`            | `"choice config is required"`                         |
| `inputKind !== "CHOICE"` mà có `choice`             | `["choice"]`            | `"choice config is only allowed on CHOICE questions"` |
| Hai phương án trùng `id`                            | `["choice", "options"]` | `"option ids must be unique"`                         |

**Không** thêm `.refine()` vào `assignmentSchema` (cấp trên): `course-backup-schema.ts:77` gọi
`assignmentSchema.extend(...)` — xem §9.4.

Route `PUT /api/lessons/[id]/assignment` **không cần sửa**: Σ điểm, loại trừ rubric, id câu duy
nhất vẫn áp như cũ, và zod lo phần còn lại. Plan có test chứng minh điều này.

## 6. Server

### 6.1 `POST /api/lessons/[id]/submissions` — `route.ts` dòng ~141–152

Vòng `for (const q of questions)` hiện tại giữ nguyên giá trị thô. Đổi thành:

```ts
for (const q of questions) {
  const r = sanitizeAnswer(q, incoming[q.id]);
  if (!r.ok) return jsonError(400, "Invalid answer");
  if (r.value !== undefined) kept[q.id] = r.value;
}
```

Phần còn lại (`hasText`, R2, upsert, hoàn thành bài) **không đổi** — `answerHasContent` đã hiểu
`ChoiceAnswer` (§4.3) nên câu chỉ chọn mà không viết vẫn tính là "có bài làm".

### 6.2 Những route KHÔNG cần sửa (đã kiểm) — nhưng PHẢI có test chứng minh

| Route                                          | Vì sao không sửa                                          | Test chứng minh                                                                |
| ---------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `GET /api/lessons/[id]/submissions` (học sinh) | Đã gọi `stripQuestionHints(parseQuestions(...))`          | Học sinh nhận `choice`/`context`/`hint`, **không** nhận `sample`/`explanation` |
| `GET /api/lessons/[id]/assignment` (học sinh)  | Như trên                                                  | Như trên                                                                       |
| `GET /api/lessons/[id]/assignment/hints`       | Chỉ đọc `sample`/`explanation`                            | Không cần test mới                                                             |
| `PATCH /api/submissions/[id]`                  | Điểm từng câu theo `questionId`, không phụ thuộc loại câu | Không cần test mới                                                             |
| `PUT /api/lessons/[id]/assignment`             | zod lo luật mới                                           | §10 T-08…T-11                                                                  |

## 7. Giao diện

### 7.1 Học sinh — `src/app/courses/components/AssignmentQuestionField.tsx`

Thứ tự hiển thị của một câu (mọi loại):

1. `context` (nếu có): hộp có viền trái, `whiteSpace: "pre-wrap"`. Màu lấy từ theme
   (`borderLeft: 4px solid` `primary.main`, nền `primary.50`, bo góc `tokens.radius.sm`). **Không**
   mã màu hex.
2. Đề câu `"{index+1}. {prompt}"` — giữ nguyên.
3. Phần nhập:
   - `SHORT` / `LONG`: giữ nguyên.
   - `CHOICE`:
     - Lưới phương án: `display: "grid"`, `gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }`,
       `gap: 1.5`. Mỗi phương án là một `ChoiceOptionCard` (`multiple` theo cấu hình, `text`,
       `description` — xem §11 Q-1). **Không** tạo component thẻ phương án mới.
     - Bấm phương án: chọn một ⇒ `selected = [id]`; chọn nhiều ⇒ bật/tắt id đó. Sau đó sắp lại
       `selected` theo thứ tự phương án.
     - `allowOther` ⇒ `ModernTextField` một dòng, `id="assignment-q{index}-other"`, nhãn =
       `otherLabel` hoặc `t("courses.assignment.otherDefault")`, `slotProps.htmlInput.maxLength =
MAX_CHOICE_OTHER_CHARS`.
     - `explainLabel` có giá trị ⇒ `ModernTextField multiline minRows={3}`,
       `id="assignment-q{index}-explain"`, nhãn = `explainLabel`.
     - Mỗi thay đổi gọi `onChange(nextChoiceAnswer)` với **cả** object `ChoiceAnswer` (không
       gửi từng mảnh).
4. Bộ đếm (chỉ khi câu có giới hạn): hiện **số từ** khi có `minWords`/`maxWords`, hiện **số ký tự**
   khi có `minChars`/`maxChars`, hiện cả hai khi có cả hai. Vượt max ⇒ màu `warning.main` + đậm.
   Dưới min chỉ cảnh báo **sau khi** đã gõ ít nhất 1 ký tự (giữ luật hiện tại). **Không bao giờ
   chặn gõ hay chặn nộp** (O-2).
5. `hint` (nếu có): `ModernAlert severity="info"` dưới phần nhập. Học sinh thấy **trước** khi nộp.

`disabled` (xem trước / giáo viên tự mở bài): mọi ô và thẻ phương án inert.

### 7.2 Hiển thị bài đã nộp — component dùng chung MỚI `AssignmentAnswerView`

Hiện có **hai bản gần giống nhau**: `SubmittedAnswer` trong `AssignmentSubmit.tsx` (học sinh) và
`AnswerBody` trong `SubmissionsManager.tsx` (giáo viên). Cả hai chỉ hiểu chuỗi và doc. Thêm
`ChoiceAnswer` vào hai chỗ là nhân đôi lỗi. Đợt này **gộp** chúng thành một:

`src/app/courses/components/AssignmentAnswerView.tsx` (teach đã import từ `@/app/courses/components`
ở `LessonEditor.tsx`, nên vị trí này hợp lệ).

```ts
export default function AssignmentAnswerView(props: {
  value: unknown;
  /** Cấu hình câu để tra tên phương án. undefined = câu đã bị xoá (bài mồ côi). */
  question?: Pick<AssignmentQuestion, "choice"> | null;
  /** Chữ hiện khi không có nội dung — mỗi bề mặt truyền key i18n của mình. */
  emptyLabel: string;
}): JSX.Element;
```

| `value`        | Hiển thị                                                                                                                                                                                                                                                                                                                                                               |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ChoiceAnswer` | Danh sách phương án đã chọn (dòng `text`, tra theo `question.choice.options`; id không tìm thấy ⇒ `t("courses.assignment.removedOption")`). Sau đó `other` với tiền tố `t("courses.assignment.otherPrefix")`. Sau đó `text` dưới nhãn `question.choice.explainLabel` (không có nhãn ⇒ không nhãn), `whiteSpace: "pre-wrap"`. Không có gì trong ba phần ⇒ `emptyLabel`. |
| chuỗi          | Như cũ: `pre-wrap`; rỗng ⇒ `emptyLabel`.                                                                                                                                                                                                                                                                                                                               |
| doc không rỗng | Như cũ: `renderDoc`.                                                                                                                                                                                                                                                                                                                                                   |
| còn lại        | `emptyLabel`.                                                                                                                                                                                                                                                                                                                                                          |

Nhận dạng theo **hình dạng giá trị**, không theo `question.inputKind`. Lý do: giáo viên có thể đổi
loại câu sau khi học sinh đã nộp; bài làm cũ vẫn phải hiện đúng (§9.6).

Thay thế:

- `AssignmentSubmit.tsx` → `StatusCard`: `SubmittedAnswer` ⇒ `AssignmentAnswerView` với
  `question={q}`, `emptyLabel={t("courses.assignment.noAnswer")}`. Bài mồ côi ⇒ `question` undefined.
  Xoá hàm `SubmittedAnswer`.
- `SubmissionsManager.tsx` → `GradedAnswers`: `AnswerBody` ⇒ `AssignmentAnswerView` với
  `emptyLabel={t("teach.submissions.noText")}`. Kiểm `AnswerBody` còn chỗ dùng nào khác bằng grep
  trước khi xoá.

### 7.3 Giáo viên soạn — `src/app/teach/components/AssignmentConfigPanel.tsx`

Trong thẻ mỗi câu (khối `<Collapse>`, dòng ~503–606):

1. `ToggleButtonGroup` loại câu thêm nút thứ ba `CHOICE` — nhãn `t("teach.assignment.inputKindChoice")`.
2. Đổi **sang** `CHOICE` mà câu chưa có `choice` ⇒ tạo
   `{ multiple: false, options: [{ id: uuid, text: "" }, { id: uuid, text: "" }], allowOther: false }`.
   Đổi **khỏi** `CHOICE` ⇒ **giữ** `choice` trong state (giáo viên bấm nhầm rồi bấm lại không mất
   phương án đã gõ), nhưng `save()` **bỏ** `choice` khỏi mọi câu không phải `CHOICE` trước khi gửi
   (nếu không, server trả 400 theo luật §5).
3. Ô `context` (multiline, `id="assignment-q{i}-context"`) và ô `hint` (multiline,
   `id="assignment-q{i}-hint"`) — cho **mọi** loại câu, đặt ngay dưới ô đề.
4. Khối cấu hình `CHOICE` (chỉ khi `inputKind === "CHOICE"`):
   - `ModernToggle` "Cho chọn nhiều phương án" ⇒ `choice.multiple`.
   - Danh sách phương án: mỗi hàng có ô `text` (`id="assignment-q{i}-opt{j}-text"`, bắt buộc), ô
     `description` (`id="assignment-q{i}-opt{j}-desc"`), nút xoá (**disabled** khi còn
     `MIN_CHOICE_OPTIONS`).
   - Nút "Thêm phương án" (disabled khi đủ `MAX_CHOICE_OPTIONS`). Id mới = `crypto.randomUUID()`;
     **không bao giờ** đổi id phương án đã có.
   - `ModernToggle` "Cho phép ghi phương án khác" ⇒ `allowOther`; bật thì hiện ô `otherLabel`
     (`id="assignment-q{i}-other-label"`).
   - Nút xoá phương án có `aria-label` = `t("teach.assignment.removeOption", { index: j + 1 })`.
   - `ModernToggle` "Có ô giải thích": bật ⇒ `explainLabel = t("teach.assignment.explainLabelDefault")`;
     tắt ⇒ `explainLabel: undefined`. Bật thì hiện ô sửa nhãn (`id="assignment-q{i}-explain-label"`).
5. Ô `minChars` / `maxChars` (`id="assignment-q{i}-min-chars"` / `-max-chars"`) đứng cạnh ô số
   từ. Với câu `CHOICE`: 4 ô giới hạn chỉ hiện khi có ô giải thích.
6. `save()` kiểm thêm, **trước** khi gọi mạng, theo đúng khuôn banner hiện có của panel này
   (`setError(...)`): câu `CHOICE` có < 2 phương án hoặc có phương án `text` rỗng ⇒
   `t("teach.assignment.choiceOptionsInvalid", { index })`; câu `CHOICE` bật ô giải thích mà nhãn
   rỗng ⇒ `t("teach.assignment.choiceExplainLabelRequired", { index })`.

Mọi `id` trong hàng lặp **phải** mang chỉ số (`q{i}`, `opt{j}`) — xem comment ở dòng ~503 của
panel: id trùng làm `<label htmlFor>` nối nhầm vào ô đầu tiên.

### 7.4 `ChoiceOptionCard` — xem §11 Q-1

Nếu owner duyệt: thêm prop tuỳ chọn `description?: string`, hiện dưới `text` bằng `Typography
variant="body2" color="text.secondary"` với `whiteSpace: "pre-wrap"`. Không truyền prop ⇒ DOM
**y hệt** hiện tại (QUIZ và GROUP không đổi).

## 8. i18n (bắt buộc cả `vi.ts` và `en.ts`, chạy `npm run test:i18n`)

`courses.assignment.*` (khối ~dòng 1539 `vi.ts`, ~1543 `en.ts`):

| Key             | vi                                 | en                             |
| --------------- | ---------------------------------- | ------------------------------ |
| `otherDefault`  | Khác (nếu có)                      | Other (optional)               |
| `otherPrefix`   | Khác:                              | Other:                         |
| `removedOption` | (phương án đã bị xoá)              | (option was removed)           |
| `charCount`     | Số ký tự {count}/{max}             | Characters {count}/{max}       |
| `charCountMin`  | Số ký tự {count} (tối thiểu {min}) | Characters {count} (min {min}) |

`teach.assignment.*` (khối ~dòng 2497 `vi.ts`):

| Key                          | vi                                                                           | en                                                                       |
| ---------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `inputKindChoice`            | Chọn phương án                                                               | Choice                                                                   |
| `questionContext`            | Tình huống (không bắt buộc)                                                  | Scenario (optional)                                                      |
| `questionHint`               | Gợi ý — học sinh thấy trước khi nộp                                          | Hint — shown before submitting                                           |
| `choiceMultiple`             | Cho chọn nhiều phương án                                                     | Allow multiple selections                                                |
| `choiceOptionText`           | Phương án {index}                                                            | Option {index}                                                           |
| `choiceOptionDescription`    | Mô tả (không bắt buộc)                                                       | Description (optional)                                                   |
| `addOption`                  | Thêm phương án                                                               | Add option                                                               |
| `removeOption`               | Xoá phương án {index}                                                        | Remove option {index}                                                    |
| `choiceAllowOther`           | Cho phép ghi phương án khác                                                  | Allow an "other" answer                                                  |
| `choiceOtherLabel`           | Nhãn ô phương án khác                                                        | "Other" field label                                                      |
| `choiceExplain`              | Có ô giải thích                                                              | Include an explanation box                                               |
| `choiceExplainLabel`         | Câu hỏi cho ô giải thích                                                     | Explanation prompt                                                       |
| `explainLabelDefault`        | Vì sao em chọn như vậy?                                                      | Why did you choose this?                                                 |
| `minChars`                   | Ký tự tối thiểu                                                              | Min characters                                                           |
| `maxChars`                   | Ký tự tối đa                                                                 | Max characters                                                           |
| `choiceOptionsInvalid`       | Câu {index}: cần ít nhất 2 phương án và phương án nào cũng phải có nội dung. | Question {index}: needs at least 2 options, and every option needs text. |
| `choiceExplainLabelRequired` | Câu {index}: ô giải thích cần có câu hỏi.                                    | Question {index}: the explanation box needs a prompt.                    |

Trước khi thêm: `grep` từng key để chắc không trùng key đang có.

## 9. Bẫy đã biết (đã đọc code, không phải đoán)

1. **`parseQuestions` đổi mọi `inputKind` lạ thành `SHORT`** (`assignment-questions.ts:52`).
   Quên thêm nhánh `CHOICE` ⇒ câu chọn biến thành ô viết, mất hết phương án, **không lỗi nào**.
2. **`stripQuestionHints` liệt kê field tường minh** (cố ý, để field bí mật không lọt). Quên thêm
   `choice`/`context`/`hint` ⇒ học sinh thấy đề nhưng **không thấy phương án nào**.
3. **`answerHasContent` hiện chỉ đếm từ.** Với `{ selected: ["a"] }`, `docToPlainText` không đọc
   `selected` ⇒ trả `false` ⇒ server từ chối bài chỉ chọn mà không viết ("Provide written text or
   at least one file"). §4.3 sửa điều này.
4. **zod `z.object` mặc định XOÁ key lạ.** Quên khai `choice`/`context`/`hint`/`minChars`/`maxChars`
   trong `assignmentQuestionSchema` ⇒ `PUT` trả 200 nhưng **cấu hình mới biến mất im lặng**. Không
   được thêm `.refine()` ở cấp `assignmentSchema` vì `course-backup-schema.ts:77` gọi `.extend()`.
5. **Sao lưu/phục hồi** dùng `assignmentSchema.extend({ id }).strict()`
   (`course-backup-schema.ts:77`). `.strict()` chỉ áp cấp trên; cấp câu hỏi đi theo luật strip ở
   bẫy 4. Phải có test round-trip cho câu `CHOICE`.
6. **Giáo viên đổi cấu hình sau khi học sinh đã nộp** (đổi loại câu, xoá phương án, tắt "chọn
   nhiều"). Bài làm cũ trong R2 **không đổi**. Màn hình phải hiện đúng bài cũ: nhận dạng theo hình
   dạng giá trị (§7.2), phương án đã xoá hiện nhãn `removedOption`. Không được nuốt bài làm.
7. **File chịu lực layout** (`scripts/check-layout-guard.ts`): `LessonPane.tsx`,
   `LessonSideRail.tsx`, `PlayerShell.tsx`, `PlayerRail.tsx`… **Đợt này không được sửa các file đó.**
   Nếu buộc phải sửa ⇒ dừng, hỏi owner (CLAUDE.md, mục "Bất biến layout").
8. **`ChoiceOptionCard` là `<label>` bọc input.** Không thêm `onClick` vào thẻ ngoài (bật/tắt hai
   lần) và không thêm `aria-label` (đè tên lấy từ nội dung) — xem comment trong file.
9. **Học viên tự do (lớp OPEN)** nộp được phần chữ, không được đính tệp (`route.ts`, nhánh
   `FREE_LEARNER_NO_ATTACHMENTS`). Câu `CHOICE` là phần chữ ⇒ học viên tự do nộp được.
10. **Chế độ mô phỏng (`simulate`)** dựng trạng thái "đã nộp" từ state cục bộ, không gọi mạng
    (`AssignmentSubmit.tsx`, `handleSubmit`). `ChoiceAnswer` đi qua `answers` như mọi câu khác ⇒
    không cần nhánh riêng, nhưng phải có test.
11. **Câu `LONG` nhận giá trị không phải doc.** `AssignmentQuestionField` truyền thẳng `value` vào
    `SubmissionEditor` làm `initialContent`. Giáo viên đổi một câu `CHOICE` đã có bài nộp sang
    `LONG` ⇒ học sinh bấm "Sửa & nộp lại" ⇒ một `ChoiceAnswer` đi vào Tiptap. Phải chặn:
    `ChoiceAnswer` ⇒ truyền `null`.

## 10. Kiểm thử — test theo HÀNH VI, đủ vai (D-213)

Mỗi test dưới đây phải được thấy **ĐỎ trước** rồi mới xanh (TDD). Test viết sau code phải đột biến
code để chứng minh nó đỏ được. Ngưỡng: ~70% coverage trên code mới (CLAUDE.md). **Không** hạ
`coverage-baseline.json` hay floor trong `vitest.config.ts`.

### Lib — `src/lib/assignment-questions.test.ts`

- **T-01** `parseQuestions` giữ câu `CHOICE` cùng `choice` đầy đủ; `inputKind` lạ vẫn về `SHORT`.
- **T-02** `parseChoice` bỏ phương án thiếu `id`/`text`; `multiple`/`allowOther` chỉ `true` khi đúng `true`.
- **T-03** `stripQuestionHints` giữ `choice`/`context`/`hint`/`minChars`/`maxChars`, bỏ `sample`/`explanation`; một field lạ thêm vào `choice` thô **không** lọt ra.
- **T-04** `isChoiceAnswer`, `answerHasContent` (chỉ chọn / chỉ `other` / chỉ `text` / rỗng hết).
- **T-05** `answerCharCount` cho chuỗi, doc, `ChoiceAnswer`, khoảng trắng thừa.
- **T-06** `sanitizeAnswer` — đủ 8 nhánh của §4.4 (mỗi nhánh một test).
- **T-07** `orphanAnswerIds` tính đúng với `ChoiceAnswer`.

### Validation / backup

- **T-08** `assignmentSchema` nhận câu `CHOICE` hợp lệ và **giữ nguyên** `choice` sau `parse` (chống bẫy 9.4).
- **T-09** Từ chối: `CHOICE` thiếu `choice`; `SHORT` có `choice`; 1 phương án; 13 phương án; phương án `text` rỗng; trùng id phương án; `minChars > maxChars`.
- **T-10** `course-backup-schema`: snapshot có câu `CHOICE` parse được và `choice` còn nguyên.

### API — vai trò (D-213)

- **T-11** `PUT /api/lessons/[id]/assignment`: chủ khoá lưu được câu `CHOICE`; **co-teacher ACCEPTED** lưu được; học sinh 403; payload sai luật §5 ⇒ 400.
- **T-12** `GET /api/lessons/[id]/submissions` vai **học sinh**: nhận `choice`/`context`/`hint`, không có `sample`/`explanation`. Vai **giáo viên chủ khoá** và **admin**: nhận nguyên hàng (có `sample`).
- **T-13** `GET /api/lessons/[id]/assignment` vai học sinh: như T-12.
- **T-14** `POST /api/lessons/[id]/submissions`: câu `CHOICE` chỉ chọn (không viết) ⇒ 201 và R2 nhận `{ answers: { q: { selected: [...] } } }`.
- **T-15** `POST`: chọn một mà gửi 2 id ⇒ 400; `selected` không phải mảng ⇒ 400; id lạ bị bỏ; `other` bị bỏ khi `allowOther=false`; `text` bị bỏ khi không có `explainLabel`.
- **T-16** `POST` bởi **học viên tự do** (không thuộc lớp MANAGED) với câu `CHOICE`, không tệp ⇒ 201.
- **T-17** `POST` bởi giáo viên ⇒ vẫn bị `assertLearner` chặn (hành vi cũ giữ nguyên).

### Component

- **T-18** `AssignmentQuestionField`: chọn một hiện `radio`, chọn nhiều hiện `checkbox`; bấm cập nhật `ChoiceAnswer` đúng thứ tự phương án; ô `other`/giải thích chỉ hiện khi cấu hình bật; `context` và `hint` hiện; bộ đếm từ/ký tự cảnh báo khi vượt; `disabled` làm mọi ô inert.
- **T-19** `AssignmentAnswerView`: chuỗi / doc / `ChoiceAnswer` / phương án đã xoá / `question` undefined / rỗng.
- **T-20** `AssignmentSubmit` vai **học sinh**: chọn phương án rồi nộp ⇒ body POST có `answers[q].selected`; thẻ trạng thái hiện **chữ** của phương án đã chọn.
- **T-21** `AssignmentSubmit` vai **giáo viên tự mở bài** và `preview`: thấy phương án nhưng inert, **không** có nút nộp. `simulate`: nộp thử **không** gọi `fetch` POST.
- **T-22** `AssignmentConfigPanel`: đổi sang `CHOICE` tạo 2 phương án; nút xoá disabled ở 2; nút thêm disabled ở 12; đổi khỏi `CHOICE` ⇒ payload `PUT` không có `choice`; `save()` báo `choiceOptionsInvalid` khi phương án rỗng và **không** gọi mạng.
- **T-23** `SubmissionsManager`: màn chấm hiện chữ phương án đã chọn + `other` + lời giải thích; bài mồ côi vẫn hiện.
- **T-24** `ChoiceOptionCard` (nếu Q-1 được duyệt): có `description` thì hiện; không có thì DOM như cũ.

### Cổng trước khi báo xong

`npm run lint` · `npm run typecheck` · `npm run test:i18n` · `npm run test:input-labels` ·
`npm test` (toàn bộ) · `npm run build` · `npm run test:new-files`. `npm run test:layout` **không
bắt buộc** vì đợt này không sửa file chịu lực layout — nhưng nếu `npm run test:layout-guard` báo
có file chịu lực bị đụng thì bắt buộc (CLAUDE.md).

## 11. Câu hỏi mở — ĐÃ TRẢ LỜI

- **Q-1 — owner DUYỆT (xác nhận lại 2026-10-14, D-422).** Mở rộng component dùng chung `ChoiceOptionCard` bằng prop tuỳ chọn `description` (CLAUDE.md
  yêu cầu hỏi owner trước khi mở rộng component dùng chung). Nếu **không** duyệt: bỏ field
  `description` khỏi toàn bộ spec; giáo viên viết mọi thứ trong `text`.

## 12. Tiêu chí chấp nhận theo vai

| Vai                       | Chấp nhận khi                                                                                                                            |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Giáo viên chủ khoá        | Soạn lại được đúng 3 nhiệm vụ của file mẫu; lưu; mở lại thấy nguyên cấu hình; xem trước thấy giống học sinh nhưng không nộp được.        |
| Đồng giáo viên ACCEPTED   | Như chủ khoá (soạn + chấm).                                                                                                              |
| Admin                     | Như chủ khoá.                                                                                                                            |
| Học sinh lớp MANAGED      | Làm và nộp được; xem lại bài đã nộp với chữ phương án; thấy `hint` trước khi nộp; thấy `sample`/`explanation` chỉ sau khi nộp (luật cũ). |
| Học viên tự do (lớp OPEN) | Nộp được phần chọn + viết; không đính tệp (luật cũ).                                                                                     |
| Khách `?share=`           | Thấy khối khoá như hiện tại (D-233); không nộp được. Không đổi hành vi.                                                                  |
| Mô phỏng học sinh         | Nộp thử chạy, không ghi gì.                                                                                                              |
