import "server-only";
import type ExcelJS from "exceljs";
import type { ResearchSheetContext } from "./classroom-excel-research";
import type { ExportSheetId } from "./export-sheets";
import { loadResearchExportContext } from "./research-export-context";
import { addCatalogSheet } from "./research-export-catalog";
import { addItemProgressSheet } from "./research-export-progress";
import {
  addQuizAttemptsSheet,
  addQuizQuestionsSheet,
  loadQuizExportData,
  type QuizExportData,
} from "./research-export-quiz";
import {
  addPerItemSheets,
  addSubmissionsSheet,
  loadSubmissionExportData,
  type VersionRow,
} from "./research-export-submissions";

/** The six NEW research sheets (spec 2026-11-24 §7). */
const RESEARCH_SHEET_IDS = [
  "catalog",
  "itemProgress",
  "quizAttempts",
  "quizQuestions",
  "submissions",
  "perItem",
] as const;

/**
 * Adds the selected research sheets in `EXPORT_SHEET_IDS` order. Each case is an
 * empty placeholder until its task lands; unknown / unimplemented ids are skipped.
 * No research sheet selected ⇒ not a single DB call.
 */
export async function addResearchExportSheets(
  wb: ExcelJS.Workbook,
  base: ResearchSheetContext,
  selected: readonly ExportSheetId[],
): Promise<void> {
  const wanted = selected.filter((id) => (RESEARCH_SHEET_IDS as readonly string[]).includes(id));
  if (wanted.length === 0) return;

  const ctx = await loadResearchExportContext(base);

  // Hai sheet quiz dùng chung một lần nạp (spec 2026-11-24 §7.3): chỉ nạp khi
  // người dùng chọn "Kiểm tra từng lần" hoặc "Từng câu".
  let quizDataPromise: Promise<QuizExportData> | null = null;
  const quizData = (): Promise<QuizExportData> => {
    quizDataPromise ??= loadQuizExportData(ctx);
    return quizDataPromise;
  };

  // "Bài nộp" và "Trang theo mục" dùng chung một lần nạp (spec 2026-11-24 §7.3).
  let submissionRowsPromise: Promise<VersionRow[]> | null = null;
  const submissionRows = (): Promise<VersionRow[]> => {
    submissionRowsPromise ??= loadSubmissionExportData(ctx);
    return submissionRowsPromise;
  };

  for (const id of selected) {
    switch (id) {
      case "catalog": // Task 10
        addCatalogSheet(wb, ctx);
        break;
      case "itemProgress": // Task 11
        await addItemProgressSheet(wb, ctx);
        break;
      case "quizAttempts": // Task 12
        addQuizAttemptsSheet(wb, ctx, await quizData());
        break;
      case "quizQuestions": // Task 13
        addQuizQuestionsSheet(wb, ctx, await quizData());
        break;
      case "submissions": // Task 14
        addSubmissionsSheet(wb, ctx, await submissionRows());
        break;
      case "perItem": // Task 15
        await addPerItemSheets(
          wb,
          ctx,
          await submissionRows(),
          new Set(wb.worksheets.map((sheet) => sheet.name)),
        );
        break;
      default:
        break;
    }
  }
}
