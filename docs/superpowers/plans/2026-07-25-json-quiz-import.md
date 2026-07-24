# JSON Quiz Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a teacher bulk-import questions from a JSON file into the question bank and into a lesson's quiz, carrying one optional media attachment per question.

**Architecture:** One pure parser (`src/lib/json-quiz-import.ts`) is the single source of truth for the file format and every validation rule. Two thin route handlers call it — the bank route runs two-phase (dry-run report, then commit), the lesson route returns a draft and never persists. One shared preview dialog renders the report for both callers.

**Tech Stack:** Next.js 16 App Router route handlers, Prisma 7, Zod (existing schemas only — the parser hand-rolls its checks so it can report per-item codes), MUI 9 + Emotion, Vitest.

**Spec:** `docs/superpowers/specs/2026-07-25-json-quiz-import-design.md`

## Global Constraints

- **Every user-facing string goes through i18n in BOTH `src/i18n/messages/vi.ts` and `src/i18n/messages/en.ts`.** Never hardcode copy in a component. The server returns stable **codes**, never human text; the client maps code → message.
- **No new feature-registry key.** Both routes gate on the existing `FEATURES.QUIZ_IMPORT_DOCX`.
- **No Prisma schema change and no migration.** `BankQuestion.mediaUrl`, `.mediaKind`, `.tags` already exist.
- **Question type literal is `MULTIPLE_CHOICE`** (not `MULTI_CHOICE`). `TRUE_FALSE` is never produced.
- Limits, exact values: max upload **5 MB**, max **500** items per file, **2–20** answers per question, media URL **https only**, max **2048** chars, max **20** tags.
- Routes that touch the DB set `export const runtime = "nodejs"` and `export const dynamic = "force-dynamic"`.
- API responses use `jsonOk` / `jsonError`; thrown errors funnel through `handleApiError` (which `withFeature` already wraps).
- **Do not run `npm run format`** — it reformats the whole repo. Run Prettier only on the files you touched.
- Tests this change ships: the parser only (D-245 pauses tests for new route/UI code). Do not lower `coverage-baseline.json` or the 90% floor.
- Commit author is `lcdkhoa <lcdkhoa@hotmail.com>`; **no `Co-Authored-By:` trailer**.

## File Structure

| File | Responsibility |
| --- | --- |
| `src/lib/json-quiz-import.ts` (new) | Pure parser + upload reader. No DB, no network, no React. Owns every rule in spec §3–§4. |
| `src/lib/json-quiz-import.test.ts` (new) | Vitest coverage of the parser. |
| `src/app/api/bank/questions/import-json/route.ts` (new) | Two-phase bank import: gates, dry-run report, transactional commit. |
| `src/app/api/lessons/[id]/quiz/import-json/route.ts` (new) | Lesson draft import: gates, report + wire-shaped questions, no writes. |
| `src/components/quiz/JsonImportPreviewDialog.tsx` (new) | Shared preview dialog. Pure presentation over a report object. |
| `src/app/teach/components/BankManager.tsx` (modify) | "Import JSON" button + two-phase call + dialog wiring. |
| `src/app/teach/components/QuizEditor.tsx` (modify) | "Import JSON" button + dialog + append via existing `mapWireQuestion`. |
| `src/i18n/messages/vi.ts`, `en.ts` (modify) | All new copy, including one key per error/warning code. |

---

### Task 1: Pure parser + upload reader

**Files:**
- Create: `src/lib/json-quiz-import.ts`
- Test: `src/lib/json-quiz-import.test.ts`

**Interfaces:**
- Consumes: `DomainError` from `@/lib/api-helpers` (already exists: `new DomainError(code, status)`, mapped to `jsonError(status, code)` by `handleApiError`).
- Produces, for Tasks 2–5:
  - `JSON_IMPORT_MAX_BYTES: number`, `JSON_IMPORT_MAX_ITEMS: number`
  - `type JsonImportIssue = { index: number; code: string; params?: Record<string, string | number> }`
  - `type ParsedJsonQuestion = { sourceIndex: number; prompt: string; type: "SINGLE_CHOICE" | "MULTIPLE_CHOICE"; points: number; explanation: string | null; tags: string[]; mediaUrl: string | null; mediaKind: "IMAGE" | "VIDEO" | "AUDIO" | null; options: { text: string; isCorrect: boolean }[] }`
  - `type JsonImportReport = { total: number; questions: ParsedJsonQuestion[]; errors: JsonImportIssue[]; warnings: JsonImportIssue[] }`
  - `parseJsonQuiz(text: string): JsonImportReport` — throws `DomainError` for file-level failures
  - `readJsonUpload(form: FormData): Promise<string>` — throws `DomainError`

- [ ] **Step 1: Write the failing test file**

