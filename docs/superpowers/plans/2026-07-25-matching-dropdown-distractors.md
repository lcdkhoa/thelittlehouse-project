# MATCHING: dropdown mode + distractor answers (APTIS Multiple Matching) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cho phép một câu `MATCHING` có **nhiều đáp án hơn số dòng** (đáp án dư / distractor) và hiển thị dưới dạng **danh sách thả xuống** cho từng dòng, để dựng được dạng đề APTIS Listening Multiple Matching (1 audio, 4 speaker, pool 6 đáp án).

**Architecture:** Không thêm question type mới, không migration DB. Hai field **optional** mới nằm trong `Question.data` (JSON): `extraRights: string[]` (đáp án dư, không thuộc cặp nào) và `matchStyle: "connect" | "dropdown"` (mặc định `"connect"` ⇒ mọi câu cũ giữ nguyên hành vi). Vì đáp án được chấm **theo TEXT** (`gradeMatchingPairs` chỉ so `pairs[i].right` với `given[i]`), thêm distractor **không cần sửa một dòng nào của lớp chấm điểm** — chọn distractor thì không khớp cặp nào ⇒ sai. Việc thật sự phải làm là: (1) chỗ _serve_ phải gộp `extraRights` vào cột phải, (2) `MatchingField` hiện giả định `rights.length === lefts.length` nên phải tách hai cột, (3) thêm chế độ render dropdown, (4) editor.

**Tech Stack:** Next.js 16 App Router, React 19, MUI 9 + Emotion, TypeScript, Prisma 7 (không đổi schema), zod, Vitest + RTL.

## Global Constraints

- **KHÔNG đổi `prisma/schema.prisma`, KHÔNG migration.** Cả hai field mới nằm trong `Question.data` / `BankQuestion.data` (Json).
- **Tương thích ngược tuyệt đối:** `matchStyle` thiếu ⇒ `"connect"`; `extraRights` thiếu ⇒ `[]`. Một câu MATCHING đã lưu trước đây phải render và chấm y như cũ.
- **Một renderer duy nhất** (D-183/D-187): mọi thay đổi hiển thị nằm trong `src/app/courses/components/MatchingField.tsx`, dùng cho cả `QuizRunner`, checkpoint trong video, và GROUP child. **Tuyệt đối không tạo component render thứ hai.**
- **Mọi so sánh đáp án đi qua `pairMatches`/`answerMatches`** (`src/lib/quiz-grade-core.ts`, `src/lib/math-answer.ts`). Không được viết `trim().toLowerCase()` ở bất kỳ đâu.
- **Mọi text hiển thị phải qua i18n, cả `vi` và `en`** (`src/i18n/messages/vi.ts` + `en.ts`). Không hardcode chuỗi trong component.
- **Không hardcode màu/kích thước** — lấy từ `theme.palette.*` / `theme.typography.*` / `tokens`. Không có dark mode (D-157): không dùng `theme.applyStyles("dark", …)`.
- **Tái dùng component sẵn có:** dropdown dùng `ModernTextField select` (đã dùng ở `QuizEditor.tsx:695`), không thêm component select mới.
- **Chính sách test (D-245 + CLAUDE.md):** Task 1 và Task 2 **bắt buộc có test** (logic thuần, TDD thật: đỏ trước, xanh sau). Test cho route serve (Task 3) và component (Task 4/5) + editor (Task 6) **ghi nợ** theo D-245 — mỗi task ghi rõ nợ gì trong commit message. **Không được hạ `coverage-baseline.json` hay floor 90% trong `vitest.config.ts`.**
- Trước khi kết thúc: `npm run lint` và `npm run build` phải xanh. **Chạy `npm run build`, không chỉ `tsc --noEmit`** — `.next/dev/types` cũ làm `tsc` bỏ qua semantic check toàn repo (D-200).
- **Không chạy `npm run format`** (nó reformat cả repo, ~873 file do CRLF). Chỉ Prettier các file đã sửa.
- Commit tác giả `lcdkhoa <lcdkhoa@hotmail.com>`, **không** thêm trailer `Co-Authored-By`.

## Quyết định thiết kế đã chốt (không mở lại khi triển khai)

1. **Chế độ `dropdown` cho phép chọn trùng.** Mỗi dropdown liệt kê **toàn bộ** đáp án (giống ảnh tham chiếu của khách); chọn "watch films" cho 2 speaker là hợp lệ về UI và sẽ sai khi chấm. Chế độ `connect` giữ nguyên luật một-đối-một sẵn có (`MatchingField.tsx:174` `connect()`).
2. **`extraRights` chỉ có text, không có media** trong phiên bản này (YAGNI — đề aptis là text). Cột phải của cặp vẫn giữ `rightMedia` như cũ.
3. **Text của mọi đáp án phải khác nhau.** Vì đáp án khớp theo TEXT, một distractor trùng text với `right` của một cặp sẽ **biến distractor thành đáp án đúng**. Validation phải chặn (Task 2).
4. **Chuyển sang `dropdown` thì tự đặt `matchPartial = false`** (đúng chuẩn aptis: đủ cả 4 mới tính là một câu đúng, 1 điểm/câu). Giáo viên vẫn bật lại được bằng tay.
5. Không đụng tới JSON import (D-248) và docx import — cả hai hiện không hỗ trợ MATCHING. Ngoài phạm vi.

## File Structure

