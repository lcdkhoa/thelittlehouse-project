import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * Ghi nhận nhịp hoạt động trong bài (best-effort) cho bảng tổng hợp `LessonActivity`
 * (spec 2026-11-24 §6.2).
 *
 * Một học sinh + một bài = đúng một dòng (`userId_lessonId`). Trạng thái trước đó
 * được đọc và cập nhật trong MỘT transaction Serializable để hai beat song song
 * không ghi đè lẫn nhau.
 */

/** Nhịp beat xa hơn ngưỡng này (giây) không được tính là thời gian hoạt động. */
export const ACTIVITY_MAX_GAP_SEC = 45;
/** Mở lại bài sau khoảng nghỉ này (giây) mới tính là một lượt truy cập mới. */
export const ACTIVITY_REVISIT_GAP_SEC = 600;

export type ActivityKind = "open" | "beat";

export type ActivityState = {
  firstOpenedAt: Date;
  lastOpenedAt: Date;
  lastBeatAt: Date;
  visitCount: number;
  activeSeconds: number;
};

/** Kẻ thua trong cuộc đua tạo dòng gặp P2002 (unique) hoặc P2034 (serialization). */
const RETRYABLE_CONFLICT_CODES = new Set(["P2002", "P2034"]);

function isRetryableConflict(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    RETRYABLE_CONFLICT_CODES.has(error.code)
  );
}

/**
 * Áp một sự kiện hoạt động lên trạng thái trước đó. Hàm thuần: không đọc DB,
 * không đọc đồng hồ hệ thống — `now` do caller truyền vào.
 */
export function applyActivityEvent(
  prev: ActivityState | null,
  kind: ActivityKind,
  now: Date,
): ActivityState {
  if (!prev) {
    return {
      firstOpenedAt: now,
      lastOpenedAt: now,
      lastBeatAt: now,
      visitCount: 1,
      activeSeconds: 0,
    };
  }

  if (kind === "open") {
    const sinceOpenSec = (now.getTime() - prev.lastOpenedAt.getTime()) / 1000;
    const revisit = sinceOpenSec >= ACTIVITY_REVISIT_GAP_SEC;
    return {
      firstOpenedAt: prev.firstOpenedAt,
      lastOpenedAt: now,
      lastBeatAt: now,
      visitCount: prev.visitCount + (revisit ? 1 : 0),
      activeSeconds: prev.activeSeconds,
    };
  }

  const deltaSec = (now.getTime() - prev.lastBeatAt.getTime()) / 1000;
  const credited = deltaSec > 0 && deltaSec <= ACTIVITY_MAX_GAP_SEC ? Math.round(deltaSec) : 0;
  return {
    firstOpenedAt: prev.firstOpenedAt,
    lastOpenedAt: prev.lastOpenedAt,
    lastBeatAt: now,
    visitCount: prev.visitCount,
    activeSeconds: prev.activeSeconds + credited,
  };
}

/**
 * Ghi nhận một nhịp hoạt động của (userId, lessonId) và trả về tổng thời gian
 * hoạt động / số lượt mở bài đã chốt. Client nuốt mọi lỗi — hàm này không bao
 * giờ chặn việc học.
 */
export async function recordLessonActivity(
  userId: string,
  lessonId: string,
  kind: ActivityKind,
  now: Date = new Date(),
): Promise<{ activeSeconds: number; visitCount: number }> {
  const runOnce = () =>
    prisma.$transaction(
      async (tx) => {
        const row = await tx.lessonActivity.findUnique({
          where: { userId_lessonId: { userId, lessonId } },
        });
        const next = applyActivityEvent(row, kind, now);
        await tx.lessonActivity.upsert({
          where: { userId_lessonId: { userId, lessonId } },
          create: { userId, lessonId, ...next },
          update: { ...next },
        });
        return { activeSeconds: next.activeSeconds, visitCount: next.visitCount };
      },
      { isolationLevel: "Serializable" },
    );

  try {
    return await runOnce();
  } catch (error) {
    // Hai beat cùng lúc có thể đua tạo dòng; thử lại đúng một lần, lần này dòng đã có.
    if (!isRetryableConflict(error)) throw error;
    try {
      return await runOnce();
    } catch (retryError) {
      // Va chạm lần hai (P2002/P2034) không phải lỗi 500: trả trạng thái đang lưu,
      // beat kế tiếp sẽ tự đẩy tổng lên.
      if (!isRetryableConflict(retryError)) throw retryError;
      const row = await prisma.lessonActivity.findUnique({
        where: { userId_lessonId: { userId, lessonId } },
        select: { activeSeconds: true, visitCount: true },
      });
      return {
        activeSeconds: row?.activeSeconds ?? 0,
        visitCount: row?.visitCount ?? 0,
      };
    }
  }
}
