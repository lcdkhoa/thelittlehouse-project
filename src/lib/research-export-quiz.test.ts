import { beforeEach, describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import { createTranslator } from "@/i18n";
import { formatDateTime } from "./classroom-excel";
import type { QuestionResult, SnapshotQuestion } from "./quiz-question-results";
import type { ResearchExportContext, ResearchLesson } from "./research-export-context";
import {
  addQuizAttemptsSheet,
  addQuizQuestionsSheet,
  loadQuizExportData,
  resultsForAttempt,
  type QuizAttemptRow,
  type QuizExportData,
} from "./research-export-quiz";

const prismaMock = vi.hoisted(() => ({
  findAttempts: vi.fn(),
  findQuestions: vi.fn(),
}));

vi.mock("./prisma", () => ({
  prisma: {
    quizAttempt: { findMany: prismaMock.findAttempts },
    question: { findMany: prismaMock.findQuestions },
  },
}));

const t = createTranslator("vi");
const k = (key: string) => t(`teach.gradebook.excel.${key}`);

type LessonOptions = {
  id: string;
  type: string;
  unit?: number;
  quiz?: ResearchLesson["quiz"];
};

function lesson(options: LessonOptions): ResearchLesson {
  return {
    id: options.id,
    title: "1. Mục",
    code: "1",
    name: "Mục",
    unit: options.unit ?? 1,
    type: options.type,
    optional: false,
    moduleId: "m1",
    moduleTitle: "Bài 1",
    availableFrom: null,
    dueAt: null,
    quiz: options.quiz ?? null,
    assignment: null,
    discussionFields: null,
  };
}

function quizLesson(id = "l1", unit = 1): ResearchLesson {
  return lesson({
    id,
    type: "QUIZ",
    unit,
    quiz: { required: true, maxAttempts: 1, poolSize: null, questionCount: 2 },
  });
}

type ContextOptions = {
  lessons: ResearchLesson[];
  memberIds?: string[];
  users?: { id: string; name: string | null }[];
  codeByUser?: Map<string, string>;
};

function context(options: ContextOptions): ResearchExportContext {
  return {
    courseId: "course-1",
    classId: "class-1",
    memberIds: options.memberIds ?? ["u1"],
    users: options.users ?? [{ id: "u1", name: "Nguyễn Văn An" }],
    codeByUser: options.codeByUser ?? new Map([["u1", "HS01"]]),
    k,
    classTitle: "Lớp 12B2",
    courseTitle: "Khoá học",
    lessons: options.lessons,
  };
}

function attempt(over: Partial<QuizAttemptRow> & { id: string }): QuizAttemptRow {
  return {
    id: over.id,
    userId: over.userId ?? "u1",
    lessonId: over.lessonId ?? "l1",
    score: over.score ?? 8,
    passed: over.passed ?? true,
    answers: over.answers ?? null,
    servedQuestions: over.servedQuestions ?? null,
    questionResults: over.questionResults ?? null,
    retakeReflection: over.retakeReflection ?? null,
    startedAt: over.startedAt ?? null,
    durationSeconds: over.durationSeconds ?? null,
    createdAt: over.createdAt ?? new Date("2026-01-05T03:00:00Z"),
  };
}

function tfQuestion(id: string, sortOrder: number): SnapshotQuestion {
  return {
    id,
    type: "TRUE_FALSE",
    points: 1,
    data: null,
    sortOrder,
    prompt: id,
    options: [
      { id: `${id}-yes`, text: "Đúng", isCorrect: true, sortOrder: 0 },
      { id: `${id}-no`, text: "Sai", isCorrect: false, sortOrder: 1 },
    ],
  } as unknown as SnapshotQuestion;
}

function fillQuestion(id: string, sortOrder: number, accept: string[] = [id]): SnapshotQuestion {
  return {
    id,
    type: "FILL_BLANK",
    points: 1,
    sortOrder,
    prompt: id,
    options: [],
    data: { blanks: [{ accept }] },
  } as unknown as SnapshotQuestion;
}

function quizData(
  attempts: QuizAttemptRow[],
  questionsByLesson: Record<string, SnapshotQuestion[]> = {},
): QuizExportData {
  return { attempts, questionsByLesson: new Map(Object.entries(questionsByLesson)) };
}

function mustSheet(wb: ExcelJS.Workbook, name: string): ExcelJS.Worksheet {
  const sheet = wb.getWorksheet(name);
  if (!sheet) throw new Error(`sheet ${name} not found`);
  return sheet;
}

function attemptsSheet(ctx: ResearchExportContext, data: QuizExportData): ExcelJS.Worksheet {
  const wb = new ExcelJS.Workbook();
  addQuizAttemptsSheet(wb, ctx, data);
  return mustSheet(wb, k("sheetQuizAttempts"));
}

function questionsSheet(ctx: ResearchExportContext, data: QuizExportData): ExcelJS.Worksheet {
  const wb = new ExcelJS.Workbook();
  addQuizQuestionsSheet(wb, ctx, data);
  return mustSheet(wb, k("sheetQuizQuestions"));
}

function values(row: ExcelJS.Row, count: number): unknown[] {
  return Array.from({ length: count }, (_, index) => row.getCell(index + 1).value);
}

const SNAPSHOT: QuestionResult[] = [
  {
    questionId: "q1",
    order: "1",
    type: "TRUE_FALSE",
    chosen: "Đúng",
    correct: "Đúng",
    isCorrect: true,
  },
  {
    questionId: "q2",
    order: "2",
    type: "TRUE_FALSE",
    chosen: "Sai",
    correct: "Đúng",
    isCorrect: false,
  },
];

beforeEach(() => {
  vi.clearAllMocks();
});

describe("resultsForAttempt", () => {
  it("ưu tiên snapshot questionResults", () => {
    const outcome = resultsForAttempt(
      { answers: { q1: ["q1-yes"] }, questionResults: SNAPSHOT },
      [],
    );
    expect(outcome).toEqual({ results: SNAPSHOT, estimated: false });
  });

  it("chấm lại theo id khi mọi câu trả lời trỏ tới câu hỏi hiện tại", () => {
    const current = [tfQuestion("q1", 0), tfQuestion("q2", 1)];
    const outcome = resultsForAttempt(
      { answers: { q1: ["q1-yes"], q2: ["q2-no"] }, questionResults: null },
      current,
    );
    expect(outcome?.estimated).toBe(false);
    expect(outcome?.results.map((entry) => entry.order)).toEqual(["1", "2"]);
    expect(outcome?.results[0]?.isCorrect).toBe(true);
  });

  it("id đã đổi với câu trắc nghiệm ⇒ null (không đoán theo vị trí)", () => {
    const current = [tfQuestion("n1", 0), tfQuestion("n2", 1)];
    const outcome = resultsForAttempt(
      { answers: { old1: ["old1-yes"], old2: ["old2-no"] }, questionResults: null },
      current,
    );
    expect(outcome).toBeNull();
  });

  it("chỉ FILL_BLANK + servedQuestions: khớp vị trí an toàn và giữ chữ đã gõ", () => {
    const current = [
      fillQuestion("n1", 0, ["4", "bốn"]),
      fillQuestion("n2", 1, ["5", "năm"]),
      fillQuestion("n3", 2, ["6"]),
      fillQuestion("n4", 3, ["7"]),
      fillQuestion("n5", 4, ["8"]),
    ];
    const outcome = resultsForAttempt(
      {
        answers: { old1: ["bốn"], old2: ["5"] },
        questionResults: null,
        servedQuestions: [{ questionId: "n1" }, { questionId: "n2" }],
      },
      current,
    );
    expect(outcome?.estimated).toBe(true);
    expect(outcome?.results.map((entry) => entry.chosen)).toEqual(["bốn", "5"]);
  });

  it("pooled: servedQuestions 2/5 ⇒ chỉ 2 kết quả", () => {
    const current = [
      tfQuestion("n1", 0),
      tfQuestion("n2", 1),
      tfQuestion("n3", 2),
      tfQuestion("n4", 3),
      tfQuestion("n5", 4),
    ];
    const outcome = resultsForAttempt(
      {
        answers: { n1: ["n1-yes"], n2: ["n2-no"] },
        questionResults: null,
        servedQuestions: [{ questionId: "n1" }, { questionId: "n2" }],
      },
      current,
    );
    expect(outcome?.results).toHaveLength(2);
    expect(outcome?.results.map((entry) => entry.questionId)).toEqual(["n1", "n2"]);
  });

  it("served id không còn trong current ⇒ null", () => {
    const current = [tfQuestion("n1", 0), tfQuestion("n2", 1)];
    const outcome = resultsForAttempt(
      {
        answers: { old1: ["old1-yes"], old2: ["old2-no"] },
        questionResults: null,
        servedQuestions: [{ questionId: "n1" }, { questionId: "missing" }],
      },
      current,
    );
    expect(outcome).toBeNull();
  });

  it("pooled FILL_BLANK với served id đã mất ⇒ null (không ghép vị trí)", () => {
    const current = [
      fillQuestion("n1", 0),
      fillQuestion("n2", 1),
      fillQuestion("n3", 2),
      fillQuestion("n4", 3),
      fillQuestion("n5", 4),
    ];
    const outcome = resultsForAttempt(
      {
        answers: { old1: ["bốn"], old2: ["5"] },
        questionResults: null,
        servedQuestions: [{ questionId: "old1" }, { questionId: "old2" }],
      },
      current,
    );
    expect(outcome).toBeNull();
  });

  it("lệch số câu ⇒ null", () => {
    const current = [tfQuestion("n1", 0), tfQuestion("n2", 1)];
    const outcome = resultsForAttempt({ answers: { old1: ["x"] }, questionResults: null }, current);
    expect(outcome).toBeNull();
  });

  it("không có câu trả lời ⇒ null", () => {
    const current = [tfQuestion("n1", 0)];
    const outcome = resultsForAttempt({ answers: null, questionResults: null }, current);
    expect(outcome).toBeNull();
  });
});

describe("addQuizAttemptsSheet", () => {
  it("ghi đúng 13 tiêu đề cột", () => {
    const sheet = attemptsSheet(context({ lessons: [quizLesson()] }), quizData([]));
    expect(values(sheet.getRow(1), 13)).toEqual([
      k("colStudentCode"),
      k("colHoTen"),
      k("colClass"),
      k("colAccountType"),
      k("colUnit"),
      k("colQuizCode"),
      k("colAttemptN"),
      k("quizColStartedAt"),
      k("quizColSubmittedAt"),
      k("colCorrectCount"),
      k("colTotalQuestions"),
      k("colRetakeReflection"),
      k("colScorePct"),
    ]);
  });

  it("lượt thi: Bắt đầu = startedAt, Nộp = startedAt + durationSeconds", () => {
    const startedAt = new Date("2026-01-05T02:00:00Z");
    const sheet = attemptsSheet(
      context({ lessons: [quizLesson()] }),
      quizData([
        attempt({
          id: "a1",
          startedAt,
          durationSeconds: 3600,
          createdAt: new Date("2026-01-05T04:00:00Z"),
        }),
      ]),
    );
    const row = sheet.getRow(2);
    expect(row.getCell(8).value).toBe(formatDateTime(startedAt));
    const submittedAt = new Date(startedAt.getTime() + 3_600_000);
    expect(row.getCell(9).value).toBe(formatDateTime(submittedAt));
  });

  it("lượt thường: Bắt đầu = createdAt − durationSeconds kèm (ước tính)", () => {
    const createdAt = new Date("2026-01-05T03:00:00Z");
    const sheet = attemptsSheet(
      context({ lessons: [quizLesson()] }),
      quizData([attempt({ id: "a1", durationSeconds: 600, createdAt })]),
    );
    const row = sheet.getRow(2);
    const startedAt = new Date(createdAt.getTime() - 600_000);
    expect(row.getCell(8).value).toBe(`${formatDateTime(startedAt)} ${k("estimatedSuffix")}`);
    expect(row.getCell(9).value).toBe(formatDateTime(createdAt));
  });

  it("lượt thường không có durationSeconds: Bắt đầu để trống", () => {
    const sheet = attemptsSheet(
      context({ lessons: [quizLesson()] }),
      quizData([attempt({ id: "a1", durationSeconds: null })]),
    );
    expect(sheet.getRow(2).getCell(8).value).toBe("");
  });

  it("đếm số câu đúng / tổng số câu từ snapshot", () => {
    const sheet = attemptsSheet(
      context({ lessons: [quizLesson()] }),
      quizData([attempt({ id: "a1", questionResults: SNAPSHOT })], { l1: [tfQuestion("q1", 0)] }),
    );
    const row = sheet.getRow(2);
    expect(row.getCell(10).value).toBe(1);
    expect(row.getCell(11).value).toBe(2);
  });

  it("khớp vị trí chỉ với FILL_BLANK: ô đếm ghi kèm (ước tính)", () => {
    const current = [
      fillQuestion("n1", 0, ["4", "bốn"]),
      fillQuestion("n2", 1, ["5", "năm"]),
      fillQuestion("n3", 2, ["6"]),
      fillQuestion("n4", 3, ["7"]),
      fillQuestion("n5", 4, ["8"]),
    ];
    const sheet = attemptsSheet(
      context({ lessons: [quizLesson()] }),
      quizData(
        [
          attempt({
            id: "a1",
            answers: { old1: ["bốn"], old2: ["5"] },
            servedQuestions: [{ questionId: "n1" }, { questionId: "n2" }],
          }),
        ],
        { l1: current },
      ),
    );
    const row = sheet.getRow(2);
    expect(row.getCell(10).value).toBe("2 (ước tính)");
    expect(row.getCell(11).value).toBe("2 (ước tính)");
  });

  it("lệch số câu: ô đếm để trống", () => {
    const sheet = attemptsSheet(
      context({ lessons: [quizLesson()] }),
      quizData([attempt({ id: "a1", answers: { old1: ["x"] } })], {
        l1: [tfQuestion("n1", 0), tfQuestion("n2", 1)],
      }),
    );
    const row = sheet.getRow(2);
    expect(row.getCell(10).value).toBe("");
    expect(row.getCell(11).value).toBe("");
  });

  it("id đã đổi với câu trắc nghiệm: ô đếm để trống, không ghi 0", () => {
    const current = [tfQuestion("n1", 0), tfQuestion("n2", 1)];
    const sheet = attemptsSheet(
      context({ lessons: [quizLesson()] }),
      quizData(
        [
          attempt({
            id: "a1",
            answers: { old1: ["old1-yes"], old2: ["old2-no"] },
          }),
        ],
        { l1: current },
      ),
    );
    const row = sheet.getRow(2);
    expect(row.getCell(10).value).toBe("");
    expect(row.getCell(11).value).toBe("");
  });

  it("đánh số lần làm theo từng học sinh × bài", () => {
    const sheet = attemptsSheet(
      context({
        lessons: [quizLesson()],
        memberIds: ["u1", "u2"],
        users: [
          { id: "u1", name: "An" },
          { id: "u2", name: "Bình" },
        ],
        codeByUser: new Map([
          ["u1", "HS01"],
          ["u2", "HS02"],
        ]),
      }),
      quizData([
        attempt({ id: "a1", createdAt: new Date("2026-01-05T01:00:00Z") }),
        attempt({ id: "a2", createdAt: new Date("2026-01-06T01:00:00Z") }),
        attempt({ id: "b1", userId: "u2", createdAt: new Date("2026-01-07T01:00:00Z") }),
      ]),
    );
    expect([2, 3, 4].map((rowNo) => sheet.getRow(rowNo).getCell(7).value)).toEqual([1, 2, 1]);
  });

  it("ghi nội dung tự sự trước khi làm lại", () => {
    const sheet = attemptsSheet(
      context({ lessons: [quizLesson()] }),
      quizData([attempt({ id: "a1", retakeReflection: "Em sẽ ôn lại bài." })]),
    );
    expect(sheet.getRow(2).getCell(12).value).toBe("Em sẽ ôn lại bài.");
  });

  it("chỉ ghi bài QUIZ", () => {
    const sheet = attemptsSheet(
      context({ lessons: [quizLesson(), lesson({ id: "r1", type: "READING" })] }),
      quizData([attempt({ id: "a1", lessonId: "r1" })], { r1: [tfQuestion("q1", 0)] }),
    );
    expect(sheet.rowCount).toBe(1);
  });

  it("chỉ ghi học sinh trong memberIds", () => {
    const sheet = attemptsSheet(
      context({ lessons: [quizLesson()] }),
      quizData([attempt({ id: "a1", userId: "u2" })]),
    );
    expect(sheet.rowCount).toBe(1);
  });
});

describe("addQuizQuestionsSheet", () => {
  it("ghi đúng 11 tiêu đề cột", () => {
    const sheet = questionsSheet(context({ lessons: [quizLesson()] }), quizData([]));
    expect(values(sheet.getRow(1), 11)).toEqual([
      k("colStudentCode"),
      k("colHoTen"),
      k("colClass"),
      k("colAccountType"),
      k("colUnit"),
      k("colQuizCode"),
      k("colAttemptN"),
      k("colQuestionNo"),
      k("colChosen"),
      k("colCorrectAnswer"),
      k("colIsCorrect"),
    ]);
  });

  it("một dòng cho mỗi câu trong kết quả", () => {
    const sheet = questionsSheet(
      context({ lessons: [quizLesson()] }),
      quizData([attempt({ id: "a1", questionResults: SNAPSHOT })]),
    );
    expect(sheet.rowCount).toBe(3);
    expect(sheet.getRow(2).getCell(8).value).toBe("1");
    expect(sheet.getRow(3).getCell(11).value).toBe(0);
  });

  it("khớp vị trí chỉ với FILL_BLANK: ô Đúng/Sai ghi kèm (ước tính)", () => {
    const current = [
      fillQuestion("n1", 0, ["4", "bốn"]),
      fillQuestion("n2", 1, ["5", "năm"]),
      fillQuestion("n3", 2, ["6"]),
      fillQuestion("n4", 3, ["7"]),
      fillQuestion("n5", 4, ["8"]),
    ];
    const sheet = questionsSheet(
      context({ lessons: [quizLesson()] }),
      quizData(
        [
          attempt({
            id: "a1",
            answers: { old1: ["bốn"], old2: ["5"] },
            servedQuestions: [{ questionId: "n1" }, { questionId: "n2" }],
          }),
        ],
        { l1: current },
      ),
    );
    expect(sheet.rowCount).toBe(3);
    expect(sheet.getRow(2).getCell(11).value).toBe("1 (ước tính)");
  });

  it("id đã đổi với câu trắc nghiệm: không có dòng nào", () => {
    const current = [tfQuestion("n1", 0), tfQuestion("n2", 1)];
    const sheet = questionsSheet(
      context({ lessons: [quizLesson()] }),
      quizData(
        [
          attempt({
            id: "a1",
            answers: { old1: ["old1-yes"], old2: ["old2-no"] },
          }),
        ],
        { l1: current },
      ),
    );
    expect(sheet.rowCount).toBe(1);
  });
});

describe("loadQuizExportData", () => {
  it("chỉ nạp bài QUIZ và gom câu hỏi theo bài", async () => {
    prismaMock.findAttempts.mockResolvedValue([
      {
        id: "a1",
        userId: "u1",
        lessonId: "l1",
        score: 5,
        passed: true,
        answers: null,
        questionResults: null,
        retakeReflection: null,
        startedAt: null,
        durationSeconds: null,
        createdAt: new Date("2026-01-05T03:00:00Z"),
      },
    ]);
    prismaMock.findQuestions.mockResolvedValue([
      {
        id: "q1",
        type: "TRUE_FALSE",
        points: 1,
        sortOrder: 0,
        prompt: "P1",
        data: null,
        quiz: { lessonId: "l1" },
        options: [{ id: "o1", text: "Đúng", isCorrect: true, sortOrder: 0 }],
      },
    ]);

    const data = await loadQuizExportData(
      context({ lessons: [quizLesson("l1"), lesson({ id: "r1", type: "READING" })] }),
    );

    expect(data.attempts).toHaveLength(1);
    expect(data.attempts[0]?.id).toBe("a1");
    const questions = data.questionsByLesson.get("l1");
    expect(questions).toHaveLength(1);
    expect(questions?.[0]?.id).toBe("q1");
    expect(questions?.[0]?.options).toHaveLength(1);
    const args = prismaMock.findAttempts.mock.calls[0]?.[0] as {
      where: { lessonId: { in: string[] } };
      select: Record<string, unknown>;
    };
    expect(args.where.lessonId.in).toEqual(["l1"]);
    expect(args.select.servedQuestions).toBe(true);
  });

  it("không có bài QUIZ: không gọi DB", async () => {
    const data = await loadQuizExportData(
      context({ lessons: [lesson({ id: "r1", type: "READING" })] }),
    );
    expect(data.attempts).toEqual([]);
    expect(data.questionsByLesson.size).toBe(0);
    expect(prismaMock.findAttempts).not.toHaveBeenCalled();
    expect(prismaMock.findQuestions).not.toHaveBeenCalled();
  });
});
