import "server-only";
import type ExcelJS from "exceljs";
import { readSubmissionObject, submissionContentKey } from "@/utils/submission-content";
import {
  docToPlainText,
  isChoiceAnswer,
  orphanAnswerIds,
  parseQuestions,
  readAnswers,
  splitPrompt,
  type AssignmentQuestion,
  type ChoiceAnswer,
} from "./assignment-questions";
import { sortResearchUsers } from "./classroom-excel-research";
import {
  parseDiscussionFields,
  parseFieldValues,
  type DiscussionField,
  type DiscussionFieldValues,
} from "./discussion-fields";
import { prisma } from "./prisma";
import {
  addResearchSheet,
  commonCells,
  finishSheet,
  mapLimit,
  textCell,
  timeCell,
} from "./research-export-common";
import type { ResearchExportContext, ResearchLesson } from "./research-export-context";

/**
 * Một bản nộp bất biến của học sinh, đủ cho cả hai trang tính "Bài nộp" và
 * "Trang theo mục" (spec 2026-11-24 §7.3).
 */
export type VersionRow = {
  submissionId: string;
  assignmentId: string;
  lessonId: string;
  userId: string;
  versionNo: number;
  submittedAt: Date;
  content: unknown;
  attachments: { key: string; name: string }[];
  revisionReason: string | null;
  grade: number | null;
  feedback: string | null;
  gradedAt: Date | null;
};

type AttachmentRef = { key: string; name: string };

/** Bản nộp trước khi đọc body từ R2 (spec 2026-11-24 §7.3). */
type DraftVersion = {
  submissionId: string;
  assignmentId: string;
  lessonId: string;
  userId: string;
  versionNo: number;
  submittedAt: Date;
  contentKey: string | null;
  attachments: AttachmentRef[];
  revisionReason: string | null;
  grade: number | null;
  feedback: string | null;
  gradedAt: Date | null;
};

/** Excel không cho phép các ký tự này trong tên trang tính (spec 2026-11-24 §7.3). */
const FORBIDDEN_SHEET_CHARS = /[[\]:*?/\\]/g;

const MAX_SHEET_NAME = 31;

/**
 * Tên trang tính hợp lệ: bỏ `[]:*?/\`, cắt còn 31 ký tự, rỗng ⇒ "Sheet";
 * trùng với `taken` ⇒ thêm " (2)", " (3)"… mà vẫn ≤ 31 ký tự. Kết quả được
 * thêm vào `taken` (spec 2026-11-24 §7.3).
 */
export function safeSheetName(raw: string, taken: Set<string>): string {
  const cleaned = raw
    .replace(FORBIDDEN_SHEET_CHARS, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_SHEET_NAME);
  const base = cleaned || "Sheet";

  let candidate = base;
  let counter = 2;
  while (taken.has(candidate)) {
    const suffix = ` (${counter})`;
    candidate = `${base.slice(0, MAX_SHEET_NAME - suffix.length).trimEnd()}${suffix}`;
    counter += 1;
  }

  taken.add(candidate);
  return candidate;
}

/**
 * Tên tệp tải về: `<mã HS>_B<unit>_<mã mục>_ban<lượt>[_<thứ tự>]<đuôi>`.
 * Mã HS rỗng ⇒ "HS"; mã mục rỗng ⇒ "muc" (spec 2026-11-24 §7.3).
 */
export function attachmentFileName(
  code: string,
  unit: number,
  itemCode: string,
  versionNo: number,
  index: number,
  total: number,
  originalName: string,
): string {
  const dot = originalName.lastIndexOf(".");
  const ext = dot > 0 ? originalName.slice(dot).toLowerCase() : "";
  const studentCode = code.trim() || "HS";
  const item = itemCode.trim() || "muc";
  const order = total > 1 ? `_${index + 1}` : "";
  return `${studentCode}_B${unit}_${item}_ban${versionNo}${order}${ext}`;
}

function readAttachments(raw: unknown): AttachmentRef[] {
  if (!Array.isArray(raw)) return [];
  const out: AttachmentRef[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const record = entry as Record<string, unknown>;
    const key = record.key;
    const rawName = record.name;
    if (typeof key !== "string" || key.length === 0) continue;
    const name =
      typeof rawName === "string" && rawName.length > 0
        ? rawName
        : key.slice(key.lastIndexOf("/") + 1);
    out.push({ key, name });
  }
  return out;
}

