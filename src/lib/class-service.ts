import "server-only";
import { prisma } from "@/lib/prisma";

/**
 * Trả về id lớp OPEN ("học tự do") của một khóa, tạo nếu chưa có.
 *
 * Mỗi khóa phải có đúng một lớp OPEN: đó là nơi mọi ghi danh tự do rơi vào, và
 * là nơi học viên được chuyển về khi giáo viên kết thúc lớp (để họ vẫn xem lại
 * được bài). Khóa không có lớp OPEN sẽ làm lần ghi danh tự do đầu tiên nổ.
 *
 * Chống đua: đọc lại bên trong transaction trước khi tạo. Cột
 * `Course.openClassId @unique` là hàng rào cuối ở mức DB.
 */
export async function getOrCreateOpenClass(courseId: string): Promise<string> {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: { openClassId: true },
  });
  if (!course) throw new Error("Course not found");
  if (course.openClassId) return course.openClassId;

  return prisma.$transaction(async (tx) => {
    const fresh = await tx.course.findUnique({
      where: { id: courseId },
      select: { openClassId: true },
    });
    if (fresh?.openClassId) return fresh.openClassId;

    // title cố ý để null: UI render nhãn i18n cho lớp OPEN.
    const created = await tx.class.create({
      data: { courseId, kind: "OPEN", status: "ACTIVE" },
      select: { id: true },
    });
    await tx.course.update({ where: { id: courseId }, data: { openClassId: created.id } });
    return created.id;
  });
}
