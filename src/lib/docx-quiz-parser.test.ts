import { beforeEach, describe, expect, it, vi } from "vitest";

// mammoth reads the .docx zip; we mock it to feed crafted HTML so the parser's
// structure logic can be exercised without a binary fixture. node-html-parser is real.
vi.mock("mammoth", () => ({ default: { convertToHtml: vi.fn() } }));

import mammoth from "mammoth";
import { parseDocxQuiz } from "./docx-quiz-parser";

const mockedConvert = vi.mocked(mammoth.convertToHtml);
const html = (h: string) => mockedConvert.mockResolvedValue({ value: h, messages: [] } as never);
const buf = Buffer.from("");

beforeEach(() => vi.clearAllMocks());

describe("parseDocxQuiz", () => {
  it("warns noQuestions on a structurally empty document", async () => {
    html("<p>Hello world</p>");
    const r = await parseDocxQuiz(buf);
    expect(r.questions).toEqual([]);
    expect(r.warnings).toEqual([{ code: "noQuestions" }]);
  });

  it("parses a single-choice question with a Câu→letter answer table", async () => {
    html(`
      <p>CÂU HỎI:</p>
      <p>TRẮC NGHIỆM KHÁCH QUAN:</p>
      <p>Câu 1: What is 2+2?</p>
      <p>A. 3</p>
      <p>B. 4</p>
      <p>C. 5</p>
      <p>ĐÁP ÁN:</p>
      <table><tr><td>Câu 1</td><td>B</td></tr></table>
    `);
    const r = await parseDocxQuiz(buf);
    expect(r.questions).toHaveLength(1);
    const q = r.questions[0];
    expect(q.type).toBe("SINGLE_CHOICE");
    expect(q.prompt).toBe("What is 2+2?");
    expect(q.options.map((o) => o.isCorrect)).toEqual([false, true, false]);
  });

  it("infers MULTIPLE_CHOICE when the key lists more than one correct letter", async () => {
    html(`
      <p>TRẮC NGHIỆM KHÁCH QUAN:</p>
      <p>Câu 1: Pick the even numbers</p>
      <p>A. 1</p>
      <p>B. 2</p>
      <p>C. 4</p>
      <p>ĐÁP ÁN:</p>
      <table><tr><td>Câu 1</td><td>B, C</td></tr></table>
    `);
    const r = await parseDocxQuiz(buf);
    expect(r.questions[0].type).toBe("MULTIPLE_CHOICE");
    expect(r.questions[0].options.map((o) => o.isCorrect)).toEqual([false, true, true]);
  });

  it("extracts an inline points marker from the prompt", async () => {
    html(`
      <p>TRẮC NGHIỆM KHÁCH QUAN:</p>
      <p>Câu 1: Capital of Vietnam? (2 điểm)</p>
      <p>A. Hanoi</p>
      <p>B. Hue</p>
      <p>ĐÁP ÁN:</p>
      <table><tr><td>Câu 1</td><td>A</td></tr></table>
    `);
    const r = await parseDocxQuiz(buf);
    expect(r.questions[0].points).toBe(2);
    expect(r.questions[0].prompt).toBe("Capital of Vietnam?");
  });

  it("parses a fill-in-the-blank question and its prose answer", async () => {
    html(`
      <p>CÂU HỎI ĐIỀN KHUYẾT:</p>
      <p>Câu 2: The sky is &lt;1&gt; and grass is &lt;2&gt;.</p>
      <p>ĐÁP ÁN:</p>
      <p>CÂU HỎI ĐIỀN KHUYẾT:</p>
      <p>Câu 2: blue, green / verdant</p>
    `);
    const r = await parseDocxQuiz(buf);
    const q = r.questions[0];
    expect(q.type).toBe("FILL_BLANK");
    expect(q.data?.blanks).toEqual([{ accept: ["blue"] }, { accept: ["green", "verdant"] }]);
  });

  it("parses a true/false question with one statement per option", async () => {
    html(`
      <p>CÂU HỎI ĐÚNG SAI:</p>
      <p>Câu 3: Evaluate the statements</p>
      <p>A. The Earth is round</p>
      <p>B. The Sun is cold</p>
      <p>ĐÁP ÁN:</p>
      <p>CÂU HỎI ĐÚNG SAI:</p>
      <p>Câu 3: Đúng, Sai</p>
    `);
    const r = await parseDocxQuiz(buf);
    const q = r.questions[0];
    expect(q.type).toBe("TRUE_FALSE");
    expect(q.options).toEqual([
      { text: "The Earth is round", isCorrect: true },
      { text: "The Sun is cold", isCorrect: false },
    ]);
  });

  it("warns when a choice question has no answer at all", async () => {
    html(`
      <p>TRẮC NGHIỆM KHÁCH QUAN:</p>
      <p>Câu 1: No key here</p>
      <p>A. one</p>
      <p>B. two</p>
    `);
    const r = await parseDocxQuiz(buf);
    expect(r.warnings).toContainEqual({ code: "noAnswer", params: { number: 1 } });
  });

  it("falls back to inline bold/marker correctness when the question has no answer-key entry", async () => {
    html(`
      <p>TRẮC NGHIỆM KHÁCH QUAN:</p>
      <p>Câu 1: Pick the right one</p>
      <p>A. wrong</p>
      <p>*B. right</p>
    `);
    const r = await parseDocxQuiz(buf);
    expect(r.questions[0].options.map((o) => o.isCorrect)).toEqual([false, true]);
    expect(r.warnings).not.toContainEqual({ code: "noAnswer", params: { number: 1 } });
  });

  it("warns answerOutOfRange for an answer-key letter with no matching option", async () => {
    html(`
      <p>TRẮC NGHIỆM KHÁCH QUAN:</p>
      <p>Câu 1: Two options only</p>
      <p>A. one</p>
      <p>B. two</p>
      <p>ĐÁP ÁN:</p>
      <table><tr><td>Câu 1</td><td>D</td></tr></table>
    `);
    const r = await parseDocxQuiz(buf);
    expect(r.warnings).toContainEqual({ code: "answerOutOfRange", params: { number: 1 } });
  });

  it("warns ambiguousAnswer and keeps only the first letter for an 'hoặc'/slash answer", async () => {
    html(`
      <p>TRẮC NGHIỆM KHÁCH QUAN:</p>
      <p>Câu 1: Ambiguous key</p>
      <p>A. one</p>
      <p>B. two</p>
      <p>C. three</p>
      <p>ĐÁP ÁN:</p>
      <table><tr><td>Câu 1</td><td>B hoặc C</td></tr></table>
    `);
    const r = await parseDocxQuiz(buf);
    expect(r.warnings).toContainEqual({ code: "ambiguousAnswer", params: { number: 1 } });
    expect(r.questions[0].options.map((o) => o.isCorrect)).toEqual([false, true, false]);
  });

  it("warns tooFewOptions for a choice question with fewer than 2 options, using a placeholder", async () => {
    html(`
      <p>TRẮC NGHIỆM KHÁCH QUAN:</p>
      <p>Câu 1: Only one option</p>
      <p>A. lonely</p>
    `);
    const r = await parseDocxQuiz(buf);
    expect(r.warnings).toContainEqual({ code: "tooFewOptions", params: { number: 1 } });
    expect(r.questions[0].options).toEqual([{ text: "lonely", isCorrect: false }]);
  });

  it("substitutes a placeholder option when a choice question has zero options at all", async () => {
    html(`
      <p>TRẮC NGHIỆM KHÁCH QUAN:</p>
      <p>Câu 1: No options were typed here</p>
    `);
    const r = await parseDocxQuiz(buf);
    expect(r.questions[0].options).toEqual([{ text: "", isCorrect: false }]);
  });

  it("warns missingFillAnswer and emits a single empty-accept blank when the answer key omits the question", async () => {
    html(`
      <p>CÂU HỎI ĐIỀN KHUYẾT:</p>
      <p>Câu 2: The sky is &lt;1&gt;.</p>
    `);
    const r = await parseDocxQuiz(buf);
    expect(r.warnings).toContainEqual({ code: "missingFillAnswer", params: { number: 2 } });
    expect(r.questions[0].data?.blanks).toEqual([{ accept: [""] }]);
  });

  it("rewrites (n) markers to <n> and warns blankCountMismatch when the marker count is still off", async () => {
    html(`
      <p>CÂU HỎI ĐIỀN KHUYẾT:</p>
      <p>Câu 2: The sky is (1) and the grass is (2).</p>
      <p>ĐÁP ÁN:</p>
      <p>CÂU HỎI ĐIỀN KHUYẾT:</p>
      <p>Câu 2: blue</p>
    `);
    const r = await parseDocxQuiz(buf);
    const q = r.questions[0];
    // Only 1 accepted answer (1 blank) but the prompt carries 2 markers → mismatch.
    expect(q.prompt).toContain("<1>");
    expect(r.warnings).toContainEqual(
      expect.objectContaining({
        code: "blankCountMismatch",
        params: expect.objectContaining({ number: 2 }),
      }),
    );
  });

  it("warns missingTfAnswer when a true/false question has no answer-key entry", async () => {
    html(`
      <p>CÂU HỎI ĐÚNG SAI:</p>
      <p>Câu 3: No key</p>
      <p>A. one</p>
      <p>B. two</p>
    `);
    const r = await parseDocxQuiz(buf);
    expect(r.warnings).toContainEqual({ code: "missingTfAnswer", params: { number: 3 } });
    // Every statement defaults to isCorrect:false when there's no answer to compare.
    expect(r.questions[0].options.every((o) => o.isCorrect === false)).toBe(true);
  });

  it("warns tfCountMismatch when the answer count doesn't match the statement count", async () => {
    html(`
      <p>CÂU HỎI ĐÚNG SAI:</p>
      <p>Câu 3: Mismatched count</p>
      <p>A. one</p>
      <p>B. two</p>
      <p>C. three</p>
      <p>ĐÁP ÁN:</p>
      <p>CÂU HỎI ĐÚNG SAI:</p>
      <p>Câu 3: Đúng, Sai</p>
    `);
    const r = await parseDocxQuiz(buf);
    expect(r.warnings).toContainEqual({
      code: "tfCountMismatch",
      params: { number: 3, statements: 3, answers: 2 },
    });
  });

  it("warns tooFewOptions for a true/false question with fewer than 2 statements", async () => {
    html(`
      <p>CÂU HỎI ĐÚNG SAI:</p>
      <p>Câu 3: Only one statement</p>
      <p>A. alone</p>
      <p>ĐÁP ÁN:</p>
      <p>CÂU HỎI ĐÚNG SAI:</p>
      <p>Câu 3: Đúng</p>
    `);
    const r = await parseDocxQuiz(buf);
    expect(r.warnings).toContainEqual({ code: "tooFewOptions", params: { number: 3 } });
  });

  it("parses a 3-pair answer table layout (Câu | Đáp án repeated across columns), skipping headers", async () => {
    html(`
      <p>TRẮC NGHIỆM KHÁCH QUAN:</p>
      <p>Câu 1: Q1</p>
      <p>A. a1</p>
      <p>B. b1</p>
      <p>Câu 2: Q2</p>
      <p>A. a2</p>
      <p>B. b2</p>
      <p>ĐÁP ÁN:</p>
      <table><tr>
        <td>Câu</td><td>Đáp án</td><td>Câu</td><td>Đáp án</td>
      </tr><tr>
        <td>Câu 1</td><td>A</td><td>Câu 2</td><td>B</td>
      </tr></table>
    `);
    const r = await parseDocxQuiz(buf);
    expect(r.questions[0].options.map((o) => o.isCorrect)).toEqual([true, false]);
    expect(r.questions[1].options.map((o) => o.isCorrect)).toEqual([false, true]);
  });

  it("extends a wrapped continuation line onto the prompt and onto the last option", async () => {
    html(`
      <p>TRẮC NGHIỆM KHÁCH QUAN:</p>
      <p>Câu 1: What is the capital</p>
      <p>of Vietnam?</p>
      <p>A. Hanoi</p>
      <p>the capital city</p>
      <p>B. Hue</p>
      <p>ĐÁP ÁN:</p>
      <table><tr><td>Câu 1</td><td>A</td></tr></table>
    `);
    const r = await parseDocxQuiz(buf);
    expect(r.questions[0].prompt).toBe("What is the capital of Vietnam?");
    expect(r.questions[0].options[0].text).toBe("Hanoi the capital city");
  });

  it("attaches an explanation line to the current question", async () => {
    html(`
      <p>TRẮC NGHIỆM KHÁCH QUAN:</p>
      <p>Câu 1: Q1</p>
      <p>A. a</p>
      <p>B. b</p>
      <p>Giải thích: because reasons</p>
      <p>ĐÁP ÁN:</p>
      <table><tr><td>Câu 1</td><td>A</td></tr></table>
    `);
    const r = await parseDocxQuiz(buf);
    expect(r.questions[0].explanation).toBe("because reasons");
  });

  it("ignores prose answer lines while still in the answers/mc section (handled by the table instead)", async () => {
    html(`
      <p>TRẮC NGHIỆM KHÁCH QUAN:</p>
      <p>Câu 1: Q1</p>
      <p>A. a</p>
      <p>B. b</p>
      <p>ĐÁP ÁN:</p>
      <p>TRẮC NGHIỆM KHÁCH QUAN:</p>
      <p>Câu 1: this prose line is ignored for MC</p>
      <table><tr><td>Câu 1</td><td>B</td></tr></table>
    `);
    const r = await parseDocxQuiz(buf);
    expect(r.questions[0].options.map((o) => o.isCorrect)).toEqual([false, true]);
  });

  it("ignores empty/whitespace-only lines", async () => {
    html(`
      <p>TRẮC NGHIỆM KHÁCH QUAN:</p>
      <p></p>
      <p>   </p>
      <p>Câu 1: Q1</p>
      <p>A. a</p>
      <p>B. b</p>
      <p>ĐÁP ÁN:</p>
      <table><tr><td>Câu 1</td><td>A</td></tr></table>
    `);
    const r = await parseDocxQuiz(buf);
    expect(r.questions).toHaveLength(1);
    expect(r.questions[0].options.map((o) => o.isCorrect)).toEqual([true, false]);
  });

  it("falls back to a real <strong>-tag bold option (not just prefix markers) when there is no answer-key entry", async () => {
    html(`
      <p>TRẮC NGHIỆM KHÁCH QUAN:</p>
      <p>Câu 1: Pick the bold one</p>
      <p>A. wrong</p>
      <p>B. <strong>right</strong></p>
    `);
    const r = await parseDocxQuiz(buf);
    expect(r.questions[0].options.map((o) => o.isCorrect)).toEqual([false, true]);
  });

  it("reads question lines out of an <ol> list, not just <p> paragraphs", async () => {
    html(`
      <p>TRẮC NGHIỆM KHÁCH QUAN:</p>
      <ol>
        <li>Câu 1: Q1</li>
        <li>A. a</li>
        <li>B. b</li>
      </ol>
      <p>ĐÁP ÁN:</p>
      <table><tr><td>Câu 1</td><td>B</td></tr></table>
    `);
    const r = await parseDocxQuiz(buf);
    expect(r.questions[0].options.map((o) => o.isCorrect)).toEqual([false, true]);
  });

  it("accepts a Đúng/Sai style value in the MC answer table (shared cell parser) without crashing", async () => {
    html(`
      <p>TRẮC NGHIỆM KHÁCH QUAN:</p>
      <p>Câu 1: Q1</p>
      <p>A. a</p>
      <p>B. b</p>
      <p>Câu 2: Q2</p>
      <p>A. a</p>
      <p>B. b</p>
      <p>ĐÁP ÁN:</p>
      <table><tr>
        <td>Câu 1</td><td>Đúng</td>
        <td>Câu 2</td><td>Sai</td>
      </tr></table>
    `);
    const r = await parseDocxQuiz(buf);
    // Neither "Đúng" nor "Sai" designates an option letter, so no option is
    // marked correct and the importer surfaces it for teacher review.
    expect(r.questions[0].options.every((o) => !o.isCorrect)).toBe(true);
    expect(r.questions[1].options.every((o) => !o.isCorrect)).toBe(true);
    expect(r.warnings).toContainEqual({ code: "noAnswer", params: { number: 1 } });
    expect(r.warnings).toContainEqual({ code: "noAnswer", params: { number: 2 } });
  });

  it("treats an answer-key cell with no recognizable letter as an empty answer", async () => {
    html(`
      <p>TRẮC NGHIỆM KHÁCH QUAN:</p>
      <p>Câu 1: Q1</p>
      <p>A. a</p>
      <p>B. b</p>
      <p>ĐÁP ÁN:</p>
      <table><tr><td>Câu 1</td><td>99</td></tr></table>
    `);
    const r = await parseDocxQuiz(buf);
    expect(r.questions[0].options.every((o) => !o.isCorrect)).toBe(true);
    expect(r.warnings).toContainEqual({ code: "noAnswer", params: { number: 1 } });
  });

  it("parses a single-cell inline 'Câu N: <answer>' table format", async () => {
    html(`
      <p>TRẮC NGHIỆM KHÁCH QUAN:</p>
      <p>Câu 1: Q1</p>
      <p>A. a</p>
      <p>B. b</p>
      <p>ĐÁP ÁN:</p>
      <table><tr><td>Câu 1: B</td></tr></table>
    `);
    const r = await parseDocxQuiz(buf);
    expect(r.questions[0].options.map((o) => o.isCorrect)).toEqual([false, true]);
  });

  it("skips a stray non-header, non-'Câu N' cell that precedes the question-number cell in a row", async () => {
    html(`
      <p>TRẮC NGHIỆM KHÁCH QUAN:</p>
      <p>Câu 1: Q1</p>
      <p>A. a</p>
      <p>B. b</p>
      <p>ĐÁP ÁN:</p>
      <table><tr><td>foo</td><td>Câu 1</td><td>B</td></tr></table>
    `);
    const r = await parseDocxQuiz(buf);
    expect(r.questions[0].options.map((o) => o.isCorrect)).toEqual([false, true]);
  });

  it("treats an unrecognized token in a true/false answer as matching neither statement", async () => {
    html(`
      <p>CÂU HỎI ĐÚNG SAI:</p>
      <p>Câu 3: Two statements</p>
      <p>A. one</p>
      <p>B. two</p>
      <p>ĐÁP ÁN:</p>
      <p>CÂU HỎI ĐÚNG SAI:</p>
      <p>Câu 3: Đúng, maybe</p>
    `);
    const r = await parseDocxQuiz(buf);
    expect(r.questions[0].options).toEqual([
      { text: "one", isCorrect: true },
      { text: "two", isCorrect: false },
    ]);
  });

  it("ignores a stray answer-region line that isn't a 'Câu N' prose line", async () => {
    html(`
      <p>CÂU HỎI ĐIỀN KHUYẾT:</p>
      <p>Câu 2: The sky is &lt;1&gt;.</p>
      <p>ĐÁP ÁN:</p>
      <p>CÂU HỎI ĐIỀN KHUYẾT:</p>
      <p>not an answer line at all</p>
      <p>Câu 2: blue</p>
    `);
    const r = await parseDocxQuiz(buf);
    expect(r.questions[0].data?.blanks).toEqual([{ accept: ["blue"] }]);
  });

  it("extends a fill-blank prompt across a wrapped continuation line without treating it as an option", async () => {
    html(`
      <p>CÂU HỎI ĐIỀN KHUYẾT:</p>
      <p>Câu 2: The sky is &lt;1&gt;</p>
      <p>and the grass is &lt;2&gt;.</p>
      <p>ĐÁP ÁN:</p>
      <p>CÂU HỎI ĐIỀN KHUYẾT:</p>
      <p>Câu 2: blue, green</p>
    `);
    const r = await parseDocxQuiz(buf);
    expect(r.questions[0].prompt).toBe("The sky is <1> and the grass is <2>.");
  });
});
