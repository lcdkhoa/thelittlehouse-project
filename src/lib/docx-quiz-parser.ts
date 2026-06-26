import "server-only";

import mammoth from "mammoth";
import { parse as parseHtml, type HTMLElement } from "node-html-parser";
import { QUESTION_TYPES } from "@/lib/validation";

/**
 * docx → quiz parser.
 *
 * Teachers author multiple-choice quizzes in Word and import them into the quiz
 * builder instead of retyping. The expected template (see docs / the import
 * dialog hint) is intentionally close to how teachers already write tests:
 *
 *   Câu 1: <question prompt>            ← "Câu N:" / "Question N:" / "Q N." …
 *   A. <option>                         ← letter + "." or ")"
 *   B. <option>
 *   C. <option>
 *   D. <option>
 *   Giải thích: <optional explanation>  ← "Giải thích:" / "Explanation:"
 *
 *   … more questions …
 *
 *   ĐÁP ÁN / Answer key                 ← a table mapping "Câu N → letter(s)"
 *   ┌──────┬────────┐
 *   │ Câu  │ Đáp án │
 *   │ Câu 1│ B      │
 *   │ Câu 2│ C, D   │  ← multiple correct → MULTIPLE_CHOICE
 *   └──────┴────────┘
 *
 * The correct answer can be marked **two ways** (inline takes precedence over the
 * table per-question; a disagreement is surfaced as a warning):
 *   1. Inline   — the correct option is **bold** or prefixed with `*` / `✓`.
 *   2. Answer key table — the "ĐÁP ÁN" table at the end.
 *
 * Question type is inferred: 1 correct → SINGLE_CHOICE, >1 → MULTIPLE_CHOICE,
 * options literally "Đúng"/"Sai"/"True"/"False" → TRUE_FALSE.
 *
 * SECURITY: this never trusts the file's structure. mammoth parses the .docx zip
 * with its own SAX reader (no external-entity / XXE resolution), and the byte/size
 * gate lives in the route. The parser only ever returns plain strings + booleans;
 * it writes nothing. Output is reviewed by the teacher before any DB write.
 *
 * Future types (fill-in-blank, matching) are NOT produced here — they don't yet
 * exist in QUESTION_TYPES / the schema. The template + structure leave room for
 * them; wire them in when those types land system-wide.
 */

export type ParsedOption = { text: string; isCorrect: boolean };

export type ParsedQuestion = {
  prompt: string;
  type: (typeof QUESTION_TYPES)[number];
  points: number;
  explanation: string;
  options: ParsedOption[];
};

/**
 * A warning is a structured code + params so the client can localize it
 * (`teach.quiz.import.warn.<code>`). The parser stays locale-agnostic.
 */
export type ParseWarning = { code: string; params?: Record<string, string | number> };

export type ParsedQuiz = {
  questions: ParsedQuestion[];
  warnings: ParseWarning[];
};

// ─── Patterns ─────────────────────────────────────────────────────────────────
// "Câu 1:", "Câu hỏi 1.", "Question 1)", "Q1:", "Bài 1:"
const QUESTION_RE = /^\s*(?:câu(?:\s*hỏi)?|question|q|bài)\s*(\d+)\s*[:.)]\s*(.*)$/i;
// "A. text", "B) text", optionally prefixed by a correctness marker.
const OPTION_RE = /^\s*[*✓✔]?\s*([A-Za-z])\s*[.)]\s*(.+)$/;
const EXPLANATION_RE = /^\s*(?:giải thích|giai thich|explanation|hướng dẫn)\s*[:.]\s*(.*)$/i;
// "(2 điểm)", "(1 point)", "[3 pts]" anywhere in the prompt.
const POINTS_RE = /[([]\s*(\d+)\s*(?:điểm|diem|point|pts?|đ)\b[^)\]]*[)\]]/i;
// Inline correctness prefix on an option line.
const MARKER_PREFIX_RE = /^\s*[*✓✔]/;
// Heading that begins the answer-key region.
const ANSWER_HEADING_RE = /đáp\s*án|answer\s*key/i;

const TRUE_WORDS = new Set(["đúng", "dung", "true", "t", "yes", "có", "co"]);
const FALSE_WORDS = new Set(["sai", "false", "f", "no", "không", "khong"]);

function letterToIndex(letter: string): number {
  return letter.trim().toUpperCase().charCodeAt(0) - 65; // 'A' → 0
}

function normalize(s: string): string {
  // collapse whitespace; mammoth can emit NBSP / stray newlines
  return s.replace(/[\u00A0\u200B\uFEFF]/g, " ").replace(/\s+/g, " ").trim();
}

// A flattened, in-order view of the document: each line carries whether it was
// (mostly) bold, so inline answer marking survives the HTML round-trip.
type Line = { text: string; bold: boolean };

/**
 * Pull text lines + tables from mammoth's HTML in document order. We only look at
 * top-level block elements (mammoth emits a flat `<p>`/`<table>`/`<ol>` stream).
 */
