# Bài tập: câu "Chọn phương án + giải thích" — Implementation Plan

> **Người thi hành (Antigravity hoặc agent khác Claude):** đọc
> `docs/agent-handbook/ANTIGRAVITY.md` **trước** khi làm Task 0. Làm tuần tự từng task, TDD (test
> ĐỎ trước), commit sau mỗi task, ghi ledger. Các bước dùng checkbox `- [ ]`.

**Goal:** Giáo viên soạn được câu hỏi "chọn một/chọn nhiều phương án + ô giải thích" trong Bài tập
(ASSIGNMENT); học sinh làm và nộp; giáo viên chấm tay từng câu.

**Architecture:** Thêm `inputKind: "CHOICE"` vào cột JSON `Assignment.questions` có sẵn (không
migration). Câu trả lời lưu trong thân bài nộp R2 có sẵn dưới dạng
`{ selected, other?, text? }`. Mọi logic thuần nằm ở `src/lib/assignment-questions.ts`; route POST
chỉ thêm một bước làm sạch; UI dùng lại `ChoiceOptionCard` và gộp hai bản hiển thị bài nộp thành
một component.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9, zod 4.6.5, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-10-13-assignment-choice-questions-design.md` — đọc **toàn
bộ**, nhất là §9 "Bẫy đã biết" và §11 "Câu hỏi mở".

## Global Constraints

- Nhánh: `feat/assignment-choice-questions`. **Không** commit lên `master` hay `deploy/*`. Chạy
  `git branch --show-current` trước mỗi commit.
- Commit: tác giả `lcdkhoa <lcdkhoa@hotmail.com>`; **không** có dòng `Co-Authored-By`.
- Không migration DB. Không thêm key `FEATURE_REGISTRY`. Không sửa file chịu lực layout (danh sách
  ở `scripts/check-layout-guard.ts`).
- Không mã màu hex; màu/size lấy từ `theme.palette.*` / `tokens`.
- MUI 9: style qua `sx`, không system props.
- Mọi chữ người dùng thấy đi qua i18n, có **cả** `vi.ts` và `en.ts`.
- Mọi input có `id` + nhãn; `id` trong hàng lặp mang chỉ số (`q{i}`, `opt{j}`).
- Giới hạn độ dài **chỉ cảnh báo**, không chặn gõ, không chặn nộp.
- Chấm tay toàn bộ: không có đáp án đúng, không tô đúng/sai.
- Chạy `npx prettier --write <file đã sửa>` cho **đúng các file đã sửa**. **Cấm** `npm run format`.
- Không hạ `coverage-baseline.json` hay floor trong `vitest.config.ts`.
- Hằng số (copy nguyên văn từ spec): `MIN_CHOICE_OPTIONS = 2`, `MAX_CHOICE_OPTIONS = 12`,
  `MAX_CHOICE_OTHER_CHARS = 500`, `MAX_CHOICE_TEXT_CHARS = 10000`.

## Review Focus

Năm tình huống spec ngụ ý nhưng dễ lọt; mỗi dòng đã có test gắn vào task sở hữu code:

1. **Giáo viên xoá một phương án sau khi học sinh đã chọn nó, học sinh mở lại để nộp lại.** Kỳ
   vọng: form không vỡ; id cũ rơi khỏi `selected` ở lần bấm kế tiếp; server cũng bỏ id lạ. → Task 2
   (T-06 nhánh 3) + Task 8 (test "id phương án đã xoá rơi ra").
2. **Giáo viên đổi câu `CHOICE` đã có bài nộp sang `LONG`.** Kỳ vọng: màn chấm và thẻ trạng thái
   vẫn hiện lựa chọn cũ; form sửa không đưa `ChoiceAnswer` vào Tiptap. → Task 7 (hiện theo hình
   dạng) + Task 8 (LONG nhận `null`).
3. **Giáo viên đổi câu `SHORT` đã có bài nộp (chuỗi) sang `CHOICE`.** Kỳ vọng: câu hiện như chưa
   chọn gì, không lỗi. → Task 8.
4. **Lời giải thích nhiều dòng.** Kỳ vọng: server giữ nguyên xuống dòng; màn chấm hiện đúng xuống
   dòng. → Task 2 (không `trim`) + Task 7 (`pre-wrap`).
5. **Học sinh mở lại bài đã nộp để sửa.** Kỳ vọng: phương án đã chọn hiện sẵn được tích, ô "khác"
   và ô giải thích có sẵn chữ cũ. → Task 8.

---

### Task 0: Khởi động phiên

**Files:** không sửa code.

- [ ] **Step 1: Kiểm nhánh và cây làm việc**

Run: `git branch --show-current && git status --porcelain && git log --oneline -5`
Expected: nhánh `feat/assignment-choice-questions`, cây sạch, commit đầu là commit spec/plan.

- [ ] **Step 2: Đọc tài liệu theo thứ tự**

`docs/agent-handbook/PROJECT_MEMORY.md` → `AGENTS.md` → spec (toàn bộ) → plan này (toàn bộ).

- [ ] **Step 3: Kiểm câu hỏi mở Q-1 của spec**

Run: `grep -n "Q-1" docs/superpowers/specs/2026-10-13-assignment-choice-questions-design.md`
Nếu §11 vẫn ghi "CHỜ OWNER" và chưa có dòng `Ruling: Q-1` trong ledger ⇒ **dừng, hỏi owner**.
Owner trả lời "duyệt" ⇒ làm Task 5 như viết. "Không duyệt" ⇒ bỏ Task 5 và bỏ mọi chỗ dùng
`description` ở Task 1, 3, 8, 9 (ghi `Ruling:` vào ledger).

- [ ] **Step 4: Tạo ledger**

Tạo `.superpowers/sdd/2026-10-13-assignment-choice-questions/progress.md` (thư mục `.superpowers/`
không được commit — kiểm `git check-ignore -v .superpowers/x`; nếu **không** bị ignore thì đặt
ledger ở ngoài repo và ghi đường dẫn vào báo cáo cuối):

```markdown
# SDD ledger — plan: docs/superpowers/plans/2026-10-13-assignment-choice-questions.md

BASE: <git rev-parse HEAD>
```

- [ ] **Step 5: Đo mốc test trước khi sửa**

Run: `npm test 2>&1 | tail -n 15`
Ghi dòng `Test Files` / `Tests` vào ledger. Mọi test đỏ có sẵn ở đây **không** phải do bạn; mọi
đỏ mới sau này **là** do bạn.

---

### Task 1: Kiểu dữ liệu + đọc/lọc câu hỏi CHOICE

**Files:**

- Modify: `src/lib/assignment-questions.ts` (khối hằng số dòng 17–21, `AssignmentQuestion` dòng 23–35, `parseQuestions` dòng 41–60, `stripQuestionHints` dòng 69–82)
- Test: `src/lib/assignment-questions.test.ts`

**Interfaces:**

- Produces: `ASSIGNMENT_INPUT_KINDS` (thêm `"CHOICE"`), `MIN_CHOICE_OPTIONS`, `MAX_CHOICE_OPTIONS`,
  `MAX_CHOICE_OTHER_CHARS`, `MAX_CHOICE_TEXT_CHARS`, `AssignmentChoiceOption`,
  `AssignmentChoiceConfig`, field mới của `AssignmentQuestion` (`minChars`, `maxChars`, `context`,
  `hint`, `choice`), `parseChoice(raw: unknown): AssignmentChoiceConfig`.

- [ ] **Step 1: Viết test đỏ (T-01, T-02, T-03)**

Thêm vào cuối `src/lib/assignment-questions.test.ts` (thêm `parseChoice` vào khối import đầu file):

```ts
const choiceRaw = {
  id: "q9",
  prompt: "Hà nên chọn cách nào?",
  inputKind: "CHOICE",
  maxPoints: 10,
  context: "Hà thường mệt khi leo cầu thang.",
  hint: "Nghĩ tới nhịp tim.",
  minChars: 20,
  maxChars: 400,
  sample: "Cách 2",
  explanation: "Tăng dần an toàn hơn.",
  choice: {
    multiple: false,
    options: [
      { id: "o1", text: "Cách 1", description: "Leo liên tục" },
      { id: "o2", text: "Cách 2" },
    ],
    allowOther: false,
    explainLabel: "Vì sao em chọn cách này?",
  },
};

describe("parseQuestions — CHOICE (D-420)", () => {
  it("T-01: keeps a CHOICE question with its whole choice config and the new fields", () => {
    const [p] = parseQuestions([choiceRaw])!;
    expect(p.inputKind).toBe("CHOICE");
    expect(p.context).toBe("Hà thường mệt khi leo cầu thang.");
    expect(p.hint).toBe("Nghĩ tới nhịp tim.");
    expect(p.minChars).toBe(20);
    expect(p.maxChars).toBe(400);
    expect(p.choice).toEqual({
      multiple: false,
      options: [
        { id: "o1", text: "Cách 1", description: "Leo liên tục" },
        { id: "o2", text: "Cách 2" },
      ],
      allowOther: false,
      explainLabel: "Vì sao em chọn cách này?",
    });
  });

  it("T-01: an unknown inputKind still falls back to SHORT and never carries a choice", () => {
    const [p] = parseQuestions([{ ...choiceRaw, inputKind: "ESSAY" }])!;
    expect(p.inputKind).toBe("SHORT");
    expect(p.choice).toBeUndefined();
  });
});

describe("parseChoice (D-420)", () => {
  it("T-02: drops options without an id or text and only accepts literal true flags", () => {
    expect(
      parseChoice({
        multiple: "yes",
        allowOther: 1,
        options: [{ id: "", text: "x" }, { id: "a" }, { id: "b", text: "B" }, null],
      }),
    ).toEqual({ multiple: false, options: [{ id: "b", text: "B" }], allowOther: false });
  });

  it("T-02: a non-object yields an empty config", () => {
    expect(parseChoice(null)).toEqual({ multiple: false, options: [], allowOther: false });
    expect(parseChoice([1, 2])).toEqual({ multiple: false, options: [], allowOther: false });
  });
});

describe("stripQuestionHints — CHOICE (D-420)", () => {
  it("T-03: keeps the public fields and drops the answer key", () => {
    const [pub] = stripQuestionHints(parseQuestions([choiceRaw]))!;
    expect(pub.choice?.options.map((o) => o.text)).toEqual(["Cách 1", "Cách 2"]);
    expect(pub.context).toBe("Hà thường mệt khi leo cầu thang.");
    expect(pub.hint).toBe("Nghĩ tới nhịp tim.");
    expect(pub.maxChars).toBe(400);
    expect(pub).not.toHaveProperty("sample");
    expect(pub).not.toHaveProperty("explanation");
  });

  it("T-03: a stray field inside the raw choice never reaches the learner", () => {
    const raw = {
      ...choiceRaw,
      choice: {
        ...choiceRaw.choice,
        secret: "leak",
        options: [
          { id: "o1", text: "Cách 1", isCorrect: true },
          { id: "o2", text: "Cách 2" },
        ],
      },
    };
    const [pub] = stripQuestionHints(parseQuestions([raw]))!;
    expect(pub.choice).not.toHaveProperty("secret");
    expect(pub.choice?.options[0]).not.toHaveProperty("isCorrect");
  });
});
```

- [ ] **Step 2: Chạy, thấy ĐỎ**

Run: `npx vitest run src/lib/assignment-questions.test.ts`
Expected: FAIL — `parseChoice` không tồn tại / `inputKind` là `"SHORT"`.

- [ ] **Step 3: Viết code**

Trong `src/lib/assignment-questions.ts`, thay khối hằng số + interface + `parseQuestions` +
`stripQuestionHints` bằng:

```ts
export const ASSIGNMENT_INPUT_KINDS = ["SHORT", "LONG", "CHOICE"] as const;
export type AssignmentQuestionInputKind = (typeof ASSIGNMENT_INPUT_KINDS)[number];

/** Ceiling on questions per assignment — mirrors the zod `.max()` in validation.ts. */
export const MAX_ASSIGNMENT_QUESTIONS = 20;

/** Option count bounds of a CHOICE question — mirror the zod `.min()`/`.max()` (D-420). */
export const MIN_CHOICE_OPTIONS = 2;
export const MAX_CHOICE_OPTIONS = 12;

/** Hard server caps on what a learner writes inside a CHOICE answer (abuse guard, D-420). */
export const MAX_CHOICE_OTHER_CHARS = 500;
export const MAX_CHOICE_TEXT_CHARS = 10000;

export interface AssignmentChoiceOption {
  /** Stable for the option's whole life: a submission stores this id. */
  id: string;
  text: string;
  description?: string;
}

export interface AssignmentChoiceConfig {
  /** true = checkboxes; false = radios. */
  multiple: boolean;
  options: AssignmentChoiceOption[];
  /** Adds a one-line "other" box. */
  allowOther: boolean;
  /** Label of the "other" box. Empty/undefined ⇒ the i18n default. */
  otherLabel?: string;
  /** Present ⇒ an explanation box with this label. Absent ⇒ no box. */
  explainLabel?: string;
}

export interface AssignmentQuestion {
  /** Stable for the question's whole life: it keys the R2 answer body AND the score. */
  id: string;
  prompt: string;
  inputKind: AssignmentQuestionInputKind;
  minWords?: number;
  maxWords?: number;
  /** Character limits — warning only, like the word limits (D-420). */
  minChars?: number;
  maxChars?: number;
  maxPoints: number;
  /** Scenario shown above the prompt. Public. */
  context?: string;
  /** Hint shown BEFORE submitting. Public — unlike `sample`/`explanation`. */
  hint?: string;
  /** Required when inputKind is CHOICE, forbidden otherwise (enforced by zod). */
  choice?: AssignmentChoiceConfig;
  /** Sample answer. NEVER send to a learner before the hints unlock. */
  sample?: string;
  /** Explanation. Same secrecy rule as `sample`. */
  explanation?: string;
}

/** What a learner is allowed to see — answer key removed. */
export type PublicAssignmentQuestion = Omit<AssignmentQuestion, "sample" | "explanation">;

const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
const num = (v: unknown): number | undefined => (typeof v === "number" ? v : undefined);

