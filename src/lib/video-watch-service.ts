import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { applyWatchEvent, type WatchEvent, type WatchState } from "@/lib/video-watch";

/**
 * Ghi nhận một sự kiện xem video (best-effort) cho bảng tổng hợp `VideoWatch`.
 *
 * Một học sinh + một bài VIDEO = đúng một dòng (`userId_lessonId`). Trạng thái
 * trước đó được đọc và cập nhật trong MỘT transaction Serializable để hai beat
 * song song không ghi đè lẫn nhau.
 */

/** Kẻ thua trong cuộc đua tạo dòng gặp P2002 (unique) hoặc P2034 (serialization). */
const RETRYABLE_CONFLICT_CODES = new Set(["P2002", "P2034"]);

type VideoWatchRow = {
  durationSec: number;
  maxWatchedSec: number;
  fullWatchedAt: Date | null;
  rewatchCount: number;
  lastSessionId: string | null;
  lastBeatAt: Date | null;
};

function isRetryableConflict(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    RETRYABLE_CONFLICT_CODES.has(error.code)
  );
}

/** Dòng DB → trạng thái thuần mà `applyWatchEvent` hiểu. */
function toWatchState(row: VideoWatchRow | null): WatchState | null {
  if (!row) return null;
  return {
    durationSec: row.durationSec,
    maxWatchedSec: row.maxWatchedSec,
    fullWatchedAt: row.fullWatchedAt,
    rewatchCount: row.rewatchCount,
    lastSessionId: row.lastSessionId,
    lastBeatAt: row.lastBeatAt,
  };
}

/** Độ dài thật của video, khi bài gắn Bunny và MediaAsset đã có `durationSec`. */
async function readServerDurationSec(lessonId: string): Promise<number | null> {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: { bunnyVideoId: true },
  });
  if (!lesson?.bunnyVideoId) return null;
  const asset = await prisma.mediaAsset.findUnique({
    where: { bunnyVideoId: lesson.bunnyVideoId },
    select: { durationSec: true },
  });
  return asset?.durationSec ?? null;
}

/**
 * Áp một sự kiện xem lên dòng `VideoWatch` của (userId, lessonId) và trả về mốc
 * đã xem / độ dài đã chốt. Client nuốt mọi lỗi — hàm này không bao giờ chặn
 * việc phát video.
 */
export async function recordWatchEvent(
  userId: string,
  lessonId: string,
  ev: WatchEvent,
): Promise<{ maxWatchedSec: number; durationSec: number }> {
  const serverDurationSec = await readServerDurationSec(lessonId);

  const runOnce = () =>
    prisma.$transaction(
      async (tx) => {
        const row = await tx.videoWatch.findUnique({
          where: { userId_lessonId: { userId, lessonId } },
        });
        const prev = toWatchState(row);
        const next = applyWatchEvent(prev, ev, new Date(), serverDurationSec);
        await tx.videoWatch.upsert({
          where: { userId_lessonId: { userId, lessonId } },
          create: { userId, lessonId, ...next },
          update: { ...next },
        });
        return { maxWatchedSec: next.maxWatchedSec, durationSec: next.durationSec };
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
      // beat kế tiếp sẽ tự đẩy mốc lên vì mốc chỉ tăng.
      if (!isRetryableConflict(retryError)) throw retryError;
      const row = await prisma.videoWatch.findUnique({
        where: { userId_lessonId: { userId, lessonId } },
        select: { maxWatchedSec: true, durationSec: true },
      });
      return {
        maxWatchedSec: row?.maxWatchedSec ?? 0,
        durationSec: row?.durationSec ?? 0,
      };
    }
  }
}
