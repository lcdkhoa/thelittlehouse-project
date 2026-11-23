/**
 * Một lần: xuất bài nộp "Mục 5.2" của bài tập tự luận ra Excel để đưa vào phụ lục.
 *
 * CHỈ ĐỌC: không ghi DB, không ghi object storage; chỉ đọc bài nộp và ghi tệp Excel.
 *
 * Vì sao phải chạy với `--conditions=react-server`: các module dưới `src/lib` import
 * "server-only" — package này ném lỗi nếu resolve condition không phải react-server.
 *
 * Vì sao `--out` phải nằm NGOÀI repo: tệp chứa dữ liệu học sinh thật, không được
 * commit nhầm vào lịch sử git.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export type Muc52Status = "tự động" | "một phần" | "không tách được";

export type Muc52Split = {
  summary: string;
  question: string;
  journal: string;
  minutes: number | null;
  status: Muc52Status;
};

const USAGE =
  "npx tsx --conditions=react-server scripts/export-muc52-once.ts --assignment <id> --class <id> --out <file.xlsx>";

const HEADING_RE = /^[\s#*_>.]*([1-5])\s*\\?[.)](?!\d)[*_]*\s*(.*)$/;
const TITLE_RE =
  /^(?:tóm tắt bài học|(?:những\s+)?(?:điều\s+)?chưa hiểu\s*(?:&|và)\s*câu hỏi(?:\s*gửi\s*lớp)?|nhật k[ýí]\s*một\s*dòng|xem lại\s*(?:&|và)\s*điều chỉnh)(?:\s*\([^)]*\))?\s*(?::\s*)?/iu;

const INVISIBLE_RE = /[\u200B-\u200D\uFEFF]/g;

const BLOCK_TYPES = new Set(["paragraph", "heading", "listItem", "blockquote", "codeBlock"]);

export function tiptapToText(doc: unknown): string {
  const walk = (node: unknown, insideListItem: boolean): string => {
    if (node === null || typeof node !== "object") return "";
    const n = node as {
      type?: unknown;
      text?: unknown;
      content?: unknown;
      attrs?: unknown;
    };
    if (typeof n.text === "string") return n.text;
    if (n.type === "hardBreak") return "\n";
    if (n.type === "mathInline" || n.type === "mathBlock") {
      const attrs =
        n.attrs && typeof n.attrs === "object" ? (n.attrs as Record<string, unknown>) : {};
      const latex = typeof attrs.latex === "string" ? attrs.latex : "";
      return n.type === "mathBlock" ? `$$${latex}$$` + "\n" : `$${latex}$`;
    }
    const children = Array.isArray(n.content) ? n.content : [];
    let out = "";
    if (n.type === "orderedList" || n.type === "bulletList") {
      const numbered = n.type === "orderedList" && !insideListItem;
      let start = 1;
      if (numbered) {
        const attrs =
          n.attrs && typeof n.attrs === "object" ? (n.attrs as Record<string, unknown>) : {};
        start = typeof attrs.start === "number" ? attrs.start : 1;
      }
      children.forEach((child, i) => {
        const c = child as { type?: unknown } | null;
        if (c && typeof c === "object" && c.type === "listItem") {
          const prefix = numbered ? `${start + i}. ` : "- ";
          out += prefix + walk(child, true);
        } else {
          out += walk(child, insideListItem);
        }
      });
    } else {
      for (const child of children) out += walk(child, insideListItem);
    }
    if (typeof n.type === "string" && BLOCK_TYPES.has(n.type)) {
      if (!out.endsWith("\n")) out += "\n";
    }
    return out;
  };
  return walk(doc, false)
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function findMinutes(text: string): number | null {
  const hoursRe =
    /(?<!(?:lúc|từ|đến|tới|vào)\s{1,3})\b(\d+(?:[.,]\d+)?)\s*(?:tiếng(?!\s*(?:Anh|Việt))|giờ)(?!\s*(?:sáng|trưa|chiều|tối|đêm))(?:\s*(\d+)\s*phút)?/giu;
  let hours: RegExpExecArray | null = null;
  for (let match = hoursRe.exec(text); match; match = hoursRe.exec(text)) {
    hours = match;
    break;
  }
  const minutes = /(\d+)\s*phút/i.exec(text);
  let result: number | null;
  if (hours && (!minutes || hours.index < minutes.index)) {
    const value = Number.parseFloat(hours[1].replace(",", "."));
    const extra = hours[2] ? Number.parseInt(hours[2], 10) : 0;
    result = Math.round(value * 60) + extra;
  } else {
    result = minutes ? Number.parseInt(minutes[1], 10) : null;
  }
  return result !== null && result > 300 ? null : result;
}

function stripHeadingBold(text: string): string {
  let out = text.trim();
  while (out.startsWith("**") || out.startsWith("__")) out = out.slice(2).trimStart();
  while (out.endsWith("**") || out.endsWith("__")) out = out.slice(0, -2).trimEnd();
  return out;
}

function stripTitlePrefix(text: string): string {
  const start = text.trimStart();
  if (!TITLE_RE.test(start)) return text;
  return start.replace(TITLE_RE, "").trimStart();
}

function stripLeadingTitleLine(lines: string[]): string[] {
  const out = lines.slice();
  const index = out.findIndex((line) => line.trim() !== "");
  if (index === -1) return out;
  const stripped = stripTitlePrefix(out[index]);
  if (stripped.trim() === "") {
    out.splice(index, 1);
  } else {
    out[index] = stripped;
  }
  return out;
}

function cleanLines(lines: string[]): string[] {
  const kept: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^[•\-*\s]*yêu cầu\s*:/i.test(trimmed)) continue;
    if (/^[•\-*]+$/.test(trimmed)) continue;
    const lower = trimmed.toLowerCase();
    if (lower === "gợi ý:" || lower === "gợi ý") continue;
    const stripped = line.replace(/^[•\-*\s]*gợi ý\s*:\s*/iu, "");
    if (stripped === "" && line !== stripped) continue;
    kept.push(stripped);
  }
  return kept;
}