/** Read a CHOICE config defensively. Anything malformed degrades to "no options". */
export function parseChoice(raw: unknown): AssignmentChoiceConfig {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { multiple: false, options: [], allowOther: false };
  }
  const c = raw as Record<string, unknown>;
  const options: AssignmentChoiceOption[] = [];
  if (Array.isArray(c.options)) {
    for (const item of c.options) {
      if (!item || typeof item !== "object") continue;
      const o = item as Record<string, unknown>;
      if (typeof o.id !== "string" || !o.id || typeof o.text !== "string") continue;
      options.push({ id: o.id, text: o.text, description: str(o.description) });
    }
  }
  return {
    multiple: c.multiple === true,
    options,
    allowOther: c.allowOther === true,
    otherLabel: str(c.otherLabel),
    explainLabel: str(c.explainLabel),
  };
}

/** Read the `Assignment.questions` Json column defensively. */
export function parseQuestions(raw: unknown): AssignmentQuestion[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const out: AssignmentQuestion[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const q = item as Record<string, unknown>;
    if (typeof q.id !== "string" || !q.id) continue;
    if (typeof q.prompt !== "string") continue;
    // An unknown kind stays SHORT — the pre-D-420 behaviour for old/odd rows.
    const inputKind: AssignmentQuestionInputKind =
      q.inputKind === "LONG" ? "LONG" : q.inputKind === "CHOICE" ? "CHOICE" : "SHORT";
    out.push({
      id: q.id,
      prompt: q.prompt,
      inputKind,
      minWords: num(q.minWords),
      maxWords: num(q.maxWords),
      minChars: num(q.minChars),
      maxChars: num(q.maxChars),
      maxPoints: num(q.maxPoints) ?? 0,
      context: str(q.context),
      hint: str(q.hint),
      choice: inputKind === "CHOICE" ? parseChoice(q.choice) : undefined,
      sample: str(q.sample),
      explanation: str(q.explanation),
    });
  }
  return out.length > 0 ? out : null;
}

/**
 * Strip `sample`/`explanation`. Returns null when the assignment has no
 * questions (the legacy single-box path).
 *
 * Fields are listed explicitly rather than destructure-rest on purpose: a future
 * secret field then does NOT leak to the client by default. `choice` is copied
 * field by field for the same reason (D-420).
 */
export function stripQuestionHints(
  qs: AssignmentQuestion[] | null,
): PublicAssignmentQuestion[] | null {
  if (!qs?.length) return null;
  return qs.map((q) => ({
    id: q.id,
    prompt: q.prompt,
    inputKind: q.inputKind,
    minWords: q.minWords,
    maxWords: q.maxWords,
    minChars: q.minChars,
    maxChars: q.maxChars,
    maxPoints: q.maxPoints,
    context: q.context,
    hint: q.hint,
    choice: q.choice
      ? {
          multiple: q.choice.multiple,
          options: q.choice.options.map((o) => ({
            id: o.id,
            text: o.text,
            description: o.description,
          })),
          allowOther: q.choice.allowOther,
          otherLabel: q.choice.otherLabel,
          explainLabel: q.choice.explainLabel,
        }
      : undefined,
  }));
}
```

- [ ] **Step 4: Chạy, thấy XANH — cả file**

Run: `npx vitest run src/lib/assignment-questions.test.ts`
Expected: PASS toàn bộ (test cũ dùng `toEqual`, nên field `undefined` mới không làm chúng đỏ — nếu
test cũ nào đỏ, đọc lại nó, đừng sửa assertion cho khớp mà không hiểu vì sao).

- [ ] **Step 5: Typecheck rồi commit**

Run: `npm run typecheck`
Expected: exit 0. (Nếu `ToggleButtonGroup` trong `AssignmentConfigPanel.tsx` báo lỗi kiểu vì
union mới, chưa sửa UI ở task này — chỉ ghi lại; Task 9 xử lý. Nếu typecheck chặn, thêm đúng
`"CHOICE"` vào chỗ báo lỗi bằng cách tối thiểu và ghi `Ruling:`.)

```bash
npx prettier --write src/lib/assignment-questions.ts src/lib/assignment-questions.test.ts
git add src/lib/assignment-questions.ts src/lib/assignment-questions.test.ts
git commit -m "feat(assignment): kiểu câu CHOICE + đọc/lọc cấu hình (D-420)"
```

---

### Task 2: Hàm thuần cho câu trả lời CHOICE

**Files:**

- Modify: `src/lib/assignment-questions.ts` (`answerWordCount` dòng ~117, `answerHasContent` dòng ~123; thêm hàm mới ngay dưới)
- Test: `src/lib/assignment-questions.test.ts`

**Interfaces:**

- Consumes: Task 1 (`AssignmentQuestion`, hằng số).
- Produces:
  - `interface ChoiceAnswer { selected: string[]; other?: string; text?: string }`
  - `isChoiceAnswer(v: unknown): v is ChoiceAnswer`
  - `answerCharCount(value: unknown): number`
  - `type SanitizeResult = { ok: true; value: unknown } | { ok: false }`
  - `sanitizeAnswer(q: AssignmentQuestion, raw: unknown): SanitizeResult`
  - `answerWordCount` / `answerHasContent` hiểu `ChoiceAnswer`.

- [ ] **Step 1: Viết test đỏ (T-04 → T-07)**

Thêm `answerCharCount`, `isChoiceAnswer`, `sanitizeAnswer` vào import. Thêm cuối file:

```ts
const single: AssignmentQuestion = {
  id: "q1",
  prompt: "Chọn một",
  inputKind: "CHOICE",
  maxPoints: 5,
  choice: {
    multiple: false,
    options: [
      { id: "o1", text: "A" },
      { id: "o2", text: "B" },
      { id: "o3", text: "C" },
    ],
    allowOther: true,
    explainLabel: "Vì sao?",
  },
};
const multi: AssignmentQuestion = {
  ...single,
  id: "q2",
  choice: { ...single.choice!, multiple: true, allowOther: false, explainLabel: undefined },
};

describe("ChoiceAnswer helpers (D-420)", () => {
  it("T-04: isChoiceAnswer recognises the shape only", () => {
    expect(isChoiceAnswer({ selected: [] })).toBe(true);
    expect(isChoiceAnswer({ selected: "o1" })).toBe(false);
    expect(isChoiceAnswer([{ selected: [] }])).toBe(false);
    expect(isChoiceAnswer("o1")).toBe(false);
    expect(isChoiceAnswer(null)).toBe(false);
  });

  it("T-04: a pick alone, an 'other' alone, or a written reason alone counts as content", () => {
    expect(answerHasContent({ selected: ["o1"] })).toBe(true);
    expect(answerHasContent({ selected: [], other: " đi bộ " })).toBe(true);
    expect(answerHasContent({ selected: [], text: "Vì an toàn" })).toBe(true);
    expect(answerHasContent({ selected: [], other: "   ", text: " " })).toBe(false);
  });

  it("T-04: word count of a ChoiceAnswer is the word count of its explanation", () => {
    expect(answerWordCount({ selected: ["o1"], text: "Vì tập tăng dần" })).toBe(4);
    expect(answerWordCount({ selected: ["o1"] })).toBe(0);
  });

  it("T-05: answerCharCount collapses whitespace and trims, for every shape", () => {
    expect(answerCharCount("  ab   cd \n")).toBe(5);
    expect(answerCharCount(doc("ab", "cd"))).toBe(5);
    expect(answerCharCount({ selected: ["o1"], text: " a\n\nb " })).toBe(3);
    expect(answerCharCount({ selected: ["o1"] })).toBe(0);
    expect(answerCharCount(null)).toBe(0);
    expect(answerCharCount(42)).toBe(0);
  });

  it("T-07: orphanAnswerIds sees a choice-only answer as real work", () => {
    expect(orphanAnswerIds([single], { gone: { selected: ["o1"] } })).toEqual(["gone"]);
  });
});

describe("sanitizeAnswer (D-420, spec §4.4)", () => {
  it("T-06 rule 0: undefined stays undefined", () => {
    expect(sanitizeAnswer(single, undefined)).toEqual({ ok: true, value: undefined });
  });

  it("T-06 rule 1: SHORT/LONG values pass through untouched", () => {
    const raw = { anything: 1 };
    expect(sanitizeAnswer({ ...single, inputKind: "LONG", choice: undefined }, raw)).toEqual({
      ok: true,
      value: raw,
    });
  });

  it("T-06 rules 1-2: a CHOICE value of the wrong shape is rejected", () => {
    expect(sanitizeAnswer(single, "o1")).toEqual({ ok: false });
    expect(sanitizeAnswer(single, { selected: [1] })).toEqual({ ok: false });
  });

  it("T-06 rules 3-4: unknown ids drop, duplicates collapse, order follows the options", () => {
    expect(sanitizeAnswer(multi, { selected: ["o3", "ghost", "o1", "o3"] })).toEqual({
      ok: true,
      value: { selected: ["o1", "o3"] },
    });
  });

  it("T-06 rule 5: two picks on a single-choice question are rejected", () => {
    expect(sanitizeAnswer(single, { selected: ["o1", "o2"] })).toEqual({ ok: false });
  });

  it("T-06 rule 6: 'other' is trimmed when allowed, dropped when not, rejected when too long or not a string", () => {
    expect(sanitizeAnswer(single, { selected: ["o1"], other: "  đi bộ  " })).toEqual({
      ok: true,
      value: { selected: ["o1"], other: "đi bộ" },
    });
    expect(sanitizeAnswer(multi, { selected: ["o1"], other: "x" })).toEqual({
      ok: true,
      value: { selected: ["o1"] },
    });
    expect(sanitizeAnswer(single, { selected: ["o1"], other: "x".repeat(501) })).toEqual({
      ok: false,
    });
    expect(sanitizeAnswer(single, { selected: ["o1"], other: 5 })).toEqual({ ok: false });
  });

  it("T-06 rule 7: the explanation keeps its line breaks, is dropped without a box, rejected when too long", () => {
    expect(sanitizeAnswer(single, { selected: ["o1"], text: "Dòng 1\nDòng 2\n" })).toEqual({
      ok: true,
      value: { selected: ["o1"], text: "Dòng 1\nDòng 2\n" },
    });
    expect(sanitizeAnswer(multi, { selected: ["o1"], text: "x" })).toEqual({
      ok: true,
      value: { selected: ["o1"] },
    });
    expect(sanitizeAnswer(single, { selected: ["o1"], text: "x".repeat(10001) })).toEqual({
      ok: false,
    });
    expect(sanitizeAnswer(single, { selected: ["o1"], text: [] })).toEqual({ ok: false });
  });

  it("T-06 rule 8: nothing left after cleaning ⇒ no answer at all", () => {
    expect(sanitizeAnswer(single, { selected: ["ghost"], other: "  ", text: " " })).toEqual({
      ok: true,
      value: undefined,
    });
  });
});
```

- [ ] **Step 2: Chạy, thấy ĐỎ**

Run: `npx vitest run src/lib/assignment-questions.test.ts`
Expected: FAIL — `isChoiceAnswer` / `answerCharCount` / `sanitizeAnswer` không tồn tại.

- [ ] **Step 3: Viết code**

Thay `answerWordCount` và `answerHasContent` hiện có, rồi thêm các hàm mới ngay dưới chúng:

```ts
/** A CHOICE question's answer (D-420). `text` is plain text, not a Tiptap doc. */
export interface ChoiceAnswer {
  /** Picked option ids, in OPTION order (not click order). */
  selected: string[];
  other?: string;
  text?: string;
}

/** Shape check only — `sanitizeAnswer` validates the contents. */
export function isChoiceAnswer(v: unknown): v is ChoiceAnswer {
  return (
    !!v &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    Array.isArray((v as { selected?: unknown }).selected)
  );
}

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

/** Word count of one answer — a string (SHORT), a doc (LONG) or a ChoiceAnswer's explanation. */
export function answerWordCount(value: unknown): number {
  if (value == null) return 0;
  if (typeof value === "string") return countWords(value);
  if (isChoiceAnswer(value)) return countWords(typeof value.text === "string" ? value.text : "");
  return countWords(docToPlainText(value));
}

/**
 * Character count of one answer, after collapsing whitespace. Display only —
 * like the word count, it never blocks a submission (D-420).
 */
export function answerCharCount(value: unknown): number {
  if (value == null) return 0;
  if (typeof value === "string") return collapse(value).length;
  if (isChoiceAnswer(value))
    return typeof value.text === "string" ? collapse(value.text).length : 0;
  if (typeof value === "object") return collapse(docToPlainText(value)).length;
  return 0;
}

export function answerHasContent(value: unknown): boolean {
  if (isChoiceAnswer(value)) {
    // A pick with no written reason is still work the teacher must see.
    return (
      value.selected.length > 0 ||
      (typeof value.other === "string" && value.other.trim().length > 0) ||
      answerWordCount(value) > 0
    );
  }
  return answerWordCount(value) > 0;
}

export type SanitizeResult = { ok: true; value: unknown } | { ok: false };

/**
 * Clean one incoming answer against its question (spec §4.4). SHORT/LONG pass
 * through exactly as before D-420. A CHOICE answer keeps only ids that exist,
 * in option order, and only the parts the teacher's config asks for.
 * `{ ok: false }` means the client sent something it never could have built.
 */