/** Doc ProseMirror (hoặc chuỗi) ⇒ chữ thuần; `null` ⇒ "". */
function plainValue(value: unknown): string {
  return typeof value === "string" ? value : docToPlainText(value).trim();
}

/** Một câu trả lời CHOICE ⇒ phương án đã chọn + "Khác" + phần giải thích. */
function choiceText(q: AssignmentQuestion, answer: ChoiceAnswer, withExplanation: boolean): string {
  const options = q.choice?.options ?? [];
  const picked = options
    .filter((option) => answer.selected.includes(option.id))
    .map((option) => option.text);
  const parts: string[] = [];
  if (picked.length > 0) parts.push(picked.join("; "));
  if (answer.other) parts.push(`Khác: ${answer.other}`);
  const joined = parts.join("; ");
  if (!withExplanation) return joined;
  const explanation = typeof answer.text === "string" ? answer.text.trim() : "";
  if (!explanation) return joined;
  return joined ? `${joined} — ${explanation}` : explanation;
}

/** Câu trả lời của một câu hỏi ⇒ chữ cho ô "Nội dung chữ HS gõ". */
function answerText(q: AssignmentQuestion, value: unknown): string {
  if (value == null) return "";
  if (q.inputKind === "CHOICE") {
    if (!isChoiceAnswer(value)) return plainValue(value);
    return choiceText(q, value, true);
  }
  return plainValue(value);
}

/**
 * Chữ học sinh gõ: không có câu hỏi ⇒ body legacy một ô; có câu hỏi ⇒ từng dòng
 * "Câu N: …" theo đúng thứ tự câu hỏi (spec 2026-11-24 §7.3).
 */
export function plainAnswerText(content: unknown, questions: AssignmentQuestion[] | null): string {
  const parsed = readAnswers(content);
  if (!questions || questions.length === 0) return textCell(plainValue(parsed.legacyDoc));
  const lines = questions.map(
    (question, index) => `Câu ${index + 1}: ${answerText(question, parsed.answers[question.id])}`,
  );
  return textCell(lines.join("\n"));
}

/**
 * Nạp toàn bộ bản nộp của các bài tập ASSIGNMENT trong lớp. Bản nộp không có
 * `SubmissionVersion` nào được coi là MỘT bản (legacy) — spec 2026-11-24 §6.3.
 */
