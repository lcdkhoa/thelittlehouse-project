/**
 * Answer matching for *typed* answers that may carry LaTeX math (D-183).
 *
 * Quiz text fields (prompts, options, blanks, pairs, classification labels/cards)
 * store math inline as `$…$` / `$$…$$` and render through `MathText`. A FILL_BLANK
 * is the only type where the learner *types* the answer, so its grading has to
 * compare two hand-authored LaTeX strings — and `\frac{1}{2}`, `\dfrac{1}{2}` and
 * `\frac12` are the same answer. This module owns that comparison.
 *
 * Normalization is deliberately *moderate*: whitespace, spacing macros, the
 * `\dfrac`/`\tfrac` aliases, `\left`/`\right` sizing and redundant single-token
 * braces are collapsed — but nothing is evaluated (no CAS), and math stays
 * case-sensitive (`x` ≠ `X`). Teachers can still add accepted variants per blank
 * for anything normalization cannot reconcile.
 *
 * Pure module by design: no "server-only", no React, no KaTeX — imported by the
 * grading libs (`quiz-grade.ts`, `group-question.ts`), the API routes and the
 * player alike.
 */

/** True when the string carries at least one `$` (i.e. an authored math run). */
export function containsMath(s: string | null | undefined): boolean {
  return !!s && s.includes("$");
}

/** LaTeX spacing macros that carry no meaning for an answer comparison. */
const SPACING_MACROS = /\\(?:qquad|quad|thinspace|enspace|[,;:!> ])/g;

/** Strip surrounding `$…$` / `$$…$$` delimiters (and any stray `$`). */
function stripDelimiters(s: string): string {
  return s.replace(/\$/g, "");
}

/**
 * Canonical form of a LaTeX answer. Case is preserved — in math `x` and `X` are
 * different variables.
 */
export function normalizeMathAnswer(s: string): string {
  let out = stripDelimiters(s)
    .replace(SPACING_MACROS, "")
    .replace(/\\(?:left|right)(?![a-zA-Z])/g, "")
    .replace(/\\[dt]frac(?![a-zA-Z])/g, "\\frac")
    .replace(/\s+/g, "");
  // `x^{2}` → `x^2`, `\frac{1}{2}` → `\frac12`: braces around a single token are
  // redundant. Loop because unwrapping can expose a newly-single group.
  for (let i = 0; i < 4; i++) {
    const next = out.replace(/\{([A-Za-z0-9])\}/g, "$1");
    if (next === out) break;
    out = next;
  }
  return out;
}

/** Canonical form of a plain-text answer: trimmed, case-insensitive (unchanged). */
export function normalizeTextAnswer(s: string): string {
  return s.trim().toLowerCase();
}

/**
 * Does a learner's typed answer match one accepted answer?
 *
 * Math on *either* side switches the comparison to LaTeX normalization — the
 * learner's mathfield emits raw LaTeX (no `$`), while the teacher's answer is
 * stored wrapped, so the two sides are rarely delimited alike.
 */
export function answerMatches(accept: string, given: string): boolean {
  if (given.trim() === "") return false;
  if (containsMath(accept) || containsMath(given)) {
    return normalizeMathAnswer(accept) === normalizeMathAnswer(given);
  }
  return normalizeTextAnswer(accept) === normalizeTextAnswer(given);
}

/**
 * Split a comma/semicolon-separated list while ignoring separators that sit
 * inside a math run — `$P(1,2)$` is one item, not two. Used by the CLASSIFICATION
 * editor, whose per-category answers are authored as one comma-separated field.
 */
export function splitOutsideMath(raw: string): string[] {
  const out: string[] = [];
  let buf = "";
  let inMath = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    // An escaped dollar (`\$`) is a literal, not a delimiter.
    if (ch === "$" && raw[i - 1] !== "\\") {
      inMath = !inMath;
      buf += ch;
      continue;
    }
    if (!inMath && (ch === "," || ch === ";")) {
      out.push(buf);
      buf = "";
      continue;
    }
    buf += ch;
  }
  out.push(buf);
  return out.map((s) => s.trim()).filter((s) => s !== "");
}