export function sanitizeAnswer(q: AssignmentQuestion, raw: unknown): SanitizeResult {
  if (raw === undefined) return { ok: true, value: undefined };
  if (q.inputKind !== "CHOICE") return { ok: true, value: raw };
  if (!isChoiceAnswer(raw)) return { ok: false };
  const r = raw as { selected: unknown[]; other?: unknown; text?: unknown };
  if (r.selected.some((id) => typeof id !== "string")) return { ok: false };

  const choice = q.choice ?? { multiple: false, options: [], allowOther: false };
  const picked = new Set(r.selected as string[]);
  const selected = choice.options.filter((o) => picked.has(o.id)).map((o) => o.id);
  if (!choice.multiple && selected.length > 1) return { ok: false };

  const out: ChoiceAnswer = { selected };
  if (choice.allowOther && r.other !== undefined) {
    if (typeof r.other !== "string") return { ok: false };
    const other = r.other.trim();
    if (other.length > MAX_CHOICE_OTHER_CHARS) return { ok: false };
    if (other) out.other = other;
  }
  if (choice.explainLabel?.trim() && r.text !== undefined) {
    if (typeof r.text !== "string") return { ok: false };
    if (r.text.length > MAX_CHOICE_TEXT_CHARS) return { ok: false };
    // Kept verbatim: the learner's line breaks are part of the answer.
    if (r.text.trim()) out.text = r.text;
  }
  if (!out.selected.length && out.other === undefined && out.text === undefined) {
    return { ok: true, value: undefined };
  }
  return { ok: true, value: out };
}
```

- [ ] **Step 4: Chạy, thấy XANH**

Run: `npx vitest run src/lib/assignment-questions.test.ts`
Expected: PASS toàn bộ.

- [ ] **Step 5: Đột biến chứng minh test đỏ được**

Tạm xoá dòng `if (!choice.multiple && selected.length > 1) return { ok: false };` → chạy lại →
test "rule 5" phải ĐỎ → hoàn tác. Ghi kết quả vào ledger (`Task 2: mutation rule5 RED ok`).

- [ ] **Step 6: Commit**

```bash
npx prettier --write src/lib/assignment-questions.ts src/lib/assignment-questions.test.ts
git add src/lib/assignment-questions.ts src/lib/assignment-questions.test.ts
git commit -m "feat(assignment): đếm, kiểm nội dung và làm sạch câu trả lời CHOICE (D-420)"
```

---

### Task 3: zod schema + sao lưu khoá học

**Files:**

- Modify: `src/lib/validation.ts:4` (import) và `:1085-1101` (`assignmentQuestionSchema`)
- Test: `src/lib/validation.test.ts` (khối `describe("assignmentSchema"` dòng ~528), `src/lib/course-backup-schema.test.ts` (khối `describe("courseBackupSchema — assignment"` dòng ~271)

**Interfaces:**

- Consumes: Task 1 (`MIN_CHOICE_OPTIONS`, `MAX_CHOICE_OPTIONS`).
- Produces: `assignmentSchema` chấp nhận và **giữ nguyên** `choice`/`context`/`hint`/`minChars`/`maxChars`.

- [ ] **Step 1: Viết test đỏ (T-08, T-09) trong `validation.test.ts`**

Thêm vào trong `describe("assignmentSchema", …)`:

```ts
const choiceQuestion = {
  id: "q1",
  prompt: "Hà nên chọn cách nào?",
  inputKind: "CHOICE",
  maxPoints: 100,
  context: "Tình huống",
  hint: "Gợi ý",
  minChars: 10,
  maxChars: 400,
  choice: {
    multiple: false,
    options: [
      { id: "o1", text: "Cách 1", description: "Leo liên tục" },
      { id: "o2", text: "Cách 2" },
    ],
    allowOther: true,
    otherLabel: "",
    explainLabel: "Vì sao?",
  },
};
const withQ = (q: Record<string, unknown>) => ({
  submissionTypes: ["TEXT"],
  questions: [q],
});

it("T-08: keeps every new field of a CHOICE question after parse (zod strips unknown keys)", () => {
  const p = assignmentSchema.parse(withQ(choiceQuestion));
  expect(p.questions?.[0]).toEqual(choiceQuestion);
});

it("T-09: rejects malformed CHOICE questions", () => {
  const { choice, ...noChoice } = choiceQuestion;
  expect(ok(assignmentSchema, withQ(noChoice))).toBe(false);
  expect(ok(assignmentSchema, withQ({ ...choiceQuestion, inputKind: "SHORT" }))).toBe(false);
  expect(
    ok(
      assignmentSchema,
      withQ({ ...choiceQuestion, choice: { ...choice, options: [choice.options[0]] } }),
    ),
  ).toBe(false);
  expect(
    ok(
      assignmentSchema,
      withQ({
        ...choiceQuestion,
        choice: {
          ...choice,
          options: Array.from({ length: 13 }, (_, i) => ({ id: `o${i}`, text: `T${i}` })),
        },
      }),
    ),
  ).toBe(false);
  expect(
    ok(
      assignmentSchema,
      withQ({
        ...choiceQuestion,
        choice: { ...choice, options: [{ id: "o1", text: " " }, choice.options[1]] },
      }),
    ),
  ).toBe(false);
  expect(
    ok(
      assignmentSchema,
      withQ({
        ...choiceQuestion,
        choice: { ...choice, options: [choice.options[0], { id: "o1", text: "X" }] },
      }),
    ),
  ).toBe(false);
  expect(ok(assignmentSchema, withQ({ ...choiceQuestion, minChars: 50, maxChars: 10 }))).toBe(
    false,
  );
  expect(
    ok(assignmentSchema, withQ({ ...choiceQuestion, choice: { ...choice, explainLabel: "  " } })),
  ).toBe(false);
});

it("T-09: the old minWords > maxWords rule still fires", () => {
  expect(
    ok(
      assignmentSchema,
      withQ({ id: "q1", prompt: "P", inputKind: "SHORT", maxPoints: 1, minWords: 9, maxWords: 2 }),
    ),
  ).toBe(false);
});
```

- [ ] **Step 2: Viết test đỏ (T-10) trong `course-backup-schema.test.ts`**

Thêm vào trong `describe("courseBackupSchema — assignment", …)`:

```ts
it("T-10: a CHOICE question survives the backup schema with its config intact", () => {
  const b = clone(validBackup);
  const question = {
    id: "q1",
    prompt: "Chọn",
    inputKind: "CHOICE",
    maxPoints: 100,
    choice: {
      multiple: true,
      options: [
        { id: "o1", text: "A" },
        { id: "o2", text: "B" },
      ],
      allowOther: false,
    },
  };
  (b.modules[0].lessons[0] as Record<string, unknown>).assignment = {
    id: "a1",
    maxPoints: 100,
    submissionTypes: ["TEXT"],
    questions: [question],
  };
  const parsed = courseBackupSchema.parse(b);
  const lesson = parsed.modules[0].lessons[0] as { assignment?: { questions?: unknown[] } };
  expect(lesson.assignment?.questions?.[0]).toEqual(question);
});
```

- [ ] **Step 3: Chạy, thấy ĐỎ**

Run: `npx vitest run src/lib/validation.test.ts src/lib/course-backup-schema.test.ts`
Expected: FAIL — T-08/T-10 vì zod xoá `choice`; T-09 vì `inputKind: "CHOICE"` chưa có ràng buộc.
(Nếu T-10 báo lỗi kiểu ở dòng ép kiểu `lesson`, chỉnh ép kiểu cho đúng kiểu xuất của
`courseBackupSchema` — đừng đổi điều được assert.)

- [ ] **Step 4: Viết code**

`src/lib/validation.ts:4` — đổi import thành:

```ts
import {
  ASSIGNMENT_INPUT_KINDS,
  MAX_ASSIGNMENT_QUESTIONS,
  MAX_CHOICE_OPTIONS,
  MIN_CHOICE_OPTIONS,
} from "@/lib/assignment-questions";
```

Thay toàn bộ `assignmentQuestionSchema` (dòng ~1085–1101) bằng:

```ts
// One option of a CHOICE question (D-420). `id` is client-generated and must
// stay stable: a submission stores it.
const assignmentChoiceOptionSchema = z.object({
  id: z.string().trim().min(1).max(64),
  text: z.string().trim().min(1, "option text is required").max(500),
  description: z.string().trim().max(1000).optional(),
});

const assignmentChoiceSchema = z.object({
  multiple: z.boolean(),
  options: z.array(assignmentChoiceOptionSchema).min(MIN_CHOICE_OPTIONS).max(MAX_CHOICE_OPTIONS),
  allowOther: z.boolean(),
  // Empty = use the i18n default label.
  otherLabel: z.string().trim().max(200).optional(),
  // Present = an explanation box. Turning the box off means omitting the field,
  // so an empty string is an error, not a silent "off".
  explainLabel: z.string().trim().min(1).max(200).optional(),
});

// One question inside an assignment (D-256, CHOICE since D-420). `id` is
// client-generated and must stay stable: it keys the answer body in R2 AND the
// per-question score.
const assignmentQuestionSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
    prompt: z.string().trim().min(1, "question prompt is required").max(2000),
    inputKind: z.enum(ASSIGNMENT_INPUT_KINDS),
    minWords: z.number().int().min(0).max(10000).optional(),
    maxWords: z.number().int().min(1).max(10000).optional(),
    minChars: z.number().int().min(0).max(20000).optional(),
    maxChars: z.number().int().min(1).max(20000).optional(),
    maxPoints: z.number().int().min(0).max(100000),
    context: z.string().trim().max(2000).optional(),
    hint: z.string().trim().max(1000).optional(),
    choice: assignmentChoiceSchema.optional(),
    sample: z.string().trim().max(5000).optional(),
    explanation: z.string().trim().max(5000).optional(),
  })
  // Cross-field rules live on the QUESTION, never on `assignmentSchema` itself:
  // course-backup-schema.ts calls assignmentSchema.extend().
  .superRefine((q, ctx) => {
    if (q.minWords != null && q.maxWords != null && q.minWords > q.maxWords) {
      ctx.addIssue({
        code: "custom",
        message: "minWords must not exceed maxWords",
        path: ["minWords"],
      });
    }
    if (q.minChars != null && q.maxChars != null && q.minChars > q.maxChars) {
      ctx.addIssue({
        code: "custom",
        message: "minChars must not exceed maxChars",
        path: ["minChars"],
      });
    }
    if (q.inputKind === "CHOICE" && !q.choice) {
      ctx.addIssue({ code: "custom", message: "choice config is required", path: ["choice"] });
    }
    if (q.inputKind !== "CHOICE" && q.choice) {
      ctx.addIssue({
        code: "custom",
        message: "choice config is only allowed on CHOICE questions",
        path: ["choice"],
      });
    }
    if (q.choice) {
      const ids = q.choice.options.map((o) => o.id);
      if (new Set(ids).size !== ids.length) {
        ctx.addIssue({
          code: "custom",
          message: "option ids must be unique",
          path: ["choice", "options"],
        });
      }
    }
  });
```

- [ ] **Step 5: Chạy, thấy XANH**

Run: `npx vitest run src/lib/validation.test.ts src/lib/course-backup-schema.test.ts src/lib/assignment-questions.test.ts`
Expected: PASS toàn bộ.

- [ ] **Step 6: Đột biến**

Tạm xoá `choice: assignmentChoiceSchema.optional(),` → T-08 và T-10 phải ĐỎ (vì zod xoá key) →
hoàn tác. Ghi ledger.

- [ ] **Step 7: Commit**

```bash
npx prettier --write src/lib/validation.ts src/lib/validation.test.ts src/lib/course-backup-schema.test.ts
git add src/lib/validation.ts src/lib/validation.test.ts src/lib/course-backup-schema.test.ts
git commit -m "feat(assignment): zod cho câu CHOICE, giữ nguyên qua sao lưu (D-420)"
```

---

### Task 4: API — nộp bài làm sạch câu CHOICE; chứng minh các route khác đúng theo vai

**Files:**

- Modify: `src/app/api/lessons/[id]/submissions/route.ts` (import dòng 4–11; vòng lặp dòng ~141–147)
- Test: `src/app/api/lessons/[id]/submissions/route.test.ts`, `src/app/api/lessons/[id]/assignment/route.test.ts`

**Interfaces:**

- Consumes: Task 2 `sanitizeAnswer`.

- [ ] **Step 1: Viết test đỏ (T-14 → T-17) trong `submissions/route.test.ts`**

Thêm fixture ngay dưới `textDoc`:

```ts
/** A CHOICE question (D-420): single pick, "other" off, explanation box on. */
const choiceQ = {
  id: "q1",
  prompt: "Hà nên chọn cách nào?",
  inputKind: "CHOICE",
  maxPoints: 10,
  sample: "Cách 2",
  explanation: "Tăng dần an toàn hơn.",
  choice: {
    multiple: false,
    options: [
      { id: "o1", text: "Cách 1" },
      { id: "o2", text: "Cách 2" },
    ],
    allowOther: false,
    explainLabel: "Vì sao?",
  },
};
```

Thêm cuối `describe("POST /api/lessons/[id]/submissions", …)`:

```ts
describe("CHOICE questions (D-420)", () => {
  function arm(over: Record<string, unknown> = {}) {
    mockedRequireAuth.mockResolvedValue(student as never);
    mockedGate.mockResolvedValue(gate() as never);
    prismaMock.assignment.findUnique.mockResolvedValue(
      assignment({ submissionTypes: ["TEXT"], questions: [choiceQ], ...over }),
    );
    prismaMock.submission.findUnique.mockResolvedValue(null);
    prismaMock.enrollment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.submission.upsert.mockResolvedValue({ id: "s1" });
    prismaMock.lessonProgress.upsert.mockResolvedValue({});
  }

  it("T-14: a pick with no written reason is accepted and stored as-is", async () => {
    arm();
    const res = await POST(makeReq({ answers: { q1: { selected: ["o2"] } } }), params);
    expect(res.status).toBe(201);
    expect(mockedWrite).toHaveBeenCalledWith("c1", "a1", "u-student", {
      answers: { q1: { selected: ["o2"] } },
    });
  });

  it("T-15: two picks on a single-choice question ⇒ 400, nothing written", async () => {
    arm();
    const res = await POST(makeReq({ answers: { q1: { selected: ["o1", "o2"] } } }), params);
    expect(res.status).toBe(400);
    expect(mockedWrite).not.toHaveBeenCalled();
  });

  it("T-15: `selected` that is not an array ⇒ 400", async () => {
    arm();
    const res = await POST(makeReq({ answers: { q1: { selected: "o1" } } }), params);
    expect(res.status).toBe(400);
  });

  it("T-15: unknown ids and disallowed parts are dropped before writing", async () => {
    arm();
    const res = await POST(
      makeReq({
        answers: { q1: { selected: ["ghost", "o1"], other: "not allowed", text: "Vì an toàn" } },
      }),
      params,
    );
    expect(res.status).toBe(201);
    expect(mockedWrite).toHaveBeenCalledWith("c1", "a1", "u-student", {
      answers: { q1: { selected: ["o1"], text: "Vì an toàn" } },
    });
  });

  it("T-15: an answer that cleans down to nothing counts as an empty submission (400)", async () => {
    arm();
    const res = await POST(makeReq({ answers: { q1: { selected: ["ghost"] } } }), params);
    expect(res.status).toBe(400);
    expect(mockedWrite).not.toHaveBeenCalled();
  });

  it("T-16: a free learner (no MANAGED class) can submit a CHOICE answer", async () => {
    arm();
    mockedHasMembership.mockResolvedValue(false);
    const res = await POST(makeReq({ answers: { q1: { selected: ["o2"] } } }), params);
    const body = await res.json();
    expect(res.status).toBe(201);
    expect(body.data.selfCheckOnly).toBe(true);
  });

  it("T-17: a teacher is still refused by assertLearner", async () => {
    mockedRequireAuth.mockResolvedValue({ id: "u-teacher", role: "teacher" } as never);
    mockedAssertLearner.mockImplementationOnce(() => {
      throw new AuthError(403, "Teachers cannot participate in courses as learners");
    });
    const res = await POST(makeReq({ answers: { q1: { selected: ["o2"] } } }), params);
    expect(res.status).toBe(403);
    expect(mockedWrite).not.toHaveBeenCalled();
  });
});
```

Thêm cuối `describe("GET /api/lessons/[id]/submissions", …)`:

```ts
it("T-12: a student gets the CHOICE config, context and hint — never the answer key", async () => {
  mockedRequireAuth.mockResolvedValue({ id: "u-student", role: "student" } as never);
  mockedGate.mockResolvedValue(gate() as never);
  prismaMock.assignment.findUnique.mockResolvedValue(
    assignment({ questions: [{ ...choiceQ, context: "Tình huống", hint: "Gợi ý" }] }),
  );
  prismaMock.submission.findUnique.mockResolvedValue(null);

  const res = await GET(makeReq(), params);
  const q = (await res.json()).data.assignment.questions[0];
  expect(q.choice.options.map((o: { text: string }) => o.text)).toEqual(["Cách 1", "Cách 2"]);
  expect(q.context).toBe("Tình huống");
  expect(q.hint).toBe("Gợi ý");
  expect(q).not.toHaveProperty("sample");
  expect(q).not.toHaveProperty("explanation");
});

