import "server-only";
import type { CourseViewer } from "./course-access";
import { getCourseViewAccess, getLessonGate } from "./course-access";
import { verifyShareToken } from "./share-access";

/**
 * Quyền tải một tệp đính kèm (D-329, D-443). Tách khỏi route để test được từng nhánh
 * vai trò mà không phải dựng Request.
 *
 * Người đã đăng nhập: kiểm tra theo quyền xem và module lock.
 * Khách chưa đăng nhập: chấp nhận ?share= qua verifyShareToken(courseId, token) (D-443 #7),
 * áp dụng module lock như học sinh.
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

  // Nhánh khách (D-443 #7, B1)
  const token = opts?.shareToken;
  if (!token) return false;
  if (!(await verifyShareToken(attachment.courseId, token))) return false;

  if (attachment.lessonId) {
    const gate = await getLessonGate(attachment.lessonId, null, { guestToken: token });
    if (!gate || !gate.canView) return false;
    if (gate.lock.locked) return false;
    return true;
  }

  return true;
}
