/**
 * Chuẩn hoá tiến độ học ở chế độ khách (localStorage) trước khi ghi vào DB
 * (2026-08-16). Payload này do CLIENT gửi lên, nên mọi thứ trong đó là lời khai,
 * không phải sự thật: id có thể thuộc khoá khác, mảng có thể dài vô hạn, kiểu có
 * thể sai. Hàm này là nơi DUY NHẤT biến lời khai thành dữ liệu dùng được.
 *
 * ĐIỂM SỐ BỊ BỎ QUA CÓ CHỦ Ý: chỉ trình chấm bài mới được ghi `LessonProgress.score`
 * (H2/D-464, bản tạm thời). Điểm quiz trong localStorage là lời khai của client,
 * không phải bằng chứng đã làm bài.
 *
 * Nguồn dữ liệu: `src/hooks/useSimulationSession.ts` — khoá localStorage
 * `guest-progress:<courseId>`, hình dạng
 * `{ completedLessonIds: string[], quizScores: { [lessonId]: { score, total } } }`.
 */

/** Trần số bài nhận trong một lần chuyển — chặn payload phình vô hạn. */
export const MAX_GUEST_PROGRESS_ITEMS = 500;

export type GuestProgressEntry = { lessonId: string };

export type ClaimableLesson = {
  type: string;
  completionRule: string;
  completionEnforced: boolean;
  quizRequired: boolean;
};

/**
 * Bài có được phép chuyển tiến độ không. Tiến độ khách chỉ là lời khai, nên chỉ
 * nhận những bài mà việc "hoàn thành" không đòi hỏi bằng chứng chấm điểm:
 *   - QUIZ ⇒ không bao giờ nhận (kể cả khi completionEnforced === false; /progress luôn từ chối);
 *   - giáo viên đã tắt ràng buộc (`completionEnforced === false`) ⇒ nhận cho các loại bài khác;
 *   - ASSIGNMENT ⇒ không bao giờ nhận (phải có bài làm thật);
 *   - VIDEO / AUDIO có quiz bắt buộc ⇒ không nhận (checkpoint quiz là bằng chứng);
 *   - còn lại chỉ nhận với luật hoàn thành không cần chấm điểm.
 */
export function isClaimableLesson(l: ClaimableLesson): boolean {
  if (l.type === "QUIZ") return false;
  if (l.completionEnforced === false) return true;
  if (l.type === "ASSIGNMENT") return false;
  if ((l.type === "VIDEO" || l.type === "AUDIO") && l.quizRequired) return false;
  return (
    l.completionRule === "MANUAL" ||
    l.completionRule === "WATCH_END" ||
    l.completionRule === "MIN_TIME" ||
    l.completionRule === "SCROLL_END"
  );
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

/**
 * `allowedLessonIds` phải là tập bài **thuộc khoá này, KHÔNG nằm trong module
 * đang khoá và claimable** — bên gọi (route) dựng nó từ DB. Nếu không lọc, một
 * payload nắn tay sẽ đánh dấu hoàn thành cả bài của module chưa tới hạn mở.
 */
export function normalizeGuestProgress(
  raw: unknown,
  allowedLessonIds: Set<string>,
): GuestProgressEntry[] {
  if (!isRecord(raw)) return [];
  const ids = raw.completedLessonIds;
  if (!Array.isArray(ids)) return [];

  const seen = new Set<string>();
  const out: GuestProgressEntry[] = [];
  for (const id of ids) {
    if (out.length >= MAX_GUEST_PROGRESS_ITEMS) break;
    if (typeof id !== "string") continue;
    if (!allowedLessonIds.has(id)) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({ lessonId: id });
  }
  return out;
}
