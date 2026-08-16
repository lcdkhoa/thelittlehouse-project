/**
 * Chuẩn hoá tiến độ học ở chế độ khách (localStorage) trước khi ghi vào DB
 * (2026-08-16). Payload này do CLIENT gửi lên, nên mọi thứ trong đó là lời khai,
 * không phải sự thật: id có thể thuộc khoá khác, mảng có thể dài vô hạn, kiểu có
 * thể sai, điểm có thể ngoài thang. Hàm này là nơi DUY NHẤT biến lời khai thành
 * dữ liệu dùng được.
 *
 * Nguồn dữ liệu: `src/hooks/useSimulationSession.ts` — khoá localStorage
 * `guest-progress:<courseId>`, hình dạng
 * `{ completedLessonIds: string[], quizScores: { [lessonId]: { score, total } } }`.
 */

/** Trần số bài nhận trong một lần chuyển — chặn payload phình vô hạn. */
export const MAX_GUEST_PROGRESS_ITEMS = 500;

export type GuestProgressEntry = { lessonId: string; percent: number | null };

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

/**
 * Đổi `{ score, total }` của khách (SỐ CÂU đúng / tổng) sang phần trăm 0-100 mà
 * `LessonProgress.score` mong đợi (prisma/schema.prisma:1370). Chép thẳng là sai
 * đơn vị. Trả null khi không đổi được — thà không có điểm còn hơn có điểm bịa.
 */
function toPercent(raw: unknown): number | null {
  if (!isRecord(raw)) return null;
  const { score, total } = raw;
  if (typeof score !== "number" || typeof total !== "number") return null;
  if (!Number.isFinite(score) || !Number.isFinite(total)) return null;
  if (total <= 0) return null;
  return Math.min(100, Math.max(0, Math.round((score / total) * 100)));
}

/**
 * `allowedLessonIds` phải là tập bài **thuộc khoá này và KHÔNG nằm trong module
 * đang khoá** — bên gọi (route) dựng nó từ DB. Nếu không lọc, một payload nắn
 * tay sẽ đánh dấu hoàn thành cả bài của module chưa tới hạn mở.
 */
export function normalizeGuestProgress(
  raw: unknown,
  allowedLessonIds: Set<string>,
): GuestProgressEntry[] {
  if (!isRecord(raw)) return [];
  const ids = raw.completedLessonIds;
  if (!Array.isArray(ids)) return [];
  const scores = isRecord(raw.quizScores) ? raw.quizScores : {};

  const seen = new Set<string>();
  const out: GuestProgressEntry[] = [];
  for (const id of ids) {
    if (out.length >= MAX_GUEST_PROGRESS_ITEMS) break;
    if (typeof id !== "string") continue;
    if (!allowedLessonIds.has(id)) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ lessonId: id, percent: toPercent(scores[id]) });
  }
  return out;
}
