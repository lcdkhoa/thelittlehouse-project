import type ExcelJS from "exceljs";
import {
  addResearchSheet,
  commonCells,
  finishSheet,
  textCell,
  timeCell,
} from "./research-export-common";
import type { ResearchExportContext, ResearchLesson } from "./research-export-context";

const ITEM_TYPE_KEY: Record<string, string> = {
  READING: "itemTypeReading",
  VIDEO: "itemTypeVideo",
  AUDIO: "itemTypeAudio",
  QUIZ: "itemTypeQuiz",
  ASSIGNMENT: "itemTypeAssignment",
  DISCUSSION: "itemTypeDiscussion",
};

function hasItems(value: unknown): boolean {
  return Array.isArray(value) && value.length > 0;
}

function isOptional(lesson: ResearchLesson): boolean {
  return lesson.optional || lesson.quiz?.required === false;
}

function itemTypeLabel(ctx: ResearchExportContext, lesson: ResearchLesson): string {
  if (lesson.type === "DISCUSSION" && hasItems(lesson.discussionFields)) {
    return ctx.k("itemTypeDiscussionFields");
  }
  if (lesson.type === "ASSIGNMENT" && hasItems(lesson.assignment?.questions)) {
    return ctx.k("itemTypeAssignmentQuestions");
  }
  const key = ITEM_TYPE_KEY[lesson.type];
  return key ? ctx.k(key) : textCell(lesson.type);
}

function allowedAttempts(ctx: ResearchExportContext, lesson: ResearchLesson): number | string {
  if (lesson.type === "QUIZ") return lesson.quiz?.maxAttempts ?? ctx.k("valUnlimited");
  if (lesson.type === "ASSIGNMENT") return ctx.k("valUnlimited");
  return "";
}

function questionCount(lesson: ResearchLesson): number | string {
  if (lesson.type !== "QUIZ") return "";
  return lesson.quiz?.poolSize ?? lesson.quiz?.questionCount ?? "";
}

/** "Danh mục mục": one row per course item (spec 2026-11-24 §7.3). */
export function addCatalogSheet(wb: ExcelJS.Workbook, ctx: ResearchExportContext): void {
  const sheet = addResearchSheet(wb, ctx.k("sheetCatalog"), [
    ctx.k("colStudentCode"),
    ctx.k("colHoTen"),
    ctx.k("colClass"),
    ctx.k("colAccountType"),
    ctx.k("colUnit"),
    ctx.k("colItemCode"),
    ctx.k("colItemName"),
    ctx.k("colRequired"),
    ctx.k("colItemType"),
    ctx.k("colAllowedAttempts"),
    ctx.k("colOpensAt"),
    ctx.k("colDueAt"),
    ctx.k("colQuestionCount"),
  ]);

  for (const lesson of ctx.lessons) {
    sheet.addRow([
      ...commonCells(ctx, "", lesson.unit),
      textCell(lesson.code),
      textCell(lesson.name),
      isOptional(lesson) ? ctx.k("valOptional") : ctx.k("valRequired"),
      itemTypeLabel(ctx, lesson),
      allowedAttempts(ctx, lesson),
      timeCell(lesson.availableFrom),
      timeCell(lesson.dueAt),
      questionCount(lesson),
    ]);
  }

  finishSheet(sheet);
}
