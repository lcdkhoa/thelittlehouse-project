/**
 * CLASSIFICATION drag-and-drop question (D-175) — shared pure helpers.
 *
 * A CLASSIFICATION question asks the learner to drag each card into the correct
 * category bin. The whole configuration (categories + cards + the answer key =
 * each card's correct category) lives in `Question.data.classification` (same
 * pattern as FILL_BLANK/MATCHING/CHART; no new tables). This module owns:
 *   - the `ClassificationData` payload types (authoring shape, zod-validated in
 *     `src/lib/validation.ts`),
 *   - `stripClassification` → the public shape served to learners (answer key
 *     removed, cards shuffled),
 *   - the answer wire format (`answers[qid][i]` = a JSON-encoded placement) +
 *     parser,
 *   - `gradeClassification` → the pure server-side grading function.
 *
 * Pure module by design: no "server-only", no Prisma — importable from routes,
 * client components (types), and test scripts alike.
 */

/** Mirrors the Prisma `QuizMediaKind` enum (IMAGE | VIDEO). */
export type MediaKind = "IMAGE" | "VIDEO";

export interface ClassificationCategory {
  /** Stable id referenced by cards' `categoryId` and by the answer wire. */
  id: string;
  label: string;
}

export interface ClassificationCard {
  /** Stable id referenced by the answer wire. */
  id: string;
  /** Card face text (e.g. "152 cm"). Optional when the card carries media. */
  text?: string;
  mediaUrl?: string | null;
  mediaKind?: MediaKind | null;
  /** Answer key: the category this card belongs to. */
  categoryId: string;
}

/** Full authoring payload stored at `Question.data.classification` (answer key included). */
export interface ClassificationData {
  categories: ClassificationCategory[];
  cards: ClassificationCard[];
  /** true = per-card partial credit; false = all-or-nothing. */
  partialCredit: boolean;
}

/** A card as served to learners — no `categoryId` (the answer key). */
export interface PublicClassificationCard {
  id: string;
  text?: string;
  mediaUrl?: string | null;
  mediaKind?: MediaKind | null;
}

/** Answer-key-stripped shape served to learners (cards shuffled, no categoryId). */
export interface PublicClassificationData {
  categories: ClassificationCategory[];
  cards: PublicClassificationCard[];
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

/** Strip the answer key from a CLASSIFICATION payload for serving to learners. */
export function stripClassification(c: ClassificationData): PublicClassificationData {
  return {
    categories: c.categories.map((cat) => ({ id: cat.id, label: cat.label })),
    cards: shuffle(
      c.cards.map((card) => ({
        id: card.id,
        ...(card.text != null ? { text: card.text } : {}),
        ...(card.mediaUrl ? { mediaUrl: card.mediaUrl, mediaKind: card.mediaKind ?? null } : {}),
      })),
    ),
    partialCredit: c.partialCredit,
  };
}

// ─── Answer wire format ────────────────────────────────────────────────────────
// `quizSubmitSchema` stays `answers: Record<questionId, string[]>` — for
// CLASSIFICATION, each entry is a JSON-encoded placement {"card":id,"cat":id}.
// Unplaced cards are simply omitted from the array.

export interface ClassificationPlacement {
  card: string;
  cat: string;
}

/** Encode one placement for the wire (used by the player). */
export function encodeClassificationPlacement(cardId: string, categoryId: string): string {
  return JSON.stringify({ card: cardId, cat: categoryId });
}

/** Parse one wire entry defensively — malformed ⇒ null (ignored when grading). */
export function parseClassificationPlacement(raw: string): ClassificationPlacement | null {
  try {
    const v = JSON.parse(raw) as unknown;
    if (!v || typeof v !== "object" || Array.isArray(v)) return null;
    const o = v as Record<string, unknown>;
    if (typeof o.card !== "string" || typeof o.cat !== "string") return null;
    return { card: o.card, cat: o.cat };
  } catch {
    return null;
  }
}

/** Build the placement map (cardId → chosen categoryId) from the wire answers. */
export function parseClassificationAnswers(givenRaw: string[]): Map<string, string> {
  const placed = new Map<string, string>();
  for (const raw of givenRaw) {
    const p = parseClassificationPlacement(raw);
    if (p) placed.set(p.card, p.cat);
  }
  return placed;
}

// ─── Grading ──────────────────────────────────────────────────────────────────

export interface ClassificationGradeResult {
  correctCards: number;
  totalCards: number;
  /** Every card placed in its correct category. */
  correct: boolean;
  /** Fraction of points earned (respects partialCredit). */
  fraction: number;
}

/**
 * Grade a CLASSIFICATION answer. The gradable unit is a card: correct iff it was
 * placed in its answer-key category. Partial credit awards per correct card.
 */
export function gradeClassification(
  c: ClassificationData,
  givenRaw: string[],
): ClassificationGradeResult {
  const placed = parseClassificationAnswers(givenRaw);
  const total = c.cards.length;
  let correctCards = 0;
  for (const card of c.cards) {
    if (placed.get(card.id) === card.categoryId) correctCards += 1;
  }
  const correct = total > 0 && correctCards === total;
  const fraction = total === 0 ? 0 : c.partialCredit ? correctCards / total : correct ? 1 : 0;
  return { correctCards, totalCards: total, correct, fraction };
}
