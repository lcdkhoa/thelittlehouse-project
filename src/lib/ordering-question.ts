/**
 * ORDERING question (D-254) — shared pure helpers.
 *
 * An ORDERING question gives the learner a set of sentences, shuffled, and a column of
 * numbered slots; they drag each sentence into its correct position. The whole
 * configuration lives in `Question.data.ordering` (same pattern as
 * FILL_BLANK/MATCHING/CLASSIFICATION; no new tables), and the **array order IS the answer
 * key** — `items[0]` belongs in slot 1.
 *
 * The wire format copies MATCHING, not CLASSIFICATION: `answers[qid][i]` is the *text* the
 * learner placed in slot `i`, and grading compares by text at that index. Grading by item
 * **id** was rejected because `cid()` in QuizEditor is a monotonic counter
 * (QuizEditor.tsx:200-201), so ids come out in authored order and shipping them would hand
 * the learner the answer key.
 *
 * Because grading is by text, two items may never carry the same text —
 * `duplicateItemTexts` is what validation uses to enforce that.
 *
 * Pure module by design: no "server-only", no Prisma, no React — importable from routes,
 * client components and scripts alike.
 */

import { answerMatches } from "@/lib/math-answer";

/** Full authoring payload stored at `Question.data.ordering` (items in CORRECT order). */
export interface OrderingData {
  /** The sentences, in the correct order. The array order is the answer key. */
  items: string[];
  /** true = per-slot partial credit; false = all-or-nothing. */
  partialCredit: boolean;
}

/**
 * Answer-key-stripped shape served to learners: the same texts, shuffled.
 *
 * The field name deliberately matches `OrderingData.items` so one renderer handles both the
 * learner payload and the owner-preview payload (which arrives unstripped — the quiz GET
 * route returns early for an owner at `quiz/route.ts:132`, before the per-type strip).
 * `OrderingField` therefore shuffles again on mount; see the design doc §3.2.
 */
export interface PublicOrderingData {
  items: string[];
  partialCredit: boolean;
}

/** Fisher–Yates shuffle. */
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Strip the answer key from an ORDERING payload for serving to learners.
 *
 * For this type "stripping" IS shuffling: the order is the entire answer key, so serving
 * the authored order would leak it in DevTools regardless of what the UI draws.
 *
 * A shuffle can coincidentally reproduce the authored order (1/n!, so 50% at the n=2 floor).
 * That is deliberately not guarded: it makes one attempt easy, it does not expose anything,
 * and MATCHING's shuffle has the same property.
 */
export function stripOrdering(o: OrderingData): PublicOrderingData {
  return { items: shuffle(o.items), partialCredit: o.partialCredit };
}

/**
 * Split the authoring textarea into items: ONE PER LINE, trimmed, blank lines dropped.
 *
 * Newline (not comma) is the separator on purpose. The CLASSIFICATION editor splits on `,`
 * and `;` via `splitOutsideMath`, which tears a sentence containing a comma into two cards
 * — the exact defect this type exists to avoid.
 *
 * Handles `\r\n` so a paste from Word (the expected authoring route) is not left with
 * trailing carriage returns, and drops blank lines so double-spaced prose pastes cleanly.
 */
export function splitOrderingLines(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s !== "");
}

/**
 * Items whose text collides with an earlier item under `answerMatches` — the same matcher
 * the grader uses, so "flagged as duplicate" and "graded as correct" can never disagree.
 *
 * Strict from day one, unlike `duplicateRightTexts` (matching-question.ts:104-108), which
 * spares pre-existing duplicates so teachers can still edit old MATCHING questions.
 * ORDERING is brand new: there is no legacy data to protect.
 */
export function duplicateItemTexts(items: string[]): string[] {
  const bad: string[] = [];
  items.forEach((item, i) => {
    const clashesEarlier = items.slice(0, i).some((e) => answerMatches(e, item));
    if (clashesEarlier && !bad.some((b) => answerMatches(b, item))) bad.push(item);
  });
  return bad;
}
