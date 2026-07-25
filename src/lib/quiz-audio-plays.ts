/**
 * Audio play budget for a quiz question (D-250) — pure logic.
 *
 * `Question.data.audioMaxPlays` = how many times a learner may START playing that
 * question's audio. 0 / absent = unlimited, which is where every audio question
 * authored before D-250 lands, so their behaviour is unchanged.
 *
 * Pure by design: no Prisma, no React, no "server-only" — shared by the play-grant
 * route (server) and the player (client). Do NOT import `@/lib/api-helpers` here:
 * it pulls in auth → prisma and throws at import time without `DATABASE_URL`, which
 * is what broke the pure parser's tests in D-248. Use `@/lib/domain-error` if this
 * module ever needs an error type.
 */

/** Hard ceiling: past ~10 plays a limit is meaningless, so the UI and API stop there. */
export const AUDIO_MAX_PLAYS_LIMIT = 10;

/**
 * Ceiling on the per-play timestamp array (D-251). Two above the max budget so a
 * teacher who allows 10 plays still sees the whole run plus the first couple of
 * over-limit attempts. It is a hard requirement, not a nicety: the grant route
 * increments `plays` BEFORE checking the ceiling and never rolls back, so a learner
 * hammering the button past exhaustion would otherwise grow this array under only a
 * 60/min rate limit. `plays` itself stays uncapped — its excess over maxPlays is
 * the "kept trying after running out" signal the report shows.
 */
export const PLAY_TIMELINE_CAP = AUDIO_MAX_PLAYS_LIMIT + 2;

/** Read the configured budget off `Question.data`. Returns 0 when unlimited. */
export function resolveAudioMaxPlays(data: unknown): number {
  const raw = (data as { audioMaxPlays?: unknown } | null | undefined)?.audioMaxPlays;
  if (typeof raw !== "number" || !Number.isFinite(raw)) return 0;
  const n = Math.floor(raw);
  if (n <= 0) return 0;
  return Math.min(n, AUDIO_MAX_PLAYS_LIMIT);
}

/**
 * The budget's scope key. An exam quiz has a `QuizAttempt`, so each retry gets its
 * own budget; a plain quiz creates no attempt ⇒ "" ⇒ the budget is counted for the
 * lifetime of that question.
 *
 * Deliberately the EMPTY STRING and never NULL: Postgres treats every NULL as
 * distinct inside a unique index, so a NULL key would let the upsert create
 * duplicate rows and quietly hand out unlimited plays.
 */
export function attemptKeyOf(attemptId: string | null | undefined): string {
  return attemptId ?? "";
}

/** Plays left; `null` means unlimited. Never negative. */
export function remainingPlays(maxPlays: number, playsUsed: number): number | null {
  if (maxPlays <= 0) return null;
  return Math.max(0, maxPlays - playsUsed);
}

/** May the learner start another play? */
export function hasPlaysLeft(maxPlays: number, playsUsed: number): boolean {
  const left = remainingPlays(maxPlays, playsUsed);
  return left === null || left > 0;
}