export async function loadSubmissionExportData(ctx: ResearchExportContext): Promise<VersionRow[]> {
  const assignmentLessons: ResearchLesson[] = [];
  const assignmentIds: string[] = [];
  const lessonByAssignmentId = new Map<string, ResearchLesson>();
  for (const lesson of ctx.lessons) {
    if (lesson.type !== "ASSIGNMENT" || !lesson.assignment) continue;
    assignmentLessons.push(lesson);
    assignmentIds.push(lesson.assignment.id);
    lessonByAssignmentId.set(lesson.assignment.id, lesson);
  }
  if (assignmentIds.length === 0 || ctx.memberIds.length === 0) return [];

  const submissions = await prisma.submission.findMany({
    where: { assignmentId: { in: assignmentIds }, userId: { in: ctx.memberIds } },
    select: {
      id: true,
      assignmentId: true,
      userId: true,
      submittedAt: true,
      attachments: true,
      grade: true,
      feedback: true,
      gradedAt: true,
      versions: {
        select: {
          versionNo: true,
          submittedAt: true,
          contentKey: true,
          attachments: true,
          revisionReason: true,
          grade: true,
          feedback: true,
          gradedAt: true,
        },
        orderBy: { versionNo: "asc" },
      },
    },
  });

  const drafts: DraftVersion[] = [];
  for (const submission of submissions) {
    const lesson = lessonByAssignmentId.get(submission.assignmentId);
    if (!lesson) continue;

    const versions =
      submission.versions.length > 0
        ? submission.versions
        : [
            {
              versionNo: 1,
              submittedAt: submission.submittedAt,
              contentKey: submissionContentKey(
                ctx.courseId,
                submission.assignmentId,
                submission.userId,
              ),
              attachments: submission.attachments,
              revisionReason: null,
              grade: submission.grade,
              feedback: submission.feedback,
              gradedAt: submission.gradedAt,
            },
          ];

    for (const version of versions) {
      drafts.push({
        submissionId: submission.id,
        assignmentId: submission.assignmentId,
        lessonId: lesson.id,
        userId: submission.userId,
        versionNo: version.versionNo,
        submittedAt: version.submittedAt ?? submission.submittedAt ?? new Date(0),
        contentKey: version.contentKey,
        attachments: readAttachments(version.attachments),
        revisionReason: version.revisionReason,
        grade: version.grade,
        feedback: version.feedback,
        gradedAt: version.gradedAt,
      });
    }
  }

  // Mỗi khoá R2 chỉ đọc MỘT lần, tối đa 8 request song song (spec 2026-11-24 §7.3).
  const contentKeys = [
    ...new Set(drafts.flatMap((draft) => (draft.contentKey ? [draft.contentKey] : []))),
  ];
  const contentByKey = new Map<string, unknown>();
  if (contentKeys.length > 0) {
    const contents = await mapLimit(contentKeys, 8, (key) => readSubmissionObject(key));
    contentKeys.forEach((key, index) => contentByKey.set(key, contents[index]));
  }

  const grouped = new Map<string, VersionRow[]>();
  for (const draft of drafts) {
    const row: VersionRow = {
      submissionId: draft.submissionId,
      assignmentId: draft.assignmentId,
      lessonId: draft.lessonId,
      userId: draft.userId,
      versionNo: draft.versionNo,
      submittedAt: draft.submittedAt,
      content: draft.contentKey ? contentByKey.get(draft.contentKey) : null,
      attachments: draft.attachments,
      revisionReason: draft.revisionReason,
      grade: draft.grade,
      feedback: draft.feedback,
      gradedAt: draft.gradedAt,
    };
    const key = `${row.lessonId}:${row.userId}`;
    const list = grouped.get(key);
    if (list) list.push(row);
    else grouped.set(key, [row]);
  }
  for (const list of grouped.values()) list.sort((a, b) => a.versionNo - b.versionNo);

  const rows: VersionRow[] = [];
  const students = sortResearchUsers(ctx);
  for (const lesson of assignmentLessons) {
    for (const student of students) {
      const versions = grouped.get(`${lesson.id}:${student.id}`);
      if (!versions) continue;
      rows.push(...versions);
    }
  }
  return rows;
}

/** Ghép tên tệp đính kèm của một bản nộp (spec 2026-11-24 §7.3). */
function attachmentNames(
  row: VersionRow,
  lesson: ResearchLesson,
  code: string,
  total: number,
): string {
  return row.attachments
    .map((attachment, index) =>
      attachmentFileName(
        code,
        lesson.unit,
        lesson.code,
        row.versionNo,
        index,
        total,
        attachment.name,
      ),
    )
    .join("; ");
}

/** Đường dẫn tải từng tệp của MỘT bản nộp (spec 2026-11-24 §7.3). */
function downloadLinks(row: VersionRow, origin: string | undefined): string {
  const base = origin ?? "";
  return row.attachments
    .map(
      (_attachment, index) =>
        `${base}/api/submissions/${row.submissionId}/versions/${row.versionNo}/files/${index}`,
    )
    .join("\n");
}