| File                                                 | Trách nhiệm                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/matching-question.ts` **(tạo mới)**         | Nguồn sự thật duy nhất cho payload MATCHING: type `MatchingPair`/`MatchingData`/`MatchStyle`, `assembleRights()` (gộp + shuffle cột phải), `duplicateRightTexts()` (tìm text trùng cho validation). Pure — không `server-only`, không React, không Prisma (dùng được ở cả server route và client component). Đặt cạnh `chart-question.ts` / `classification-question.ts` / `group-question.ts` cho đúng pattern sẵn có. |
| `src/lib/matching-question.test.ts` **(tạo mới)**    | Test cho Task 1.                                                                                                                                                                                                                                                                                                                                                                                                        |
| `src/lib/validation.ts`                              | Thêm `extraRights` + `matchStyle` vào 3 chỗ khai báo `data` của MATCHING (question data ~L415, GROUP child ~L463, backup/restore ~L653) + rule chặn text trùng.                                                                                                                                                                                                                                                         |
| `src/app/api/lessons/[id]/quiz/route.ts`             | Stripper của quiz thường (~L169) dùng `assembleRights`, trả thêm `matchStyle`.                                                                                                                                                                                                                                                                                                                                          |
| `src/app/api/lessons/[id]/quiz/start/route.ts`       | Stripper của quiz dạng exam (~L138) — đúng cùng thay đổi. **Hai đường code khác nhau cho học sinh và giáo viên, đây chính là bug D-213, phải sửa cả hai.**                                                                                                                                                                                                                                                              |
| `src/lib/group-question.ts`                          | `stripLeaf` cho MATCHING child (~L155) + type `LeafData`.                                                                                                                                                                                                                                                                                                                                                               |
| `src/app/courses/components/MatchingField.tsx`       | Tách hai cột (số phải ≠ số trái) + thêm chế độ `dropdown` + reveal đáp án cho dropdown.                                                                                                                                                                                                                                                                                                                                 |
| `src/app/courses/components/QuizQuestionItem.tsx`    | `normalizeData` đọc thêm `extraRights`/`matchStyle`; truyền `style` xuống `MatchingField` (~L382).                                                                                                                                                                                                                                                                                                                      |
| `src/app/courses/components/GroupField.tsx`          | Truyền `style` xuống `MatchingField` cho MATCHING child.                                                                                                                                                                                                                                                                                                                                                                |
| `src/app/teach/components/QuizEditor.tsx`            | Draft type + `emptyQuestion` + `mapWireQuestion` + `serialize` + dirty-check + UI `MatchingFields`.                                                                                                                                                                                                                                                                                                                     |
| `src/app/teach/components/BankPickerDialog.tsx`      | Type của `data` khi lấy câu từ bank (~L43).                                                                                                                                                                                                                                                                                                                                                                             |
| `src/i18n/messages/vi.ts`, `src/i18n/messages/en.ts` | Chuỗi mới cho editor + player.                                                                                                                                                                                                                                                                                                                                                                                          |
| `docs/changelogs.html`                               | Decision Log D-249.                                                                                                                                                                                                                                                                                                                                                                                                     |

---

### Task 1: Pure helper `matching-question.ts`

**Files:**

- Create: `src/lib/matching-question.ts`
- Test: `src/lib/matching-question.test.ts`

**Interfaces:**

- Consumes: `answerMatches` từ `@/lib/math-answer`.
- Produces:
  - `type MatchStyle = "connect" | "dropdown"`
  - `const MATCH_STYLES: readonly MatchStyle[]`
  - `interface MatchingPairMedia { url: string; kind: "IMAGE" | "VIDEO" | "AUDIO" }`
  - `interface MatchingPair { left: string; right: string; leftMedia?: MatchingPairMedia | null; rightMedia?: MatchingPairMedia | null }`
  - `interface MatchingData { pairs?: MatchingPair[]; extraRights?: string[]; matchStyle?: MatchStyle; matchPartial?: boolean }`
  - `function resolveMatchStyle(style: unknown): MatchStyle`
  - `function assembleRights(pairs: MatchingPair[], extraRights: string[] | undefined, shuffleFn?: <T>(a: T[]) => T[]): { rights: string[]; rightsMedia: (MatchingPairMedia | null)[] }`
  - `function duplicateRightTexts(pairs: { right: string }[], extraRights: string[] | undefined): string[]`

- [ ] **Step 1: Viết test đỏ**

Tạo `src/lib/matching-question.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  assembleRights,
  duplicateRightTexts,
  resolveMatchStyle,
  type MatchingPair,
} from "./matching-question";

/** Shuffle giả: giữ nguyên thứ tự, để assert được kết quả. */
const noShuffle = <T>(a: T[]): T[] => [...a];

const pairs: MatchingPair[] = [
  { left: "Speaker A", right: "communicate with friends" },
  { left: "Speaker B", right: "buy groceries online" },
];

describe("resolveMatchStyle", () => {
  it("mặc định là connect khi thiếu hoặc không hợp lệ (tương thích ngược)", () => {
    expect(resolveMatchStyle(undefined)).toBe("connect");
    expect(resolveMatchStyle(null)).toBe("connect");
    expect(resolveMatchStyle("nonsense")).toBe("connect");
  });

  it("nhận đúng hai giá trị hợp lệ", () => {
    expect(resolveMatchStyle("connect")).toBe("connect");
    expect(resolveMatchStyle("dropdown")).toBe("dropdown");
  });
});

describe("assembleRights", () => {
  it("không có extraRights thì cột phải đúng bằng các cặp", () => {
    const { rights, rightsMedia } = assembleRights(pairs, undefined, noShuffle);
    expect(rights).toEqual(["communicate with friends", "buy groceries online"]);
    expect(rightsMedia).toEqual([null, null]);
  });

  it("gộp extraRights vào cột phải với media null", () => {
    const { rights, rightsMedia } = assembleRights(pairs, ["watch films"], noShuffle);
    expect(rights).toEqual(["communicate with friends", "buy groceries online", "watch films"]);
    expect(rightsMedia).toEqual([null, null, null]);
  });

  it("giữ media của cặp gắn đúng với text của nó sau khi trộn", () => {
    const withMedia: MatchingPair[] = [
      { left: "A", right: "r1", rightMedia: { url: "u1", kind: "IMAGE" } },
      { left: "B", right: "r2", rightMedia: null },
    ];
    // Shuffle đảo ngược: media phải đi theo text, không được lệch index.
    const reverse = <T>(a: T[]): T[] => [...a].reverse();
    const { rights, rightsMedia } = assembleRights(withMedia, ["r3"], reverse);
    const i = rights.indexOf("r1");
    expect(rightsMedia[i]).toEqual({ url: "u1", kind: "IMAGE" });
    expect(rightsMedia[rights.indexOf("r3")]).toBeNull();
  });

  it("bỏ qua extraRights rỗng / chỉ có khoảng trắng", () => {
    const { rights } = assembleRights(pairs, ["", "   ", "watch films"], noShuffle);
    expect(rights).toHaveLength(3);
    expect(rights).toContain("watch films");
  });

  it("trim extraRights", () => {
    const { rights } = assembleRights([], ["  watch films  "], noShuffle);
    expect(rights).toEqual(["watch films"]);
  });
});

describe("duplicateRightTexts", () => {
  it("không có trùng thì trả về mảng rỗng", () => {
    expect(duplicateRightTexts(pairs, ["watch films"])).toEqual([]);
  });

  it("phát hiện distractor trùng text với đáp án đúng của một cặp", () => {
    expect(duplicateRightTexts(pairs, ["buy groceries online"])).toEqual(["buy groceries online"]);
  });

  it("bỏ qua khác biệt hoa/thường và khoảng trắng (chấm theo answerMatches)", () => {
    expect(duplicateRightTexts(pairs, ["  BUY Groceries Online "])).toHaveLength(1);
  });

  it("phát hiện hai distractor trùng nhau", () => {
    expect(duplicateRightTexts([], ["watch films", "watch films"])).toEqual(["watch films"]);
  });

  it("KHÔNG báo lỗi khi hai cặp sẵn có trùng right (dữ liệu cũ, không hồi tố)", () => {
    const dupPairs = [{ right: "same" }, { right: "same" }];
    expect(duplicateRightTexts(dupPairs, undefined)).toEqual([]);
  });
});
```

- [ ] **Step 2: Chạy test, xác nhận ĐỎ**

Run: `npx vitest run src/lib/matching-question.test.ts`
Expected: FAIL — `Failed to resolve import "./matching-question"`.

- [ ] **Step 3: Viết implementation tối thiểu**

Tạo `src/lib/matching-question.ts`:

```ts
/**
 * MATCHING payload — nguồn sự thật duy nhất cho cách cột phải được dựng (D-249).
 *
 * Một câu MATCHING có thể khai báo `extraRights`: các đáp án KHÔNG thuộc cặp nào
 * (distractor), để số đáp án nhiều hơn số dòng — dạng đề APTIS Multiple Matching.
 * Vì `gradeMatchingPairs` so đáp án theo TEXT, distractor không cần bất kỳ thay đổi
 * nào ở lớp chấm điểm: chọn distractor thì không khớp `pairs[i].right` ⇒ sai.
 *
 * Đổi lại, TEXT của mọi đáp án phải khác nhau — một distractor trùng text với
 * `right` của một cặp sẽ trở thành đáp án đúng. `duplicateRightTexts` phục vụ
 * validation cho đúng chuyện đó.
 *
 * Pure module by design: không "server-only", không React, không Prisma — dùng
 * chung bởi route serve (server) và MatchingField (client).
 */

