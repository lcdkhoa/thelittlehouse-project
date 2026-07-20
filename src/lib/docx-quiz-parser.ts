import "server-only";

import mammoth from "mammoth";
import { parse as parseHtml, type HTMLElement } from "node-html-parser";
import { QUESTION_TYPES } from "@/lib/validation";

/**
 * docx → quiz parser.
 *
 * Teachers author tests in Word and import them into the quiz builder instead of
 * retyping. The template is split into two top-level regions — the questions and
 * the answer key — each further divided into the three supported question kinds:
 *
 *   CÂU HỎI:
 *     TRẮC NGHIỆM KHÁCH QUAN:        ← choice questions (single OR multiple)
 *       Câu 1: <prompt>
 *       A. <option>   B. <option>   C. …   D. …
 *       …
 *     CÂU HỎI ĐIỀN KHUYẾT:           ← fill-in-the-blank
 *       Câu 17: … <1> … <2> …        ← blanks marked <n> (or (n) — see below)
 *       …
 *     CÂU HỎI ĐÚNG SAI:              ← true/false (one question, many statements)
 *       Câu 21: <shared stem>
 *       A. <statement>  B. <statement>  C. <statement>
 *
 *   ĐÁP ÁN:
 *     TRẮC NGHIỆM KHÁCH QUAN:        ← a "Câu N → letter(s)" table
 *     CÂU HỎI ĐIỀN KHUYẾT:
 *       Câu 17: <b1a>/<b1b>, <b2a>   ← "," separates blanks, "/" separates the
 *                                       accepted answers for a single blank
 *     CÂU HỎI ĐÚNG SAI:
 *       Câu 21: Đúng, Sai, Đúng      ← one Đúng/Sai per statement, in order
 *
 * Type is decided by the section the question lives in. For TRẮC NGHIỆM, single
 * vs. multiple choice is then inferred from the answer key (1 correct → SINGLE,
 * >1 → MULTIPLE). Fill-blank blanks may be marked `<n>` or `(n)`; the parser
 * normalises `(n)` → `<n>` when that is what makes the markers line up with the
 * answer. A true/false question keeps all its statements as one question: each
 * statement becomes an option whose `isCorrect` means "this statement is true"
 * (the editor/player/grader already model multi-statement T/F this way).
 *
 * SECURITY: this never trusts the file's structure. mammoth parses the .docx zip
 * with its own SAX reader (no external-entity / XXE resolution), and the byte/size
 * gate lives in the route. The parser only ever returns plain strings + booleans;
 * it writes nothing. Output is reviewed by the teacher before any DB write.
 */

export type ParsedOption = { text: string; isCorrect: boolean };
export type ParsedBlank = { accept: string[] };

export type ParsedQuestion = {
  prompt: string;
  type: (typeof QUESTION_TYPES)[number];
  points: number;
  explanation: string;
  options: ParsedOption[];
  // FILL_BLANK payload (mirrors the editor / Question.data shape). Omitted for
  // choice + true/false questions, which use `options`.
  data?: { blanks?: ParsedBlank[] };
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

// ─── Region / section headings ──────────────────────────────────────────────
// Anchored so they only match a standalone heading line, never a question prompt
// that happens to contain the words.
const REGION_QUESTIONS_RE = /^câu\s*hỏi\s*[:.]?$/i; // "CÂU HỎI:"
const REGION_ANSWERS_RE = /^đáp\s*án\s*[:.]?$/i; // "ĐÁP ÁN:"
const SEC_MC_RE = /^(?:câu\s*hỏi\s*)?trắc\s*nghiệm(?:\s*khách\s*quan)?\s*[:.]?$/i;
const SEC_FILL_RE = /^(?:câu\s*hỏi\s*)?điền\s*khuyết\s*[:.]?$/i;
const SEC_TF_RE = /^(?:câu\s*hỏi\s*)?đúng\s*sai\s*[:.]?$/i;
// An answer-key prose line: "Câu 17: …" / "Câu 21 …".
const ANSWER_LINE_RE = /^\s*câu\s*(\d+)\s*[:.)-]?\s*(.*)$/i;

const TRUE_WORDS = new Set(["đúng", "dung", "true", "t", "yes", "có", "co"]);
const FALSE_WORDS = new Set(["sai", "false", "f", "no", "không", "khong"]);

type Section = "mc" | "fill" | "tf";

function letterToIndex(letter: string): number {
  return letter.trim().toUpperCase().charCodeAt(0) - 65; // 'A' → 0
}

