/**
 * Audio transcript resolution + reveal gating (D-251) — pure logic.
 *
 * Transcript text belongs to the audio FILE (`MediaAsset.transcript`) so reusing a
 * clip carries it along, and a usage may override it (`Question.data.audioTranscript`
 * for a quiz prompt, `Lesson.audioTranscript` for an AUDIO lesson). Two sources of
 * truth is a deliberate trade for override-ability; what keeps it from becoming a bug
 * is that THIS module is the only place the precedence and the reveal are decided.
 * Every reader — quiz serve, quiz submit, lesson serve, the teacher editors — calls
 * these functions rather than reimplementing the rule.
 *
 * Pure by design: no Prisma, no React, no "server-only". Do NOT import
 * `@/lib/api-helpers` here — it pulls in auth → prisma and throws at import time
 * without `DATABASE_URL` (the D-248 trap; `src/lib/quiz-audio-plays.ts` carries the
 * same warning). Use `@/lib/domain-error` if this ever needs to throw.
 */

/** When a learner may read a quiz question's transcript. */
export type TranscriptReveal = "always" | "after_submit";

export const TRANSCRIPT_REVEALS = ["always", "after_submit"] as const;

/** Shared ceiling so the schema and the editors agree on one number. */
export const TRANSCRIPT_MAX_LEN = 20000;

/** Trim to a non-empty string, or null. Non-strings are treated as absent. */
function text(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Per-usage override wins; otherwise the asset's. A blank override means "no
 * override" rather than "deliberately empty" — a teacher who clears the field
 * expects the file's transcript back, not a blank panel.
 */
export function resolveTranscript(
  usageOverride: string | null | undefined,
  assetTranscript: string | null | undefined,
): string | null {
  return text(usageOverride) ?? text(assetTranscript);
}

/** Read a quiz question's override out of its `data` JSON. */
export function readQuestionTranscript(data: unknown): string | null {
  return text((data as { audioTranscript?: unknown } | null | undefined)?.audioTranscript);
}

/**
 * Read the reveal policy off `Question.data`. Anything unrecognised — including a
 * value from a future/rolled-back option set — falls back to `after_submit`: the
 * default must fail CLOSED, so a teacher who never touched the setting gets the
 * safe behaviour rather than a leaked exam.
 */
export function resolveReveal(data: unknown): TranscriptReveal {
  const raw = (data as { audioTranscriptReveal?: unknown } | null | undefined)
    ?.audioTranscriptReveal;
  return raw === "always" ? "always" : "after_submit";
}

/**
 * The single gate. `submitted` means "this reader already holds a graded result for
 * this question" — never "the client thinks it is done". Owners/admins always see it:
 * they wrote it, and the preview would be useless without it.
 */
export function canSeeTranscript(opts: {
  reveal: TranscriptReveal;
  submitted: boolean;
  isOwnerOrAdmin: boolean;
}): boolean {
  if (opts.isOwnerOrAdmin) return true;
  return opts.reveal === "always" || opts.submitted;
}
