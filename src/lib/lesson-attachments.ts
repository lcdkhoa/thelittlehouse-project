import "server-only";
import type { CourseViewer } from "./course-access";
import { getCourseViewAccess, getLessonGate } from "./course-access";
import { getTrialLesson } from "./course-trial";
import { verifyShareToken } from "./share-access";

/**
 * Quyền tải một tệp đính kèm (D-329, D-443, D-444). Tách khỏi route để test được từng nhánh
 * vai trò mà không phải dựng Request.
 *
 * Người đã đăng nhập: kiểm tra theo quyền xem và module lock.
 * Khách chưa đăng nhập:
 *   - Có ?share= hợp lệ qua verifyShareToken(courseId, token) (D-443 #7),
 *     áp dụng module lock như học sinh.
 *   - Không token hoặc token không hợp lệ: chỉ mở tệp của bài học thử
 *     (getTrialLesson), tệp cấp khoá và tệp bài khác đều từ chối (D-444).
 *
 * MODULE LOCK: tệp gắn bài học bị che khi module đang khoá, đúng như audioUrl /
 * audioTranscript trong get-course-player. Không làm vậy thì đính kèm trở thành
 * cửa sau đọc nội dung của một module chưa tới hạn mở.
 */
export async function canDownloadAttachment(
  attachment: { courseId: string; lessonId: string | null },
  user: CourseViewer | null,
  opts?: { shareToken?: string | null },
): Promise<boolean> {
  if (user) {
    if (attachment.lessonId) {
      const gate = await getLessonGate(attachment.lessonId, user);
      if (!gate || !gate.canView) return false;
      if (gate.lock.locked && !gate.isOwnerOrAdmin) return false;
      return true;
    }

    const access = await getCourseViewAccess(attachment.courseId, user);
    return !!access?.canViewContent;
  }

  // Nhánh khách có share token (D-443 #7, B1)
  const token = opts?.shareToken;
  if (token && (await verifyShareToken(attachment.courseId, token))) {
    if (attachment.lessonId) {
      const gate = await getLessonGate(attachment.lessonId, null, { guestToken: token });
      if (!gate || !gate.canView) return false;
      if (gate.lock.locked) return false;
      return true;
    }

    return true;
  }

  // Khách không token / token không hợp lệ: chỉ mở tệp của bài học thử, từ chối tệp cấp khoá (D-444)
  if (!attachment.lessonId) return false;
  const trial = await getTrialLesson({ id: attachment.courseId });
  if (!trial || trial.lessonId !== attachment.lessonId) return false;
  const gate = await getLessonGate(attachment.lessonId, null);
  if (!gate || !gate.canView) return false;
  if (gate.lock.locked) return false;
  return true;
}
