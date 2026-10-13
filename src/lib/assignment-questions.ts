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