function cleanSection(lines: string[]): string {
  return cleanLines(lines)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function extractQuestion(section2: string): string {
  if (!section2) return "";
  const lines = section2.split("\n");
  const index = lines.findIndex((line) => line.toLowerCase().includes("câu hỏi"));
  if (index === -1) return section2;
  const from = lines.slice(index).map((line, i) => {
    if (i !== 0) return line;
    return line.trimStart().replace(/^[•\-*\s]*câu hỏi[^:\n]{0,40}:\s*/iu, "");
  });
  return from.join("\n").trim();
}

export function splitMuc52(text: string): Muc52Split {
  const normalized = text.normalize("NFC").replace(/\r\n?/g, "\n").replace(INVISIBLE_RE, "");
  const sections = new Map<number, string[]>();
  let current: number | null = null;
  let highestOpened = 0;
  let outOfOrder = false;

  for (const line of normalized.split("\n")) {
    const heading = HEADING_RE.exec(line);
    if (heading) {
      const number = Number.parseInt(heading[1], 10);
      if (number > highestOpened) {
        highestOpened = number;
        current = number;
        const rest = stripHeadingBold(heading[2].trim());
        const restContent = stripTitlePrefix(rest);
        const initial: string[] = [];
        if (restContent) initial.push(restContent);
        sections.set(number, initial);
        continue;
      }
      outOfOrder = true;
    }
    if (current !== null) {
      sections.get(current)!.push(line);
    }
  }

  const summary = cleanSection(stripLeadingTitleLine(sections.get(1) ?? []));
  const question = extractQuestion(cleanSection(stripLeadingTitleLine(sections.get(2) ?? [])));
  const journalLines = sections.get(5);
  const journal = cleanSection(stripLeadingTitleLine(journalLines ?? []));
  const wholeText = cleanSection(normalized.split("\n"));
  const minutes = findMinutes(journalLines === undefined ? wholeText : journal);
  let status: Muc52Status;
  if (sections.size === 0) {
    status = "không tách được";
  } else if (summary !== "" && journal !== "" && !outOfOrder) {
    status = "tự động";
  } else {
    status = "một phần";
  }

  return { summary, question, journal, minutes, status };
}

export function assertOutOutsideRepo(outPath: string, repoRoot: string): string {
  const resolvedOut = path.resolve(outPath);
  const resolvedRoot = path.resolve(repoRoot);
  const normalize = (value: string) => (process.platform === "win32" ? value.toLowerCase() : value);
  const relative = path.relative(normalize(resolvedRoot), normalize(resolvedOut));
  const inside = relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
  if (inside) {
    throw new Error("--out phải nằm NGOÀI repo (file chứa dữ liệu học sinh thật)");
  }
  if (!resolvedOut.toLowerCase().endsWith(".xlsx")) {
    throw new Error("--out phải là tệp .xlsx");
  }
  return resolvedOut;
}

export function parseArgs(argv: string[]): {
  assignmentId: string;
  classId: string;
  out: string;
} {
  let assignmentId = "";
  let classId = "";
  let out = "";
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--assignment") {
      assignmentId = argv[i + 1] ?? "";
      i++;
    } else if (arg === "--class") {
      classId = argv[i + 1] ?? "";
      i++;
    } else if (arg === "--out") {
      out = argv[i + 1] ?? "";
      i++;
    }
  }
  if (!assignmentId || !classId || !out) {
    throw new Error(`Thiếu tham số bắt buộc.\nCách dùng: ${USAGE}`);
  }
  return { assignmentId, classId, out };
}

