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
