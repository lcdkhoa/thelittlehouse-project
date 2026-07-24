import { describe, expect, it } from "vitest";
import { DomainError } from "./domain-error";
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
    expect(() => parse(many)).toThrowError(expect.objectContaining({ message: "TOO_MANY_ITEMS" }));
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
    expect(codesFor({ ...base, answers: ["only one"], correct: "1" })).toContain("INVALID_ANSWERS");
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
    expect(r.warnings).toEqual([{ index: 2, code: "DUPLICATE_ITEM", params: { otherIndex: 1 } }]);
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
