import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getOrCreateOpenClass } from "./class-service";

/**
 * "Ghi danh chưa được backfill" = `classId IS NULL`.
 *
 * Sau migration contract, `Enrollment.classId` là NOT NULL nên TypeScript không
 * cho viết bộ lọc này nữa — đó chính là ý nghĩa của nó: tìm những hàng vi phạm
 * kiểu HIỆN TẠI mà một CSDL chưa migrate vẫn còn. Ép kiểu ở đúng một chỗ, có
 * chú thích, thay vì rải `as never` khắp nơi.
 */
export const NOT_YET_BACKFILLED = { classId: null } as unknown as Prisma.EnrollmentWhereInput;

/** Cùng lý do với NOT_YET_BACKFILLED, cho cột `classJoinedAt`. */
export const MISSING_CLASS_JOINED_AT = {
  classJoinedAt: null,
} as unknown as Prisma.EnrollmentWhereInput;

/**
 * Chuyển đổi dữ liệu ghi danh hiện có sang mô hình Lớp (pha 1 của epic
 * Class/Cohort). Chạy MỘT LẦN qua scripts/backfill-classes.ts.
 *
 * ⚠️ Ghi danh hiện có phải vào lớp MANAGED, KHÔNG vào lớp OPEN. Lớp OPEN không
 * có roster, không có sổ điểm, không cấp chứng chỉ, không nhận thông báo lớp —
 * đẩy học sinh thật vào đó là mất tính năng hàng loạt, không phải migration.
 *
 * Idempotent theo hai lớp bảo vệ, vì script này chạy trên dữ liệu thật và có
 * thể đứt giữa chừng:
 *   1. dùng lại lớp MANAGED đã có thay vì tạo "Lớp mặc định" thứ hai;
 *   2. ghi `ClassMembership` TRƯỚC khi gán `classId`, và bỏ qua hàng lịch sử đã
 *      tồn tại. Nếu làm ngược lại, một lần chạy đứt giữa chừng sẽ để lại ghi
 *      danh đã có `classId` nhưng KHÔNG có hàng lịch sử — và vì lần chạy sau chỉ
 *      quét `classId: null`, hàng đó mất vĩnh viễn (sổ điểm/roster đọc
 *      ClassMembership, không đọc Enrollment.classId).
 */
export async function backfillCourseClasses(courseId: string): Promise<{
  openClassId: string;
  managedClassId: string | null;
  movedEnrollments: number;
}> {
  const course = await prisma.course.findUnique({
    where: { id: courseId },
    select: { id: true, ownerId: true },
  });
  if (!course) throw new Error("Course not found");

  // Mọi khóa đều phải có lớp OPEN, kể cả khóa chưa ai ghi danh.
  const openClassId = await getOrCreateOpenClass(courseId);

  const pending = await prisma.enrollment.findMany({
    where: { courseId, ...NOT_YET_BACKFILLED },
    select: { id: true, userId: true, enrolledAt: true },
  });
  if (pending.length === 0) {
    return { openClassId, managedClassId: null, movedEnrollments: 0 };
  }

  // Ở pha 1 chưa có giao diện tạo lớp, nên lớp MANAGED duy nhất có thể tồn tại
  // trên khóa này là lớp do chính script này tạo ở lần chạy trước. Lấy lớp cũ
  // nhất để lần chạy lại hội tụ về đúng một "Lớp mặc định".
  const existing = await prisma.class.findFirst({
    where: { courseId, kind: "MANAGED" },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  const managedId =
    existing?.id ??
    (
      await prisma.class.create({
        data: {
          courseId,
          kind: "MANAGED",
          status: "ACTIVE",
          title: "Lớp mặc định",
          anchor: "CLASS_START",
        },
        select: { id: true },
      })
    ).id;

  // Lịch sử trước, con trỏ sau (xem docstring). `ClassMembership` cố ý không có
  // ràng buộc unique, nên phải tự lọc trùng thay vì dựa vào skipDuplicates.
  const already = await prisma.classMembership.findMany({
    where: { classId: managedId, userId: { in: pending.map((e) => e.userId) } },
    select: { userId: true },
  });
  const seen = new Set(already.map((m) => m.userId));
  const fresh = pending.filter((e) => !seen.has(e.userId));
  if (fresh.length > 0) {
    await prisma.classMembership.createMany({
      data: fresh.map((e) => ({
        classId: managedId,
        courseId,
        ownerId: course.ownerId,
        userId: e.userId,
        joinedAt: e.enrolledAt,
      })),
    });
  }

  // Mỗi ghi danh có classJoinedAt RIÊNG (= enrolledAt của chính nó) nên không
  // gộp được thành một updateMany. N truy vấn là chấp nhận được cho script chạy
  // một lần; nếu dữ liệu thật lớn tới mức chậm khó chịu thì đổi sang một câu
  // `UPDATE ... SET "classJoinedAt" = "enrolledAt"` bằng $executeRaw.
  for (const e of pending) {
    await prisma.enrollment.update({
      where: { id: e.id },
      data: { classId: managedId, classJoinedAt: e.enrolledAt },
    });
  }

  return { openClassId, managedClassId: managedId, movedEnrollments: pending.length };
}

/**
 * Đánh dấu `completedAt` cho những ghi danh đã hoàn thành khóa từ trước khi cột
 * này tồn tại. Định nghĩa "hoàn thành" khớp `isCourseComplete`
 * (src/lib/cert-service.ts:28) — đủ số bài BẮT BUỘC; khóa 0 bài bắt buộc thì
 * không ai tốt nghiệp.
 *
 * Làm theo tập hợp (một groupBy + một updateMany) chứ không lặp từng học viên:
 * cách lặp là 2 truy vấn/người, không chịu nổi trên dữ liệu thật.
 */
export async function backfillCourseCompletedAt(courseId: string): Promise<number> {
  const requiredTotal = await prisma.lesson.count({
    where: { module: { courseId }, optional: false },
  });
  if (requiredTotal === 0) return 0;

  const done = await prisma.lessonProgress.groupBy({
    by: ["userId"],
    where: {
      status: "COMPLETED",
      lesson: { optional: false, module: { courseId } },
    },
    _count: { _all: true },
  });

  const graduated = done.filter((row) => row._count._all >= requiredTotal).map((row) => row.userId);
  if (graduated.length === 0) return 0;

  const res = await prisma.enrollment.updateMany({
    where: { courseId, userId: { in: graduated }, completedAt: null },
    data: { completedAt: new Date() },
  });
  return res.count;
}
