import "server-only";
import type { CourseEditAction, CourseEditTarget } from "@prisma/client";
import { reportError } from "@/lib/observability";
import { prisma } from "@/lib/prisma";
import { resolveLocale, type LocalizedString } from "@/utils/resolve-locale";

/** Khoảng gộp các lần lưu liên tiếp cùng mục và tác nhân (D-476). */
export const EDIT_LOG_COALESCE_MS = 10 * 60 * 1000;
/** Giới hạn số tên trường lưu trên một dòng nhật ký. */
export const EDIT_LOG_MAX_FIELDS = 30;
/** Giới hạn độ dài mỗi tên trường. */
export const EDIT_LOG_FIELD_MAX_LEN = 64;
/** Giới hạn độ dài nhãn mục hiển thị trong nhật ký. */
export const EDIT_LOG_LABEL_MAX = 200;
/** Thời hạn lưu nhật ký trước khi cron dọn (ngày). */
export const EDIT_LOG_RETENTION_DAYS = 365;
/** Số dòng mỗi trang trong drawer lịch sử chỉnh sửa. */
export const EDIT_LOG_PAGE_SIZE = 20;
/** Kích thước mỗi lô xoá khi dọn nhật ký quá hạn. */
export const EDIT_LOG_PURGE_BATCH = 5000;

export type CourseEditInput = {
  courseId: string;
  actor: { id: string; impersonatedBy?: string | null };
  targetType: CourseEditTarget;
  targetId: string | null;
  targetLabel:
    string | LocalizedString | (() => Promise<string | LocalizedString | null | undefined>);
  action: CourseEditAction;
  fields?: string[];
  lessonId?: string;
};

function sanitizeFields(fields: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of fields) {
    const trimmed = raw.slice(0, EDIT_LOG_FIELD_MAX_LEN);
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= EDIT_LOG_MAX_FIELDS) break;
  }
  return out;
}

function canonicalizeForCompare(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toISOString();
  if (Array.isArray(value)) return value.map(canonicalizeForCompare);
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      sorted[key] = canonicalizeForCompare(record[key]);
    }
    return sorted;
  }
  return value;
}

function normalizeCompareValue(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toISOString();
  if (typeof value === "object") return JSON.stringify(canonicalizeForCompare(value));
  return value;
}

/**
 * Khoá có giá trị khác nhau giữa `existing` và `next`, chỉ xét khoá có trong `next`.
 * So sánh: Date → toISOString, mảng/object → JSON.stringify, null ≡ undefined.
 */
export function changedFields(
  existing: Record<string, unknown>,
  next: Record<string, unknown>,
): string[] {
  const changed: string[] = [];
  for (const key of Object.keys(next)) {
    const prevVal = normalizeCompareValue(existing[key]);
    const nextVal = normalizeCompareValue(next[key]);
    if (!Object.is(prevVal, nextVal)) {
      changed.push(key);
    }
  }
  return changed;
}

/** `true` khi khoá duy nhất có giá trị trong body là `"sortOrder"`. */
export function isReorderOnly(data: Record<string, unknown>): boolean {
  const keys = Object.keys(data).filter((k) => data[k] !== undefined);
  return keys.length === 1 && keys[0] === "sortOrder";
}

/**
 * Ghi nhận một lần chỉnh sửa nội dung khoá học (best-effort, D-476):
 * cập nhật `Course.contentUpdated*`, tuỳ chọn `Lesson.lastEdited*`, và gộp/tạo dòng `CourseEditLog`.
 * Không ném lỗi để thao tác lưu của giáo viên không bao giờ thất bại vì nhật ký.
 */