/** Trang tính "Bài nộp": một dòng cho mỗi bản nộp (spec 2026-11-24 §7.3). */
export function addSubmissionsSheet(
  wb: ExcelJS.Workbook,
  ctx: ResearchExportContext,
  rows: VersionRow[],
): void {
  const sheet = addResearchSheet(wb, ctx.k("sheetSubmissions"), [
    ctx.k("colStudentCode"),
    ctx.k("colHoTen"),
    ctx.k("colClass"),
    ctx.k("colAccountType"),
    ctx.k("colUnit"),
    ctx.k("colItemCode"),
    ctx.k("colVersionNo"),
    ctx.k("subColSubmittedAt"),
    ctx.k("colTextContent"),
    ctx.k("colAttachmentNames"),
    ctx.k("colAttachmentLinks"),
    ctx.k("colGrade"),
    ctx.k("colTeacherFeedback"),
    ctx.k("colFeedbackAt"),
    ctx.k("colRevisionReason"),
  ]);

  const questionsByLesson = new Map<string, AssignmentQuestion[] | null>();
  const questionsFor = (lesson: ResearchLesson): AssignmentQuestion[] | null => {
    if (!questionsByLesson.has(lesson.id)) {
      questionsByLesson.set(lesson.id, parseQuestions(lesson.assignment?.questions));
    }
    return questionsByLesson.get(lesson.id) ?? null;
  };

  const grouped = new Map<string, VersionRow[]>();
  for (const row of rows) {
    const key = `${row.lessonId}:${row.userId}`;
    const list = grouped.get(key);
    if (list) list.push(row);
    else grouped.set(key, [row]);
  }
  for (const list of grouped.values()) list.sort((a, b) => a.versionNo - b.versionNo);

  const students = sortResearchUsers(ctx);
  for (const lesson of ctx.lessons) {
    if (lesson.type !== "ASSIGNMENT" || !lesson.assignment) continue;
    for (const student of students) {
      const versions = grouped.get(`${lesson.id}:${student.id}`);
      if (!versions) continue;
      const total = versions.length;
      const code = ctx.codeByUser.get(student.id) ?? "";
      const questions = questionsFor(lesson);
      for (const row of versions) {
        sheet.addRow([
          ...commonCells(ctx, row.userId, lesson.unit),
          textCell(lesson.code),
          row.versionNo,
          timeCell(row.submittedAt),
          plainAnswerText(row.content, questions),
          textCell(attachmentNames(row, lesson, code, total)),
          textCell(downloadLinks(row, ctx.origin)),
          row.grade ?? "",
          textCell(row.feedback ?? ""),
          timeCell(row.feedback ? row.gradedAt : null),
          textCell(row.revisionReason ?? ""),
        ]);
      }
    }
  }

  finishSheet(sheet);
}

/** Ô của câu hỏi đã bị giáo viên xoá khỏi bài tập (spec 2026-11-24 §7.3). */
function genericCell(value: unknown): string {
  if (value == null) return "";
  if (isChoiceAnswer(value)) {
    const parts: string[] = [];
    if (value.selected.length > 0) parts.push(value.selected.join("; "));
    if (value.other) parts.push(`Khác: ${value.other}`);
    const joined = parts.join("; ");
    const explanation = typeof value.text === "string" ? value.text.trim() : "";
    return textCell(joined && explanation ? `${joined} — ${explanation}` : joined || explanation);
  }
  return textCell(plainValue(value));
}

/** Ô của một câu hỏi còn tồn tại (spec 2026-11-24 §7.3). */
function questionCell(q: AssignmentQuestion, value: unknown): string {
  if (value == null) return "";
  if (q.inputKind === "CHOICE" && isChoiceAnswer(value)) {
    return textCell(choiceText(q, value, false));
  }
  return textCell(plainValue(value));
}

/** Ô của một ô thảo luận; NUMBER giữ kiểu số (spec 2026-11-24 §7.3). */
function fieldCell(field: DiscussionField, values: DiscussionFieldValues): string | number {
  const value = values[field.id];
  if (value === undefined) return "";
  if (field.kind === "NUMBER") {
    if (typeof value === "number") return value;
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : textCell(String(value));
  }
  return textCell(String(value));
}

/** Tiêu đề cột "câu đã xoá": i18n `colDeletedQuestion` + id (spec 2026-11-24 §7.3). */
function deletedQuestionHeader(ctx: ResearchExportContext, id: string): string {
  const template = ctx.k("colDeletedQuestion");
  return template.includes("{id}") ? template.replace("{id}", id) : `${template}${id}`;
}