Create `src/lib/json-quiz-import.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { DomainError } from "./api-helpers";
import { JSON_IMPORT_MAX_ITEMS, parseJsonQuiz, readJsonUpload } from "./json-quiz-import";

/** A minimal valid item; spread over it to build variants. */
const base = {
  question: "What time will they meet?",
  answers: ["6:00 pm", "5:00 pm", "7:00 pm"],
  correct: "3",
};
const parse = (items: unknown[]) => parseJsonQuiz(JSON.stringify(items));
const AUDIO = "https://cdn.ngoinhanho.com.vn/audio/x/y.mp3";

describe("parseJsonQuiz — file level", () => {
  it("throws INVALID_JSON on unparseable text", () => {
    expect(() => parseJsonQuiz("{not json")).toThrowError(
      expect.objectContaining({ message: "INVALID_JSON" }),
    );
  });

  it("throws NOT_AN_ARRAY when the root is an object", () => {
    expect(() => parseJsonQuiz('{"questions":[]}')).toThrowError(
      expect.objectContaining({ message: "NOT_AN_ARRAY" }),
    );
  });

  it("throws NO_QUESTIONS on an empty array", () => {
    expect(() => parseJsonQuiz("[]")).toThrowError(
      expect.objectContaining({ message: "NO_QUESTIONS" }),
    );
  });

  it("throws TOO_MANY_ITEMS past the cap", () => {
    const many = Array.from({ length: JSON_IMPORT_MAX_ITEMS + 1 }, () => base);
    expect(() => parse(many)).toThrowError(
      expect.objectContaining({ message: "TOO_MANY_ITEMS" }),
    );
  });

  it("throws a DomainError carrying the HTTP status", () => {
    try {
      parseJsonQuiz("nope");
      expect.unreachable("should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(DomainError);
      expect((e as DomainError).status).toBe(422);
    }
  });
});

describe("parseJsonQuiz — happy paths", () => {
  it("maps a single-answer item to SINGLE_CHOICE with a 1-based correct index", () => {
    const r = parse([base]);
    expect(r.errors).toEqual([]);
    expect(r.total).toBe(1);
    expect(r.questions).toEqual([
      {
        sourceIndex: 1,
        prompt: "What time will they meet?",
        type: "SINGLE_CHOICE",
        points: 1,
        explanation: null,
        tags: [],
        mediaUrl: null,
        mediaKind: null,
        options: [
          { text: "6:00 pm", isCorrect: false },
          { text: "5:00 pm", isCorrect: false },
          { text: "7:00 pm", isCorrect: true },
        ],
      },
    ]);
  });

  it('maps "3,2" to MULTIPLE_CHOICE with indices 2 and 1', () => {
    const r = parse([{ ...base, correct: "3,2" }]);
    expect(r.errors).toEqual([]);
    expect(r.questions[0].type).toBe("MULTIPLE_CHOICE");
    expect(r.questions[0].options.map((o) => o.isCorrect)).toEqual([false, true, true]);
  });

  it("accepts a numeric correct", () => {
    const r = parse([{ ...base, correct: 1 }]);
    expect(r.errors).toEqual([]);
    expect(r.questions[0].options[0].isCorrect).toBe(true);
  });

  it("keeps a two-answer question SINGLE_CHOICE, never TRUE_FALSE", () => {
    const r = parse([{ question: "Yes?", answers: ["Yes", "No"], correct: "1" }]);
    expect(r.questions[0].type).toBe("SINGLE_CHOICE");
  });

  it("maps each media field to its kind", () => {
    const r = parse([
      { ...base, audioFile: AUDIO },
      { ...base, videoFile: "https://example.com/v.mp4" },
      { ...base, imageFile: "https://example.com/i.png" },
    ]);
    expect(r.errors).toEqual([]);
    expect(r.questions.map((q) => q.mediaKind)).toEqual(["AUDIO", "VIDEO", "IMAGE"]);
    expect(r.questions[0].mediaUrl).toBe(AUDIO);
  });

  it("keeps a media-less item valid", () => {
    const r = parse([base]);
    expect(r.errors).toEqual([]);
    expect(r.questions[0].mediaUrl).toBeNull();
    expect(r.questions[0].mediaKind).toBeNull();
  });

  it("trims explanation and blanks it to null", () => {
    const r = parse([
      { ...base, explanation: "  because  " },
      { ...base, explanation: "   " },
    ]);
    expect(r.questions[0].explanation).toBe("because");
    expect(r.questions[1].explanation).toBeNull();
  });

  it("carries trimmed tags", () => {
    const r = parse([{ ...base, tags: [" listening ", "A2"] }]);
    expect(r.questions[0].tags).toEqual(["listening", "A2"]);
  });

  it("numbers sourceIndex 1-based and keeps valid items when a neighbour fails", () => {
    const r = parse([base, { ...base, correct: "9" }, base]);
    expect(r.total).toBe(3);
    expect(r.questions.map((q) => q.sourceIndex)).toEqual([1, 3]);
    expect(r.errors).toEqual([
      { index: 2, code: "CORRECT_OUT_OF_RANGE", params: { value: 9, count: 3 } },
    ]);
  });
});

describe("parseJsonQuiz — item errors", () => {
  const codesFor = (item: unknown) => parse([item]).errors.map((e) => e.code);

  it("rejects a missing or blank prompt", () => {
    expect(codesFor({ ...base, question: "  " })).toContain("MISSING_QUESTION");
    expect(codesFor({ answers: base.answers, correct: "1" })).toContain("MISSING_QUESTION");
  });

  it("rejects fewer than two answers", () => {
    expect(codesFor({ ...base, answers: ["only one"], correct: "1" })).toContain(
      "INVALID_ANSWERS",
    );
  });

  it("rejects more than twenty answers", () => {
    const answers = Array.from({ length: 21 }, (_, i) => `a${i}`);
    expect(codesFor({ ...base, answers })).toContain("INVALID_ANSWERS");
  });

  it("rejects a blank answer entry", () => {
    expect(codesFor({ ...base, answers: ["a", "  ", "c"] })).toContain("INVALID_ANSWERS");
  });

  it("rejects a missing correct", () => {
    expect(codesFor({ question: "q", answers: ["a", "b"] })).toContain("MISSING_CORRECT");
  });

  it("rejects a non-numeric correct", () => {
    expect(codesFor({ ...base, correct: "two" })).toContain("INVALID_CORRECT");
  });

  it("rejects an out-of-range correct on both ends", () => {
    expect(codesFor({ ...base, correct: "0" })).toContain("CORRECT_OUT_OF_RANGE");
    expect(codesFor({ ...base, correct: "4" })).toContain("CORRECT_OUT_OF_RANGE");
  });

  it("rejects a repeated correct index", () => {
    expect(codesFor({ ...base, correct: "2,2" })).toContain("DUPLICATE_CORRECT");
  });

  it("rejects two media fields and names them", () => {
    const errs = parse([{ ...base, audioFile: AUDIO, imageFile: "https://e.com/i.png" }]).errors;
    expect(errs).toEqual([
      { index: 1, code: "MULTIPLE_MEDIA", params: { fields: "audioFile, imageFile" } },
    ]);
  });

  it("rejects a non-https or malformed media URL", () => {
    expect(codesFor({ ...base, audioFile: "http://e.com/a.mp3" })).toContain("INVALID_MEDIA_URL");
    expect(codesFor({ ...base, audioFile: "not a url" })).toContain("INVALID_MEDIA_URL");
  });

  it("rejects malformed tags and a non-string explanation", () => {
    expect(codesFor({ ...base, tags: "listening" })).toContain("INVALID_TAGS");
    expect(codesFor({ ...base, explanation: 42 })).toContain("INVALID_EXPLANATION");
  });

  it("rejects a non-object item", () => {
    expect(codesFor("just a string")).toContain("INVALID_ITEM");
  });
});

describe("parseJsonQuiz — warnings", () => {
  it("warns on an unrecognised key but still imports", () => {
    const r = parse([{ ...base, audioFIle: AUDIO }]);
    expect(r.questions).toHaveLength(1);
    expect(r.warnings).toEqual([
      { index: 1, code: "UNKNOWN_FIELD", params: { field: "audioFIle" } },
    ]);
  });

  it("warns when every answer is correct", () => {
    const r = parse([{ ...base, correct: "1,2,3" }]);
    expect(r.questions).toHaveLength(1);
    expect(r.warnings.map((w) => w.code)).toContain("ALL_ANSWERS_CORRECT");
  });

  it("warns on a duplicate item but imports both copies", () => {
    const r = parse([base, base]);
    expect(r.questions).toHaveLength(2);
    expect(r.warnings).toEqual([
      { index: 2, code: "DUPLICATE_ITEM", params: { otherIndex: 1 } },
    ]);
  });

  it("does not report warnings for an item that was skipped", () => {
    const r = parse([{ question: "  ", answers: ["a", "b"], correct: "1", nope: 1 }]);
    expect(r.questions).toEqual([]);
    expect(r.warnings).toEqual([]);
  });
});

describe("readJsonUpload", () => {
  const formWith = (file: File | null) => {
    const form = new FormData();
    if (file) form.append("file", file);
    return form;
  };
  const jsonFile = (body: string, name = "q.json", type = "application/json") =>
    new File([body], name, { type });

  it("returns the file text for a well-formed upload", async () => {
    await expect(readJsonUpload(formWith(jsonFile("[]")))).resolves.toBe("[]");
  });

  it("accepts an empty MIME type", async () => {
    await expect(readJsonUpload(formWith(jsonFile("[]", "q.json", "")))).resolves.toBe("[]");
  });

  it("throws MISSING_FILE when no file part is present", async () => {
    await expect(readJsonUpload(formWith(null))).rejects.toThrowError(
      expect.objectContaining({ message: "MISSING_FILE" }),
    );
  });

  it("throws EMPTY_FILE on a zero-byte upload", async () => {
    await expect(readJsonUpload(formWith(jsonFile("")))).rejects.toThrowError(
      expect.objectContaining({ message: "EMPTY_FILE" }),
    );
  });

  it("throws BAD_FILE_TYPE on a non-.json name", async () => {
    await expect(
      readJsonUpload(formWith(jsonFile("[]", "questions.txt", "text/plain"))),
    ).rejects.toThrowError(expect.objectContaining({ message: "BAD_FILE_TYPE" }));
  });
});
```

