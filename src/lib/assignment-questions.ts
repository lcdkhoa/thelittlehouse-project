/**
 * Multi-question writing assignments (D-256) — pure helpers.
 *
 * An ASSIGNMENT lesson may carry a list of writing questions in
 * `Assignment.questions`. `null`/`[]` means the legacy single free-form box, and
 * that path is untouched.
 *
 * Everything here is logic that fails *quietly* when wrong, so it lives in one
 * place: word counting, reading a submission body in BOTH shapes (a bare doc
 * from before this feature vs. the per-question map), stripping answer keys out
 * of anything sent to a learner, and deciding whether the hints are unlocked.
 *
 * Pure by design: no "server-only", no Prisma, no React — routes and components
 * both import it.
 */

export const ASSIGNMENT_INPUT_KINDS = ["SHORT", "LONG"] as const;
export type AssignmentQuestionInputKind = (typeof ASSIGNMENT_INPUT_KINDS)[number];

/** Ceiling on questions per assignment — mirrors the zod `.max()` in validation.ts. */
export const MAX_ASSIGNMENT_QUESTIONS = 20;

export interface AssignmentQuestion {
  /** Stable for the question's whole life: it keys the R2 answer body AND the score. */
  id: string;
  prompt: string;
  inputKind: AssignmentQuestionInputKind;
  minWords?: number;
  maxWords?: number;
  maxPoints: number;
  /** Sample answer. NEVER send to a learner before the hints unlock. */
  sample?: string;
  /** Explanation. Same secrecy rule as `sample`. */
  explanation?: string;
}

/** What a learner is allowed to see — answer key removed. */
export type PublicAssignmentQuestion = Omit<AssignmentQuestion, "sample" | "explanation">;

/** Read the `Assignment.questions` Json column defensively. */
export function parseQuestions(raw: unknown): AssignmentQuestion[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const out: AssignmentQuestion[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const q = item as Partial<AssignmentQuestion>;
    if (typeof q.id !== "string" || !q.id) continue;
    if (typeof q.prompt !== "string") continue;
    out.push({
      id: q.id,
      prompt: q.prompt,
      inputKind: q.inputKind === "LONG" ? "LONG" : "SHORT",
      minWords: typeof q.minWords === "number" ? q.minWords : undefined,
      maxWords: typeof q.maxWords === "number" ? q.maxWords : undefined,
      maxPoints: typeof q.maxPoints === "number" ? q.maxPoints : 0,
      sample: typeof q.sample === "string" ? q.sample : undefined,
      explanation: typeof q.explanation === "string" ? q.explanation : undefined,
    });
  }
  return out.length > 0 ? out : null;
}

/**
 * Strip `sample`/`explanation`. Returns null when the assignment has no
 * questions (the legacy single-box path).
 *
 * Fields are listed explicitly rather than destructure-rest on purpose: a future
 * secret field then does NOT leak to the client by default.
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
    maxPoints: q.maxPoints,
  }));
}

export function questionPointsSum(qs: AssignmentQuestion[]): number {
  return qs.reduce((acc, q) => acc + (q.maxPoints || 0), 0);
}

/**
 * Count words. Only tokens carrying at least one letter or digit count, so a
 * lone punctuation mark is not a word. `\p{L}` covers Vietnamese diacritics.
 *
 * Display only — this never affects a grade and never blocks a submission.
 */
export function countWords(text: string): number {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return 0;
  return normalized.split(" ").filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

/** Flatten a ProseMirror doc to plain text for word counting. */
export function docToPlainText(doc: unknown): string {
  const parts: string[] = [];
  const walk = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    const n = node as { text?: unknown; content?: unknown };
    if (typeof n.text === "string") parts.push(n.text);
    if (Array.isArray(n.content)) {
      for (const child of n.content) walk(child);
      // Block boundary: without this space the last word of one paragraph fuses
      // with the first word of the next and the count comes up short.
      parts.push(" ");
    }
  };
  walk(doc);
  return parts.join("");
}

/** Word count of one answer — accepts a string (SHORT) or a doc (LONG). */
export function answerWordCount(value: unknown): number {
  if (value == null) return 0;
  if (typeof value === "string") return countWords(value);
  return countWords(docToPlainText(value));
}

export function answerHasContent(value: unknown): boolean {
  return answerWordCount(value) > 0;
}

export interface SubmissionAnswers {
  /** Legacy body: one free-form doc (submissions from before D-256). */
  legacyDoc: unknown | null;
  /** Per-question answers, keyed by `AssignmentQuestion.id`. */
  answers: Record<string, unknown>;
}

/**
 * Read a submission body out of R2, accepting BOTH shapes:
 *   - `{ answers: {...} }` → the per-question body (D-256)
 *   - a bare ProseMirror doc → a legacy free-form body, kept in `legacyDoc`
 * That is what makes this feature migration-free for existing submissions.
 */
export function readAnswers(content: unknown): SubmissionAnswers {
  if (content && typeof content === "object" && !Array.isArray(content) && "answers" in content) {
    const raw = (content as { answers?: unknown }).answers;
    const usable = !!raw && typeof raw === "object" && !Array.isArray(raw);
    return { legacyDoc: null, answers: usable ? (raw as Record<string, unknown>) : {} };
  }
  return { legacyDoc: content ?? null, answers: {} };
}

export function buildAnswersPayload(answers: Record<string, unknown>): {
  answers: Record<string, unknown>;
} {
  return { answers };
}

/**
 * Answers whose question no longer exists — the teacher edited or deleted a
 * question after a student had submitted. Callers MUST surface these with a
 * "question was removed" label; swallowing them loses a student's work.
 */
export function orphanAnswerIds(
  qs: AssignmentQuestion[] | null,
  answers: Record<string, unknown>,
): string[] {
  const known = new Set((qs ?? []).map((q) => q.id));
  return Object.keys(answers).filter((id) => !known.has(id) && answerHasContent(answers[id]));
}

/**
 * Hints unlock when the viewer is a teacher/co-teacher/admin, OR the student has
 * submitted, OR submissions are closed for good (past `dueAt` with late work
 * refused) — once nobody can submit there is nothing left to protect, so let
 * that student learn from the answer.
 *
 * Every server path MUST clear this before sending `sample`/`explanation`.
 */
export function hintsUnlocked(opts: {
  isTeacher: boolean;
  hasSubmission: boolean;
  dueAt: Date | null;
  allowLate: boolean;
  now: Date;
}): boolean {
  if (opts.isTeacher) return true;
  if (opts.hasSubmission) return true;
  return opts.dueAt != null && !opts.allowLate && opts.now > opts.dueAt;
}
