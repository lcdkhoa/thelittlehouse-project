import { DomainError } from "./domain-error";

/**
 * JSON quiz import (D-248). Parses a flat array of question objects into bank /
 * quiz question drafts. Pure: no DB, no network, no React — the routes own the
 * gates and the writes, this file owns the format.
 *
 * File-level problems throw a DomainError (handleApiError turns it into
 * `jsonError(status, code)`); item-level problems are collected per item so the
 * teacher can review them before committing. A failing item is SKIPPED, never
 * silently repaired.
 */

/** Matches the .docx import routes; also bounds JSON.parse work. */
export const JSON_IMPORT_MAX_BYTES = 5 * 1024 * 1024;
export const JSON_IMPORT_MAX_ITEMS = 500;
const MIN_ANSWERS = 2;
const MAX_ANSWERS = 20;
/** Mirrors `mediaFields` in src/lib/validation.ts. */
const MAX_MEDIA_URL = 2048;
/** Mirrors `bankQuestionShape.tags` in src/lib/validation.ts. */
const MAX_TAGS = 20;

export type JsonImportIssue = {
  /** 1-based position in the uploaded array — what the teacher sees. */
  index: number;
  code: string;
  params?: Record<string, string | number>;
};

export type ParsedJsonQuestion = {
  sourceIndex: number;
  prompt: string;
  type: "SINGLE_CHOICE" | "MULTIPLE_CHOICE";
  points: number;
  explanation: string | null;
  tags: string[];
  mediaUrl: string | null;
  mediaKind: "IMAGE" | "VIDEO" | "AUDIO" | null;
  options: { text: string; isCorrect: boolean }[];
};

export type JsonImportReport = {
  total: number;
  questions: ParsedJsonQuestion[];
  errors: JsonImportIssue[];
  warnings: JsonImportIssue[];
};

const MEDIA_FIELDS = [
  { field: "audioFile", kind: "AUDIO" },
  { field: "videoFile", kind: "VIDEO" },
  { field: "imageFile", kind: "IMAGE" },
] as const;

const KNOWN_FIELDS = new Set<string>([
  "question",
  "answers",
  "correct",
  "explanation",
  "tags",
  ...MEDIA_FIELDS.map((m) => m.field),
]);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isHttpsUrl(v: string): boolean {
  try {
    return new URL(v).protocol === "https:";
  } catch {
    return false;
  }
}

/** `"3,2"` → `[2, 1]`. Null on any problem; the reason is pushed to `errors`. */
function parseCorrect(
  raw: unknown,
  answerCount: number,
  index: number,
  errors: JsonImportIssue[],
): number[] | null {
  const err = (code: string, params?: JsonImportIssue["params"]) =>
    errors.push({ index, code, ...(params ? { params } : {}) });

  if (raw === undefined || raw === null) {
    err("MISSING_CORRECT");
    return null;
  }
  if (typeof raw !== "string" && typeof raw !== "number") {
    err("INVALID_CORRECT");
    return null;
  }
  const parts = String(raw)
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "");
  if (parts.length === 0) {
    err("MISSING_CORRECT");
    return null;
  }
  if (!parts.every((p) => /^\d+$/.test(p))) {
    err("INVALID_CORRECT");
    return null;
  }
  const nums = parts.map(Number);
  const bad = nums.find((n) => n < 1 || n > answerCount);
  if (bad !== undefined) {
    err("CORRECT_OUT_OF_RANGE", { value: bad, count: answerCount });
    return null;
  }
  if (new Set(nums).size !== nums.length) {
    err("DUPLICATE_CORRECT");
    return null;
  }
  return nums.map((n) => n - 1);
}

/** At most one of audioFile/videoFile/imageFile. Null on a problem. */
function parseMedia(
  item: Record<string, unknown>,
  index: number,
  errors: JsonImportIssue[],
): { url: string | null; kind: ParsedJsonQuestion["mediaKind"] } | null {
  const present = MEDIA_FIELDS.filter((m) => {
    const v = item[m.field];
    return v !== undefined && v !== null && String(v).trim() !== "";
  });
  if (present.length === 0) return { url: null, kind: null };
  if (present.length > 1) {
    errors.push({
      index,
      code: "MULTIPLE_MEDIA",
      params: { fields: present.map((m) => m.field).join(", ") },
    });
    return null;
  }
  const { field, kind } = present[0];
  const value = item[field];
  const url = typeof value === "string" ? value.trim() : "";
  if (!url || url.length > MAX_MEDIA_URL || !isHttpsUrl(url)) {
    errors.push({ index, code: "INVALID_MEDIA_URL", params: { field } });
    return null;
  }
  return { url, kind };
}