- [ ] **Step 2: Run the tests and confirm they fail**

Run: `npx vitest run src/lib/json-quiz-import.test.ts`
Expected: FAIL — `Failed to resolve import "./json-quiz-import"`.

- [ ] **Step 3: Write the parser**

Create `src/lib/json-quiz-import.ts`:

```ts
import { DomainError } from "@/lib/api-helpers";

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

  return {
    sourceIndex: index,
    prompt,
    type: correct.length > 1 ? "MULTIPLE_CHOICE" : "SINGLE_CHOICE",
    // The JSON format carries no points field; every imported question is worth 1.
    points: 1,
    explanation,
    tags,
    mediaUrl: media.url,
    mediaKind: media.kind,
    options: answers.map((text, i) => ({ text, isCorrect: correct.includes(i) })),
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
    if (first !== undefined) warnings.push({ index, code: "DUPLICATE_ITEM", params: { otherIndex: first } });
    else seen.set(sig, index);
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
  const typeOk =
    file.type === "application/json" || file.type === "text/json" || file.type === "";
  if (!nameOk || !typeOk) throw new DomainError("BAD_FILE_TYPE", 415);
  return file.text();
}
```

- [ ] **Step 4: Run the tests and confirm they pass**

Run: `npx vitest run src/lib/json-quiz-import.test.ts`
Expected: PASS, all tests green.

- [ ] **Step 5: Lint and format the two new files**

Run: `npx eslint src/lib/json-quiz-import.ts src/lib/json-quiz-import.test.ts && npx prettier --write src/lib/json-quiz-import.ts src/lib/json-quiz-import.test.ts`
Expected: no eslint errors.

- [ ] **Step 6: Commit**

```bash
git add src/lib/json-quiz-import.ts src/lib/json-quiz-import.test.ts
git commit -m "feat(quiz): JSON import parser — format rules, per-item error codes"
```

---

### Task 2: i18n copy + shared preview dialog

**Files:**
- Create: `src/components/quiz/JsonImportPreviewDialog.tsx`
- Modify: `src/i18n/messages/vi.ts` (inside `teach.bank` and `teach.quiz`), `src/i18n/messages/en.ts` (same two places)

**Interfaces:**
- Consumes: nothing from Task 1 at runtime (the dialog takes a plain report object, so it stays free of server imports).
- Produces, for Tasks 3–4:
  - `type JsonImportIssueView = { index: number; code: string; params?: Record<string, string | number> }`
  - `type JsonImportReportView = { total: number; validCount: number; usesMedia: boolean; errors: JsonImportIssueView[]; warnings: JsonImportIssueView[] }`
  - `default function JsonImportPreviewDialog(props: { open: boolean; fileName: string; report: JsonImportReportView | null; note?: string; mediaWarning?: boolean; busy?: boolean; onCancel: () => void; onConfirm: () => void })`
  - `JSON_IMPORT_FILE_ERROR_CODES: Set<string>` — the file-level codes a caller may translate straight off a failed response

- [ ] **Step 1: Add the Vietnamese copy**

In `src/i18n/messages/vi.ts`, find the `teach.bank` block containing `importDocx: "Nhập từ file Word",` (around line 1916) and add two keys right after `importDocxLocked`:

```ts
        importJson: "Nhập từ JSON",
        importJsonLocked: "Nâng cấp gói để sử dụng tính năng Nhập từ JSON",
```

Then find the `teach.quiz.import` block (the one starting `import: {` around line 2164) and add a **sibling** block immediately after its closing brace:

```ts
      importJson: {
        button: "Nhập từ JSON",
        importing: "Hệ thống đang đọc file…",
        dialogTitle: "Xem trước nội dung sẽ nhập",
        summary: "Đã đọc {total} câu từ {file}",
        validCount: "{count} câu hợp lệ",
        errorCount: "{count} câu bị bỏ qua",
        warningCount: "{count} lưu ý",
        bankUsage: "Ngân hàng câu hỏi sẽ dùng {used}/{limit} chỗ.",
        appendNote: "Sẽ thêm {count} câu vào {existing} câu hiện có.",
        mediaWarning:
          "Một số câu có kèm media. Chủ khóa học cần nâng cấp gói thì mới lưu được các câu này.",
        noValid: "Không có câu nào hợp lệ để nhập.",
        confirm: "Nhập {count} câu",
        cancel: "Hủy bỏ",
        success: "Đã nhập {count} câu hỏi.",
        error: "Không thể nhập dữ liệu từ file JSON.",
        itemPrefix: "Câu {index}",
        err: {
          MISSING_FILE: "Không tìm thấy tệp tải lên.",
          EMPTY_FILE: "Tệp rỗng.",
          FILE_TOO_LARGE: "Tệp quá lớn (tối đa 5 MB).",
          BAD_FILE_TYPE: "Chỉ chấp nhận tệp .json.",
          INVALID_JSON: "Tệp không phải JSON hợp lệ.",
          NOT_AN_ARRAY: "Nội dung JSON phải là một mảng các câu hỏi.",
          NO_QUESTIONS: "Tệp không chứa câu hỏi nào.",
          TOO_MANY_ITEMS: "Tệp chứa quá nhiều câu (tối đa 500 câu mỗi lần nhập).",
          NO_VALID_QUESTIONS: "Không có câu nào hợp lệ để nhập.",
          INVALID_ITEM: "Dữ liệu không phải một đối tượng câu hỏi.",
          MISSING_QUESTION: "Thiếu nội dung câu hỏi.",
          INVALID_ANSWERS: "Danh sách đáp án phải có từ {min} đến {max} mục, không mục nào rỗng.",
          MISSING_CORRECT: 'Thiếu trường "correct".',
          INVALID_CORRECT: 'Trường "correct" phải là số thứ tự, cách nhau bằng dấu phẩy.',
          CORRECT_OUT_OF_RANGE: 'Đáp án đúng số {value} vượt quá {count} đáp án hiện có.',
          DUPLICATE_CORRECT: 'Trường "correct" có số thứ tự bị lặp.',
          MULTIPLE_MEDIA: "Có {fields} — mỗi câu chỉ được tối đa 1 media.",
          INVALID_MEDIA_URL: 'Đường dẫn "{field}" không phải URL https hợp lệ.',
          INVALID_TAGS: "Trường tags phải là mảng chuỗi, tối đa {max} thẻ.",
          INVALID_EXPLANATION: "Trường explanation phải là chuỗi văn bản.",
        },
        warn: {
          UNKNOWN_FIELD: 'Bỏ qua trường không nhận diện được: "{field}".',
          ALL_ANSWERS_CORRECT: "Mọi đáp án đều được đánh dấu đúng.",
          DUPLICATE_ITEM: "Trùng hệt câu {otherIndex} — vẫn sẽ được nhập.",
        },
      },
```