it.each([
  ["teacher-owner / co-teacher", { id: "u-teacher", role: "teacher" }],
  ["admin", { id: "u-admin", role: "admin" }],
])("T-12: the teaching team (%s) gets the full row, answer key included", async (_l, who) => {
  mockedRequireAuth.mockResolvedValue(who as never);
  // isOwnerOrAdmin is true for owner, ACCEPTED co-teacher and admin alike
  // (getCourseViewAccess in src/lib/course-access.ts).
  mockedGate.mockResolvedValue(gate({ isOwnerOrAdmin: true }) as never);
  prismaMock.assignment.findUnique.mockResolvedValue(assignment({ questions: [choiceQ] }));
  prismaMock.submission.findMany.mockResolvedValue([]);

  const res = await GET(makeReq(), params);
  const q = (await res.json()).data.assignment.questions[0];
  expect(q.sample).toBe("Cách 2");
  expect(q.choice.options).toHaveLength(2);
});
```

- [ ] **Step 2: Viết test (T-11, T-13) trong `assignment/route.test.ts`**

Thêm cuối `describe("GET /api/lessons/[id]/assignment", …)`:

```ts
it("T-13: a student gets the CHOICE options but not the answer key", async () => {
  mockedGetAuthContext.mockResolvedValue({ user: { id: "u", role: "student" } } as never);
  mockedGetLessonGate.mockResolvedValue(openGate({ isOwnerOrAdmin: false }));
  prismaMock.assignment.findUnique.mockResolvedValue({
    id: "a1",
    maxPoints: 5,
    questions: [
      {
        id: "q1",
        prompt: "P",
        inputKind: "CHOICE",
        maxPoints: 5,
        sample: "secret",
        choice: {
          multiple: true,
          options: [
            { id: "o1", text: "A" },
            { id: "o2", text: "B" },
          ],
          allowOther: true,
        },
      },
    ],
  });
  const body = await (await GET(makeReq(), params)).json();
  expect(body.data.questions[0].choice.multiple).toBe(true);
  expect(body.data.questions[0].choice.allowOther).toBe(true);
  expect(body.data.questions[0]).not.toHaveProperty("sample");
});
```

Thêm cuối `describe("PUT /api/lessons/[id]/assignment", …)`:

```ts
const choiceQuestion = {
  id: "q1",
  prompt: "Chọn",
  inputKind: "CHOICE",
  maxPoints: 5,
  choice: {
    multiple: false,
    options: [
      { id: "o1", text: "A" },
      { id: "o2", text: "B" },
    ],
    allowOther: false,
    explainLabel: "Vì sao?",
  },
};

// requirePermission is the role chokepoint: it resolves for the owner, an
// ACCEPTED co-teacher and an admin, and throws 403 for anyone else.
it("T-11: the teaching team saves a CHOICE question and its config reaches the DB intact", async () => {
  mockedGetLessonContext.mockResolvedValue({ courseId: "c1", ownerTier: "free" } as never);
  mockedRequirePermission.mockResolvedValue({} as never);
  prismaMock.assignment.upsert.mockResolvedValue({ id: "a1" });

  const res = await PUT(
    makeReq({ maxPoints: 5, submissionTypes: ["TEXT"], questions: [choiceQuestion] }),
    params,
  );
  expect(res.status).toBe(200);
  const saved = prismaMock.assignment.upsert.mock.calls[0][0].update
    .questions as unknown as unknown[];
  expect(saved[0]).toEqual(choiceQuestion);
  expect(mockedRequireFeature).not.toHaveBeenCalled();
});

it("T-11: a CHOICE question without its config ⇒ 400, nothing saved", async () => {
  mockedGetLessonContext.mockResolvedValue({ courseId: "c1", ownerTier: "free" } as never);
  mockedRequirePermission.mockResolvedValue({} as never);
  const { choice: _drop, ...bare } = choiceQuestion;

  const res = await PUT(
    makeReq({ maxPoints: 5, submissionTypes: ["TEXT"], questions: [bare] }),
    params,
  );
  expect(res.status).toBe(400);
  expect(prismaMock.assignment.upsert).not.toHaveBeenCalled();
});

it("T-11: a student is refused by requirePermission (403)", async () => {
  mockedGetLessonContext.mockResolvedValue({ courseId: "c1", ownerTier: "free" } as never);
  mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

  const res = await PUT(
    makeReq({ maxPoints: 5, submissionTypes: ["TEXT"], questions: [choiceQuestion] }),
    params,
  );
  expect(res.status).toBe(403);
  expect(prismaMock.assignment.upsert).not.toHaveBeenCalled();
});
```

(Nếu ESLint báo `_drop` không dùng, đổi thành `const bare = { ...choiceQuestion, choice: undefined };` — `JSON.stringify` trong `makeReq` không đi qua, nên kiểm lại test vẫn ra 400.)

- [ ] **Step 3: Chạy, thấy ĐỎ đúng chỗ**

Run: `npx vitest run "src/app/api/lessons/[id]/submissions/route.test.ts" "src/app/api/lessons/[id]/assignment/route.test.ts"`
Expected: FAIL ở T-15 (route giữ nguyên giá trị thô ⇒ 201 thay vì 400, và ghi cả `ghost`/`other`).
T-11/T-12/T-13/T-14/T-16/T-17 có thể đã XANH nhờ Task 1–3: đó là **test chứng minh**, không phải
test TDD. Với mỗi test xanh ngay, làm đột biến: tạm bỏ `choice` khỏi `stripQuestionHints` → T-12/T-13
phải ĐỎ → hoàn tác. Ghi ledger.

- [ ] **Step 4: Viết code — `submissions/route.ts`**

Thêm `sanitizeAnswer` vào import từ `@/lib/assignment-questions`. Thay vòng lặp:

```ts
for (const q of questions) {
  if (incoming[q.id] !== undefined) kept[q.id] = incoming[q.id];
}
```

bằng:

```ts
for (const q of questions) {
  // CHOICE answers are cleaned against the CURRENT config (D-420): unknown
  // option ids drop, a second pick on a single-choice question is refused.
  // SHORT/LONG pass through exactly as before.
  const r = sanitizeAnswer(q, incoming[q.id]);
  if (!r.ok) return jsonError(400, "Invalid answer");
  if (r.value !== undefined) kept[q.id] = r.value;
}
```

Sửa comment ngay trên khối (dòng ~138–140) cho đúng: id lạ vẫn bị bỏ; thêm "and every value is
cleaned by `sanitizeAnswer`".

- [ ] **Step 5: Chạy, thấy XANH**

Run lại lệnh Step 3. Expected: PASS toàn bộ hai file.

- [ ] **Step 6: Commit**

```bash
npx prettier --write "src/app/api/lessons/[id]/submissions/route.ts" "src/app/api/lessons/[id]/submissions/route.test.ts" "src/app/api/lessons/[id]/assignment/route.test.ts"
git add "src/app/api/lessons/[id]/submissions/route.ts" "src/app/api/lessons/[id]/submissions/route.test.ts" "src/app/api/lessons/[id]/assignment/route.test.ts"
git commit -m "feat(assignment): làm sạch câu trả lời CHOICE khi nộp; test theo vai (D-420)"
```

---

### Task 5: `ChoiceOptionCard` nhận dòng mô tả — CHỈ KHI owner duyệt Q-1

**Files:**

- Modify: `src/app/courses/components/ChoiceOptionCard.tsx` (props dòng 21–41; thân dòng ~102–105)
- Test: `src/app/courses/components/ChoiceOptionCard.test.tsx`

**Interfaces:**

- Produces: prop tuỳ chọn `description?: string`.

- [ ] **Step 1: Viết test đỏ (T-24)**

Thêm cuối file test:

```tsx
describe("ChoiceOptionCard — description (D-420)", () => {
  it("T-24: renders the description under the text, inside the same label", () => {
    renderWithProviders(
      <ChoiceOptionCard
        text="Cách 1"
        description="Leo cầu thang liên tục"
        checked={false}
        multiple={false}
        disabled={false}
        onToggle={vi.fn()}
      />,
    );
    expect(screen.getByText("Leo cầu thang liên tục")).toBeInTheDocument();
    expect(
      screen.getByRole("radio", { name: /Cách 1.*Leo cầu thang liên tục/ }),
    ).toBeInTheDocument();
  });

  it("T-24: without a description the card renders no extra node", () => {
    const { container } = renderWithProviders(
      <ChoiceOptionCard
        text="A"
        checked={false}
        multiple={false}
        disabled={false}
        onToggle={vi.fn()}
      />,
    );
    expect(container.querySelector("[data-choice-description]")).toBeNull();
  });
});
```

- [ ] **Step 2: Chạy, thấy ĐỎ**

Run: `npx vitest run src/app/courses/components/ChoiceOptionCard.test.tsx`
Expected: FAIL — không tìm thấy chữ mô tả.

- [ ] **Step 3: Viết code**

Thêm `Typography` vào import `@mui/material`. Thêm prop vào cả destructuring và kiểu:

```tsx
  /** Second line under `text` — used by assignment CHOICE options (D-420). Absent ⇒ DOM unchanged. */
  description?: string;
```

Ngay sau `<MathText text={text} />`:

```tsx
{
  description ? (
    <Typography
      component="span"
      variant="body2"
      data-choice-description=""
      sx={{ display: "block", mt: 0.25, color: "text.secondary", whiteSpace: "pre-wrap" }}
    >
      {description}
    </Typography>
  ) : null;
}
```

- [ ] **Step 4: Chạy XANH — cả file của card và hai nơi đang dùng nó**

Run: `npx vitest run src/app/courses/components/ChoiceOptionCard.test.tsx src/app/courses/components/QuizQuestionItem.test.tsx src/app/courses/components/GroupField.test.tsx`
Expected: PASS (QUIZ/GROUP không truyền `description` nên không đổi). Nếu một trong hai file test
kia không tồn tại, bỏ nó khỏi lệnh và ghi ledger.

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/app/courses/components/ChoiceOptionCard.tsx src/app/courses/components/ChoiceOptionCard.test.tsx
git add src/app/courses/components/ChoiceOptionCard.tsx src/app/courses/components/ChoiceOptionCard.test.tsx
git commit -m "feat(quiz-ui): ChoiceOptionCard nhận dòng mô tả tuỳ chọn (D-420)"
```

---

### Task 6: Chuỗi i18n

**Files:**

- Modify: `src/i18n/messages/vi.ts` (khối `courses.assignment` bắt đầu dòng ~1539; khối `teach.assignment` bắt đầu dòng ~2497)
- Modify: `src/i18n/messages/en.ts` (khối `courses.assignment` dòng ~1543; `teach.assignment` dòng ~2500)

- [ ] **Step 1: Kiểm key chưa tồn tại**

Run: `grep -n "otherDefault\|otherPrefix\|removedOption\|charCount\|inputKindChoice\|choiceOptionsInvalid\|explainLabelDefault" src/i18n/messages/vi.ts src/i18n/messages/en.ts`
Expected: không dòng nào. Có dòng ⇒ dừng, ghi `Ruling:` chọn tên khác, cập nhật mọi task sau.

- [ ] **Step 2: Thêm vào `courses.assignment` (đặt ngay sau `noAnswer`)**

`vi.ts`:

```ts
      otherDefault: "Khác (nếu có)",
      otherPrefix: "Khác:",
      removedOption: "(phương án đã bị xoá)",
      charCount: "Số ký tự {count}/{max}",
      charCountMin: "Số ký tự {count} (tối thiểu {min})",
```

`en.ts`:

```ts
      otherDefault: "Other (optional)",
      otherPrefix: "Other:",
      removedOption: "(option was removed)",
      charCount: "Characters {count}/{max}",
      charCountMin: "Characters {count} (min {min})",
```

- [ ] **Step 3: Thêm vào `teach.assignment` (đặt ngay sau `inputKindLong`)**

`vi.ts`:

```ts
      inputKindChoice: "Chọn phương án",
      questionContext: "Tình huống (không bắt buộc)",
      questionHint: "Gợi ý — học sinh thấy trước khi nộp",
      choiceMultiple: "Cho chọn nhiều phương án",
      choiceOptionText: "Phương án {index}",
      choiceOptionDescription: "Mô tả (không bắt buộc)",
      addOption: "Thêm phương án",
      removeOption: "Xoá phương án {index}",
      choiceAllowOther: "Cho phép ghi phương án khác",
      choiceOtherLabel: "Nhãn ô phương án khác",
      choiceExplain: "Có ô giải thích",
      choiceExplainLabel: "Câu hỏi cho ô giải thích",
      explainLabelDefault: "Vì sao em chọn như vậy?",
      minChars: "Ký tự tối thiểu",
      maxChars: "Ký tự tối đa",
      choiceOptionsInvalid:
        "Câu {index}: cần ít nhất 2 phương án và phương án nào cũng phải có nội dung.",
      choiceExplainLabelRequired: "Câu {index}: ô giải thích cần có câu hỏi.",
```

`en.ts`:

```ts
      inputKindChoice: "Choice",
      questionContext: "Scenario (optional)",
      questionHint: "Hint — shown before submitting",
      choiceMultiple: "Allow multiple selections",
      choiceOptionText: "Option {index}",
      choiceOptionDescription: "Description (optional)",
      addOption: "Add option",
      removeOption: "Remove option {index}",
      choiceAllowOther: 'Allow an "other" answer',
      choiceOtherLabel: '"Other" field label',
      choiceExplain: "Include an explanation box",
      choiceExplainLabel: "Explanation prompt",
      explainLabelDefault: "Why did you choose this?",
      minChars: "Min characters",
      maxChars: "Max characters",
      choiceOptionsInvalid: "Question {index}: needs at least 2 options, and every option needs text.",
      choiceExplainLabelRequired: "Question {index}: the explanation box needs a prompt.",
```

- [ ] **Step 4: Kiểm**

Run: `npm run test:i18n && npm run typecheck`
Expected: cả hai exit 0. (`en.ts` thường được kiểm khớp kiểu với `vi.ts`; thiếu một key ⇒ typecheck đỏ.)

- [ ] **Step 5: Commit**

```bash
npx prettier --write src/i18n/messages/vi.ts src/i18n/messages/en.ts
git add src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(i18n): chuỗi cho câu CHOICE của bài tập (D-420)"
```

---

### Task 7: `AssignmentAnswerView` — một component hiển thị bài nộp cho cả hai phía

**Files:**

- Create: `src/app/courses/components/AssignmentAnswerView.tsx`
- Create: `src/app/courses/components/AssignmentAnswerView.test.tsx`
- Modify: `src/app/courses/components/AssignmentSubmit.tsx` (`StatusCard` dòng ~556–585; xoá `SubmittedAnswer` dòng ~604–624)
- Modify: `src/app/teach/components/SubmissionsManager.tsx` (xoá `AnswerBody` dòng 65–86; `GradedAnswers` dòng 96–135)
- Test: `src/app/teach/components/SubmissionsManager.test.tsx`

**Interfaces:**

- Consumes: Task 2 `isChoiceAnswer`; Task 6 key `courses.assignment.removedOption`, `otherPrefix`.
- Produces: `default function AssignmentAnswerView(props: { value: unknown; question?: Pick<AssignmentQuestion, "choice"> | null; emptyLabel: string })`.

- [ ] **Step 1: Viết test đỏ (T-19)**

`src/app/courses/components/AssignmentAnswerView.test.tsx`:

```tsx
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen } from "../../../../test/render";
import AssignmentAnswerView from "./AssignmentAnswerView";

vi.mock("@/components/BlockEditor/render/renderDoc", () => ({
  isEmptyDoc: (doc: unknown) => !doc,
  renderDoc: () => <div>rendered doc</div>,
}));

const question = {
  choice: {
    multiple: true,
    options: [
      { id: "o1", text: "Vận động đều đặn" },
      { id: "o2", text: "Ăn uống đủ chất" },
    ],
    allowOther: true,
    explainLabel: "Vì sao em chọn việc này?",
  },
};

describe("AssignmentAnswerView", () => {
  it("T-19: shows the picked options' text, the 'other' answer and the explanation", () => {
    renderWithProviders(
      <AssignmentAnswerView
        value={{ selected: ["o2"], other: "Ngủ sớm", text: "Dòng 1\nDòng 2" }}
        question={question}
        emptyLabel="EMPTY"
      />,
      { locale: "en" },
    );
    expect(screen.getByText("Ăn uống đủ chất")).toBeInTheDocument();
    expect(screen.queryByText("Vận động đều đặn")).not.toBeInTheDocument();
    expect(screen.getByText(/Other:\s*Ngủ sớm/)).toBeInTheDocument();
    expect(screen.getByText("Vì sao em chọn việc này?")).toBeInTheDocument();
    const reason = screen.getByText(/Dòng 1/);
    expect(reason.textContent).toBe("Dòng 1\nDòng 2");
    expect(getComputedStyle(reason).whiteSpace).toBe("pre-wrap");
  });

  it("T-19: a pick whose option was deleted is labelled, never dropped", () => {
    renderWithProviders(
      <AssignmentAnswerView
        value={{ selected: ["gone"] }}
        question={question}
        emptyLabel="EMPTY"
      />,
      { locale: "en" },
    );
    expect(screen.getByText("(option was removed)")).toBeInTheDocument();
  });

  it("T-19: an orphan answer (no question) still shows its text parts", () => {
    renderWithProviders(
      <AssignmentAnswerView value={{ selected: ["o1"], text: "Lý do" }} emptyLabel="EMPTY" />,
      { locale: "en" },
    );
    expect(screen.getByText("(option was removed)")).toBeInTheDocument();
    expect(screen.getByText("Lý do")).toBeInTheDocument();
  });

  it("T-19: strings and docs render as before; empty values show the empty label", () => {
    const { rerender } = renderWithProviders(
      <AssignmentAnswerView value="Câu trả lời ngắn" emptyLabel="EMPTY" />,
    );
    expect(screen.getByText("Câu trả lời ngắn")).toBeInTheDocument();
    rerender(<AssignmentAnswerView value={{ type: "doc", content: [] }} emptyLabel="EMPTY" />);
    expect(screen.getByText("rendered doc")).toBeInTheDocument();
    rerender(<AssignmentAnswerView value="   " emptyLabel="EMPTY" />);
    expect(screen.getByText("EMPTY")).toBeInTheDocument();
    rerender(<AssignmentAnswerView value={{ selected: [], other: " " }} emptyLabel="EMPTY" />);
    expect(screen.getByText("EMPTY")).toBeInTheDocument();
    rerender(<AssignmentAnswerView value={null} emptyLabel="EMPTY" />);
    expect(screen.getByText("EMPTY")).toBeInTheDocument();
  });
});
```

(`renderWithProviders` truyền provider qua option `wrapper` của Testing Library — `test/render.tsx:16-25`
— nên `rerender` giữ nguyên provider.)

- [ ] **Step 2: Chạy, thấy ĐỎ**

Run: `npx vitest run src/app/courses/components/AssignmentAnswerView.test.tsx`
Expected: FAIL — file component không tồn tại.

- [ ] **Step 3: Viết component**

`src/app/courses/components/AssignmentAnswerView.tsx`:

```tsx
"use client";

import { Box, Stack, Typography } from "@mui/material";
import MathText from "@/components/BlockEditor/render/MathText";
import { isEmptyDoc, renderDoc } from "@/components/BlockEditor/render/renderDoc";
import { CheckCircleIcon } from "@/components/icons";
import { useTranslation } from "@/contexts/LocaleContext";
import { isChoiceAnswer, type AssignmentQuestion } from "@/lib/assignment-questions";

/**
 * One submitted assignment answer, read-only — shared by the learner's status
 * card and the teacher's grading drawer, which used to carry two near-copies
 * (D-420). The shape of the VALUE decides the rendering, not the question's
 * current kind: a teacher may change a question after students answered, and
 * their work must still show.
 */
export default function AssignmentAnswerView({
  value,
  question,
  emptyLabel,
}: {
  value: unknown;
  /** Looks up option text. Absent = the question was deleted (orphan answer). */
  question?: Pick<AssignmentQuestion, "choice"> | null;
  emptyLabel: string;
}) {
  const { t } = useTranslation();
  const empty = (
    <Typography variant="body2" color="text.secondary">
      {emptyLabel}
    </Typography>
  );

  if (isChoiceAnswer(value)) {
    const options = question?.choice?.options ?? [];
    const other = typeof value.other === "string" ? value.other.trim() : "";
    const text = typeof value.text === "string" && value.text.trim() ? value.text : "";
    if (!value.selected.length && !other && !text) return empty;
    return (
      <Stack spacing={0.75}>
        {value.selected.length ? (
          <Stack component="ul" spacing={0.5} sx={{ listStyle: "none", m: 0, p: 0 }}>
            {value.selected.map((id) => {
              const opt = options.find((o) => o.id === id);
              return (
                <Stack
                  key={id}
                  component="li"
                  direction="row"
                  sx={{ alignItems: "center", gap: 0.75 }}
                >
                  <CheckCircleIcon
                    size={16}
                    sx={{ flexShrink: 0, color: opt ? "primary.main" : "text.disabled" }}
                  />
                  <Typography
                    variant="body2"
                    sx={{ fontWeight: 600, color: opt ? "text.primary" : "text.secondary" }}
                  >
                    {opt ? <MathText text={opt.text} /> : t("courses.assignment.removedOption")}
                  </Typography>
                </Stack>
              );
            })}
          </Stack>
        ) : null}
        {other ? (
          <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
            {t("courses.assignment.otherPrefix")} {other}
          </Typography>
        ) : null}
        {text ? (
          <Box>
            {question?.choice?.explainLabel ? (
              <Typography variant="caption" sx={{ fontWeight: 700, display: "block" }}>
                {question.choice.explainLabel}
              </Typography>
            ) : null}
            <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
              {text}
            </Typography>
          </Box>
        ) : null}
      </Stack>
    );
  }
  if (typeof value === "string") {
    return value.trim() ? (
      <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
        {value}
      </Typography>
    ) : (
      empty
    );
  }
  if (value != null && !isEmptyDoc(value)) {
    return <Box sx={{ display: "flow-root" }}>{renderDoc(value)}</Box>;
  }
  return empty;
}
```

(`CheckCircleIcon` nhận `size` + `sx` qua `IconBase` — cùng cách `ClassificationField.tsx:247` dùng.)

- [ ] **Step 4: Chạy XANH**

Run: `npx vitest run src/app/courses/components/AssignmentAnswerView.test.tsx`
Expected: PASS.

- [ ] **Step 5: Viết test đỏ (T-23) cho màn chấm**

Thêm cuối `describe("SubmissionsManager", …)` trong `SubmissionsManager.test.tsx`:

```tsx
it("T-23: the grading drawer shows the picked option, the 'other' answer and the reason", async () => {
  const questions = [
    {
      id: "q1",
      prompt: "Hà nên chọn cách nào?",
      inputKind: "CHOICE" as const,
      maxPoints: 100,
      sample: "Cách 2",
      choice: {
        multiple: false,
        options: [
          { id: "o1", text: "Cách 1" },
          { id: "o2", text: "Cách 2" },
        ],
        allowOther: true,
        explainLabel: "Vì sao?",
      },
    },
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (String(url).includes("/submissions/")) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              ...detail,
              content: {
                answers: {
                  q1: { selected: ["o2"], other: "Hỏi bác sĩ", text: "Tăng dần an toàn" },
                  gone: { selected: ["x"], text: "Câu đã xoá" },
                },
              },
            },
          }),
        };
      }
      return { ok: true, json: async () => ({ success: true, data: { submissions: [row] } }) };
    }),
  );
  const u = userEvent.setup();
  renderManager({ questions });
  await u.click(await screen.findByText("Jane Doe"));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getAllByText("Cách 2").length).toBeGreaterThan(0);
  expect(within(dialog).getByText(/Hỏi bác sĩ/)).toBeInTheDocument();
  expect(within(dialog).getByText("Tăng dần an toàn")).toBeInTheDocument();
  // The orphan answer (its question was deleted) is still on screen.
  expect(within(dialog).getByText("Câu đã xoá")).toBeInTheDocument();
});
```

- [ ] **Step 6: Chạy, thấy ĐỎ**

Run: `npx vitest run src/app/teach/components/SubmissionsManager.test.tsx`
Expected: FAIL ở T-23 — `AnswerBody` hiện `ChoiceAnswer` thành "không có nội dung".

- [ ] **Step 7: Thay hai bản cũ**

`SubmissionsManager.tsx`:

1. Run `grep -n "AnswerBody" src/app/teach/components/SubmissionsManager.tsx` — kỳ vọng chỉ có định nghĩa + 2 chỗ trong `GradedAnswers`. Có chỗ khác ⇒ dừng, ghi `Ruling:`.
2. Xoá hàm `AnswerBody` (dòng 64–86, kể cả comment trên nó).
3. Thêm `import AssignmentAnswerView from "@/app/courses/components/AssignmentAnswerView";`
4. Trong `GradedAnswers`: `<AnswerBody value={answers[q.id]} t={t} />` →
   `<AssignmentAnswerView value={answers[q.id]} question={q} emptyLabel={t("teach.submissions.noText")} />`;
   `<AnswerBody value={answers[id]} t={t} />` →
   `<AssignmentAnswerView value={answers[id]} emptyLabel={t("teach.submissions.noText")} />`.
5. Nếu `isEmptyDoc`/`renderDoc` vẫn được dùng ở dòng ~515–521 (bài nộp kiểu cũ) thì giữ import.

`AssignmentSubmit.tsx`:

1. Thêm `import AssignmentAnswerView from "./AssignmentAnswerView";`
2. Trong `StatusCard`: `<SubmittedAnswer value={submission.answers?.[q.id]} t={t} />` →
   `<AssignmentAnswerView value={submission.answers?.[q.id]} question={q} emptyLabel={t("courses.assignment.noAnswer")} />`;
   chỗ bài mồ côi `<SubmittedAnswer value={submission.answers?.[id]} t={t} />` →
   `<AssignmentAnswerView value={submission.answers?.[id]} emptyLabel={t("courses.assignment.noAnswer")} />`.
3. Xoá hàm `SubmittedAnswer` và comment của nó. Giữ `isEmptyDoc`/`renderDoc` (nhánh `content` kiểu cũ vẫn dùng).

- [ ] **Step 8: Chạy XANH — ba file**

Run: `npx vitest run src/app/courses/components/AssignmentAnswerView.test.tsx src/app/teach/components/SubmissionsManager.test.tsx src/app/courses/components/AssignmentSubmit.test.tsx`
Expected: PASS toàn bộ. Test cũ "shows the no-text placeholder…" của `SubmissionsManager` phải còn
xanh — nó chứng minh `emptyLabel` đúng key.

- [ ] **Step 9: Commit**

```bash
npx prettier --write src/app/courses/components/AssignmentAnswerView.tsx src/app/courses/components/AssignmentAnswerView.test.tsx src/app/courses/components/AssignmentSubmit.tsx src/app/teach/components/SubmissionsManager.tsx src/app/teach/components/SubmissionsManager.test.tsx
git add src/app/courses/components/AssignmentAnswerView.tsx src/app/courses/components/AssignmentAnswerView.test.tsx src/app/courses/components/AssignmentSubmit.tsx src/app/teach/components/SubmissionsManager.tsx src/app/teach/components/SubmissionsManager.test.tsx
git commit -m "refactor(assignment): gộp hai bản hiển thị bài nộp thành AssignmentAnswerView, hiểu câu CHOICE (D-420)"
```

