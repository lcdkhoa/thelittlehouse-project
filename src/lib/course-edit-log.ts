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
  targetLabel: string | LocalizedString;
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
    const targetLabel = resolveLocale(input.targetLabel, "vi").slice(0, EDIT_LOG_LABEL_MAX);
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
