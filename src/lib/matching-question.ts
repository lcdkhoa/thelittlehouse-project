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
 * Dựng cột phải để serve cho learner: `pairs[].right` + `extraRights`, đã trộn.
 * Trộn theo **đơn vị (text + media)** nên media không bao giờ lệch index — đúng
 * cách `stripLeaf`/`quiz/route.ts` đang làm. `shuffleFn` chỉ để test tiêm vào.
 */
export function assembleRights(
  pairs: MatchingPair[],
  extraRights: string[] | undefined,
  shuffleFn: <T>(a: T[]) => T[] = shuffle,
): { rights: string[]; rightsMedia: (MatchingPairMedia | null)[] } {
  const units: { text: string; media: MatchingPairMedia | null }[] = [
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