export async function recordCourseEdit(input: CourseEditInput): Promise<void> {
  try {
    const now = new Date();
    const cutoff = new Date(now.getTime() - EDIT_LOG_COALESCE_MS);
    const impersonatorId = input.actor.impersonatedBy || null;
    const rawLabel =
      typeof input.targetLabel === "function" ? await input.targetLabel() : input.targetLabel;
    const targetLabel = rawLabel ? resolveLocale(rawLabel, "vi").slice(0, EDIT_LOG_LABEL_MAX) : "";
    const nextFields = sanitizeFields(input.fields ?? []);

    await prisma.$transaction(async (tx) => {
      await tx.course.update({
        where: { id: input.courseId },
        data: { contentUpdatedAt: now, contentUpdatedById: input.actor.id },
      });

      if (input.lessonId) {
        await tx.lesson.update({
          where: { id: input.lessonId },
          data: { lastEditedAt: now, lastEditedById: input.actor.id },
        });
      }

      const existing = await tx.courseEditLog.findFirst({
        where: {
          courseId: input.courseId,
          actorId: input.actor.id,
          impersonatorId,
          targetType: input.targetType,
          targetId: input.targetId,
          action: input.action,
          lastAt: { gte: cutoff },
        },
        orderBy: { lastAt: "desc" },
        select: { id: true, fields: true },
      });

      if (existing) {
        await tx.courseEditLog.update({
          where: { id: existing.id },
          data: {
            lastAt: now,
            count: { increment: 1 },
            fields: sanitizeFields([...existing.fields, ...nextFields]),
          },
        });
      } else {
        await tx.courseEditLog.create({
          data: {
            courseId: input.courseId,
            actorId: input.actor.id,
            impersonatorId,
            targetType: input.targetType,
            targetId: input.targetId,
            targetLabel,
            action: input.action,
            fields: nextFields,
            firstAt: now,
            lastAt: now,
          },
        });
      }
    });
  } catch (err) {
    reportError(err, { source: "api", route: "recordCourseEdit" });
  }
}

export type CourseEditLogItem = {
  id: string;
  at: string;
  firstAt: string;
  count: number;
  action: CourseEditAction;
  targetType: CourseEditTarget;
  targetLabel: string;
  fields: string[];
  actor: { id: string; name: string } | null;
  impersonated: boolean;
  impersonator: { id: string; name: string } | null;
};

/** Đọc nhật ký chỉnh sửa khoá có phân trang (chỉ chủ khoá + admin, D-476). */
export async function listCourseEditLog(
  courseId: string,
  page: number,
  opts: { viewerIsAdmin: boolean },
): Promise<{ items: CourseEditLogItem[]; total: number; page: number; pageSize: number }> {
  const safePage = Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1;
  const skip = (safePage - 1) * EDIT_LOG_PAGE_SIZE;

  const [rows, total] = await Promise.all([
    prisma.courseEditLog.findMany({
      where: { courseId },
      orderBy: [{ lastAt: "desc" }, { id: "asc" }],
      take: EDIT_LOG_PAGE_SIZE,
      skip,
      select: {
        id: true,
        lastAt: true,
        firstAt: true,
        count: true,
        action: true,
        targetType: true,
        targetLabel: true,
        fields: true,
        impersonatorId: true,
        actor: { select: { id: true, name: true } },
        impersonator: { select: { id: true, name: true } },
      },
    }),
    prisma.courseEditLog.count({ where: { courseId } }),
  ]);

  const items: CourseEditLogItem[] = rows.map((row) => ({
    id: row.id,
    at: row.lastAt.toISOString(),
    firstAt: row.firstAt.toISOString(),
    count: row.count,
    action: row.action,
    targetType: row.targetType,
    targetLabel: row.targetLabel,
    fields: row.fields,
    actor: row.actor ? { id: row.actor.id, name: row.actor.name } : null,
    impersonated: Boolean(row.impersonatorId),
    impersonator:
      opts.viewerIsAdmin && row.impersonator
        ? { id: row.impersonator.id, name: row.impersonator.name }
        : null,
  }));

  return { items, total, page: safePage, pageSize: EDIT_LOG_PAGE_SIZE };
}

/** Xoá nhật ký chỉnh sửa cũ hơn 12 tháng theo lô 5000 (D-476). */
export async function purgeCourseEditLog(now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - EDIT_LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  let totalDeleted = 0;

  while (true) {
    const batch = await prisma.courseEditLog.findMany({
      where: { lastAt: { lt: cutoff } },
      select: { id: true },
      take: EDIT_LOG_PURGE_BATCH,
    });
    if (batch.length === 0) break;

    const res = await prisma.courseEditLog.deleteMany({
      where: { id: { in: batch.map((r) => r.id) } },
    });
    totalDeleted += res.count;

    if (batch.length < EDIT_LOG_PURGE_BATCH) break;
  }

  return totalDeleted;
}
