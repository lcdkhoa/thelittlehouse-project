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
});