---

### Task 8: Học sinh làm câu CHOICE — `AssignmentQuestionField` + luồng nộp

**Files:**

- Modify: `src/app/courses/components/AssignmentQuestionField.tsx` (viết lại toàn file, 76 dòng)
- Test: `src/app/courses/components/AssignmentQuestionField.test.tsx`, `src/app/courses/components/AssignmentSubmit.test.tsx`

**Interfaces:**

- Consumes: Task 1 (`PublicAssignmentQuestion` có `choice`/`context`/`hint`/`minChars`/`maxChars`),
  Task 2 (`ChoiceAnswer`, `isChoiceAnswer`, `answerCharCount`), Task 5 (`description`), Task 6 (key).
- Props của component **không đổi**: `{ question, index, value, onChange, disabled? }`.

- [ ] **Step 1: Viết test đỏ (T-18 + Review Focus 1, 2, 3, 5)**

Thêm cuối `AssignmentQuestionField.test.tsx`:

```tsx
const choiceQ: PublicAssignmentQuestion = {
  id: "q1",
  prompt: "Hà nên chọn cách nào?",
  inputKind: "CHOICE",
  maxPoints: 10,
  context: "Hà thường mệt khi lên tầng 4.",
  hint: "Nghĩ tới nhịp tim.",
  maxChars: 10,
  choice: {
    multiple: false,
    options: [
      { id: "o1", text: "Cách 1", description: "Leo liên tục" },
      { id: "o2", text: "Cách 2" },
    ],
    allowOther: false,
    explainLabel: "Vì sao em chọn cách này?",
  },
};
const multiQ: PublicAssignmentQuestion = {
  ...choiceQ,
  id: "q2",
  maxChars: undefined,
  choice: {
    multiple: true,
    options: [
      { id: "a", text: "Vận động" },
      { id: "b", text: "Ăn đủ chất" },
      { id: "c", text: "Tránh khói thuốc" },
    ],
    allowOther: true,
    otherLabel: "Việc khác (nếu có)",
  },
};

describe("AssignmentQuestionField — CHOICE (D-420)", () => {
  it("T-18: single choice renders radios, the scenario and the hint", () => {
    renderWithProviders(
      <AssignmentQuestionField question={choiceQ} index={0} value={undefined} onChange={vi.fn()} />,
      { locale: "en" },
    );
    expect(screen.getByText("Hà thường mệt khi lên tầng 4.")).toBeInTheDocument();
    expect(screen.getByText("Nghĩ tới nhịp tim.")).toBeInTheDocument();
    expect(screen.getAllByRole("radio")).toHaveLength(2);
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Vì sao em chọn cách này?")).toBeInTheDocument();
  });

  it("T-18: picking a radio emits the whole ChoiceAnswer", () => {
    const onChange = vi.fn();
    renderWithProviders(
      <AssignmentQuestionField
        question={choiceQ}
        index={0}
        value={{ selected: [], text: "giữ nguyên" }}
        onChange={onChange}
      />,
      { locale: "en" },
    );
    fireEvent.click(screen.getByRole("radio", { name: /Cách 2/ }));
    expect(onChange).toHaveBeenCalledWith({ selected: ["o2"], text: "giữ nguyên" });
  });

  it("T-18: multiple choice keeps OPTION order, not click order, and toggles off", () => {
    const onChange = vi.fn();
    const { rerender } = renderWithProviders(
      <AssignmentQuestionField
        question={multiQ}
        index={1}
        value={{ selected: ["c"] }}
        onChange={onChange}
      />,
      { locale: "en" },
    );
    fireEvent.click(screen.getByRole("checkbox", { name: /Vận động/ }));
    expect(onChange).toHaveBeenLastCalledWith({ selected: ["a", "c"] });
    rerender(
      <AssignmentQuestionField
        question={multiQ}
        index={1}
        value={{ selected: ["a", "c"] }}
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByRole("checkbox", { name: /Tránh khói thuốc/ }));
    expect(onChange).toHaveBeenLastCalledWith({ selected: ["a"] });
  });

  it("T-18: the 'other' box shows only when allowed, with the teacher's label", () => {
    const onChange = vi.fn();
    renderWithProviders(
      <AssignmentQuestionField
        question={multiQ}
        index={1}
        value={{ selected: [] }}
        onChange={onChange}
      />,
      { locale: "en" },
    );
    fireEvent.change(screen.getByLabelText("Việc khác (nếu có)"), { target: { value: "Ngủ sớm" } });
    expect(onChange).toHaveBeenCalledWith({ selected: [], other: "Ngủ sớm" });
    // multiQ has no explanation box.
    expect(screen.queryByLabelText("Vì sao em chọn cách này?")).not.toBeInTheDocument();
  });

  it("T-18: the character counter warns past the max but never blocks typing", () => {
    const onChange = vi.fn();
    renderWithProviders(
      <AssignmentQuestionField
        question={choiceQ}
        index={0}
        value={{ selected: ["o1"], text: "mười một ký" }}
        onChange={onChange}
      />,
      { locale: "en" },
    );
    expect(screen.getByText("Characters 11/10")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Vì sao em chọn cách này?"), {
      target: { value: "mười một ký tự nữa" },
    });
    expect(onChange).toHaveBeenCalledWith({ selected: ["o1"], text: "mười một ký tự nữa" });
  });

  it("T-18: disabled makes every option and box inert", () => {
    renderWithProviders(
      <AssignmentQuestionField
        question={choiceQ}
        index={0}
        value={undefined}
        onChange={vi.fn()}
        disabled
      />,
      { locale: "en" },
    );
    for (const r of screen.getAllByRole("radio")) expect(r).toBeDisabled();
    expect(screen.getByLabelText("Vì sao em chọn cách này?")).toBeDisabled();
  });

  it("Review Focus 5: a reopened submission shows its earlier pick and text", () => {
    renderWithProviders(
      <AssignmentQuestionField
        question={choiceQ}
        index={0}
        value={{ selected: ["o2"], text: "Vì an toàn" }}
        onChange={vi.fn()}
      />,
      { locale: "en" },
    );
    expect(screen.getByRole("radio", { name: /Cách 2/ })).toBeChecked();
    expect(screen.getByLabelText("Vì sao em chọn cách này?")).toHaveValue("Vì an toàn");
  });

  it("Review Focus 1: a pick whose option was deleted drops out on the next click", () => {
    const onChange = vi.fn();
    renderWithProviders(
      <AssignmentQuestionField
        question={multiQ}
        index={1}
        value={{ selected: ["gone", "b"] }}
        onChange={onChange}
      />,
      { locale: "en" },
    );
    fireEvent.click(screen.getByRole("checkbox", { name: /Vận động/ }));
    expect(onChange).toHaveBeenLastCalledWith({ selected: ["a", "b"] });
  });

  it("Review Focus 3: an old string answer on a question now CHOICE shows as unanswered", () => {
    renderWithProviders(
      <AssignmentQuestionField
        question={choiceQ}
        index={0}
        value="câu trả lời cũ"
        onChange={vi.fn()}
      />,
      { locale: "en" },
    );
    for (const r of screen.getAllByRole("radio")) expect(r).not.toBeChecked();
  });

  it("Review Focus 2: a LONG question never feeds a ChoiceAnswer into the editor", () => {
    renderWithProviders(
      <AssignmentQuestionField
        question={{ id: "q3", prompt: "Viết", inputKind: "LONG", maxPoints: 5 }}
        index={2}
        value={{ selected: ["o1"], text: "cũ" }}
        onChange={vi.fn()}
      />,
      { locale: "en" },
    );
    expect(screen.getByTestId("submission-editor")).toHaveAttribute("data-initial", "null");
  });
});
```

Để test Review Focus 2 đọc được `initialContent`, thay mock `./SubmissionEditor` ở **đầu** file
test bằng bản dưới (chỉ thêm `initialContent` vào destructuring và thuộc tính `data-initial`; các
test cũ không đọc thuộc tính này):

```tsx
vi.mock("./SubmissionEditor", () => ({
  default: ({
    initialContent,
    onChange,
    disabled,
  }: {
    initialContent: unknown;
    onChange: (v: unknown) => void;
    disabled?: boolean;
  }) => (
    <button
      type="button"
      data-testid="submission-editor"
      data-disabled={disabled ? "1" : "0"}
      data-initial={initialContent === null ? "null" : "set"}
      onClick={() => onChange({ type: "doc", content: [] })}
    >
      edit-long
    </button>
  ),
}));
```

- [ ] **Step 2: Chạy, thấy ĐỎ**

Run: `npx vitest run src/app/courses/components/AssignmentQuestionField.test.tsx`
Expected: FAIL — không có radio, không có context/hint.

- [ ] **Step 3: Viết lại component**

Thay toàn bộ `src/app/courses/components/AssignmentQuestionField.tsx`:

```tsx
"use client";

import { Box, Stack, Typography } from "@mui/material";
import ModernAlert from "@/components/ModernAlert";
import ModernTextField from "@/components/ModernTextField";
import {
  answerCharCount,
  answerWordCount,
  isChoiceAnswer,
  MAX_CHOICE_OTHER_CHARS,
  type ChoiceAnswer,
  type PublicAssignmentQuestion,
} from "@/lib/assignment-questions";
import { useTranslation } from "@/contexts/LocaleContext";
import { tokens } from "@/styles/color";
import ChoiceOptionCard from "./ChoiceOptionCard";
import SubmissionEditor from "./SubmissionEditor";

/**
 * One question inside a multi-question assignment (D-256, CHOICE since D-420).
 * SHORT stores a plain string, LONG a ProseMirror doc, CHOICE a `ChoiceAnswer`
 * (`{ selected, other?, text? }`).
 *
 * The counters are DISPLAY ONLY: going over a limit turns them amber but the
 * student can keep typing and can still submit — the teacher takes marks off
 * when grading. Hard-blocking would eat text mid-paste for no real gain.
 */
export default function AssignmentQuestionField({
  question,
  index,
  value,
  onChange,
  disabled,
}: {
  question: PublicAssignmentQuestion;
  index: number;
  value: unknown;
  onChange: (v: unknown) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const isChoice = question.inputKind === "CHOICE";
  // Limits count what the learner WRITES. A CHOICE question without an
  // explanation box has nothing to count.
  const counted = !isChoice || !!question.choice?.explainLabel?.trim();

  return (
    <Box sx={{ mb: 3 }}>
      {question.context ? (
        <Box
          sx={{
            mb: 1.5,
            px: 2,
            py: 1.5,
            borderLeft: "4px solid",
            borderColor: "primary.main",
            bgcolor: "primary.50",
            borderRadius: `${tokens.radius.sm}px`,
          }}
        >
          <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
            {question.context}
          </Typography>
        </Box>
      ) : null}

      <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
        {index + 1}. {question.prompt}
      </Typography>

      {isChoice ? (
        <ChoiceInput
          question={question}
          index={index}
          value={value}
          onChange={onChange}
          disabled={disabled}
        />
      ) : question.inputKind === "SHORT" ? (
        <ModernTextField
          fullWidth
          disabled={disabled}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
          aria-label={t("courses.assignment.textPlaceholder")}
          placeholder={t("courses.assignment.textPlaceholder")}
        />
      ) : (
        // A CHOICE answer left over from before the teacher switched this
        // question to LONG must never reach Tiptap as its document.
        <SubmissionEditor
          initialContent={isChoiceAnswer(value) ? null : (value ?? null)}
          onChange={onChange}
          disabled={disabled}
        />
      )}

      {counted ? <LimitCounter question={question} value={value} /> : null}

      {question.hint ? (
        <ModernAlert severity="info" sx={{ mt: 1 }}>
          {question.hint}
        </ModernAlert>
      ) : null}
    </Box>
  );
}

function ChoiceInput({
  question,
  index,
  value,
  onChange,
  disabled,
}: {
  question: PublicAssignmentQuestion;
  index: number;
  value: unknown;
  onChange: (v: unknown) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const choice = question.choice;
  if (!choice) return null;
  // Any other shape (an old string answer from before the teacher switched the
  // question to CHOICE) starts empty instead of crashing.
  const current: ChoiceAnswer = isChoiceAnswer(value) ? value : { selected: [] };
  const emit = (patch: Partial<ChoiceAnswer>) => onChange({ ...current, ...patch });

  const toggle = (id: string) => {
    const picked = new Set(current.selected);
    if (choice.multiple) {
      if (!picked.delete(id)) picked.add(id);
    } else {
      picked.clear();
      picked.add(id);
    }
    // Option order, not click order. An id whose option was deleted drops out here.
    emit({ selected: choice.options.filter((o) => picked.has(o.id)).map((o) => o.id) });
  };

  return (
    <>
      <Box
        role={choice.multiple ? "group" : "radiogroup"}
        aria-label={question.prompt}
        sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 1.5 }}
      >
        {choice.options.map((o) => (
          <ChoiceOptionCard
            key={o.id}
            text={o.text}
            description={o.description}
            checked={current.selected.includes(o.id)}
            multiple={choice.multiple}
            disabled={!!disabled}
            onToggle={() => toggle(o.id)}
          />
        ))}
      </Box>

      {choice.allowOther ? (
        <Box sx={{ mt: 1.5 }}>
          <ModernTextField
            id={`assignment-q${index}-other`}
            label={choice.otherLabel?.trim() || t("courses.assignment.otherDefault")}
            labelPlacement="above"
            fullWidth
            disabled={disabled}
            value={typeof current.other === "string" ? current.other : ""}
            onChange={(e) => emit({ other: e.target.value })}
            slotProps={{ htmlInput: { maxLength: MAX_CHOICE_OTHER_CHARS } }}
          />
        </Box>
      ) : null}

      {choice.explainLabel?.trim() ? (
        <Box sx={{ mt: 1.5 }}>
          <ModernTextField
            id={`assignment-q${index}-explain`}
            label={choice.explainLabel}
            labelPlacement="above"
            fullWidth
            multiline
            minRows={3}
            disabled={disabled}
            value={typeof current.text === "string" ? current.text : ""}
            onChange={(e) => emit({ text: e.target.value })}
          />
        </Box>
      ) : null}
    </>
  );
}

function LimitCounter({ question, value }: { question: PublicAssignmentQuestion; value: unknown }) {
  const hasWords = question.minWords != null || question.maxWords != null;
  const hasChars = question.minChars != null || question.maxChars != null;
  if (!hasWords && !hasChars) return null;
  return (
    <Stack direction="row" sx={{ justifyContent: "flex-end", gap: 2, mt: 0.5 }}>
      {hasWords ? (
        <Count
          count={answerWordCount(value)}
          min={question.minWords}
          max={question.maxWords}
          maxKey="courses.assignment.wordCount"
          minKey="courses.assignment.wordCountMin"
        />
      ) : null}
      {hasChars ? (
        <Count
          count={answerCharCount(value)}
          min={question.minChars}
          max={question.maxChars}
          maxKey="courses.assignment.charCount"
          minKey="courses.assignment.charCountMin"
        />
      ) : null}
    </Stack>
  );
}

function Count({
  count,
  min,
  max,
  maxKey,
  minKey,
}: {
  count: number;
  min?: number;
  max?: number;
  maxKey: string;
  minKey: string;
}) {
  const { t } = useTranslation();
  const over = max != null && count > max;
  // Only nag about the minimum once they have started writing — an untouched
  // box showing a warning reads as an error the student caused.
  const under = min != null && count > 0 && count < min;
  return (
    <Typography
      variant="caption"
      sx={{
        fontVariantNumeric: "tabular-nums",
        color: over || under ? "warning.main" : "text.secondary",
        fontWeight: over || under ? 700 : 500,
      }}
    >
      {max != null ? t(maxKey, { count, max }) : t(minKey, { count, min: min ?? 0 })}
    </Typography>
  );
}
```

