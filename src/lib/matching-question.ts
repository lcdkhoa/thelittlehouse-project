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

import { answerMatches, containsMath, normalizeMathAnswer } from "@/lib/math-answer";

/** Cách learner trả lời: nối dot↔dot (mặc định, cũ) hay chọn trong dropdown. */
export type MatchStyle = "connect" | "dropdown";

export const MATCH_STYLES = ["connect", "dropdown"] as const satisfies readonly MatchStyle[];

/**
 * Media on a pair's side. Deliberately `IMAGE | VIDEO` to match every existing
 * type for the same value (`MediaKind` in classification-question.ts, `Media` in
 * MatchingField, and the `PairMedia` casts in both quiz serve routes).
 *
 * Known pre-existing mismatch, NOT introduced here: zod's `pairMediaSchema` allows
 * `MEDIA_KINDS` (which includes AUDIO) and the editor offers an audio picker for a
 * pair, so an AUDIO pair attachment can reach the DB and `QuizFieldMedia` does
 * render it. Widening the type belongs to its own change (it ripples into
 * CLASSIFICATION), not to this one.
 */
export interface MatchingPairMedia {
  url: string;
  kind: "IMAGE" | "VIDEO";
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
 * Hai đáp án có hiện thành MỘT mục không? Câu hỏi ở đây là **người học có phân
 * biệt nổi hai mục đó trên màn hình hay không**, chứ không phải "lớp chấm điểm có
 * coi chúng như nhau hay không" — hai chuyện khác nhau, và chỗ này theo cái thứ
 * nhất (chủ repo chốt 2026-08-21).
 *
 * - **PHÂN BIỆT hoa/thường**: `Both` và `both` nhìn ra khác nhau, nên có thể là
 *   hai đáp án giáo viên cố ý viết khác nhau; gộp lại là tự ý xoá mất một đáp án.
 *   (Cố ý KHÔNG dùng `answerMatches` cho text thường vì nó hạ hết về chữ thường —
 *   `normalizeTextAnswer`. Hệ quả đã biết, nằm ở lớp CHẤM ĐIỂM chứ không ở đây:
 *   nếu một đề thật sự có cả hai, danh sách hiện hai mục nhưng chọn mục nào cũng
 *   được chấm đúng. Muốn đổi thì phải đổi ở `math-answer.ts`.)
 * - **Bỏ qua khoảng trắng thừa**: vô hình trên màn hình ⇒ vẫn là một mục. Nhánh
 *   này cũng lo luôn ca hai đáp án cùng rỗng.
 * - **Gộp các biến thể LaTeX vẽ ra giống hệt nhau** (`\dfrac{1}{2}` vs `\frac12`):
 *   KaTeX cho ra cùng một hình nên người học không phân biệt được.
 *   `normalizeMathAnswer` vốn đã giữ nguyên hoa/thường (trong toán `x` khác `X`),
 *   nên nhánh này không phá luật đầu tiên.
 */
function sameRightText(a: string, b: string): boolean {
  if (a.trim() === b.trim()) return true;
  if (containsMath(a) || containsMath(b)) {
    return normalizeMathAnswer(a) === normalizeMathAnswer(b);
  }
  return false;
}

/**
 * Dựng cột phải để serve cho learner: `pairs[].right` + `extraRights`, đã trộn.
 * Trộn theo **đơn vị (text + media)** nên media không bao giờ lệch index — đúng
 * cách `stripLeaf`/`quiz/route.ts` đang làm. `shuffleFn` chỉ để test tiêm vào.
 *
 * **Style dropdown thì gộp các đáp án trùng text về một mục.** Đề APTIS Multiple
 * Matching cho nhiều dòng dùng chung một đáp án (Man / Woman / Both), nên cột
 * phải chứa "Both" ba lần; mà ở dropdown mỗi dòng liệt kê CẢ cột phải, nên danh
 * sách xổ xuống hiện "Both" ba lần — không dòng nào phân biệt được ba mục đó.
 * Gộp trước khi trộn, giữ lần xuất hiện đầu tiên, nên bản sống sót là cố định
 * chứ không đổi theo mỗi lần trộn. Việc này còn bịt một lỗ lộ đáp án: đếm số lần
 * mỗi text lặp trong payload là đọc ra được phân bố đáp án.
 *
 * **Style connect thì KHÔNG gộp**: nối một-một, ba dòng cùng đáp "Both" cần đủ ba
 * thẻ bên phải, gộp lại sẽ làm câu hỏi không trả lời nổi.
 */
export function assembleRights(
  pairs: MatchingPair[],
  extraRights: string[] | undefined,
  opts: { style?: MatchStyle; shuffleFn?: <T>(a: T[]) => T[] } = {},
): { rights: string[]; rightsMedia: (MatchingPairMedia | null)[] } {
  const { style = "connect", shuffleFn = shuffle } = opts;
  const units: { text: string; media: MatchingPairMedia | null }[] = [
    ...pairs.map((p) => ({ text: p.right, media: p.rightMedia ?? null })),
    ...cleanExtras(extraRights).map((text) => ({ text, media: null })),
  ];
  const listed =
    style === "dropdown"
      ? units.filter((u, i) => units.findIndex((v) => sameRightText(v.text, u.text)) === i)
      : units;
  const mixed = shuffleFn(listed);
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