function extractBlocks(root: HTMLElement): { lines: Line[]; tables: string[][][] } {
  const lines: Line[] = [];
  const tables: string[][][] = [];

  const pushLine = (el: HTMLElement) => {
    const text = normalize(el.text);
    if (!text) return;
    // "bold" = the strong-wrapped text covers most of the line. This is how we
    // detect an inline-marked correct option without trusting exact styling.
    const strongText = el
      .querySelectorAll("strong, b")
      .map((s) => s.text)
      .join("");
    const strongLen = strongText.replace(/\s/g, "").length;
    const totalLen = el.text.replace(/\s/g, "").length;
    const bold = totalLen > 0 && strongLen >= 0.6 * totalLen;
    lines.push({ text, bold });
  };

  for (const node of root.childNodes) {
    const el = node as HTMLElement;
    const tag = el.tagName?.toUpperCase?.();
    if (!tag) continue;
    if (tag === "TABLE") {
      const rows = el.querySelectorAll("tr").map((tr) =>
        tr.querySelectorAll("td, th").map((td) => normalize(td.text)),
      );
      tables.push(rows);
    } else if (tag === "OL" || tag === "UL") {
      for (const li of el.querySelectorAll("li")) pushLine(li);
    } else {
      // p, h1–h6, div, …
      pushLine(el);
    }
  }
  return { lines, tables };
}

type RawAnswer = { letters: number[]; trueFalse: boolean | null; ambiguous: boolean };

/**
 * Parse one answer-key cell value: "B", "B, D", "B và D", "D (hoặc B)",
 * "Đúng"/"Sai". Ambiguous values ("hoặc"/"or"/"/") keep only the first letter
 * and flag `ambiguous` so the importer can warn the teacher.
 */
function parseAnswerValue(raw: string): RawAnswer {
  const v = normalize(raw);
  const lower = v.toLowerCase();
  if (TRUE_WORDS.has(lower)) return { letters: [], trueFalse: true, ambiguous: false };
  if (FALSE_WORDS.has(lower)) return { letters: [], trueFalse: false, ambiguous: false };

  const ambiguous = /\b(hoặc|hoac|or)\b|\//i.test(v);
  // Standalone option letters A–H (avoid matching letters inside words).
  const found = v.match(/(?:^|[^A-Za-z])([A-Ha-h])(?![A-Za-z])/g) ?? [];
  let letters = found.map((m) => letterToIndex(m.replace(/[^A-Za-z]/g, "")));
  letters = [...new Set(letters)];
  if (ambiguous) letters = letters.slice(0, 1);
  return { letters, trueFalse: null, ambiguous };
}

/**
 * Read every answer-key table into a map of question number → answer value.
 * Handles both 2-column tables and the common 3-pair layout
 * (`Câu | Đáp án | Câu | Đáp án | Câu | Đáp án`) by scanning cells in order:
 * a "Câu N" cell sets the pending number, the next non-empty cell is its answer.
 */
function parseAnswerKey(tables: string[][][]): Map<number, RawAnswer> {
  const map = new Map<number, RawAnswer>();
  for (const rows of tables) {
    for (const row of rows) {
      let pending: number | null = null;
      for (const cell of row) {
        const m = cell.match(/câu\s*(\d+)/i);
        if (m) {
          pending = Number(m[1]);
          // Same cell may also hold the answer: "Câu 1: B"
          const inline = cell.replace(/câu\s*\d+\s*[:.)-]?\s*/i, "").trim();
          if (inline) {
            map.set(pending, parseAnswerValue(inline));
            pending = null;
          }
          continue;
        }
        // Header cells like "Câu" / "Đáp án" carry no number → skip.
        if (/^(câu|đáp\s*án|answer|stt|no\.?)$/i.test(cell.trim())) continue;
        if (pending != null && cell.trim()) {
          map.set(pending, parseAnswerValue(cell));
          pending = null;
        }
      }
    }
  }
  return map;
}

type DraftQuestion = {
  number: number;
  prompt: string;
  points: number;
  explanation: string;
  options: { letter: number; text: string; bold: boolean; prefixMarked: boolean }[];
};

function isTrueFalseOptions(opts: DraftQuestion["options"]): boolean {
  if (opts.length !== 2) return false;
  const texts = opts.map((o) => o.text.toLowerCase());
  const hasTrue = texts.some((t) => TRUE_WORDS.has(t));
  const hasFalse = texts.some((t) => FALSE_WORDS.has(t));
  return hasTrue && hasFalse;
}

/**
 * Parse a .docx buffer into a reviewable quiz draft. Throws only on a totally
 * unreadable file (mammoth error); a structurally-empty doc returns
 * `{ questions: [], warnings: [{ code: "noQuestions" }] }`.
 */