Ghi chú khi viết: (a) nếu Task 5 bị bỏ (Q-1 không duyệt), xoá dòng `description={o.description}`;
(b) `t` nhận `key: string` (`src/contexts/LocaleContext.tsx:20`), nên `maxKey: string` đúng kiểu;
(c) "mười một ký" có 11 ký tự sau khi gộp khoảng trắng — nếu test T-18 bộ đếm ra số khác, **đếm tay
lại chuỗi**, đừng đổi hàm đếm.

- [ ] **Step 4: Chạy XANH**

Run: `npx vitest run src/app/courses/components/AssignmentQuestionField.test.tsx`
Expected: PASS toàn bộ, kể cả test SHORT/LONG cũ.

- [ ] **Step 5: Viết test luồng nộp (T-20, T-21) trong `AssignmentSubmit.test.tsx`**

Thêm fixture dưới `ASSIGNMENT_WITH_QUESTION`:

```ts
/** One CHOICE question (D-420), as the student-side GET returns it (no answer key). */
const ASSIGNMENT_WITH_CHOICE = {
  ...ASSIGNMENT,
  submissionTypes: ["TEXT"] as ("TEXT" | "FILE")[],
  questions: [
    {
      id: "q1",
      prompt: "Hà nên chọn cách nào?",
      inputKind: "CHOICE",
      maxPoints: 100,
      choice: {
        multiple: false,
        options: [
          { id: "o1", text: "Cách 1" },
          { id: "o2", text: "Cách 2" },
        ],
        allowOther: false,
        explainLabel: "Vì sao?",
      },
    },
  ],
};
```

Thêm vào `describe("AssignmentSubmit", …)`:

```tsx
describe("CHOICE questions (D-420)", () => {
  it("T-20: a student picks, explains, submits — and the status card shows the option text", async () => {
    const user = userEvent.setup();
    (fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: { role: "student", assignment: ASSIGNMENT_WITH_CHOICE, submission: null },
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ success: true, data: {} }))
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: {
            role: "student",
            assignment: ASSIGNMENT_WITH_CHOICE,
            submission: {
              status: "SUBMITTED",
              grade: null,
              feedback: null,
              rubricScores: null,
              content: null,
              answers: { q1: { selected: ["o2"], text: "Vì an toàn" } },
              attachments: [],
              submittedAt: "2026-10-13T00:00:00.000Z",
            },
          },
        }),
      );

    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    await screen.findByText("Your work");
    await user.click(screen.getByRole("radio", { name: /Cách 2/ }));
    await user.type(screen.getByLabelText("Vì sao?"), "Vì an toàn");
    await user.click(screen.getByRole("button", { name: "Submit" }));

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/lessons/lesson-1/submissions",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    const post = (fetch as ReturnType<typeof vi.fn>).mock.calls.find(
      (c) => (c[1] as RequestInit | undefined)?.method === "POST",
    )!;
    expect(JSON.parse(String((post[1] as RequestInit).body)).answers).toEqual({
      q1: { selected: ["o2"], text: "Vì an toàn" },
    });
    expect(await screen.findByText("Submitted")).toBeInTheDocument();
    expect(screen.getByText("Cách 2")).toBeInTheDocument();
    expect(screen.getByText("Vì an toàn")).toBeInTheDocument();
  });

  it("T-21: a teacher opening their own course sees the options locked and no Submit", async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: { role: "teacher", assignment: ASSIGNMENT_WITH_CHOICE, submission: null },
      }),
    );
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview={false} />);
    await screen.findByText("Your work");
    for (const r of screen.getAllByRole("radio")) expect(r).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Submit" })).not.toBeInTheDocument();
  });

  it("T-21: strict simulation submits a pick without any network write", async () => {
    const user = userEvent.setup();
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      jsonResponse({
        success: true,
        data: { role: "teacher", assignment: ASSIGNMENT_WITH_CHOICE, submission: null },
      }),
    );
    renderWithProviders(<AssignmentSubmit lessonId="lesson-1" isAuthenticated preview simulate />);
    await screen.findByText("Your work");
    await user.click(screen.getByRole("radio", { name: /Cách 1/ }));
    await user.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText("Submitted")).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(1); // the initial GET only
  });
});
```

(Đọc test simulate có sẵn ở dòng ~88–118 để chắc nhãn nút khi mô phỏng là "Submit" và props
`preview`/`simulate` được truyền như vậy; chỉnh theo test có sẵn nếu khác.)

- [ ] **Step 6: Chạy**

Run: `npx vitest run src/app/courses/components/AssignmentSubmit.test.tsx`
Expected: PASS. Các test này có thể xanh ngay vì Task 7–8 đã xong: làm đột biến — tạm đổi
`questions.some((q) => answerHasContent(answers[q.id]))` trong `AssignmentSubmit.tsx` thành
`false` → T-20 phải ĐỎ → hoàn tác. Ghi ledger.

- [ ] **Step 7: Commit**

```bash
npx prettier --write src/app/courses/components/AssignmentQuestionField.tsx src/app/courses/components/AssignmentQuestionField.test.tsx src/app/courses/components/AssignmentSubmit.test.tsx
git add src/app/courses/components/AssignmentQuestionField.tsx src/app/courses/components/AssignmentQuestionField.test.tsx src/app/courses/components/AssignmentSubmit.test.tsx
git commit -m "feat(assignment): học sinh làm câu CHOICE, hộp tình huống, gợi ý, đếm ký tự (D-420)"
```

---

### Task 9: Giáo viên soạn câu CHOICE — `AssignmentConfigPanel`

**Files:**

- Modify: `src/app/teach/components/AssignmentConfigPanel.tsx` (import dòng 17–22; `save()` dòng ~166–222; helper câu hỏi dòng ~227–252; thẻ câu dòng ~503–606)
- Test: `src/app/teach/components/AssignmentConfigPanel.test.tsx`

**Interfaces:**

- Consumes: Task 1 (`AssignmentChoiceConfig`, `AssignmentChoiceOption`, `MIN_CHOICE_OPTIONS`,
  `MAX_CHOICE_OPTIONS`), Task 6 (key `teach.assignment.*`).

- [ ] **Step 1: Viết test đỏ (T-22)**

Thêm cuối `describe("AssignmentConfigPanel", …)`:

```tsx
describe("CHOICE questions (D-420)", () => {
  function capturePut() {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        const body = JSON.parse(String(init.body));
        return { ok: true, json: async () => ({ success: true, data: { ...body } }) };
      }
      return { ok: true, json: async () => noAssignmentYet };
    });
    vi.stubGlobal("fetch", fetchMock);
    return () => {
      const call = fetchMock.mock.calls.find((c) => c[1]?.method === "PUT");
      return call ? JSON.parse(String(call[1]!.body)) : null;
    };
  }

  // A required ModernTextField renders "Label*" (the asterisk is a span inside
  // the <label>), so an exact string never matches — same reason the existing
  // owner-gate test queries /^Max points/. The `$` keeps "Option 1" off "Option 10".
  const req = (name: string) => new RegExp(`^${name}[ *]*$`);

  async function addChoiceQuestion(u: ReturnType<typeof userEvent.setup>) {
    await screen.findByText("Assignment settings");
    await u.click(screen.getByRole("button", { name: "Add question" }));
    await u.click(screen.getByRole("button", { name: "Choice" }));
  }

  it("T-22: switching to Choice creates two options whose remove buttons are locked", async () => {
    const u = userEvent.setup();
    renderPanel();
    await addChoiceQuestion(u);
    expect(screen.getByLabelText(req("Option 1"))).toBeInTheDocument();
    expect(screen.getByLabelText(req("Option 2"))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove option 1" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Remove option 2" })).toBeDisabled();
  });

  it("T-22: 'Add option' stops at 12", async () => {
    const u = userEvent.setup();
    renderPanel();
    await addChoiceQuestion(u);
    const add = screen.getByRole("button", { name: "Add option" });
    for (let i = 0; i < 10; i++) await u.click(add);
    expect(screen.getByLabelText(req("Option 12"))).toBeInTheDocument();
    expect(add).toBeDisabled();
  });

  it("T-22: saves the options; a blank option blocks the save without a request", async () => {
    const lastPut = capturePut();
    const u = userEvent.setup();
    renderPanel();
    await addChoiceQuestion(u);
    await u.type(screen.getByLabelText(req("Question prompt")), "Hà nên chọn cách nào?");
    const points = screen.getByLabelText(req("Points"));
    await u.clear(points);
    await u.type(points, "100");
    await u.type(screen.getByLabelText(req("Option 1")), "Cách 1");

    await u.click(screen.getByRole("button", { name: "Save settings" }));
    expect(
      await screen.findByText("Question 1: needs at least 2 options, and every option needs text."),
    ).toBeInTheDocument();
    expect(lastPut()).toBeNull();

    await u.type(screen.getByLabelText(req("Option 2")), "Cách 2");
    await u.click(screen.getByRole("button", { name: "Save settings" }));
    await waitFor(() => expect(lastPut()).not.toBeNull());
    const q = lastPut().questions[0];
    expect(q.inputKind).toBe("CHOICE");
    expect(q.choice.options.map((o: { text: string }) => o.text)).toEqual(["Cách 1", "Cách 2"]);
    expect(q.choice.multiple).toBe(false);
  });

  it("T-22: switching back to Long writing sends no `choice` (the server would 400)", async () => {
    const lastPut = capturePut();
    const u = userEvent.setup();
    renderPanel();
    await addChoiceQuestion(u);
    await u.type(screen.getByLabelText(req("Question prompt")), "Viết");
    const points = screen.getByLabelText(req("Points"));
    await u.clear(points);
    await u.type(points, "100");
    await u.click(screen.getByRole("button", { name: "Long writing" }));
    await u.click(screen.getByRole("button", { name: "Save settings" }));
    await waitFor(() => expect(lastPut()).not.toBeNull());
    expect(lastPut().questions[0]).not.toHaveProperty("choice");
  });

  it("T-22: an explanation box with a blank prompt blocks the save", async () => {
    const lastPut = capturePut();
    const u = userEvent.setup();
    renderPanel();
    await addChoiceQuestion(u);
    await u.type(screen.getByLabelText(req("Question prompt")), "P");
    const points = screen.getByLabelText(req("Points"));
    await u.clear(points);
    await u.type(points, "100");
    await u.type(screen.getByLabelText(req("Option 1")), "A");
    await u.type(screen.getByLabelText(req("Option 2")), "B");
    await u.click(screen.getByLabelText("Include an explanation box"));
    await u.clear(screen.getByLabelText(req("Explanation prompt")));
    await u.click(screen.getByRole("button", { name: "Save settings" }));
    expect(
      await screen.findByText("Question 1: the explanation box needs a prompt."),
    ).toBeInTheDocument();
    expect(lastPut()).toBeNull();
  });
});
```

(Nhãn tiếng Anh lấy từ `en.ts` — "Add question", "Question prompt", "Points", "Long writing",
"Save settings" đã kiểm có thật. `renderWithProviders` mặc định `locale = "en"`
(`test/render.tsx:18`). Khối rubric — nơi cũng có ô "Points" — bị ẩn khi bài có câu hỏi, nên
`req("Points")` chỉ khớp ô điểm của câu.)

- [ ] **Step 2: Chạy, thấy ĐỎ**

Run: `npx vitest run src/app/teach/components/AssignmentConfigPanel.test.tsx`
Expected: FAIL — không có nút "Choice".

- [ ] **Step 3: Viết code — import + helper**

Đổi import từ `@/lib/assignment-questions` thành:

```ts
import {
  MAX_ASSIGNMENT_QUESTIONS,
  MAX_CHOICE_OPTIONS,
  MIN_CHOICE_OPTIONS,
  parseQuestions,
  questionPointsSum,
  type AssignmentChoiceConfig,
  type AssignmentChoiceOption,
  type AssignmentQuestion,
} from "@/lib/assignment-questions";
```

Thêm ngay dưới `patchQuestion`:

```ts
const newOption = (): AssignmentChoiceOption => ({ id: crypto.randomUUID(), text: "" });

// Switching away from CHOICE keeps the options in state (a mis-click back
// and forth loses nothing); `save()` strips them from non-CHOICE questions.
const setInputKind = (i: number, kind: AssignmentQuestion["inputKind"]) =>
  setCfg((c) => ({
    ...c,
    questions: c.questions.map((q, idx) =>
      idx !== i
        ? q
        : {
            ...q,
            inputKind: kind,
            choice:
              kind === "CHOICE" && !q.choice
                ? { multiple: false, options: [newOption(), newOption()], allowOther: false }
                : q.choice,
          },
    ),
  }));

const patchChoice = (i: number, fn: (choice: AssignmentChoiceConfig) => AssignmentChoiceConfig) =>
  setCfg((c) => ({
    ...c,
    questions: c.questions.map((q, idx) =>
      idx === i && q.choice ? { ...q, choice: fn(q.choice) } : q,
    ),
  }));

const patchOption = (i: number, j: number, p: Partial<AssignmentChoiceOption>) =>
  patchChoice(i, (ch) => ({
    ...ch,
    options: ch.options.map((o, k) => (k === j ? { ...o, ...p } : o)),
  }));
```