- [ ] **Step 2: Add the English copy**

In `src/i18n/messages/en.ts`, mirror both edits. After `importDocxLocked` in `teach.bank` (around line 1929):

```ts
        importJson: "Import JSON",
        importJsonLocked: "Upgrade to import questions from JSON",
```

And as a sibling of the `teach.quiz.import` block (around line 2174):

```ts
      importJson: {
        button: "Import JSON",
        importing: "Reading file…",
        dialogTitle: "Import preview",
        summary: "Read {total} question(s) from {file}",
        validCount: "{count} valid",
        errorCount: "{count} skipped",
        warningCount: "{count} note(s)",
        bankUsage: "The bank will use {used} of {limit} slots.",
        appendNote: "Will add {count} question(s) to the {existing} already here.",
        mediaWarning:
          "Some questions carry media. The course owner needs a higher plan before these can be saved.",
        noValid: "No valid questions to import.",
        confirm: "Import {count} question(s)",
        cancel: "Cancel",
        success: "Imported {count} question(s).",
        error: "Could not import the JSON file.",
        itemPrefix: "Question {index}",
        err: {
          MISSING_FILE: "No file was uploaded.",
          EMPTY_FILE: "The file is empty.",
          FILE_TOO_LARGE: "The file is too large (max 5 MB).",
          BAD_FILE_TYPE: "Only .json files are supported.",
          INVALID_JSON: "The file is not valid JSON.",
          NOT_AN_ARRAY: "The JSON root must be an array of questions.",
          NO_QUESTIONS: "The file contains no questions.",
          TOO_MANY_ITEMS: "Too many questions in one file (max 500).",
          NO_VALID_QUESTIONS: "No valid questions to import.",
          INVALID_ITEM: "This entry is not a question object.",
          MISSING_QUESTION: "The question text is missing.",
          INVALID_ANSWERS: "Answers must be a list of {min}–{max} non-empty entries.",
          MISSING_CORRECT: 'The "correct" field is missing.',
          INVALID_CORRECT: 'The "correct" field must be comma-separated positions.',
          CORRECT_OUT_OF_RANGE: "Correct answer {value} exceeds the {count} answers available.",
          DUPLICATE_CORRECT: 'The "correct" field repeats a position.',
          MULTIPLE_MEDIA: "Found {fields} — only one media field is allowed per question.",
          INVALID_MEDIA_URL: '"{field}" is not a valid https URL.',
          INVALID_TAGS: "Tags must be an array of up to {max} non-empty strings.",
          INVALID_EXPLANATION: "The explanation field must be a string.",
        },
        warn: {
          UNKNOWN_FIELD: 'Ignored an unrecognised field: "{field}".',
          ALL_ANSWERS_CORRECT: "Every answer is marked correct.",
          DUPLICATE_ITEM: "Identical to question {otherIndex} — it will still be imported.",
        },
      },
```

- [ ] **Step 3: Verify both message files still typecheck**

Run: `npx tsc --noEmit -p tsconfig.json 2>&1 | grep -E "i18n/messages" || echo "messages OK"`
Expected: `messages OK`. (`en.ts` and `vi.ts` are structurally compared by the i18n types; a key present in one and missing in the other fails here.)

- [ ] **Step 4: Write the dialog component**

Create `src/components/quiz/JsonImportPreviewDialog.tsx`:

```tsx
"use client";

import { Box, Stack, Typography } from "@mui/material";
import ModernAlert from "@/components/ModernAlert";
import ModernButton from "@/components/ModernButton";
import ModernDialog from "@/components/ModernDialog";
import { useTranslation } from "@/contexts/LocaleContext";

/**
 * Preview for a JSON question import (D-248). Shared by the question bank and
 * the lesson quiz editor: both hand it the same report shape and decide for
 * themselves what "confirm" does (persist vs. append a draft).
 *
 * Presentation only — it never fetches. Issue codes are translated here so the
 * server can stay language-free.
 */

export type JsonImportIssueView = {
  index: number;
  code: string;
  params?: Record<string, string | number>;
};

export type JsonImportReportView = {
  total: number;
  validCount: number;
  usesMedia: boolean;
  errors: JsonImportIssueView[];
  warnings: JsonImportIssueView[];
};

/** File-level codes a caller may translate directly off a failed response. */
export const JSON_IMPORT_FILE_ERROR_CODES = new Set([
  "MISSING_FILE",
  "EMPTY_FILE",
  "FILE_TOO_LARGE",
  "BAD_FILE_TYPE",
  "INVALID_JSON",
  "NOT_AN_ARRAY",
  "NO_QUESTIONS",
  "TOO_MANY_ITEMS",
  "NO_VALID_QUESTIONS",
]);

interface Props {
  open: boolean;
  fileName: string;
  report: JsonImportReportView | null;
  /** Context line under the counts: bank usage, or "adds to N existing". */
  note?: string;
  /** Show the "owner needs a higher plan for media" caution. */
  mediaWarning?: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export default function JsonImportPreviewDialog({
  open,
  fileName,
  report,
  note,
  mediaWarning = false,
  busy = false,
  onCancel,
  onConfirm,
}: Props) {
  const { t } = useTranslation();
  if (!report) return null;

  const line = (kind: "err" | "warn", issue: JsonImportIssueView) =>
    `${t("teach.quiz.importJson.itemPrefix", { index: issue.index })} — ${t(
      `teach.quiz.importJson.${kind}.${issue.code}`,
      issue.params,
    )}`;

  const canConfirm = report.validCount > 0 && !busy;

  return (
    <ModernDialog
      open={open}
      onClose={onCancel}
      maxWidth="sm"
      showClose
      title={t("teach.quiz.importJson.dialogTitle")}
      footer={
        <>
          <ModernButton buttonVariant="ghost" onClick={onCancel} disabled={busy}>
            {t("teach.quiz.importJson.cancel")}
          </ModernButton>
          <ModernButton buttonVariant="primary" onClick={onConfirm} disabled={!canConfirm}>
            {t("teach.quiz.importJson.confirm", { count: report.validCount })}
          </ModernButton>
        </>
      }
    >
      <Stack spacing={1.5}>
        <Typography variant="body2">
          {t("teach.quiz.importJson.summary", { total: report.total, file: fileName })}
        </Typography>

        <Stack direction="row" spacing={2} sx={{ flexWrap: "wrap" }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            ✅ {t("teach.quiz.importJson.validCount", { count: report.validCount })}
          </Typography>
          {report.errors.length > 0 ? (
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              ❌ {t("teach.quiz.importJson.errorCount", { count: report.errors.length })}
            </Typography>
          ) : null}
          {report.warnings.length > 0 ? (
            <Typography variant="body2" sx={{ fontWeight: 600 }}>
              ⚠️ {t("teach.quiz.importJson.warningCount", { count: report.warnings.length })}
            </Typography>
          ) : null}
        </Stack>

        {note ? (
          <Typography variant="body2" sx={{ color: "text.secondary" }}>
            {note}
          </Typography>
        ) : null}

        {mediaWarning ? (
          <ModernAlert severity="warning">{t("teach.quiz.importJson.mediaWarning")}</ModernAlert>
        ) : null}

        {report.validCount === 0 ? (
          <ModernAlert severity="error">{t("teach.quiz.importJson.noValid")}</ModernAlert>
        ) : null}

        {report.errors.length > 0 || report.warnings.length > 0 ? (
          <Box sx={{ maxHeight: 260, overflowY: "auto", pr: 1 }}>
            <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
              {report.errors.map((e, i) => (
                <li key={`e${i}`}>
                  <Typography variant="body2" sx={{ color: "error.main" }}>
                    {line("err", e)}
                  </Typography>
                </li>
              ))}
              {report.warnings.map((w, i) => (
                <li key={`w${i}`}>
                  <Typography variant="body2" sx={{ color: "warning.main" }}>
                    {line("warn", w)}
                  </Typography>
                </li>
              ))}
            </Box>
          </Box>
        ) : null}
      </Stack>
    </ModernDialog>
  );
}
```

- [ ] **Step 5: Lint, format, typecheck**

Run: `npx eslint src/components/quiz/JsonImportPreviewDialog.tsx && npx prettier --write src/components/quiz/JsonImportPreviewDialog.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts`
Expected: no eslint errors.

- [ ] **Step 6: Commit**

```bash
git add src/components/quiz/JsonImportPreviewDialog.tsx src/i18n/messages/vi.ts src/i18n/messages/en.ts
git commit -m "feat(quiz): shared JSON import preview dialog + vi/en copy"
```

---

### Task 3: Bank import — route + BankManager wiring

End state: on `/teach/questions`, "Import JSON" reads a file, shows the preview, and on confirm writes the valid questions into the bank.

**Files:**
- Create: `src/app/api/bank/questions/import-json/route.ts`
- Modify: `src/app/teach/components/BankManager.tsx`

**Interfaces:**
- Consumes: `parseJsonQuiz`, `readJsonUpload` (Task 1); `JsonImportPreviewDialog`, `JsonImportReportView`, `JSON_IMPORT_FILE_ERROR_CODES` (Task 2).
- Produces: `POST /api/bank/questions/import-json` — multipart form with `file` and optional `commit=true`. Dry run returns `{ total, validCount, usesMedia, errors, warnings, bankUsed, bankLimit }`; commit returns `{ count }`.

- [ ] **Step 1: Write the bank route**

Create `src/app/api/bank/questions/import-json/route.ts`:

```ts
import type { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api-helpers";
import { requireAuth, requirePermission } from "@/lib/auth";
import { getLimit, requireFeature, requireWithin } from "@/lib/entitlements";
import { FEATURES } from "@/configs/features";
import { withFeature } from "@/lib/with-feature";
import { parseJsonQuiz, readJsonUpload } from "@/lib/json-quiz-import";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ─── POST /api/bank/questions/import-json ─────────────────────────────────────
// Two-phase JSON import into the teacher's bank (D-248):
//   commit=false (default) → parse + run the gates, write NOTHING, return the
//                            report the preview dialog renders;
//   commit=true            → re-parse (the server, never the client, decides
//                            what is valid) and persist in one transaction.
// Reuses the quiz_import_docx gate — JSON import is the same capability as the
// Word import, so no new registry key. The bank-size cap applies to the whole
// batch, and quiz_media is required when any question carries media.
export const POST = withFeature(FEATURES.QUIZ_IMPORT_DOCX, async (req: NextRequest) => {
  const user = await requireAuth(req);
  await requirePermission(req, "create", "bank_question", { ownerId: user.id });

  const form = await req.formData();
  const commit = form.get("commit") === "true";
  const text = await readJsonUpload(form);
  const report = parseJsonQuiz(text);
  const valid = report.questions;

  const used = await prisma.bankQuestion.count({ where: { ownerId: user.id } });
  const limit = await getLimit(req, FEATURES.QUESTION_BANK_SIZE);

  // Batch cap: (used + N) must fit the plan limit. `used + N - 1 >= limit`
  // ⇔ `used + N > limit`, so this rejects the whole batch with FEATURE_LOCKED.
  if (valid.length > 0) {
    await requireWithin(req, FEATURES.QUESTION_BANK_SIZE, used + valid.length - 1);
  }

  // Image/video/audio on a question is premium+ (quiz_media). Actor-scoped here,
  // matching POST /api/bank/questions — a bank is personal to its owner.
  const usesMedia = valid.some((q) => q.mediaUrl !== null);
  if (usesMedia) await requireFeature(req, FEATURES.QUIZ_MEDIA);

  if (!commit) {
    return jsonOk({
      total: report.total,
      validCount: valid.length,
      usesMedia,
      errors: report.errors,
      warnings: report.warnings,
      bankUsed: used,
      bankLimit: limit,
    });
  }

  if (valid.length === 0) return jsonError(422, "NO_VALID_QUESTIONS");

  await prisma.$transaction(
    async (tx) => {
      await Promise.all(
        valid.map((q) =>
          tx.bankQuestion.create({
            data: {
              ownerId: user.id,
              prompt: q.prompt,
              type: q.type,
              explanation: q.explanation,
              points: q.points,
              tags: q.tags,
              mediaUrl: q.mediaUrl,
              mediaKind: q.mediaKind,
              options: {
                create: q.options.map((o, i) => ({
                  text: o.text,
                  isCorrect: o.isCorrect,
                  sortOrder: i,
                })),
              },
            },
          }),
        ),
      );
    },
    { timeout: 30000 },
  );

  return jsonOk({ count: valid.length });
});
```