function parseItem(
  raw: unknown,
  index: number,
  errors: JsonImportIssue[],
  warnings: JsonImportIssue[],
): ParsedJsonQuestion | null {
  const err = (code: string, params?: JsonImportIssue["params"]) =>
    errors.push({ index, code, ...(params ? { params } : {}) });

  if (!isRecord(raw)) {
    err("INVALID_ITEM");
    return null;
  }

  // Held back until the item is known good — warnings about a skipped item are
  // noise the teacher can't act on.
  const localWarnings: JsonImportIssue[] = [];
  for (const key of Object.keys(raw)) {
    if (!KNOWN_FIELDS.has(key)) {
      localWarnings.push({ index, code: "UNKNOWN_FIELD", params: { field: key } });
    }
  }

  let ok = true;

  const prompt = typeof raw.question === "string" ? raw.question.trim() : "";
  if (!prompt) {
    err("MISSING_QUESTION");
    ok = false;
  }

  const rawAnswers = raw.answers;
  let answers: string[] = [];
  if (
    !Array.isArray(rawAnswers) ||
    rawAnswers.length < MIN_ANSWERS ||
    rawAnswers.length > MAX_ANSWERS ||
    !rawAnswers.every((a) => typeof a === "string" && a.trim() !== "")
  ) {
    err("INVALID_ANSWERS", { min: MIN_ANSWERS, max: MAX_ANSWERS });
    ok = false;
  } else {
    answers = rawAnswers.map((a) => (a as string).trim());
  }

  // Only meaningful once the answer list is known — otherwise the range check
  // has nothing to check against and would double-report the same problem.
  let correct: number[] | null = null;
  if (answers.length > 0) {
    correct = parseCorrect(raw.correct, answers.length, index, errors);
    if (!correct) ok = false;
  }

  const media = parseMedia(raw, index, errors);
  if (!media) ok = false;

  let explanation: string | null = null;
  if (raw.explanation !== undefined && raw.explanation !== null) {
    if (typeof raw.explanation !== "string") {
      err("INVALID_EXPLANATION");
      ok = false;
    } else {
      explanation = raw.explanation.trim() || null;
    }
  }

  let tags: string[] = [];
  if (raw.tags !== undefined && raw.tags !== null) {
    const rawTags = raw.tags;
    if (
      !Array.isArray(rawTags) ||
      rawTags.length > MAX_TAGS ||
      !rawTags.every((x) => typeof x === "string" && x.trim() !== "")
    ) {
      err("INVALID_TAGS", { max: MAX_TAGS });
      ok = false;
    } else {
      tags = rawTags.map((x) => (x as string).trim());
    }
  }

  if (!ok || !correct || !media) return null;

  warnings.push(...localWarnings);
  if (correct.length === answers.length) {
    warnings.push({ index, code: "ALL_ANSWERS_CORRECT" });
  }

  const correctIdx = correct;
  return {
    sourceIndex: index,
    prompt,
    type: correctIdx.length > 1 ? "MULTIPLE_CHOICE" : "SINGLE_CHOICE",
    // The JSON format carries no points field; every imported question is worth 1.
    points: 1,
    explanation,
    tags,
    mediaUrl: media.url,
    mediaKind: media.kind,
    options: answers.map((text, i) => ({ text, isCorrect: correctIdx.includes(i) })),
  };
}

/** Same prompt + same options + same media = the same question. */
function signature(q: ParsedJsonQuestion): string {
  return JSON.stringify([q.prompt, q.options.map((o) => [o.text, o.isCorrect]), q.mediaUrl]);
}

export function parseJsonQuiz(text: string): JsonImportReport {
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch {
    throw new DomainError("INVALID_JSON", 422);
  }
  if (!Array.isArray(root)) throw new DomainError("NOT_AN_ARRAY", 422);
  if (root.length === 0) throw new DomainError("NO_QUESTIONS", 422);
  if (root.length > JSON_IMPORT_MAX_ITEMS) throw new DomainError("TOO_MANY_ITEMS", 422);

  const errors: JsonImportIssue[] = [];
  const warnings: JsonImportIssue[] = [];
  const questions: ParsedJsonQuestion[] = [];
  const seen = new Map<string, number>();

  root.forEach((raw, i) => {
    const index = i + 1;
    const q = parseItem(raw, index, errors, warnings);
    if (!q) return;
    const sig = signature(q);
    const first = seen.get(sig);
    // Duplicates import as-is (D-248) — the warning only helps clean the source.
    if (first !== undefined) {
      warnings.push({ index, code: "DUPLICATE_ITEM", params: { otherIndex: first } });
    } else {
      seen.set(sig, index);
    }
    questions.push(q);
  });

  return { total: root.length, questions, errors, warnings };
}

/** Pull the upload out of a multipart form and validate the envelope. */
export async function readJsonUpload(form: FormData): Promise<string> {
  const file = form.get("file");
  if (!(file instanceof File)) throw new DomainError("MISSING_FILE", 400);
  if (file.size === 0) throw new DomainError("EMPTY_FILE", 400);
  if (file.size > JSON_IMPORT_MAX_BYTES) throw new DomainError("FILE_TOO_LARGE", 413);
  const nameOk = file.name.toLowerCase().endsWith(".json");
  // Browsers send "application/json"; some send nothing. Never trust it alone.
  const typeOk = file.type === "application/json" || file.type === "text/json" || file.type === "";
  if (!nameOk || !typeOk) throw new DomainError("BAD_FILE_TYPE", 415);
  return file.text();
}