export async function parseDocxQuiz(buffer: Buffer): Promise<ParsedQuiz> {
  const { value: html } = await mammoth.convertToHtml({ buffer });
  const root = parseHtml(html);
  const { lines, tables } = extractBlocks(root);
  const answerKey = parseAnswerKey(tables);

  const drafts: DraftQuestion[] = [];
  let current: DraftQuestion | null = null;
  let inAnswerRegion = false;

  for (const line of lines) {
    // Once we reach the "ĐÁP ÁN" heading, stop collecting questions/options so a
    // prose answer key can't be misread as new questions.
    if (ANSWER_HEADING_RE.test(line.text) && !QUESTION_RE.test(line.text)) {
      inAnswerRegion = true;
      continue;
    }
    if (inAnswerRegion) continue;

    const qm = line.text.match(QUESTION_RE);
    if (qm) {
      let prompt = normalize(qm[2]);
      let points = 1;
      const pm = prompt.match(POINTS_RE);
      if (pm) {
        points = Math.max(1, Number(pm[1]));
        prompt = normalize(prompt.replace(POINTS_RE, ""));
      }
      current = { number: Number(qm[1]), prompt, points, explanation: "", options: [] };
      drafts.push(current);
      continue;
    }

    if (!current) continue;

    const em = line.text.match(EXPLANATION_RE);
    if (em) {
      current.explanation = normalize(em[1]);
      continue;
    }

    const om = line.text.match(OPTION_RE);
    if (om) {
      current.options.push({
        letter: letterToIndex(om[1]),
        text: normalize(om[2]),
        bold: line.bold,
        prefixMarked: MARKER_PREFIX_RE.test(line.text),
      });
      continue;
    }

    // Wrapped continuation text: extend the prompt (before options) or the last
    // option (after). Keeps multi-line prompts/options intact.
    if (current.options.length === 0) {
      current.prompt = normalize(`${current.prompt} ${line.text}`);
    } else {
      const last = current.options[current.options.length - 1];
      last.text = normalize(`${last.text} ${line.text}`);
    }
  }

  const warnings: ParseWarning[] = [];
  if (drafts.length === 0) {
    return { questions: [], warnings: [{ code: "noQuestions" }] };
  }
  if (answerKey.size > 0 && answerKey.size !== drafts.length) {
    warnings.push({
      code: "countMismatch",
      params: { questions: drafts.length, answers: answerKey.size },
    });
  }

  const questions: ParsedQuestion[] = drafts.map((d) => {
    const n = d.number;
    const inlineCorrect = new Set(
      d.options.filter((o) => o.bold || o.prefixMarked).map((o) => o.letter),
    );
    const table = answerKey.get(n);

    // Resolve the correct option indices: inline wins; else fall back to table.
    let correct = new Set<number>();
    let trueFalseAns: boolean | null = null;
    if (inlineCorrect.size > 0) {
      correct = inlineCorrect;
      if (table) {
        const tableSet = new Set(table.letters);
        const disagree =
          table.trueFalse != null ||
          tableSet.size !== correct.size ||
          [...tableSet].some((l) => !correct.has(l));
        if (disagree) warnings.push({ code: "conflict", params: { number: n } });
      }
    } else if (table) {
      if (table.ambiguous) warnings.push({ code: "ambiguousAnswer", params: { number: n } });
      if (table.trueFalse != null) {
        trueFalseAns = table.trueFalse;
      } else {
        for (const idx of table.letters) {
          if (idx >= 0 && idx < d.options.length) correct.add(idx);
          else warnings.push({ code: "answerOutOfRange", params: { number: n } });
        }
      }
    }

    // Map options, applying the resolved correctness.
    const tf = isTrueFalseOptions(d.options) || trueFalseAns != null;
    let options: ParsedOption[];

    if (tf && d.options.length >= 2) {
      options = d.options.map((o) => {
        const isTrueOpt = TRUE_WORDS.has(o.text.toLowerCase());
        const isCorrect =
          trueFalseAns != null ? isTrueOpt === trueFalseAns : correct.has(o.letter);
        return { text: o.text, isCorrect };
      });
    } else if (tf && d.options.length === 0 && trueFalseAns != null) {
      // Bare statement + "Đúng/Sai" answer, no listed options → synthesize them.
      options = [
        { text: "Đúng", isCorrect: trueFalseAns === true },
        { text: "Sai", isCorrect: trueFalseAns === false },
      ];
    } else {
      options = d.options.map((o) => ({ text: o.text, isCorrect: correct.has(o.letter) }));
    }

    const correctCount = options.filter((o) => o.isCorrect).length;
    if (options.length < 2) warnings.push({ code: "tooFewOptions", params: { number: n } });
    if (correctCount === 0) warnings.push({ code: "noAnswer", params: { number: n } });

    const type: ParsedQuestion["type"] = tf
      ? "TRUE_FALSE"
      : correctCount > 1
        ? "MULTIPLE_CHOICE"
        : "SINGLE_CHOICE";

    return {
      prompt: d.prompt,
      type,
      points: d.points,
      explanation: d.explanation,
      options: options.length > 0 ? options : [{ text: "", isCorrect: false }],
    };
  });

  return { questions, warnings };
}
