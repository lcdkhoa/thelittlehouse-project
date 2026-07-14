import type { HelpSearchEntry } from "./help-content";

export interface HelpSearchResult {
  slug: string;
  sectionId: string;
  groupTitle: string;
  sectionTitle: string;
  snippet: string;
  /** Range inside `snippet` to emphasize. Null when the match was in a title. */
  highlight: { start: number; length: number } | null;
}

const SNIPPET_LENGTH = 120;
const MIN_QUERY_LENGTH = 2;

/**
 * Case- and diacritic-insensitive fold, so `chung chi` finds "Chứng chỉ".
 *
 * Done per character on purpose: each Vietnamese letter folds to exactly one
 * ASCII letter, so the result has the same length as the input and a match
 * index maps straight back onto the original string for highlighting. `đ` has
 * no NFD decomposition, so it is folded explicitly.
 */
export function normalize(input: string): string {
  let out = "";
  for (const char of input) {
    const stripped = char.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const folded = stripped === "đ" || stripped === "Đ" ? "d" : stripped;
    out += (folded || char).toLowerCase();
  }
  return out;
}

/**
 * A snippet of `text` centered on `matchIndex`, with the range to emphasize.
 *
 * When the match itself is longer than `SNIPPET_LENGTH` (a pasted sentence, say),
 * centering it would need a *negative* amount of padding — clamp that padding to
 * zero so the snippet always starts at or before `matchIndex`, and clamp the
 * highlighted length to how much of the match the window can actually show, so
 * `highlight.start` is never negative and `snippet.slice(start, start + length)`
 * is always a prefix of the matched text.
 */
function buildSnippet(
  text: string,
  matchIndex: number,
  matchLength: number,
): { snippet: string; highlight: { start: number; length: number } } {
  const padding = Math.max(0, Math.floor((SNIPPET_LENGTH - matchLength) / 2));
  const start = Math.max(0, matchIndex - padding);
  const end = Math.min(text.length, start + SNIPPET_LENGTH);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < text.length ? "…" : "";

  return {
    snippet: `${prefix}${text.slice(start, end)}${suffix}`,
    highlight: {
      start: matchIndex - start + prefix.length,
      length: Math.min(matchLength, end - matchIndex),
    },
  };
}

/** Rank: section title (3) > group title (2) > body text (1). */
export function searchHelp(
  entries: HelpSearchEntry[],
  query: string,
  locale: "en" | "vi",
  limit = 8,
): HelpSearchResult[] {
  // normalize()'s length-preservation only holds character-by-character for NFC
  // input (a standalone combining mark, as in NFD, falls through unstripped and
  // un-mapped). Fold both the query and every entry's text to NFC here, and reuse
  // that same NFC string for the fold *and* the snippet slice below, so a match
  // index found in normalized space always lands on the right characters.
  const needle = normalize(query.trim().normalize("NFC"));
  if (needle.length < MIN_QUERY_LENGTH) return [];

  const scored: { score: number; result: HelpSearchResult }[] = [];

  for (const entry of entries) {
    if (entry.locale !== locale) continue;

    const text = entry.text.normalize("NFC");
    const sectionTitle = entry.sectionTitle.normalize("NFC");
    const groupTitle = entry.groupTitle.normalize("NFC");

    const inSectionTitle = normalize(sectionTitle).indexOf(needle);
    const inGroupTitle = normalize(groupTitle).indexOf(needle);
    const inText = normalize(text).indexOf(needle);

    let score = 0;
    if (inSectionTitle !== -1) score = 3;
    else if (inGroupTitle !== -1) score = 2;
    else if (inText !== -1) score = 1;
    if (score === 0) continue;

    const base = {
      slug: entry.slug,
      sectionId: entry.sectionId,
      groupTitle: entry.groupTitle,
      sectionTitle: entry.sectionTitle,
    };

    const result: HelpSearchResult =
      score === 1
        ? { ...base, ...buildSnippet(text, inText, needle.length) }
        : { ...base, snippet: text.slice(0, SNIPPET_LENGTH), highlight: null };

    scored.push({ score, result });
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.result);
}
