import "server-only";
import type { CourseViewer } from "./course-access";
import { getCourseViewAccess, getLessonGate } from "./course-access";

/**
 * Quyền tải một tệp đính kèm (D-329). Tách khỏi route để test được từng nhánh
 * vai trò mà không phải dựng Request.
 *
 * BẮT BUỘC ĐĂNG NHẬP: khách có share-link xem được bài nhưng KHÔNG tải được tệp.
 * Link chia sẻ để mời người ta xem thử, không phải để hút toàn bộ tài liệu của
 * một khoá — và một khoá PUBLIC thì `canViewContent` đúng cả với khách, nên nếu
 * không chốt ở đây thì tài liệu của mọi khoá công khai thành tải tự do.
 *
 * MODULE LOCK: tệp gắn bài học bị che khi module đang khoá, đúng như audioUrl /
 * audioTranscript trong get-course-player. Không làm vậy thì đính kèm trở thành
 * cửa sau đọc nội dung của một module chưa tới hạn mở.
 */
export async function canDownloadAttachment(
  attachment: { courseId: string; lessonId: string | null },
  user: CourseViewer | null,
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
