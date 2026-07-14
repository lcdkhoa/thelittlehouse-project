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

/** A snippet of `text` centered on `matchIndex`, with the range to emphasize. */
function buildSnippet(
  text: string,
  matchIndex: number,
  matchLength: number,
): { snippet: string; highlight: { start: number; length: number } } {
  const start = Math.max(0, matchIndex - Math.floor((SNIPPET_LENGTH - matchLength) / 2));
  const end = Math.min(text.length, start + SNIPPET_LENGTH);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < text.length ? "…" : "";

  return {
    snippet: `${prefix}${text.slice(start, end)}${suffix}`,
    highlight: { start: matchIndex - start + prefix.length, length: matchLength },
  };
}

/** Rank: section title (3) > group title (2) > body text (1). */
export function searchHelp(
  entries: HelpSearchEntry[],
  query: string,
  locale: "en" | "vi",
  limit = 8,
): HelpSearchResult[] {
  const needle = normalize(query.trim());
  if (needle.length < MIN_QUERY_LENGTH) return [];

  const scored: { score: number; result: HelpSearchResult }[] = [];

  for (const entry of entries) {
    if (entry.locale !== locale) continue;

    const inSectionTitle = normalize(entry.sectionTitle).indexOf(needle);
    const inGroupTitle = normalize(entry.groupTitle).indexOf(needle);
    const inText = normalize(entry.text).indexOf(needle);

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
        ? { ...base, ...buildSnippet(entry.text, inText, needle.length) }
        : { ...base, snippet: entry.text.slice(0, SNIPPET_LENGTH), highlight: null };

    scored.push({ score, result });
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.result);
}
