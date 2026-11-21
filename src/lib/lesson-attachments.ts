import "server-only";
import type { CourseViewer } from "./course-access";
import { getCourseViewAccess, getLessonGate } from "./course-access";

/**
 * Quyền tải một tệp đính kèm (D-329, D-443, D-444). Tách khỏi route để test được từng nhánh
 * vai trò mà không phải dựng Request.
 *
 * Người đã đăng nhập: kiểm tra theo quyền xem và module lock.
 * Người chưa đăng nhập: từ chối (401 / false).
 *
 * MODULE LOCK: tệp gắn bài học bị che khi module đang khoá, đúng như audioUrl /
 * audioTranscript trong get-course-player. Không làm vậy thì đính kèm trở thành
 * cửa sau đọc nội dung của một module chưa tới hạn mở.
 */
export async function canDownloadAttachment(
  attachment: { courseId: string; lessonId: string | null },
  user: CourseViewer | null,
  _opts?: { shareToken?: string | null },
): Promise<boolean> {
  if (!user) return false;

  if (attachment.lessonId) {
    const gate = await getLessonGate(attachment.lessonId, user);
    if (!gate || !gate.canView) return false;
    if (gate.lock.locked && !gate.isOwnerOrAdmin) return false;
    return true;
  }

  const access = await getCourseViewAccess(attachment.courseId, user);
  return !!access?.canViewContent;
}