import { answerMatches } from "@/lib/math-answer";

/** Cách learner trả lời: nối dot↔dot (mặc định, cũ) hay chọn trong dropdown. */
export type MatchStyle = "connect" | "dropdown";

export const MATCH_STYLES = ["connect", "dropdown"] as const satisfies readonly MatchStyle[];

export interface MatchingPairMedia {
  url: string;
  kind: "IMAGE" | "VIDEO" | "AUDIO";
}

export interface MatchingPair {
  left: string;
  right: string;
  leftMedia?: MatchingPairMedia | null;
  rightMedia?: MatchingPairMedia | null;
}

/** Payload lưu ở `Question.data` cho một câu MATCHING. */
export interface MatchingData {
  pairs?: MatchingPair[];
  /** Đáp án dư, không thuộc cặp nào. Chỉ text (không media). */
  extraRights?: string[];
  matchStyle?: MatchStyle;
  matchPartial?: boolean;
}

/** Fisher–Yates (mặc định của assembleRights). */
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** `matchStyle` thiếu / rác ⇒ "connect", để mọi câu cũ giữ nguyên hành vi. */
export function resolveMatchStyle(style: unknown): MatchStyle {
  return style === "dropdown" ? "dropdown" : "connect";
}

/** Bỏ rỗng + trim danh sách distractor. */
function cleanExtras(extraRights: string[] | undefined): string[] {
  return (extraRights ?? []).map((r) => r.trim()).filter((r) => r !== "");
}

/**
 * Dựng cột phải để serve cho learner: `pairs[].right` + `extraRights`, đã trộn.
 * Trộn theo **đơn vị (text + media)** nên media không bao giờ lệch index — đúng
 * cách `stripLeaf`/`quiz/route.ts` đang làm. `shuffleFn` chỉ để test tiêm vào.
 */
export function assembleRights(
  pairs: MatchingPair[],
  extraRights: string[] | undefined,
  shuffleFn: <T>(a: T[]) => T[] = shuffle,
): { rights: string[]; rightsMedia: (MatchingPairMedia | null)[] } {
  const units = [
    ...pairs.map((p) => ({ text: p.right, media: p.rightMedia ?? null })),
    ...cleanExtras(extraRights).map((text) => ({ text, media: null })),
  ];
  const mixed = shuffleFn(units);
  return {
    rights: mixed.map((u) => u.text),
    rightsMedia: mixed.map((u) => u.media),
  };
}

/**
 * Các text bị trùng mà validation phải chặn: một distractor trùng với `right` của
 * một cặp, hoặc hai distractor trùng nhau. So bằng `answerMatches` — đúng matcher
 * mà lớp chấm điểm dùng, nên "phát hiện trùng" và "chấm là đúng" luôn khớp nhau.
 *
 * CỐ Ý không báo lỗi khi hai *cặp* sẵn có trùng `right`: đó là dữ liệu đã lưu từ
 * trước, hồi tố sẽ làm giáo viên không sửa nổi câu cũ.
 */
export function duplicateRightTexts(
  pairs: { right: string }[],
  extraRights: string[] | undefined,
): string[] {
  const pairRights = pairs.map((p) => p.right);
  const extras = cleanExtras(extraRights);
  const bad: string[] = [];
  extras.forEach((extra, i) => {
    const clashesPair = pairRights.some((r) => answerMatches(r, extra));
    const clashesEarlierExtra = extras.slice(0, i).some((e) => answerMatches(e, extra));
    if ((clashesPair || clashesEarlierExtra) && !bad.some((b) => answerMatches(b, extra))) {
      bad.push(extra);
    }
  });
  return bad;
}
```

- [ ] **Step 4: Chạy test, xác nhận XANH**

Run: `npx vitest run src/lib/matching-question.test.ts`
Expected: PASS — 12 test.

- [ ] **Step 5: Commit**

```bash
git add src/lib/matching-question.ts src/lib/matching-question.test.ts
git commit -m "feat(quiz): matching payload helpers for distractor answers + dropdown style"
```

---

### Task 2: Validation cho `extraRights` + `matchStyle`

**Files:**

- Modify: `src/lib/validation.ts` — **2 chỗ khai báo shape**: `leafChildSchema.data` (object inline, L412-417) và `questionDataSchema` (L460-469). **3 nhánh `superRefine`**: `leafChildSchema` (~L435), `quizQuestionSchema` (~L506), `bankQuestionRefine` (~L679).
- Test: `src/lib/validation.matching.test.ts` (tạo mới)

**Interfaces:**

- Consumes: `duplicateRightTexts` từ Task 1.
- Produces: `data.extraRights?: string[]`, `data.matchStyle?: "connect" | "dropdown"` được chấp nhận trên cả 3 đường ghi. Lỗi trùng text báo tại path `["data", "extraRights"]`.

> **Bản đồ chính xác (đã kiểm tra code, đừng đoán lại):** `questionDataSchema` được **dùng chung** bởi `quizQuestionSchema.data` (L481), `bankQuestionShape.data` (L657) và `course-backup-schema.ts` khi restore — nên chỉ cần thêm field **một lần** ở đó là phủ cả 3 đường ghi. `leafChildSchema` (GROUP child) có object `data` **riêng, inline** nên phải thêm lần thứ hai. Refine thì có 3 nhánh độc lập, phải sửa cả 3. Codebase dùng `code: "custom"` (chuỗi), **không** dùng `z.ZodIssueCode.custom`.

- [ ] **Step 1: Viết test đỏ**

Tạo `src/lib/validation.matching.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { quizSchema } from "./validation";

/** Câu MATCHING tối thiểu hợp lệ, kèm data tuỳ biến. */
const quizWith = (data: Record<string, unknown>) => ({
  questions: [
    {
      prompt: "Four people talk about the Internet.",
      type: "MATCHING",
      points: 1,
      data,
    },
  ],
});

const basePairs = [
  { left: "Speaker A", right: "communicate with friends" },
  { left: "Speaker B", right: "buy groceries online" },
];

