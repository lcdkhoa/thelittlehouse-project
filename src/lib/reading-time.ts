/**
 * Reading-time estimation for reading lessons.
 *
 * Uses a conservative ~200 words-per-minute baseline. Research on silent adult
 * reading puts the mean around 238 wpm (Brysbaert, 2019), but learning content
 * is read for comprehension (re-reading, note-taking), so 200 wpm is the common
 * industry default for educational material and avoids under-estimating.
 */
export const WORDS_PER_MINUTE = 200;

/** Count words in a plain-text string (whitespace-delimited). */
export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

/**
 * Estimate minutes to read `words` at `wpm`. Returns 0 for empty content, and
 * otherwise at least 1 minute (anything readable takes a moment).
 */
export function estimateReadingMinutes(words: number, wpm: number = WORDS_PER_MINUTE): number {
  if (words <= 0) return 0;
  return Math.max(1, Math.round(words / wpm));
}