async function main() {
  loadEnv({ path: path.join(REPO_ROOT, ".env.local") });
  loadEnv();

  const { prisma } = await import("../src/lib/prisma");

  try {
    const { getClassMemberIds } = await import("../src/lib/class-roster");
    const { getCodeMap } = await import("../src/lib/student-code-service");
    const { readSubmissionContent } = await import("../src/utils/submission-content");
    const { sanitizeExcelText, formatDateTime, applySheetStyling } =
      await import("../src/lib/classroom-excel");
    const { unitNumber } = await import("../src/lib/classroom-excel-research");
    const { default: ExcelJS } = await import("exceljs");

    const args = parseArgs(process.argv.slice(2));
    const out = assertOutOutsideRepo(args.out, REPO_ROOT);

    const assignment = await prisma.assignment.findUnique({
      where: { id: args.assignmentId },
      select: {
        id: true,
        lesson: {
          select: {
            title: true,
            moduleId: true,
            module: {
              select: {
                title: true,
                courseId: true,
                course: { select: { title: true } },
              },
            },
          },
        },
      },
    });
    if (!assignment) throw new Error("Không tìm thấy bài tập.");

    const cls = await prisma.class.findUnique({
      where: { id: args.classId },
      select: { title: true, courseId: true },
    });
    if (!cls || cls.courseId !== assignment.lesson.module.courseId) {
      throw new Error("Lớp không thuộc khoá của bài tập");
    }

    const courseId = assignment.lesson.module.courseId;
    const courseTitle = assignment.lesson.module.course.title;
    const moduleTitle = assignment.lesson.module.title;
    const lessonTitle = assignment.lesson.title;

    const modules = await prisma.module.findMany({
      where: { courseId },
      select: { id: true },
      orderBy: { sortOrder: "asc" },
    });
    const moduleIndex = modules.findIndex((m) => m.id === assignment.lesson.moduleId) + 1;

    const memberIds = await getClassMemberIds(args.classId);
    const codeByUser = await getCodeMap(args.classId, memberIds);
    const users = await prisma.user.findMany({
      where: { id: { in: memberIds } },
      select: { id: true, name: true },
    });
    const nameByUser = new Map(users.map((u) => [u.id, u.name]));

    const submissions = await prisma.submission.findMany({
      where: { assignmentId: args.assignmentId, userId: { in: memberIds } },
      select: { userId: true, submittedAt: true },
    });

    type Row = {
      userId: string;
      code: string | null;
      name: string;
      submittedAt: Date;
      text: string;
      split: Muc52Split;
    };

    const rows: Row[] = [];
    for (const submission of submissions) {
      const userId = submission.userId;
      const text = tiptapToText(await readSubmissionContent(courseId, args.assignmentId, userId));
      const split = splitMuc52(text);
      rows.push({
        userId,
        code: codeByUser.get(userId) ?? null,
        name: nameByUser.get(userId) ?? "",
        submittedAt: submission.submittedAt,
        text,
        split,
      });
    }

    const collator = new Intl.Collator("vi", { numeric: true });
    rows.sort((a, b) => {
      const aCode = a.code?.trim() ?? "";
      const bCode = b.code?.trim() ?? "";
      if (aCode && bCode) return collator.compare(aCode, bCode);
      if (aCode) return -1;
      if (bCode) return 1;
      return collator.compare(a.name, b.name);
    });

    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet("9_D_Muc52", {
      views: [{ state: "frozen", ySplit: 1 }],
    });

    sheet.addRow([
      "Mã HS",
      "Họ tên",
      "Lớp",
      "Loại TK",
      "Bài",
      "Nộp lúc",
      "Tóm tắt",
      "Câu hỏi gửi lớp",
      "Nhật ký",
      "Số phút tự học",
      "Chữ tự do (toàn bài)",
      "Tách ô",
      "Tên bài",
    ]);

    for (const row of rows) {
      const { split } = row;
      sheet.addRow([
        sanitizeExcelText(row.code ?? ""),
        sanitizeExcelText(row.name),
        sanitizeExcelText(cls.title),
        "HS",
        unitNumber(moduleTitle, courseTitle, moduleIndex),
        formatDateTime(row.submittedAt),
        sanitizeExcelText(split.summary),
        sanitizeExcelText(split.question),
        sanitizeExcelText(split.journal),
        split.minutes ?? "",
        sanitizeExcelText(row.text),
        split.status,
        sanitizeExcelText(lessonTitle),
      ]);
    }

    for (let col = 7; col <= 11; col++) {
      sheet.getColumn(col).alignment = { wrapText: true, vertical: "top" };
    }
    applySheetStyling(sheet);

    await wb.xlsx.writeFile(out);

    const counts: Record<Muc52Status, number> = {
      "tự động": 0,
      "một phần": 0,
      "không tách được": 0,
    };
    for (const row of rows) counts[row.split.status]++;

    console.log(`Đã ghi: ${out}`);
    console.log(`Tổng số dòng: ${rows.length}`);
    console.log(
      `Tách ô: tự động=${counts["tự động"]}, một phần=${counts["một phần"]}, ` +
        `không tách được=${counts["không tách được"]}`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/export-muc52-once.ts")) {
  void main().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
}