describe("quizSchema — MATCHING extraRights/matchStyle", () => {
  it("chấp nhận extraRights + matchStyle dropdown", () => {
    const parsed = quizSchema.parse(
      quizWith({ pairs: basePairs, extraRights: ["watch films"], matchStyle: "dropdown" }),
    );
    const data = parsed.questions[0].data as { extraRights: string[]; matchStyle: string };
    expect(data.extraRights).toEqual(["watch films"]);
    expect(data.matchStyle).toBe("dropdown");
  });

  it("vẫn chấp nhận câu MATCHING cũ không có hai field mới", () => {
    expect(() => quizSchema.parse(quizWith({ pairs: basePairs }))).not.toThrow();
  });

  it("từ chối matchStyle lạ", () => {
    expect(() =>
      quizSchema.parse(quizWith({ pairs: basePairs, matchStyle: "carousel" })),
    ).toThrow();
  });

  it("từ chối distractor trùng text với đáp án đúng của một cặp", () => {
    expect(() =>
      quizSchema.parse(quizWith({ pairs: basePairs, extraRights: ["Buy Groceries Online"] })),
    ).toThrow(/trùng|duplicate/i);
  });

  it("từ chối hai distractor trùng nhau", () => {
    expect(() =>
      quizSchema.parse(quizWith({ pairs: basePairs, extraRights: ["watch films", "watch films"] })),
    ).toThrow(/trùng|duplicate/i);
  });

  it("từ chối distractor rỗng", () => {
    expect(() => quizSchema.parse(quizWith({ pairs: basePairs, extraRights: [""] }))).toThrow();
  });
});
```

> `quizSchema` là schema mà `PUT /api/lessons/[id]/quiz` dùng (`src/lib/validation.ts:539`); `passingScore`/`required` có default nên `parse({ questions: [...] })` là hợp lệ.

- [ ] **Step 2: Chạy test, xác nhận ĐỎ**

Run: `npx vitest run src/lib/validation.matching.test.ts`
Expected: FAIL — `extraRights` bị zod strip (test 1 fail vì `undefined`), và test "từ chối" fail vì không throw.

- [ ] **Step 3: Thêm field vào 3 khối `data`**

Trong `src/lib/validation.ts`, ngay sau `const pairsField = z.array(...)` (~L352) thêm hai field tái dùng:

```ts
// Đáp án dư (distractor) cho MATCHING: nhiều đáp án hơn số cặp (D-249). Chỉ text —
// media chỉ tồn tại trên cột phải của một cặp.
const extraRightsField = z.array(z.string().trim().min(1)).max(20);
const matchStyleField = z.enum(["connect", "dropdown"]);
```

Thêm vào **cả ba** khối khai báo `data` của MATCHING (cạnh dòng `matchPartial: z.boolean().optional(),` — có 3 chỗ, khoảng L416, L464, L653):

```ts
        extraRights: extraRightsField.optional(),
        matchStyle: matchStyleField.optional(),
```

- [ ] **Step 4: Thêm rule chặn text trùng vào cả 3 nhánh `superRefine`**

Import ở đầu file:

```ts
import { duplicateRightTexts } from "@/lib/matching-question";
```

Ở **cả ba** nhánh `superRefine` cho MATCHING (khoảng L435 cho GROUP child, L506 cho question, L679 cho restore), ngay sau đoạn kiểm tra `pairs.length < 2` hiện có, thêm:

```ts
const dupes = duplicateRightTexts(child.data?.pairs ?? [], child.data?.extraRights);
if (dupes.length)
  ctx.addIssue({
    code: "custom",
    message: `duplicate answer text (trùng đáp án): ${dupes.join(", ")}`,
    path: ["data", "extraRights"],
  });
```

> Ở nhánh của question top-level, biến là `q` chứ không phải `child`; ở nhánh restore là biến của khối đó. **Đọc code xung quanh và dùng đúng tên biến của từng nhánh** — đừng copy nguyên `child`.

- [ ] **Step 5: Chạy test, xác nhận XANH**

Run: `npx vitest run src/lib/validation.matching.test.ts`
Expected: PASS — 6 test.

- [ ] **Step 6: Chạy lại toàn bộ test của validation để chắc không phá gì**

Run: `npx vitest run src/lib/validation`
Expected: PASS (mọi file test `validation*`).

- [ ] **Step 7: Commit**

```bash
git add src/lib/validation.ts src/lib/validation.matching.test.ts
git commit -m "feat(quiz): validate MATCHING extraRights + matchStyle, reject duplicate answer text"
```

---

### Task 3: Serve `extraRights` + `matchStyle` cho learner (cả 3 đường)

**Files:**

- Modify: `src/app/api/lessons/[id]/quiz/route.ts:169-184` (quiz thường)
- Modify: `src/app/api/lessons/[id]/quiz/start/route.ts:138-157` (quiz dạng exam)
- Modify: `src/lib/group-question.ts:59-76` (`LeafData`), `:109-120` (`PublicLeafPayload`), `:155-164` (`stripLeaf`)

**Interfaces:**

- Consumes: `assembleRights` từ Task 1.
- Produces: payload MATCHING gửi cho learner có thêm `matchStyle: MatchStyle`, và `rights`/`rightsMedia` đã bao gồm distractor. `lefts`/`leftsMedia` không đổi.

> **Vì sao 3 chỗ:** học sinh làm quiz dạng exam đi qua `start/route.ts`, quiz thường đi qua `route.ts` GET, MATCHING nằm trong GROUP đi qua `stripLeaf`. Bỏ sót một chỗ chính là bug D-213 (ảnh đề bài rớt trong exam vì chỉ đường preview được sửa).

- [ ] **Step 1: Sửa `quiz/route.ts`**

Import:

```ts
import { assembleRights, resolveMatchStyle } from "@/lib/matching-question";
```

Thay khối `if (q.type === "MATCHING")` (L169-184) bằng:

```ts
if (q.type === "MATCHING") {
  const pairs = d.pairs ?? [];
  // Cột phải = đáp án của các cặp + đáp án dư (D-249), trộn theo đơn vị
  // (text + media) nên media không lệch index.
  const { rights, rightsMedia } = assembleRights(pairs, d.extraRights);
  return {
    ...base,
    data: {
      lefts: pairs.map((p) => p.left),
      leftsMedia: pairs.map((p) => p.leftMedia ?? null),
      rights,
      rightsMedia,
      matchStyle: resolveMatchStyle(d.matchStyle),
    },
  };
}
```

Mở rộng type của `d` ở scope đó để có `extraRights?: string[]; matchStyle?: string;` (tìm khai báo `const d = (q.data ?? {}) as {...}` phía trên và thêm hai field).

Xoá `shuffle` local nếu nó không còn được dùng ở file này; nếu vẫn dùng cho type khác thì giữ.

- [ ] **Step 2: Sửa `quiz/start/route.ts`**

Import cùng hai hàm, rồi thay khối MATCHING (L138-157):

```ts
if (q.type === "MATCHING") {
  type PairMedia = { url: string; kind: "IMAGE" | "VIDEO" | "AUDIO" } | null;
  const d = (q.data ?? {}) as {
    pairs?: { left: string; right: string; leftMedia?: PairMedia; rightMedia?: PairMedia }[];
    extraRights?: string[];
    matchStyle?: string;
  };
  const pairs = d.pairs ?? [];
  const { rights, rightsMedia } = assembleRights(pairs, d.extraRights);
  return {
    ...base,
    options: [],
    data: {
      lefts: pairs.map((p) => p.left),
      leftsMedia: pairs.map((p) => p.leftMedia ?? null),
      rights,
      rightsMedia,
      matchStyle: resolveMatchStyle(d.matchStyle),
    },
  };
}
```

> Chú ý: bản cũ ở đây **không trộn** cột phải (comment nói client tự trộn). Giờ đã trộn ở server — vẫn đúng, vì `MatchingField` trộn thêm một lần nữa cũng vô hại (đáp án khớp theo text, không theo index).

- [ ] **Step 3: Sửa `group-question.ts`**

Trong `LeafData` thêm:

```ts
  extraRights?: string[];
  matchStyle?: MatchStyle;
```

Trong `PublicLeafPayload` thêm:

```ts
  matchStyle?: MatchStyle;