- [ ] **Step 2: Confirm the route compiles**

Run: `npx tsc --noEmit -p tsconfig.json 2>&1 | grep -E "import-json" || echo "route OK"`
Expected: `route OK`.

- [ ] **Step 3: Wire the button and two-phase call into BankManager**

In `src/app/teach/components/BankManager.tsx`:

(a) Add to the import block near the other `@/components` imports (after the `ModernTable` import on line 30):

```ts
import JsonImportPreviewDialog, {
  JSON_IMPORT_FILE_ERROR_CODES,
  type JsonImportReportView,
} from "@/components/quiz/JsonImportPreviewDialog";
```

(b) After the existing `const [importing, setImporting] = useState(false);` (line 78), add the JSON import state:

```ts
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const [jsonFile, setJsonFile] = useState<File | null>(null);
  const [jsonReport, setJsonReport] = useState<JsonImportReportView | null>(null);
```

(c) After the existing `importDocx` function (which ends on line 153), add:

```ts
  /** Translate a failed-response `error` string: a known code, else generic. */
  const jsonErrorText = (code: unknown) =>
    typeof code === "string" && JSON_IMPORT_FILE_ERROR_CODES.has(code)
      ? t(`teach.quiz.importJson.err.${code}`)
      : t("teach.quiz.importJson.error");

  /** Phase 1: parse + gate on the server, show the preview. Writes nothing. */
  const previewJson = async (file: File | null) => {
    if (!file) return;
    setImporting(true);
    setError(null);
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch("/api/bank/questions/import-json", { method: "POST", body });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(jsonErrorText(json.error));
      setJsonFile(file);
      setJsonReport(json.data as JsonImportReportView);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("teach.quiz.importJson.error"));
    } finally {
      setImporting(false);
      if (jsonInputRef.current) jsonInputRef.current.value = "";
    }
  };

  /** Phase 2: re-send the same file; the server re-parses and persists. */
  const commitJson = async () => {
    if (!jsonFile) return;
    setImporting(true);
    setError(null);
    try {
      const body = new FormData();
      body.append("file", jsonFile);
      body.append("commit", "true");
      const res = await fetch("/api/bank/questions/import-json", { method: "POST", body });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(jsonErrorText(json.error));
      snackbar.success(t("teach.quiz.importJson.success", { count: json.data.count }));
      setJsonReport(null);
      setJsonFile(null);
      setPage(1);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("teach.quiz.importJson.error"));
    } finally {
      setImporting(false);
    }
  };
```

(d) In the `PageHeader` action stack, immediately after the hidden `.docx` `<input>` (which closes on line 340), add the JSON button and its input:

```tsx
            <ModernButton
              buttonVariant="secondary"
              startIcon={canImportDocx ? <UploadIcon size={18} /> : <LockIcon size={18} />}
              disabled={importing}
              onClick={() =>
                canImportDocx
                  ? jsonInputRef.current?.click()
                  : openUpgrade(FEATURES.QUIZ_IMPORT_DOCX)
              }
            >
              {t("teach.bank.importJson")}
            </ModernButton>
            <input
              ref={jsonInputRef}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={(e) => {
                void previewJson(e.target.files?.[0] ?? null);
                e.target.value = ""; // allow re-selecting the same file
              }}
            />
```

(e) Render the dialog next to the existing delete-confirm `ModernDialog` near the end of the component's JSX (inside the `PageContainer`, before its closing tag):

```tsx
      <JsonImportPreviewDialog
        open={jsonReport !== null}
        fileName={jsonFile?.name ?? ""}
        report={jsonReport}
        note={
          jsonReport
            ? t("teach.quiz.importJson.bankUsage", {
                used: jsonReport.bankUsed + jsonReport.validCount,
                limit: jsonReport.bankLimit,
              })
            : undefined
        }
        busy={importing}
        onCancel={() => {
          setJsonReport(null);
          setJsonFile(null);
        }}
        onConfirm={() => void commitJson()}
      />
```

(f) The dry-run response carries two extra fields the shared view type does not declare. Widen the local state type declared in (b) to:

```ts
  const [jsonReport, setJsonReport] = useState<
    (JsonImportReportView & { bankUsed: number; bankLimit: number }) | null
  >(null);
```

- [ ] **Step 4: Typecheck, lint, format**

Run: `npx tsc --noEmit -p tsconfig.json 2>&1 | grep -E "BankManager|import-json" || echo "OK"` then `npx eslint src/app/teach/components/BankManager.tsx src/app/api/bank/questions/import-json/route.ts && npx prettier --write src/app/teach/components/BankManager.tsx src/app/api/bank/questions/import-json/route.ts`
Expected: `OK` and no eslint errors.

- [ ] **Step 5: Confirm the existing BankManager tests still pass**

Run: `npx vitest run src/app/teach/components/BankManager.test.tsx` (skip if the file does not exist — check with `ls src/app/teach/components/BankManager.test.tsx` first)
Expected: PASS, or "no test file" if none exists.

- [ ] **Step 6: Commit**

```bash
git add src/app/api/bank/questions/import-json/route.ts src/app/teach/components/BankManager.tsx
git commit -m "feat(bank): import questions from JSON with a two-phase preview"
```

---

### Task 4: Lesson-quiz import — route + QuizEditor wiring

End state: in a lesson's quiz editor, "Import JSON" shows the preview and appends the valid questions to the builder as an unsaved draft, media included.

**Files:**
- Create: `src/app/api/lessons/[id]/quiz/import-json/route.ts`
- Modify: `src/app/teach/components/QuizEditor.tsx`

**Interfaces:**
- Consumes: `parseJsonQuiz`, `readJsonUpload` (Task 1); `JsonImportPreviewDialog`, `JSON_IMPORT_FILE_ERROR_CODES`, `JsonImportReportView` (Task 2); the file's own existing `mapWireQuestion(q: WireQuestion): Question` (line 264), `WireQuestion` (line 234), `canMedia = useOwnerFeature(FEATURES.QUIZ_MEDIA)` (line 2223).
- Produces: `POST /api/lessons/[id]/quiz/import-json` → `{ total, validCount, usesMedia, errors, warnings, questions }` where each entry of `questions` is wire-shaped (`prompt`, `type`, `points`, `explanation`, `mediaUrl`, `mediaKind`, `options[{text,isCorrect}]`) so `mapWireQuestion` consumes it unchanged.

