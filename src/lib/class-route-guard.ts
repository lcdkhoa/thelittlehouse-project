import "server-only";
import { DomainError } from "@/lib/domain-error";
import { prisma } from "@/lib/prisma";

/**
 * S4 — chống IDOR. Mọi route `/api/classes/[id]/*` phải **giải `courseId` TỪ
 * `classId`** rồi mới gọi `requirePermission({ courseId })`. Nếu authorize theo
 * một `courseId` do client gửi mà đọc/ghi theo `classId` cũng do client gửi thì
 * giáo viên khóa A tác động được lên lớp của khóa B.
 */
export async function resolveClassCourse(classId: string): Promise<{ courseId: string }> {
  const row = await prisma.class.findUnique({
    where: { id: classId },
    select: { courseId: true },
  });
  if (!row) throw new DomainError("CLASS_NOT_FOUND", 404);
  return row;
}