```

Import ở đầu file:

```ts
import { assembleRights, resolveMatchStyle, type MatchStyle } from "@/lib/matching-question";
```

Thay nhánh MATCHING của `stripLeaf` (L155-164):

```ts
if (child.type === "MATCHING") {
  const pairs = d.pairs ?? [];
  const { rights, rightsMedia } = assembleRights(pairs, d.extraRights);
  return {
    lefts: pairs.map((p) => p.left),
    leftsMedia: pairs.map((p) => p.leftMedia ?? null),
    rights,
    rightsMedia,
    matchStyle: resolveMatchStyle(d.matchStyle),
  };
}
```

Xoá hàm `shuffle` local trong `group-question.ts` **chỉ khi** không còn chỗ nào dùng (kiểm tra: `stripClassification` có shuffle riêng trong `classification-question.ts`).

- [ ] **Step 4: Chạy test hiện có của 3 vùng này**

Run: `npx vitest run src/lib/group-question "src/app/api/lessons"`
Expected: PASS. Nếu một test cũ assert `rights` đúng thứ tự authored của `start` route, sửa test đó để so **theo tập hợp** (`expect(rights).toEqual(expect.arrayContaining([...]))`) vì server giờ đã trộn — và ghi rõ trong commit là sửa assert, không sửa hành vi.

- [ ] **Step 5: Build**

Run: `npm run build`
Expected: xanh.

- [ ] **Step 6: Commit**

```bash
git add src/app/api/lessons src/lib/group-question.ts
git commit -m "feat(quiz): serve MATCHING distractors + matchStyle on all three learner paths

Nợ test (D-245): chưa có test route cho payload extraRights/matchStyle."
```

---

### Task 4: `MatchingField` — tách hai cột (số đáp án ≠ số dòng)

**Files:**

- Modify: `src/app/courses/components/MatchingField.tsx:341-363` (khối grid)

**Interfaces:**

- Consumes: props hiện có (`lefts`, `rights`, …) — chưa thêm prop mới ở task này.
- Produces: chế độ `connect` render đúng khi `rights.length > lefts.length`.

> **Bug hiện tại:** grid map theo `lefts` và render `card("R", i, rights[i])` trong cùng vòng lặp ⇒ đáp án thứ 5, 6 **không bao giờ hiện**. Phải sửa trước khi có distractor, kể cả cho chế độ nối.

- [ ] **Step 1: Viết test đỏ**

Thêm vào `src/app/courses/components/MatchingField.test.tsx`:

```tsx
it("hiện mọi đáp án kể cả khi nhiều hơn số dòng bên trái (distractor)", () => {
  renderWithProviders(
    <MatchingField
      lefts={["Speaker A", "Speaker B"]}
      rights={["watch films", "buy groceries online", "listen to the radio"]}
      value={["", ""]}
      onSet={() => {}}
    />,
  );
  expect(screen.getByText("listen to the radio")).toBeInTheDocument();
});
```

- [ ] **Step 2: Chạy, xác nhận ĐỎ**

Run: `npx vitest run src/app/courses/components/MatchingField.test.tsx -t "distractor"`
Expected: FAIL — không tìm thấy "listen to the radio".

- [ ] **Step 3: Sửa grid thành hai cột độc lập**

Thay khối `<Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", … }}>` (L348-363) bằng hai cột riêng, mỗi cột là một Stack:

```tsx
<Box
  sx={{
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    columnGap: { xs: 5, sm: 8 },
    alignItems: "start",
  }}
>
  <Stack spacing={1.5}>{lefts.map((left, i) => card("L", i, left, leftsMedia[i] ?? null))}</Stack>
  <Stack spacing={1.5}>
    {rights.map((right, i) => card("R", i, right, rightsMedia[i] ?? null))}
  </Stack>
</Box>
```

`card()` đang trả về JSX không có `key` (trước đây `<Fragment key>` bọc ngoài). Thêm `key` vào Box ngoài cùng của `card()`:

```tsx
  const card = (col: Side, index: number, text: string, media: Media | null) => (
    <Box
      key={`${col}-${index}`}
```

Bỏ `import { Fragment }` nếu không còn dùng.

> `recompute()` không cần sửa: nó đã tra `rights.indexOf(rv)` và dùng `rightDots.current[j]`, nên vẫn đúng khi hai cột lệch số dòng. Chiều cao card không còn `height: "100%"` khớp theo hàng — đó là **có chủ đích**, hai cột giờ độc lập.

- [ ] **Step 4: Chạy, xác nhận XANH + không phá test cũ**

Run: `npx vitest run src/app/courses/components/MatchingField`
Expected: PASS toàn bộ (`MatchingField.test.tsx` + `MatchingField.branches.test.tsx`).

- [ ] **Step 5: Commit**

```bash
git add src/app/courses/components/MatchingField.tsx src/app/courses/components/MatchingField.test.tsx
git commit -m "fix(quiz): render every MATCHING answer when there are more answers than rows"
```

---

### Task 5: `MatchingField` — chế độ dropdown

**Files:**

- Modify: `src/app/courses/components/MatchingField.tsx`
- Modify: `src/app/courses/components/QuizQuestionItem.tsx` (`normalizeData` ~L128-140, nhánh MATCHING ~L380-392)
- Modify: `src/app/courses/components/GroupField.tsx` (chỗ render `MatchingField`)

**Interfaces:**

- Consumes: `matchStyle` trong payload (Task 3), `pairMatches` (`@/lib/quiz-grade-core`).
- Produces: `MatchingField` nhận prop mới `style?: MatchStyle` (mặc định `"connect"`). `normalizeData` trả thêm `matchStyle: MatchStyle`.

- [ ] **Step 1: Viết test đỏ**

Thêm vào `src/app/courses/components/MatchingField.test.tsx`:

```tsx
it("chế độ dropdown: mỗi dòng một select, chọn đáp án gọi onSet theo index dòng", async () => {
  const onSet = vi.fn();
  renderWithProviders(
    <MatchingField
      style="dropdown"
      lefts={["Speaker A", "Speaker B"]}
      rights={["watch films", "buy groceries online", "listen to the radio"]}
      value={["", ""]}
      onSet={onSet}
    />,
  );
  // Không có canvas nối trong chế độ dropdown.
  expect(document.querySelectorAll("[data-dot]")).toHaveLength(0);

  const selects = screen.getAllByRole("combobox");
  expect(selects).toHaveLength(2);

  await userEvent.click(selects[1]);
  await userEvent.click(await screen.findByRole("option", { name: "listen to the radio" }));
  expect(onSet).toHaveBeenCalledWith(1, "listen to the radio");
});

it("chế độ dropdown: mọi dòng đều liệt kê ĐỦ đáp án, kể cả đáp án dòng khác đã chọn", async () => {
  renderWithProviders(
    <MatchingField
      style="dropdown"
      lefts={["Speaker A", "Speaker B"]}
      rights={["watch films", "buy groceries online"]}
      value={["watch films", ""]}
      onSet={() => {}}
    />,
  );
  await userEvent.click(screen.getAllByRole("combobox")[1]);
  expect(await screen.findByRole("option", { name: "watch films" })).toBeInTheDocument();
});

it("chế độ dropdown sau khi chấm: hiện đáp án đúng cho dòng sai", () => {
  renderWithProviders(
    <MatchingField
      style="dropdown"
      lefts={["Speaker A"]}
      rights={["watch films", "buy groceries online"]}
      value={["watch films"]}
      onSet={() => {}}
      correctPairs={[{ left: "Speaker A", right: "buy groceries online" }]}
    />,
  );
  expect(screen.getByTestId("matching-reveal-0")).toHaveTextContent("buy groceries online");
});
```

- [ ] **Step 2: Chạy, xác nhận ĐỎ**

Run: `npx vitest run src/app/courses/components/MatchingField.test.tsx -t "dropdown"`
Expected: FAIL — prop `style` không tồn tại, không có `combobox` nào.

- [ ] **Step 3: Thêm chế độ dropdown vào `MatchingField`**

Thêm import và prop:

```tsx
import ModernTextField from "@/components/ModernTextField";
import { resolveMatchStyle, type MatchStyle } from "@/lib/matching-question";
```

Trong signature, thêm `style = "connect"` vào destructure và `style?: MatchStyle;` vào type props.

Ngay sau các `useState` khởi tạo (sau khối `const [{ rights, rightsMedia }] = useState(...)`), thêm nhánh render sớm — **trước** mọi effect liên quan canvas thì không được (hook phải chạy vô điều kiện), nên đặt **return có điều kiện ngay trước `return` chính**, sau tất cả hook:

```tsx
// ── Chế độ dropdown (D-249) ────────────────────────────────────────────────
// Mỗi dòng bên trái một <Select> liệt kê ĐỦ cột phải (kể cả distractor và cả
// đáp án dòng khác đã chọn — chọn trùng là hợp lệ về UI, sai khi chấm). Không
// có canvas/dot: không tua kéo, không đường SVG.
if (resolveMatchStyle(style) === "dropdown") {
  return (
    <Stack spacing={1.5} sx={{ mt: 1 }}>
      {lefts.map((left, i) => {
        const expect_ = wrongLeftReveal(i);
        const rowColor = !correctPairs
          ? undefined
          : pairMatches(correctPairs.find((p) => p.left === lefts[i])?.right, value[i] ?? "")
            ? "success.main"
            : "error.main";
        return (
          <Box key={i}>
            <Stack
              direction={{ xs: "column", sm: "row" }}
              spacing={{ xs: 0.5, sm: 2 }}
              sx={{ alignItems: { sm: "center" } }}
            >
              <Box sx={{ minWidth: { sm: 140 }, flexShrink: 0 }}>
                <Typography component="div" variant="body2" sx={{ fontWeight: 600 }}>
                  <MathText text={left} />
                </Typography>
                {leftsMedia[i] ? <QuizFieldMedia media={leftsMedia[i]!} maxHeight={110} /> : null}
              </Box>
              <ModernTextField
                select
                fullWidth
                size="small"
                disabled={disabled}
                value={rights.includes(value[i] ?? "") ? value[i] : ""}
                onChange={(e) => onSet(i, e.target.value)}
                slotProps={{ input: { sx: rowColor ? { color: rowColor } : undefined } }}
              >
                {rights.map((r, ri) => (
                  <MenuItem key={ri} value={r}>
                    <MathText text={r} />
                  </MenuItem>
                ))}
              </ModernTextField>
            </Stack>
            {expect_ ? (
              <Typography
                data-testid={`matching-reveal-${i}`}
                variant="caption"
                component="div"
                sx={{ color: "success.main", mt: 0.25 }}
              >
                <MathText text={expect_} />
              </Typography>
            ) : null}
          </Box>
        );
      })}
    </Stack>
  );
}
```

Thêm `MenuItem` vào import từ `@mui/material`.

> **Bắt buộc:** text đáp án render qua `MathText`, không phải `{r}` trần (D-186). Placeholder "Select option" của dropdown lấy từ i18n ở Task 7 — ở bước này để `value=""` render rỗng, Task 7 gắn `label`/placeholder.

- [ ] **Step 4: Truyền `style` từ `QuizQuestionItem`**

Trong `normalizeData` (~L128), thêm vào cuối:

```ts
const matchStyle = resolveMatchStyle(data?.matchStyle);
```

và thêm `matchStyle` vào object trả về. Mở rộng type `QuestionData` (khai báo ở đầu file) với `extraRights?: string[]; matchStyle?: string;`.

Ở nhánh render MATCHING (~L382) thêm prop:

```tsx
<MatchingField
  lefts={lefts}
  rights={rights}
  leftsMedia={leftsMedia}
  rightsMedia={rightsMedia}
  style={matchStyle}
  value={selected}
  disabled={disabled}
  onSet={(li, val) => setIndexed(q, li, val)}
  correctPairs={r?.correctPairs}
/>
```

Nhớ destructure `matchStyle` từ `normalizeData(...)` ở chỗ đang lấy `lefts, rights, …`.

- [ ] **Step 5: Truyền `style` từ `GroupField`**

Tìm chỗ `GroupField.tsx` render `<MatchingField`, thêm:

```tsx
              style={resolveMatchStyle(child.payload.matchStyle)}
```

và import `resolveMatchStyle` từ `@/lib/matching-question`.

- [ ] **Step 6: Chạy test**

Run: `npx vitest run src/app/courses/components/MatchingField src/app/courses/components/QuizQuestionItem src/app/courses/components/GroupField`
Expected: PASS.

> **Gotcha đã biết:** `MatchingField.test.tsx` nằm trong community `theme.ts`, cold-import chậm — chờ, đừng tưởng treo. `QuizEditor.test.tsx` có sẵn test save-flow flaky + lỗi dialog video từ trước; **đó không phải do task này** (xem memory `known-preexisting-test-env-issues`).

- [ ] **Step 7: Commit**

```bash
git add src/app/courses/components/MatchingField.tsx src/app/courses/components/MatchingField.test.tsx src/app/courses/components/QuizQuestionItem.tsx src/app/courses/components/GroupField.tsx
git commit -m "feat(quiz): dropdown answer mode for MATCHING questions"
```

---

### Task 6: Editor — nhập đáp án dư + chọn kiểu trả lời

**Files:**

- Modify: `src/app/teach/components/QuizEditor.tsx` — draft type (~L150-160), `emptyQuestion` (~L193-206), `emptyChild` (~L211-218), wire type (~L256), `mapWireQuestion` (~L298), `serializeChild` (~L344), `serialize` top-level (~L2974), dirty-check (~L2490), bank-import mapping (~L2696), UI `MatchingFields` (~L1329-1568)
- Modify: `src/app/teach/components/BankPickerDialog.tsx:43`

**Interfaces:**

- Consumes: `MatchStyle` từ Task 1.
- Produces: draft `Question` có `extraRights: string[]` và `matchStyle: MatchStyle`; `serializePairs` không đổi, thêm `serializeExtraRights(list: string[]): string[]`.

- [ ] **Step 1: Thêm field vào draft type + hằng khởi tạo**

Trong type `Question` (cạnh `matchPartial: boolean;` L158):

```ts
  /** Đáp án dư cho MATCHING (D-249) — không thuộc cặp nào. */
  extraRights: string[];
  matchStyle: MatchStyle;
```

Trong `emptyQuestion` (cạnh `matchPartial: true,` L206) và trong `emptyChild`:

```ts
  extraRights: [],
  matchStyle: "connect",
```

Import: `import { type MatchStyle } from "@/lib/matching-question";`

- [ ] **Step 2: Đọc/ghi wire**

Wire type (~L256, cạnh `matchPartial?: boolean;`):

```ts
    extraRights?: string[];
    matchStyle?: MatchStyle;
```

`mapWireQuestion` (~L298, cạnh `matchPartial: q.data?.matchPartial ?? true,`):

```ts
    extraRights: q.data?.extraRights ?? [],
    matchStyle: q.data?.matchStyle ?? "connect",
```

Thêm helper cạnh `serializePairs` (~L361):

```ts
function serializeExtraRights(list: string[]) {
  return list.map((r) => r.trim()).filter((r) => r !== "");
}
```

Ở **cả hai** chỗ serialize MATCHING (`serializeChild` ~L344 và top-level ~L2974), đổi:

```ts
          ? {
              pairs: serializePairs(q.pairs),
              matchPartial: q.matchPartial,
              extraRights: serializeExtraRights(q.extraRights),
              matchStyle: q.matchStyle,
            }
```

(ở `serializeChild` biến là `c` chứ không phải `q` — dùng đúng biến của từng hàm).

Bank-import mapping (~L2696) thêm `extraRights: [], matchStyle: "connect",` cạnh `matchPartial: true,`.

Dirty-check (~L2490) thêm ngay sau dòng `matchPartial`:

```ts
if (q1.matchStyle !== q2.matchStyle) return true;
if (q1.extraRights.join("") !== q2.extraRights.join("")) return true;
```

`BankPickerDialog.tsx:43` thêm vào type `data`: `extraRights?: string[]; matchStyle?: "connect" | "dropdown";`

- [ ] **Step 3: UI — chọn kiểu trả lời**

Trong `MatchingFields`, ngay trước khối `<Stack direction="row" …>{t("teach.quiz.pairsLabel")}` (L1377), thêm:

```tsx
<ModernTextField
  select
  size="small"
  label={t("teach.quiz.matchStyleLabel")}
  value={q.matchStyle}
  onChange={(e) => {
    const next = e.target.value as MatchStyle;
    // Dropdown = chuẩn đề thi: đủ mọi dòng mới tính một câu đúng ⇒ tắt
    // partial credit. Giáo viên vẫn bật lại được bằng công tắc bên dưới.
    updateQuestion(qi, {
      matchStyle: next,
      ...(next === "dropdown" ? { matchPartial: false } : {}),
    });
  }}
  sx={{ width: 260, mb: 1.5 }}
  helperText={t("teach.quiz.matchStyleHint")}
>
  <MenuItem value="connect">{t("teach.quiz.matchStyleConnect")}</MenuItem>
  <MenuItem value="dropdown">{t("teach.quiz.matchStyleDropdown")}</MenuItem>
</ModernTextField>
```

- [ ] **Step 4: UI — danh sách đáp án dư**

Ngay **trước** khối `<Box>` chứa nút `addPair` (L1518), thêm:

```tsx
<Box>
  <Stack direction="row" sx={{ alignItems: "center", gap: 0.5, mb: 1 }}>
    <Typography variant="caption">{t("teach.quiz.extraRightsLabel")}</Typography>
    <ModernHelpTooltip
      title={t("teach.quiz.extraRightsHint")}
      variant="info"
      bare
      ariaLabel={t("teach.quiz.extraRightsLabel")}
    />
  </Stack>
  {errors.extraRights ? (
    <Typography variant="caption" color="error.main" sx={{ mb: 1, display: "block" }}>
      {errors.extraRights}
    </Typography>
  ) : null}
  <Stack spacing={1}>
    {q.extraRights.map((r, ri) => (
      <Stack key={ri} direction="row" sx={{ alignItems: "center", gap: 1 }}>
        <ModernTextField
          value={r}
          onChange={(e) =>
            updateQuestion(qi, {
              extraRights: q.extraRights.map((x, j) => (j === ri ? e.target.value : x)),
            })
          }
          placeholder={t("teach.quiz.extraRightPlaceholder")}
          fullWidth
          size="small"
        />
        <IconButton
          size="small"
          color="error"
          onClick={() =>
            updateQuestion(qi, {
              extraRights: q.extraRights.filter((_, j) => j !== ri),
            })
          }
        >
          <TrashIcon size={18} />
        </IconButton>
      </Stack>
    ))}
    <Box>
      <ModernButton
        buttonVariant="ghost"
        size="small"
        startIcon={<PlusIcon size={16} />}
        onClick={() => updateQuestion(qi, { extraRights: [...q.extraRights, ""] })}
      >
        {t("teach.quiz.addExtraRight")}
      </ModernButton>
    </Box>
  </Stack>
</Box>
```

- [ ] **Step 5: Chặn lưu khi đáp án trùng**

Tìm hàm `save()` trong `QuizEditor.tsx` (chỗ set `errors.pairs` / `errors.classification`). Thêm kiểm tra cho mỗi câu MATCHING, dùng đúng helper của Task 1 để client và server không lệch luật:

```ts
if (q.type === "MATCHING") {
  const dupes = duplicateRightTexts(serializePairs(q.pairs), serializeExtraRights(q.extraRights));
  if (dupes.length) {
    nextErrors[`q_${qi}`] = { extraRights: t("teach.quiz.extraRightDuplicate") };
    invalid = true;
  }
}
```

> **Đọc code `save()` trước khi viết:** tên biến tích lỗi (`nextErrors`, `invalid`) và hình dạng map lỗi phải theo đúng pattern đang có trong hàm đó — đừng bịa tên. Import `duplicateRightTexts` từ `@/lib/matching-question`.

- [ ] **Step 6: Chạy test + build**

Run: `npx vitest run src/app/teach/components/QuizEditor`
Expected: PASS, **trừ** các fail có sẵn từ trước (dialog video, một test save-flow flaky). So sánh với `git stash` nếu không chắc test nào là mới hỏng.

Run: `npm run build`
Expected: xanh.

- [ ] **Step 7: Commit**

```bash
git add src/app/teach/components/QuizEditor.tsx src/app/teach/components/BankPickerDialog.tsx
git commit -m "feat(teach): author MATCHING distractors + answer style in the quiz editor

Nợ test (D-245): chưa có test component cho ô đáp án dư và select kiểu trả lời."
```

---

### Task 7: i18n (vi + en)

**Files:**

- Modify: `src/i18n/messages/vi.ts` (khối `teach.quiz` quanh L2056; khối `courses.quiz`)
- Modify: `src/i18n/messages/en.ts` (khối `teach.quiz` quanh L2068; khối `courses.quiz`)

**Interfaces:**

- Produces: các key `teach.quiz.matchStyleLabel/matchStyleHint/matchStyleConnect/matchStyleDropdown/extraRightsLabel/extraRightsHint/extraRightPlaceholder/addExtraRight/extraRightDuplicate` và `courses.quiz.selectOption`.

- [ ] **Step 1: Thêm key vào `vi.ts`, cạnh `matchPartial`**

```ts
      matchStyleLabel: "Kiểu trả lời",
      matchStyleHint:
        "Nối: học viên kéo nối hai cột. Danh sách thả xuống: mỗi dòng chọn một đáp án trong danh sách — dùng cho đề nghe kiểu APTIS, và tự tắt chấm điểm từng cặp.",
      matchStyleConnect: "Nối hai cột",
      matchStyleDropdown: "Danh sách thả xuống",
      extraRightsLabel: "Đáp án dư (không thuộc cặp nào)",
      extraRightsHint:
        "Thêm đáp án nhiễu để số đáp án nhiều hơn số dòng. Chọn đáp án dư luôn bị tính sai. Nội dung phải khác mọi đáp án đúng.",
      extraRightPlaceholder: "Đáp án nhiễu",
      addExtraRight: "Thêm đáp án dư",
      extraRightDuplicate: "Đáp án dư không được trùng nội dung với đáp án đúng hoặc với nhau.",
```

- [ ] **Step 2: Thêm key vào `en.ts`, cùng vị trí**

