import "server-only";

/**
 * Exam-attempt helpers (Phase 12, D-137). A quiz is an "exam" when it has a time
 * limit, a random pool, or shuffling. Such attempts draw a per-attempt served
 * snapshot at `start`; grading + timer validation use that snapshot (stored on
 * QuizAttempt.servedQuestions), never the live question list.
 */

export interface ExamOptions {
  timeLimitSeconds: number | null;
  poolSize: number | null;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
}

/** One served entry: the question + the option order presented (choice types). */
export interface ServedEntry {
  questionId: string;
  optionIds: string[];
}

export function isExamQuiz(q: ExamOptions): boolean {
  return (
    (q.timeLimitSeconds != null && q.timeLimitSeconds > 0) ||
    (q.poolSize != null && q.poolSize > 0) ||
    q.shuffleQuestions ||
    q.shuffleOptions
  );
}

/**
 * Ân hạn cho một lượt nộp bài thi tới sau hạn (H2, audit 2026-08-05).
 *
 * Đồng hồ đếm ngược sống ở CLIENT (`QuizTimerContext`) và nó tự nộp khi về 0, nên
 * một lượt nộp TRUNG THỰC luôn tới sau hạn vài giây: lệch đồng hồ máy học sinh +
 * độ trễ mạng + thời gian gói tin đi. Không có ân hạn thì chính người dùng thật
 * bị phạt, còn kẻ can thiệp client thì vẫn chỉ cần lùi 1 giây.
 */
export const EXAM_SUBMIT_GRACE_SECONDS = 120;

/**
 * Lượt làm bài đã quá hạn CHƯA (tính từ `startedAt` do SERVER ghi lúc /start).
 *
 * Trả false một cách có chủ ý ở ba trường hợp, vì không có căn cứ để phạt:
 *   - quiz không đặt giới hạn (`null` hoặc `0` — cùng nghĩa "không giới hạn",
 *     đúng như `isExamQuiz` đang hiểu);
 *   - attempt không có `startedAt` (dữ liệu cũ) — không có mốc để so;
 *   - `now` trước `startedAt` (đồng hồ server/DB lệch) — elapsed âm.
 */
export function isAttemptOverdue(
  startedAt: Date | null,
  timeLimitSeconds: number | null,
  now: Date,
): boolean {
  if (!startedAt) return false;
  if (timeLimitSeconds == null || timeLimitSeconds <= 0) return false;
  const elapsedSec = (now.getTime() - startedAt.getTime()) / 1000;
  if (elapsedSec < 0) return false;
  return elapsedSec > timeLimitSeconds + EXAM_SUBMIT_GRACE_SECONDS;
}

/** Fisher–Yates shuffle (server-side draw; the result is persisted, so reproducible). */
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Draw the served question set for one attempt: optional random pool sample,
 * optional question shuffle, optional per-question option shuffle. Only
 * end-of-lesson questions (atSeconds == null) participate.
 */
export function drawServed(
  questions: { id: string; atSeconds: number | null; options: { id: string }[] }[],
  opts: ExamOptions,
): ServedEntry[] {
  const pool = questions.filter((q) => q.atSeconds == null);
  let ordered = opts.shuffleQuestions ? shuffle(pool) : [...pool];
  if (opts.poolSize != null && opts.poolSize > 0 && opts.poolSize < ordered.length) {
    // Sample first, then the (already shuffled or not) order is preserved.
    ordered = shuffle(ordered).slice(0, opts.poolSize);
    if (!opts.shuffleQuestions) {
      // Keep the teacher's order among the sampled ones when not shuffling.
      const rank = new Map(pool.map((q, i) => [q.id, i]));
      ordered.sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
    }
  }
  return ordered.map((q) => ({
    questionId: q.id,
    optionIds: opts.shuffleOptions
      ? shuffle(q.options.map((o) => o.id))
      : q.options.map((o) => o.id),
  }));
}

/** Coerce a stored JSON value into a ServedEntry[] (defensive against bad data). */
export function parseServed(raw: unknown): ServedEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((e): e is ServedEntry => !!e && typeof (e as ServedEntry).questionId === "string")
    .map((e) => ({
      questionId: e.questionId,
      optionIds: Array.isArray(e.optionIds) ? e.optionIds : [],
    }));
}