- [ ] **Step 1: Write the lesson route**

Create `src/app/api/lessons/[id]/quiz/import-json/route.ts`:

```ts
import type { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api-helpers";
import { requirePermission } from "@/lib/auth";
import { getLessonContext } from "@/lib/course-access";
import { FEATURES } from "@/configs/features";
import { withFeature } from "@/lib/with-feature";
import { parseJsonQuiz, readJsonUpload } from "@/lib/json-quiz-import";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// ─── POST /api/lessons/[id]/quiz/import-json ──────────────────────────────────
// Owner/admin upload a JSON question file; the server parses it into a
// reviewable draft (report + wire-shaped questions) and returns it. It does NOT
// persist — the teacher reviews it in the editor and saves through PUT …/quiz,
// which is where quiz_media is enforced on the course OWNER's tier. Mirrors the
// .docx import, except JSON carries one media attachment per question.
export const POST = withFeature(
  FEATURES.QUIZ_IMPORT_DOCX,
  async (req: NextRequest, { params }: Params) => {
    const { id } = await params;
    const ctx = await getLessonContext(id);
    if (!ctx) return jsonError(404, "Lesson not found");

    await requirePermission(req, "update", "quiz", { courseId: ctx.courseId });

    const text = await readJsonUpload(await req.formData());
    const report = parseJsonQuiz(text);

    return jsonOk({
      total: report.total,
      validCount: report.questions.length,
      usesMedia: report.questions.some((q) => q.mediaUrl !== null),
      errors: report.errors,
      warnings: report.warnings,
      questions: report.questions.map((q) => ({
        prompt: q.prompt,
        type: q.type,
        points: q.points,
        explanation: q.explanation,
        mediaUrl: q.mediaUrl,
        mediaKind: q.mediaKind,
        options: q.options,
      })),
    });
  },
);
```

- [ ] **Step 2: Confirm the route compiles**

Run: `npx tsc --noEmit -p tsconfig.json 2>&1 | grep -E "quiz/import-json" || echo "route OK"`
Expected: `route OK`.

- [ ] **Step 3: Wire the button, dialog and append into QuizEditor**

In `src/app/teach/components/QuizEditor.tsx`:

(a) Add next to the other component imports (near the `useOwnerFeature` import on line 54):

```ts
import JsonImportPreviewDialog, {
  JSON_IMPORT_FILE_ERROR_CODES,
  type JsonImportReportView,
} from "@/components/quiz/JsonImportPreviewDialog";
```

(b) After `const [pendingFile, setPendingFile] = useState<File | null>(null);` (line 2358), add:

```ts
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const [jsonReport, setJsonReport] = useState<JsonImportReportView | null>(null);
  const [jsonDraft, setJsonDraft] = useState<WireQuestion[]>([]);
  const [jsonFileName, setJsonFileName] = useState("");
```

(c) After the existing `onFilePicked` (which ends on line 2708), add the JSON handlers. `appendJsonDraft` reuses the exact starter-replacement rule `addFromBank` uses (line 2719), so an untouched blank quiz does not keep its empty first question:

```ts
  /** Translate a failed-response `error` string: a known code, else generic. */
  const jsonErrorText = (code: unknown) =>
    typeof code === "string" && JSON_IMPORT_FILE_ERROR_CODES.has(code)
      ? t(`teach.quiz.importJson.err.${code}`)
      : t("teach.quiz.importJson.error");

  const previewJson = async (file: File | null) => {
    if (!file) return;
    setImporting(true);
    setError(null);
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await apiFetch(`/api/lessons/${lessonId}/quiz/import-json`, {
        method: "POST",
        body,
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(jsonErrorText(json.error));
      setJsonFileName(file.name);
      setJsonDraft(json.data.questions as WireQuestion[]);
      setJsonReport(json.data as JsonImportReportView);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("teach.quiz.importJson.error"));
    } finally {
      setImporting(false);
    }
  };

  /** Append the reviewed draft — never replace, unlike the .docx import. */
  const appendJsonDraft = () => {
    const mapped: Question[] = jsonDraft.map(mapWireQuestion);
    setQuestions((qs) => {
      const isStarter =
        qs.length === 1 &&
        qs[0].prompt.trim() === "" &&
        qs[0].options.every((o) => o.text.trim() === "");
      return isStarter ? mapped : [...qs, ...mapped];
    });
    setJsonReport(null);
    setJsonDraft([]);
    snackbar.success(t("teach.quiz.importJson.success", { count: mapped.length }));
  };
```

(d) In the import toolbar `Stack` (line 3030), after the hidden `.docx` `<input>` that closes on line 3064, add:

```tsx
            <ModernButton
              buttonVariant="secondary"
              startIcon={canImportDocx ? <UploadIcon size={18} /> : <LockIcon size={18} />}
              disabled={importing}
              onClick={() =>
                canImportDocx
                  ? jsonInputRef.current?.click()
                  : openUpgrade(FEATURES.QUIZ_IMPORT_DOCX)
              }
            >
              {t("teach.quiz.importJson.button")}
            </ModernButton>
            <input
              ref={jsonInputRef}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={(e) => {
                void previewJson(e.target.files?.[0] ?? null);
                e.target.value = ""; // allow re-selecting the same file
              }}
            />
```

(e) Immediately after the `<BankPickerDialog … />` element (line 3065), add the preview dialog. `canMedia` is the owner-scoped `quiz_media` value already read on line 2223, so a co-teacher sees the same padlock the server will enforce at save time (D-219):

```tsx
            <JsonImportPreviewDialog
              open={jsonReport !== null}
              fileName={jsonFileName}
              report={jsonReport}
              note={
                jsonReport
                  ? t("teach.quiz.importJson.appendNote", {
                      count: jsonReport.validCount,
                      existing: questions.length,
                    })
                  : undefined
              }
              mediaWarning={Boolean(jsonReport?.usesMedia) && !canMedia}
              busy={importing}
              onCancel={() => {
                setJsonReport(null);
                setJsonDraft([]);
              }}
              onConfirm={appendJsonDraft}
            />
```

- [ ] **Step 4: Typecheck, lint, format**

Run: `npx tsc --noEmit -p tsconfig.json 2>&1 | grep -E "QuizEditor|quiz/import-json" || echo "OK"` then `npx eslint src/app/teach/components/QuizEditor.tsx "src/app/api/lessons/[id]/quiz/import-json/route.ts" && npx prettier --write src/app/teach/components/QuizEditor.tsx "src/app/api/lessons/[id]/quiz/import-json/route.ts"`
Expected: `OK` and no eslint errors.