```ts
      matchStyleLabel: "Answer style",
      matchStyleHint:
        "Connect: the learner links the two columns. Dropdown: each row picks one answer from a list — used for APTIS-style listening, and it turns per-pair credit off.",
      matchStyleConnect: "Connect columns",
      matchStyleDropdown: "Dropdown list",
      extraRightsLabel: "Extra answers (not part of any pair)",
      extraRightsHint:
        "Add distractors so there are more answers than rows. Picking an extra answer is always wrong. Each must differ from every correct answer.",
      extraRightPlaceholder: "Distractor answer",
      addExtraRight: "Add extra answer",
      extraRightDuplicate: "An extra answer must not repeat a correct answer or another extra answer.",
```

- [ ] **Step 3: Thêm placeholder cho dropdown ở player, trong khối `courses.quiz`**

`vi.ts`: `selectOption: "Chọn đáp án",` — `en.ts`: `selectOption: "Select option",`

- [ ] **Step 4: Dùng key đó trong `MatchingField`**

`MatchingField` hiện **không nhận `t`**. Thêm prop `t?: (key: string) => string` (đúng pattern `ClassificationField` đang dùng — mở file đó xem chữ ký), truyền từ `QuizQuestionItem` và `GroupField` (cả hai đã có `t` trong scope), rồi gắn vào `ModernTextField select`:

```tsx
                  label={t?.("courses.quiz.selectOption")}
```

- [ ] **Step 5: Kiểm tra không thiếu key ở một trong hai ngôn ngữ**

Run: `npx vitest run src/i18n`
Expected: PASS (nếu repo có test so khớp key vi↔en; nếu không có, tự đối chiếu bằng mắt cả hai file).

Run: `npm run build`
Expected: xanh.

- [ ] **Step 6: Commit**

```bash
git add src/i18n/messages src/app/courses/components/MatchingField.tsx src/app/courses/components/QuizQuestionItem.tsx src/app/courses/components/GroupField.tsx
git commit -m "i18n(quiz): vi+en copy for MATCHING answer style and extra answers"
```

---

### Task 8: Kiểm thử thủ công + Decision Log

**Files:**

- Modify: `docs/changelogs.html` (append vào đuôi `DECISIONS[]`)

- [ ] **Step 1: Dựng một câu APTIS thật trên dev**

Run: `npm run dev`

Với tài khoản teacher (tier premium+ vì cần `quiz_media` để gắn audio):

1. `/teach` → một khoá học → bài học QUIZ → thêm câu, chọn type **MATCHING**.
2. Prompt: "Four people are talking about their purpose of using the Internet." → **Chèn → Audio**, chọn/upload một file.
3. 4 cặp: Speaker A/B/C/D ↔ 4 đáp án đúng. Thêm **2 đáp án dư**.
4. Kiểu trả lời → **Danh sách thả xuống**. Xác nhận công tắc "Tính điểm cho từng cặp đúng" **tự tắt**. Điểm = 1. Lưu.

Xác nhận:

- [ ] Nhập một đáp án dư trùng chữ với một đáp án đúng ⇒ **không lưu được**, báo lỗi đúng chỗ.
- [ ] Xem trước (preview) hiện 4 dropdown, mỗi dropdown **6 lựa chọn**, có audio phía trên.

- [ ] **Step 2: Kiểm thử phía học sinh (bắt buộc — D-213)**

Đăng nhập một tài khoản **student đã enroll**, mở đúng bài đó:

- [ ] 4 dropdown, mỗi cái 6 lựa chọn, thứ tự **trộn**.
- [ ] Bỏ trống 1 dropdown → bấm nộp ⇒ bị chặn với thông báo "chưa trả lời".
- [ ] Chọn đủ 4, sai 1 ⇒ **cả câu 0 điểm** (all-or-nothing).
- [ ] Sau khi chấm: dòng sai hiện đáp án đúng bên dưới.
- [ ] Chọn cùng một đáp án cho 2 speaker ⇒ UI cho phép, chấm ra sai.

- [ ] **Step 3: Kiểm thử không hồi quy trên câu MATCHING cũ**

- [ ] Mở một câu MATCHING đã tồn tại (kiểu nối, không distractor): vẫn kéo nối được, vẫn chấm như trước, hai cột vẫn thẳng hàng.
- [ ] Một câu MATCHING **nằm trong GROUP**: kiểm tra cả hai kiểu.
- [ ] Một câu MATCHING trong quiz **có giới hạn thời gian** (đường `start` route): dropdown và distractor hiện đúng.

- [ ] **Step 4: Lint + build lần cuối**

Run: `npm run lint && npm run build`
Expected: cả hai xanh.

- [ ] **Step 5: Ghi Decision Log**

`Edit` đuôi `];` của mảng `DECISIONS[]` trong `docs/changelogs.html`, thêm một object (theo đúng hình dạng các object liền trước — mở ~20 dòng cuối để copy shape, **đừng đọc cả file**, ~100k token). Nội dung:

- `id`: `D-249`
- `title`: MATCHING: đáp án dư + kiểu trả lời dropdown (APTIS Multiple Matching)
- `decision`: Dựng dạng đề APTIS Multiple Matching bằng cách **mở rộng `MATCHING`**, không thêm question type mới: hai field optional trong `Question.data` — `extraRights: string[]` (đáp án dư) và `matchStyle: "connect" | "dropdown"` (thiếu ⇒ `connect`). Không migration. Lớp chấm điểm **không đổi một dòng** vì đáp án khớp theo TEXT: chọn distractor thì không khớp `pairs[i].right` ⇒ sai. Cột phải được gộp + trộn ở **cả ba** đường serve (`quiz/route.ts`, `quiz/start/route.ts`, `stripLeaf`) qua helper mới `src/lib/matching-question.ts`.
- `notes`: Chế độ `dropdown` **cho phép chọn trùng** (mỗi dropdown liệt kê đủ đáp án, giống đề thi thật), khác luật một-đối-một của chế độ `connect`. Chuyển sang `dropdown` tự đặt `matchPartial=false`. Text của mọi đáp án **buộc phải khác nhau** — validation chặn distractor trùng đáp án đúng, vì trùng text sẽ biến distractor thành đáp án đúng; **không** hồi tố với cặp cũ đã trùng. Sửa kèm một bug có sẵn: `MatchingField` render cột phải trong cùng vòng lặp với cột trái nên đáp án thứ 5, 6 không bao giờ hiện. `extraRights` chỉ có text (không media). Chưa hỗ trợ ở JSON import (D-248) và docx import. **Nợ test (D-245):** route serve + component dropdown + editor.

- [ ] **Step 6: Cập nhật memory**

Sửa `…/memory/aptis-multiple-matching-decision.md`: đổi trạng thái từ "chưa code" sang đã triển khai + số commit/branch, và giữ lại phần "CÒN MỞ" về giới hạn số lần nghe (đó là kế hoạch B, xem `docs/superpowers/plans/2026-07-25-quiz-audio-server-anticheat.md`).

- [ ] **Step 7: Commit**

```bash
git add docs/changelogs.html
git commit -m "docs: record D-249 MATCHING distractors + dropdown answer style"
```

---

## Ngoài phạm vi (cố ý)

- Giới hạn số lần nghe audio + chặn tua + player audio không thanh progress ⇒ **kế hoạch riêng**, `docs/superpowers/plans/2026-07-25-quiz-audio-server-anticheat.md`.
- Media cho `extraRights` (đáp án dư dạng ảnh/audio).
- JSON import (D-248) và docx import cho MATCHING.
- Ràng buộc "mỗi đáp án chỉ được dùng một lần" trong chế độ dropdown (đã chốt là **cho phép** trùng).
- Nút "Hiện Transcript" (đã ghi nợ, xem memory `audio-media-epic`).