/** Trang tính riêng của MỘT bài tập nhiều câu hỏi (spec 2026-11-24 §7.3). */
function addAssignmentPerItemSheet(
  wb: ExcelJS.Workbook,
  ctx: ResearchExportContext,
  lesson: ResearchLesson,
  questions: AssignmentQuestion[],
  rows: VersionRow[],
  taken: Set<string>,
): void {
  const lessonRows = rows.filter((row) => row.lessonId === lesson.id);

  const deletedIds: string[] = [];
  const seen = new Set<string>();
  for (const row of lessonRows) {
    for (const id of orphanAnswerIds(questions, readAnswers(row.content).answers)) {
      if (seen.has(id)) continue;
      seen.add(id);
      deletedIds.push(id);
    }
  }

  const sheet = addResearchSheet(wb, safeSheetName(`${lesson.code} ${lesson.name}`.trim(), taken), [
    ctx.k("colStudentCode"),
    ctx.k("colHoTen"),
    ctx.k("colClass"),
    ctx.k("colAccountType"),
    ctx.k("colUnit"),
    ctx.k("colVersionNo"),
    ctx.k("subColSubmittedAt"),
    ...questions.map((question) => splitPrompt(question.prompt).title),
    ctx.k("colRevisionReason"),
    ctx.k("colTeacherFeedback"),
    ctx.k("colFeedbackAt"),
    ctx.k("colAttachmentNames"),
    ...deletedIds.map((id) => deletedQuestionHeader(ctx, id)),
  ]);

  const students = sortResearchUsers(ctx);
  for (const student of students) {
    const versions = lessonRows
      .filter((row) => row.userId === student.id)
      .sort((a, b) => a.versionNo - b.versionNo);
    if (versions.length === 0) continue;
    const total = versions.length;
    const code = ctx.codeByUser.get(student.id) ?? "";
    for (const row of versions) {
      const answers = readAnswers(row.content).answers;
      sheet.addRow([
        ...commonCells(ctx, row.userId, lesson.unit),
        row.versionNo,
        timeCell(row.submittedAt),
        ...questions.map((question) => questionCell(question, answers[question.id])),
        textCell(row.revisionReason ?? ""),
        textCell(row.feedback ?? ""),
        timeCell(row.feedback ? row.gradedAt : null),
        textCell(attachmentNames(row, lesson, code, total)),
        ...deletedIds.map((id) => genericCell(answers[id])),
      ]);
    }
  }

  finishSheet(sheet);
}

/** Trang tính riêng của MỘT buổi thảo luận có ô (spec 2026-11-24 §7.3). */
async function addDiscussionPerItemSheet(
  wb: ExcelJS.Workbook,
  ctx: ResearchExportContext,
  lesson: ResearchLesson,
  fields: DiscussionField[],
  taken: Set<string>,
): Promise<void> {
  const sheet = addResearchSheet(wb, safeSheetName(`${lesson.code} ${lesson.name}`.trim(), taken), [
    ctx.k("colStudentCode"),
    ctx.k("colHoTen"),
    ctx.k("colClass"),
    ctx.k("colAccountType"),
    ctx.k("colUnit"),
    ctx.k("colVersionNo"),
    ctx.k("subColSubmittedAt"),
    ...fields.map((field) => field.label),
  ]);

  const messages =
    ctx.memberIds.length === 0
      ? []
      : await prisma.discussionMessage.findMany({
          where: { lessonId: lesson.id, userId: { in: ctx.memberIds }, parentId: null },
          select: { userId: true, fields: true, createdAt: true },
          orderBy: { createdAt: "asc" },
        });

  const versionByUser = new Map<string, number>();
  for (const message of messages) {
    if (!message.userId) continue;
    const values = parseFieldValues(message.fields);
    if (!values) continue;
    const versionNo = (versionByUser.get(message.userId) ?? 0) + 1;
    versionByUser.set(message.userId, versionNo);
    sheet.addRow([
      ...commonCells(ctx, message.userId, lesson.unit),
      versionNo,
      timeCell(message.createdAt),
      ...fields.map((field) => fieldCell(field, values)),
    ]);
  }

  finishSheet(sheet);
}

/**
 * "Trang theo mục": mỗi bài tập có câu hỏi và mỗi buổi thảo luận có ô được một
 * trang tính riêng, theo đúng thứ tự bài học của lớp (spec 2026-11-24 §7.3).
 */
export async function addPerItemSheets(
  wb: ExcelJS.Workbook,
  ctx: ResearchExportContext,
  rows: VersionRow[],
  taken: Set<string>,
): Promise<void> {
  for (const lesson of ctx.lessons) {
    if (lesson.type === "ASSIGNMENT") {
      const questions = parseQuestions(lesson.assignment?.questions);
      if (!questions) continue;
      addAssignmentPerItemSheet(wb, ctx, lesson, questions, rows, taken);
    } else if (lesson.type === "DISCUSSION") {
      const fields = parseDiscussionFields(lesson.discussionFields);
      if (fields.length === 0) continue;
      await addDiscussionPerItemSheet(wb, ctx, lesson, fields, taken);
    }
  }
}