- [ ] **Step 5: Run the QuizEditor suite**

Run: `npx vitest run src/app/teach/components/QuizEditor.test.tsx`
Expected: PASS. **Known gotcha:** this file has a pre-existing flaky save-flow test. If a failure is in the save-flow test and reproduces on a clean checkout of `master`, it is not yours — note it and move on. Any other failure is yours to fix.

- [ ] **Step 6: Commit**

```bash
git add "src/app/api/lessons/[id]/quiz/import-json/route.ts" src/app/teach/components/QuizEditor.tsx
git commit -m "feat(quiz): import questions from JSON into the lesson quiz editor"
```

---

### Task 5: Full verification, Decision Log, memory

**Files:**
- Modify: `docs/changelogs.html` (append one `DECISIONS[]` object)
- Modify: `docs/superpowers/specs/2026-07-25-json-quiz-import-design.md` (record the one addition made during planning)
- Modify: `C:\Users\lcdkhoa\.claude\projects\D--personal-repo-littlehouse-project\memory\MEMORY.md` + a memory file

- [ ] **Step 1: Run the full test suite**

Run: `npm run test 2>&1 | tail -25`
Expected: the same pass/fail profile as `master` plus the new parser tests green. The known-flaky `QuizEditor.test.tsx` save-flow test may fail; nothing else new may fail.

- [ ] **Step 2: Run lint and the production build**

Run: `npm run lint && npm run build 2>&1 | tail -25`
Expected: both green. Local `tsc` skips semantic checks against stale `.next/dev/types`, so **the build is the real typecheck** — do not skip it. If types fail on stale routes, `rm -rf .next` and rebuild.

- [ ] **Step 3: Smoke-test both paths against the dev server**

Run: `npm run dev`, then as a teacher account:
1. `/teach/questions` → "Import JSON" → pick `C:\Users\lcdkhoa\Desktop\sample_json.json`. Expected: dialog reports 151 read, 151 valid, 0 skipped, 1 duplicate warning, bank usage line. Confirm → 151 rows appear, each SINGLE_CHOICE, correct answer matching the 1-based `correct`, audio attached.
2. Edit one imported question → confirm the audio player shows the CDN URL.
3. Open a quiz lesson with existing questions → "Import JSON" → same file → confirm the note reads "will add 151 to the N already here", accept, and check the existing questions are **still there, first**, with the imported ones after. Do not save unless you want the data.
4. Craft a bad file (two media fields on one item, `correct: "9"` on another) and confirm both are listed as skipped and the rest still import.

- [ ] **Step 4: Record the addition made during planning**

The plan added one error code that the approved spec did not list: `INVALID_EXPLANATION` (a non-string `explanation` fails the item rather than being silently dropped). In `docs/superpowers/specs/2026-07-25-json-quiz-import-design.md` §3.2, add the row:

```markdown
| `explanation`, if present, is a string | `INVALID_EXPLANATION` |
```

- [ ] **Step 5: Append the Decision Log entry**

`docs/changelogs.html` is ~100k tokens — **do not read it whole**. `Read` only its last ~20 lines to match the object shape, then `Edit` the `];` tail to append. Use the next free ID (expected **D-248**; verify against the last entry):

```js
  { id: "D-248", date: "2026-07-25", title: "JSON question import (bank + lesson quiz)", decision: "Teachers can bulk-import questions from a flat JSON array (`question`/`answers`/`correct`/one optional `audioFile`|`videoFile`|`imageFile`/`explanation`/`tags`) into **both** the question bank and a lesson's quiz. One pure parser `src/lib/json-quiz-import.ts` owns the format; `correct` is **1-based**, comma-separated (`\"3,2\"` → `MULTIPLE_CHOICE`), and a two-answer question stays `SINGLE_CHOICE` (never `TRUE_FALSE`). At most one media field per item; links are stored as-is (no download, no MediaAsset row, no host allowlist). Invalid items are reported per item and **skipped** after a preview dialog the teacher must confirm; duplicates import as-is with a warning. Gated on the existing `quiz_import_docx` — **no new registry key, no migration**. The bank route is two-phase (dry-run report, then transactional commit) and also enforces `question_bank_size` + `quiz_media`; the lesson route persists nothing and appends to the builder (unlike the .docx import, which replaces).", notes: "Spec `docs/superpowers/specs/2026-07-25-json-quiz-import-design.md`. Caps: 5 MB, 500 items, 2–20 answers, https-only media URL ≤ 2048 chars, ≤ 20 tags. Tests ship for the parser only (D-245); routes + UI are explicit test debt." },
```

- [ ] **Step 6: Update memory**

Create `C:\Users\lcdkhoa\.claude\projects\D--personal-repo-littlehouse-project\memory\json-quiz-import-epic.md` recording: shipped state, branch `feat/json-quiz-import`, the owner's five decisions (both surfaces, reuse `quiz_import_docx`, preview-then-confirm, tags in the JSON, append not replace), and the test debt. Add one index line to `MEMORY.md`.

- [ ] **Step 7: Commit**

```bash
git add docs/changelogs.html docs/superpowers/specs/2026-07-25-json-quiz-import-design.md
git commit -m "docs: record D-248 JSON question import"
```

---

## Self-Review

**Spec coverage:** §2 format → Task 1 parser. §3.1 file rules → Task 1 (`readJsonUpload` + `parseJsonQuiz` throws). §3.2 item rules → Task 1 `parseItem`. §3.3 warnings → Task 1. §4 mapping → Task 1 `ParsedJsonQuestion`. §5.1 bank flow → Task 3. §5.2 lesson flow → Task 4. §6 gates → Task 3 (bank: all three) and Task 4 (lesson: import gate only, media deferred to `PUT …/quiz`, surfaced via `canMedia`). §7 response shapes → Tasks 3–4. §8 dialog → Task 2. §9 i18n → Task 2. §10 tests → Task 1. §12 file list → matches the File Structure table. **No gaps.**

**Placeholder scan:** every code step carries complete code; no "TBD", no "add validation", no "similar to Task N".

**Type consistency:** `ParsedJsonQuestion` / `JsonImportIssue` / `JsonImportReport` (Task 1) are used verbatim in Tasks 3–4. `JsonImportReportView` (Task 2) is the client-side subset; Task 3 widens it locally for `bankUsed`/`bankLimit`, which the bank route returns and the lesson route does not. `mapWireQuestion` and `WireQuestion` are referenced with their real signatures from `QuizEditor.tsx:264` and `:234`. The wire shape the lesson route returns matches `WireQuestion`'s optional `mediaUrl`/`mediaKind`/`options` fields exactly.

**One deliberate addition beyond the approved spec:** the `INVALID_EXPLANATION` error code, so a non-string `explanation` fails loudly rather than being dropped. Task 5 Step 4 folds it back into the spec.
