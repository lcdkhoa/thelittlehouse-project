import { beforeEach, describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import { createTranslator } from "@/i18n";
import type { ResearchSheetContext } from "./classroom-excel-research";
import { loadResearchExportContext, type ResearchExportContext } from "./research-export-context";
import { addResearchExportSheets } from "./research-export";
import { loadQuizExportData, type QuizExportData } from "./research-export-quiz";
import { loadSubmissionExportData } from "./research-export-submissions";

vi.mock("./prisma", () => ({ prisma: {} }));
vi.mock("./research-export-context", () => ({ loadResearchExportContext: vi.fn() }));
vi.mock("./research-export-quiz", () => ({
  loadQuizExportData: vi.fn(),
  addQuizAttemptsSheet: vi.fn(),
  addQuizQuestionsSheet: vi.fn(),
}));
vi.mock("./research-export-submissions", () => ({
  loadSubmissionExportData: vi.fn(),
  addSubmissionsSheet: vi.fn(),
  addPerItemSheets: vi.fn(),
}));

const t = createTranslator("vi");
const k = (key: string) => t(`teach.gradebook.excel.${key}`);

function base(): ResearchSheetContext {
  return {
    courseId: "course-1",
    classId: "class-1",
    memberIds: [],
    users: [],
    codeByUser: new Map(),
    k,
  };
}

function emptyContext(): ResearchExportContext {
  return {
    ...base(),
    classTitle: "Lớp 12B2",
    courseTitle: "Khoá học",
    lessons: [],
  };
}

function emptyQuizData(): QuizExportData {
  return { attempts: [], questionsByLesson: new Map() };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("addResearchExportSheets", () => {
  it("không chọn sheet nghiên cứu mới: không nạp context", async () => {
    const wb = new ExcelJS.Workbook();
    await addResearchExportSheets(wb, base(), []);
    expect(vi.mocked(loadResearchExportContext)).not.toHaveBeenCalled();
  });

  it("chọn catalog: nạp context một lần và thêm sheet", async () => {
    const wb = new ExcelJS.Workbook();
    vi.mocked(loadResearchExportContext).mockResolvedValue(emptyContext());
    await addResearchExportSheets(wb, base(), ["catalog"]);

    expect(vi.mocked(loadResearchExportContext)).toHaveBeenCalledTimes(1);
    const sheet = wb.getWorksheet(k("sheetCatalog"));
    expect(sheet).toBeDefined();
    expect(sheet?.rowCount).toBe(1);
  });

  it("chọn hai sheet quiz: chỉ nạp dữ liệu quiz một lần", async () => {
    const wb = new ExcelJS.Workbook();
    vi.mocked(loadResearchExportContext).mockResolvedValue(emptyContext());
    vi.mocked(loadQuizExportData).mockResolvedValue(emptyQuizData());
    await addResearchExportSheets(wb, base(), ["quizAttempts", "quizQuestions"]);

    expect(vi.mocked(loadQuizExportData)).toHaveBeenCalledTimes(1);
  });

  it("chọn Bài nộp + Trang theo mục: chỉ nạp dữ liệu bài nộp một lần", async () => {
    const wb = new ExcelJS.Workbook();
    vi.mocked(loadResearchExportContext).mockResolvedValue(emptyContext());
    vi.mocked(loadSubmissionExportData).mockResolvedValue([]);
    await addResearchExportSheets(wb, base(), ["submissions", "perItem"]);
    expect(vi.mocked(loadSubmissionExportData)).toHaveBeenCalledTimes(1);
  });
});