function normalize(s: string): string {
  // collapse whitespace; mammoth can emit NBSP / stray newlines
  return s
    .replace(/[\u00A0\u200B\uFEFF]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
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
      const rows = el
        .querySelectorAll("tr")
        .map((tr) => tr.querySelectorAll("td, th").map((td) => normalize(td.text)));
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

/**
 * Parse a fill-blank answer string into one entry per blank, each holding its
 * accepted answers. "," separates blanks; "/" separates accepted variants of a
 * single blank — e.g. "Cộng sinh, Con người / loài người" → [["Cộng sinh"],
 * ["Con người", "loài người"]].
 */
function parseFillAnswer(raw: string): string[][] {
  return raw
    .split(",")
    .map((blank) =>
      blank
        .split("/")
        .map((s) => normalize(s))
        .filter(Boolean),
    )
    .filter((accepts) => accepts.length > 0);
}

/**
 * Parse a true/false answer string into one boolean per statement, in order.
 * "Đúng, Sai, Đúng" → [true, false, true]. Unknown tokens become null.
 */
function parseTfAnswer(raw: string): (boolean | null)[] {
  return raw
    .split(",")
    .map((s) => normalize(s).toLowerCase())
    .filter((s) => s.length > 0)
    .map((w) => (TRUE_WORDS.has(w) ? true : FALSE_WORDS.has(w) ? false : null));
}

type DraftQuestion = {
  number: number;
  section: Section;
  prompt: string;
  points: number;
  explanation: string;
  options: { letter: number; text: string; bold: boolean; prefixMarked: boolean }[];
};

/**
 * Ensure a fill-blank prompt marks each blank with `<1>..<n>`. Teachers may type
 * `(n)` instead; we rewrite `(n)` → `<n>` only when the literal `<n>` markers
 * don't already match the expected blank count, so a real "(2)" in prose isn't
 * mistaken for a blank when the prompt is already well-formed.
 */
function normalizeBlankMarkers(prompt: string, blankCount: number): string {
  const angle = [...prompt.matchAll(/<(\d+)>/g)].map((m) => Number(m[1]));
  const ok =
    angle.length === blankCount && [...angle].sort((a, b) => a - b).every((v, i) => v === i + 1);
  if (ok) return prompt;
  return prompt.replace(/\((\d+)\)/g, "<$1>");
}

/** Whether a prompt's `<n>` markers are exactly <1>..<n>, each once. */
function blankMarkersValid(prompt: string, blankCount: number): boolean {
  const nums = [...prompt.matchAll(/<(\d+)>/g)].map((m) => Number(m[1]));
  if (nums.length !== blankCount) return false;
  return [...nums].sort((a, b) => a - b).every((v, i) => v === i + 1);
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

  // Choice answers always come from the "Câu N → letter(s)" table(s).
  const mcAnswerKey = parseAnswerKey(tables);
  // Fill-blank + true/false answers are prose, keyed by question number.
  const fillAnswers = new Map<number, string[][]>();
  const tfAnswers = new Map<number, (boolean | null)[]>();

  const drafts: DraftQuestion[] = [];
  let current: DraftQuestion | null = null;

  // Region (questions vs. answers) + the active question kind within it.
  let region: "questions" | "answers" = "questions";
  let section: Section = "mc";

  for (const line of lines) {
    // ── Region / section headings ────────────────────────────────────────────
    if (REGION_ANSWERS_RE.test(line.text)) {
      region = "answers";
      current = null;
      continue;
    }
    if (REGION_QUESTIONS_RE.test(line.text)) {
      region = "questions";
      current = null;
      continue;
    }
    if (SEC_MC_RE.test(line.text)) {
      section = "mc";
      current = null;
      continue;
    }
    if (SEC_FILL_RE.test(line.text)) {
      section = "fill";
      current = null;
      continue;
    }
    if (SEC_TF_RE.test(line.text)) {
      section = "tf";
      current = null;
      continue;
    }

    // ── Answer region: collect prose answers (the MC table is read separately) ─
    if (region === "answers") {
      if (section === "mc") continue;
      const am = line.text.match(ANSWER_LINE_RE);
      if (!am) continue;
      const number = Number(am[1]);
      /* v8 ignore next -- unreachable: ANSWER_LINE_RE's trailing `(.*)$` group
         always participates in a successful match (possibly as ""), so am[2]
         is never undefined and the ?? "" fallback can't actually trigger. */
      const rest = am[2] ?? "";
      /* v8 ignore else -- unreachable: section is "mc" | "fill" | "tf" and the
         "mc" case already `continue`d above (line 328), so once we're here and
         section !== "fill", it can only be "tf" — this check can't be false. */
      if (section === "fill") fillAnswers.set(number, parseFillAnswer(rest));
      else if (section === "tf") tfAnswers.set(number, parseTfAnswer(rest));
      continue;
    }

    // ── Question region ────────────────────────────────────────────────────────
    const qm = line.text.match(QUESTION_RE);
    if (qm) {
      let prompt = normalize(qm[2]);
      let points = 1;
      const pm = prompt.match(POINTS_RE);
      if (pm) {
        points = Math.max(1, Number(pm[1]));
        prompt = normalize(prompt.replace(POINTS_RE, ""));
      }
      current = { number: Number(qm[1]), section, prompt, points, explanation: "", options: [] };
      drafts.push(current);
      continue;
    }

    if (!current) continue;

    const em = line.text.match(EXPLANATION_RE);
    if (em) {
      current.explanation = normalize(em[1]);
      continue;
    }

    // Fill-blank questions have no lettered options — every continuation line
    // (e.g. the quoted sentence carrying the <n> blanks) extends the prompt.
    if (current.section !== "fill") {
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

  const questions: ParsedQuestion[] = drafts.map((d) => {
    const n = d.number;

    // ── Fill-in-the-blank ─────────────────────────────────────────────────────
    if (d.section === "fill") {
      const answer = fillAnswers.get(n);
      const blanks: ParsedBlank[] = (answer ?? []).map((accept) => ({ accept }));
      if (!answer || blanks.length === 0) {
        warnings.push({ code: "missingFillAnswer", params: { number: n } });
      }
      const prompt = normalizeBlankMarkers(d.prompt, blanks.length);
      if (blanks.length > 0 && !blankMarkersValid(prompt, blanks.length)) {
        warnings.push({
          code: "blankCountMismatch",
          params: {
            number: n,
            markers: [...prompt.matchAll(/<\d+>/g)].length,
            blanks: blanks.length,
          },
        });
      }
      return {
        prompt,
        type: "FILL_BLANK",
        points: d.points,
        explanation: d.explanation,
        options: [],
        data: { blanks: blanks.length > 0 ? blanks : [{ accept: [""] }] },
      };
    }

    // ── True/false (one question, one option per statement) ────────────────────
    if (d.section === "tf") {
      const answer = tfAnswers.get(n);
      const ordered = [...d.options].sort((a, b) => a.letter - b.letter);
      if (!answer) warnings.push({ code: "missingTfAnswer", params: { number: n } });
      else if (answer.length !== ordered.length) {
        warnings.push({
          code: "tfCountMismatch",
          params: { number: n, statements: ordered.length, answers: answer.length },
        });
      }
      const options: ParsedOption[] = ordered.map((o, i) => ({
        text: o.text,
        isCorrect: answer?.[i] === true,
      }));
      if (options.length < 2) warnings.push({ code: "tooFewOptions", params: { number: n } });
      return {
        prompt: d.prompt,
        type: "TRUE_FALSE",
        points: d.points,
        explanation: d.explanation,
        options,
      };
    }

    // ── Choice (single / multiple) ──────────────────────────────────────────────
    // The answer key is authoritative — it alone decides which options are correct
    // and therefore whether this is single- or multiple-choice. (In this template
    // the bold styling on options is decorative and can disagree with the key.)
    // Inline bold / "*" / "✓" marks are used only as a fallback when a question
    // has no answer-key entry at all.
    const table = mcAnswerKey.get(n);
    const correct = new Set<number>();
    if (table) {
      if (table.ambiguous) warnings.push({ code: "ambiguousAnswer", params: { number: n } });
      for (const idx of table.letters) {
        if (idx >= 0 && idx < d.options.length) correct.add(idx);
        else warnings.push({ code: "answerOutOfRange", params: { number: n } });
      }
    } else {
      for (const o of d.options) if (o.bold || o.prefixMarked) correct.add(o.letter);
    }

    const options: ParsedOption[] = d.options.map((o) => ({
      text: o.text,
      isCorrect: correct.has(o.letter),
    }));
    const correctCount = options.filter((o) => o.isCorrect).length;
    if (options.length < 2) warnings.push({ code: "tooFewOptions", params: { number: n } });
    if (correctCount === 0) warnings.push({ code: "noAnswer", params: { number: n } });

    return {
      prompt: d.prompt,
      type: correctCount > 1 ? "MULTIPLE_CHOICE" : "SINGLE_CHOICE",
      points: d.points,
      explanation: d.explanation,
      options: options.length > 0 ? options : [{ text: "", isCorrect: false }],
    };
  });

  return { questions, warnings };
}