- [ ] **Step 4: Viết code — `save()`**

Ngay sau khối kiểm `questionPromptRequired`, thêm:

```ts
if (hasQuestions) {
  const badChoice = cfg.questions.findIndex(
    (q) =>
      q.inputKind === "CHOICE" &&
      (!q.choice ||
        q.choice.options.length < MIN_CHOICE_OPTIONS ||
        q.choice.options.some((o) => !o.text.trim())),
  );
  if (badChoice >= 0) {
    setError(t("teach.assignment.choiceOptionsInvalid", { index: badChoice + 1 }));
    return;
  }
  const badExplain = cfg.questions.findIndex(
    (q) =>
      q.inputKind === "CHOICE" &&
      q.choice?.explainLabel !== undefined &&
      !q.choice.explainLabel.trim(),
  );
  if (badExplain >= 0) {
    setError(t("teach.assignment.choiceExplainLabelRequired", { index: badExplain + 1 }));
    return;
  }
}
```

Trong `body: JSON.stringify({...})`, đổi dòng `questions:` thành:

```ts
          // null (not []) clears the questions server-side. `choice` only travels
          // on CHOICE questions — zod rejects it anywhere else (D-420).
          questions: cfg.questions.length
            ? cfg.questions.map((q) =>
                q.inputKind === "CHOICE" ? q : { ...q, choice: undefined },
              )
            : null,
```

- [ ] **Step 5: Viết code — thẻ câu hỏi**

(a) `ToggleButtonGroup` loại câu: đổi `onChange` thành
`(_, v: AssignmentQuestion["inputKind"] | null) => (v ? setInputKind(i, v) : undefined)` và thêm
nút thứ ba sau `LONG`:

```tsx
<ToggleButton value="CHOICE">{t("teach.assignment.inputKindChoice")}</ToggleButton>
```

(b) Ngay **dưới** ô `assignment-q${i}-prompt`, thêm:

```tsx
                    <Box sx={{ mt: 1.5 }}>
                      <ModernTextField
                        id={`assignment-q${i}-context`}
                        label={t("teach.assignment.questionContext")}
                        labelPlacement="above"
                        fullWidth
                        multiline
                        minRows={2}
                        value={q.context ?? ""}
                        onChange={(e) => patchQuestion(i, { context: e.target.value || undefined })}
                      />
                    </Box>
                    <Box sx={{ mt: 1.5 }}>
                      <ModernTextField
                        id={`assignment-q${i}-hint`}
                        label={t("teach.assignment.questionHint")}
                        labelPlacement="above"
                        fullWidth
                        multiline
                        minRows={1}
                        value={q.hint ?? ""}
                        onChange={(e) => patchQuestion(i, { hint: e.target.value || undefined })}
                      />
                    </Box>
```

(c) Hàng `Stack` chứa toggle loại câu + ô số từ + ô điểm: đổi `spacing={2}` thành
`sx={{ mt: 1.5, flexWrap: "wrap", gap: 2 }}` (bỏ `spacing` — `Stack` + `spacing` + wrap làm lệch lề).
Bọc hai ô số từ hiện có **và** hai ô ký tự mới trong điều kiện
`{showLimits ? (<>…</>) : null}` với, đặt ở đầu thân `map` của câu:

```ts
// CHOICE counts only its explanation box; no box ⇒ no limits to set.
const showLimits = q.inputKind !== "CHOICE" || !!q.choice?.explainLabel;
```

Hai ô ký tự mới, đặt sau ô `max-words`:

```tsx
                          <Box sx={{ width: 110 }}>
                            <ModernTextField
                              id={`assignment-q${i}-min-chars`}
                              label={t("teach.assignment.minChars")}
                              labelPlacement="above"
                              type="number"
                              fullWidth
                              value={q.minChars ?? ""}
                              onChange={(e) =>
                                patchQuestion(i, { minChars: numOrUndefined(e.target.value) })
                              }
                            />
                          </Box>
                          <Box sx={{ width: 110 }}>
                            <ModernTextField
                              id={`assignment-q${i}-max-chars`}
                              label={t("teach.assignment.maxChars")}
                              labelPlacement="above"
                              type="number"
                              fullWidth
                              value={q.maxChars ?? ""}
                              onChange={(e) =>
                                patchQuestion(i, { maxChars: numOrUndefined(e.target.value) })
                              }
                            />
                          </Box>
```

(d) Ngay **sau** hàng `Stack` đó (trước ô `sample`), thêm khối cấu hình CHOICE:

```tsx
{
  q.inputKind === "CHOICE" && q.choice ? (
    <Box sx={{ mt: 2 }}>
      <ModernToggle
        checked={q.choice.multiple}
        onChange={(e) => patchChoice(i, (ch) => ({ ...ch, multiple: e.target.checked }))}
        label={t("teach.assignment.choiceMultiple")}
      />
      <Stack spacing={1.5} sx={{ mt: 1.5 }}>
        {q.choice.options.map((o, j) => (
          <Stack
            key={o.id}
            direction={{ xs: "column", sm: "row" }}
            sx={{ gap: 1, alignItems: { sm: "flex-end" } }}
          >
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <ModernTextField
                id={`assignment-q${i}-opt${j}-text`}
                label={t("teach.assignment.choiceOptionText", { index: j + 1 })}
                labelPlacement="above"
                required
                fullWidth
                value={o.text}
                onChange={(e) => patchOption(i, j, { text: e.target.value })}
              />
            </Box>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <ModernTextField
                id={`assignment-q${i}-opt${j}-desc`}
                label={t("teach.assignment.choiceOptionDescription")}
                labelPlacement="above"
                fullWidth
                value={o.description ?? ""}
                onChange={(e) => patchOption(i, j, { description: e.target.value || undefined })}
              />
            </Box>
            <IconButton
              size="small"
              color="error"
              aria-label={t("teach.assignment.removeOption", { index: j + 1 })}
              disabled={q.choice!.options.length <= MIN_CHOICE_OPTIONS}
              onClick={() =>
                patchChoice(i, (ch) => ({
                  ...ch,
                  options: ch.options.filter((_, k) => k !== j),
                }))
              }
            >
              <TrashIcon size={18} />
            </IconButton>
          </Stack>
        ))}
      </Stack>
      <ModernButton
        size="small"
        buttonVariant="ghost"
        startIcon={<PlusIcon size={18} />}
        sx={{ mt: 1 }}
        disabled={q.choice.options.length >= MAX_CHOICE_OPTIONS}
        onClick={() => patchChoice(i, (ch) => ({ ...ch, options: [...ch.options, newOption()] }))}
      >
        {t("teach.assignment.addOption")}
      </ModernButton>

      <Box sx={{ mt: 1.5 }}>
        <ModernToggle
          checked={q.choice.allowOther}
          onChange={(e) => patchChoice(i, (ch) => ({ ...ch, allowOther: e.target.checked }))}
          label={t("teach.assignment.choiceAllowOther")}
        />
        {q.choice.allowOther ? (
          <ModernTextField
            id={`assignment-q${i}-other-label`}
            label={t("teach.assignment.choiceOtherLabel")}
            labelPlacement="above"
            fullWidth
            placeholder={t("courses.assignment.otherDefault")}
            value={q.choice.otherLabel ?? ""}
            onChange={(e) =>
              patchChoice(i, (ch) => ({
                ...ch,
                otherLabel: e.target.value || undefined,
              }))
            }
          />
        ) : null}
      </Box>

      <Box sx={{ mt: 1.5 }}>
        <ModernToggle
          checked={q.choice.explainLabel !== undefined}
          onChange={(e) =>
            patchChoice(i, (ch) => ({
              ...ch,
              explainLabel: e.target.checked
                ? t("teach.assignment.explainLabelDefault")
                : undefined,
            }))
          }
          label={t("teach.assignment.choiceExplain")}
        />
        {q.choice.explainLabel !== undefined ? (
          <ModernTextField
            id={`assignment-q${i}-explain-label`}
            label={t("teach.assignment.choiceExplainLabel")}
            labelPlacement="above"
            required
            fullWidth
            value={q.choice.explainLabel}
            onChange={(e) => patchChoice(i, (ch) => ({ ...ch, explainLabel: e.target.value }))}
          />
        ) : null}
      </Box>
    </Box>
  ) : null;
}
```

Lưu ý: ô `explain-label` ghi `e.target.value` **nguyên văn** (kể cả chuỗi rỗng), **không** đổi
rỗng thành `undefined` — nếu đổi, xoá hết chữ sẽ tắt luôn ô giải thích và luật
`choiceExplainLabelRequired` không bao giờ chạy.

- [ ] **Step 6: Chạy XANH**

Run: `npx vitest run src/app/teach/components/AssignmentConfigPanel.test.tsx src/app/teach/components/AssignmentConfigPanel.owner-gate.test.tsx`
Expected: PASS toàn bộ (file thứ hai có sẵn — chạy để chắc cổng rubric không đổi). Nếu
`AssignmentConfigPanel.test.tsx` có test save-flow chập chờn có sẵn (CLAUDE.md có nhắc với
`QuizEditor`/`CourseEditor`), chạy lại một lần trước khi kết luận.

- [ ] **Step 7: Kiểm nhãn input**

Run: `npm run test:input-labels`
Expected: exit 0.

- [ ] **Step 8: Commit**

```bash
npx prettier --write src/app/teach/components/AssignmentConfigPanel.tsx src/app/teach/components/AssignmentConfigPanel.test.tsx
git add src/app/teach/components/AssignmentConfigPanel.tsx src/app/teach/components/AssignmentConfigPanel.test.tsx
git commit -m "feat(teach): giáo viên soạn câu CHOICE, tình huống, gợi ý, giới hạn ký tự (D-420)"
```

---

### Task 10: Cổng toàn nhánh, Decision Log, bàn giao review

**Files:**

- Modify: `docs/changelogs.html` (append vào cuối mảng `DECISIONS[]`)
- Modify: `docs/superpowers/specs/2026-10-13-assignment-choice-questions-design.md` (dòng "Trạng thái")

- [ ] **Step 1: Chạy đủ cổng, chép dòng tóm tắt THẬT vào ledger**

```bash
npm run lint
npm run typecheck
npm run test:i18n
npm run test:input-labels
npm run test:new-files
npm run test:layout-guard
npm test
npm run build
```

Expected: mọi lệnh exit 0. `npm test`: số đỏ **không vượt** mốc ghi ở Task 0 Step 5, và không có
test đỏ nào nằm trong file bạn đã sửa. `test:layout-guard` phải báo **không** đụng file chịu lực —
nếu báo có, dừng và báo owner (spec §9.7). Lệnh nào không chạy được ⇒ ghi `NOT RUN` + lý do, không
viết "pass".

- [ ] **Step 2: Đo coverage trên code mới**

Run: `npx vitest run --coverage --coverage.include=src/lib/assignment-questions.ts --coverage.include=src/app/courses/components/AssignmentQuestionField.tsx --coverage.include=src/app/courses/components/AssignmentAnswerView.tsx --coverage.include=src/app/teach/components/AssignmentConfigPanel.tsx "src/lib/assignment-questions.test.ts" "src/app/courses/components/AssignmentQuestionField.test.tsx" "src/app/courses/components/AssignmentAnswerView.test.tsx" "src/app/teach/components/AssignmentConfigPanel.test.tsx"`
Expected: branches ≥ ~70% trên từng file (CLAUDE.md). Chép bảng số thật vào ledger. Lệnh lỗi vì cờ
⇒ đọc `vitest.config.ts` và chạy dạng tương đương; ghi lại lệnh đã dùng.

- [ ] **Step 3: Kiểm lịch sử commit**

Run: `git log master..HEAD --format='%an <%ae>%n%B' | grep -ci "co-authored"` → kỳ vọng `0`.
Run: `git log master..HEAD --format='%an <%ae>' | sort -u` → kỳ vọng chỉ `lcdkhoa <lcdkhoa@hotmail.com>`.

- [ ] **Step 4: Ghi Decision Log**

Dùng Edit thay đúng đuôi mảng (dòng cuối `    },` trước `  ];` của `DECISIONS`). Đánh số tiếp
theo số lớn nhất hiện có: `grep -o 'id: "D-[0-9]*"' docs/changelogs.html | tail -1`. Entry chỉ được
chứa điều **đã đo trong phiên này**:

```js
    {
      id: "D-4xx",
      date: "<YYYY-MM-DD>",
      decision:
        "**Câu CHOICE trong Bài tập đã cài xong, chờ review ngoài (spec D-420).** <tóm tắt 1–2 câu những gì đã làm>",
      notes:
        "Cổng: <dòng tóm tắt thật của lint/typecheck/test/build>. Coverage code mới: <số>. Ruling trong lúc làm: <liệt kê hoặc 'không có'>. Rủi ro còn mở: <liệt kê>. Trạng thái: READY FOR EXTERNAL AUDIT.",
      tags: ["Assignment", "Teacher", "Learner"],
    },
```

Sau khi sửa, chứng minh mảng vẫn là JS hợp lệ:
`node -e "const s=require('fs').readFileSync('docs/changelogs.html','utf8');const a=s.indexOf('const DECISIONS = [');const b=s.indexOf('\n  ];',a);eval(s.slice(a,b+5).replace('const DECISIONS','globalThis.D'));console.log(D.length, D.at(-1).id)"`
Expected: in ra số entry và id vừa thêm.

- [ ] **Step 5: Cập nhật trạng thái spec**

Đổi dòng `- **Trạng thái:** …` thành `- **Trạng thái:** ĐÃ CÀI — READY FOR EXTERNAL AUDIT (<ngày>)`.

- [ ] **Step 6: Commit**

```bash
npx prettier --write docs/superpowers/specs/2026-10-13-assignment-choice-questions-design.md
git add docs/changelogs.html docs/superpowers/specs/2026-10-13-assignment-choice-questions-design.md
git commit -m "docs: D-4xx — câu CHOICE của bài tập sẵn sàng review"
```

- [ ] **Step 7: Báo cáo bàn giao**

Viết báo cáo cuối (trong ledger và trong tin nhắn cho owner) gồm: danh sách commit
(`git log --oneline master..HEAD`), bảng cổng với dòng output thật, coverage, mọi `Ruling:`, mọi
test đỏ có sẵn không do mình, và rủi ro đã thấy mà không sửa. Trạng thái: **READY FOR EXTERNAL
AUDIT**. **Không** merge vào `master`, **không** push, **không** đánh tag — việc của owner sau
khi review 4 vai (D-409).
