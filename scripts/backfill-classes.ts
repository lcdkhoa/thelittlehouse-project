/**
 * Backfill một lần cho pha 1 epic Class/Cohort.
 *
 *   npm run db:backfill:classes                # chạy thật
 *   npm run db:backfill:classes -- --dry-run   # chỉ in, không ghi
 *
 * Chạy SAU khi PR2 đã deploy, TRƯỚC khi merge PR3 (SET NOT NULL).
 * Idempotent — chạy lại nhiều lần an toàn.
 *
 * Hai chi tiết vận hành, đừng "dọn dẹp" mất:
 *   · Chạy qua `tsx --conditions=react-server` (xem package.json). `class-backfill`
 *     kéo theo `import "server-only"`, mà gói đó ném lỗi ở mọi điều kiện resolve
 *     KHÁC react-server — chạy tsx trơn là nổ ngay dòng import. Giống
 *     scripts/backfill-media-assets.ts.
 *   · Prisma và logic backfill được nạp bằng `await import` BÊN TRONG main, không
 *     phải import tĩnh ở đầu file: ESM kéo mọi import lên trước câu lệnh đầu
 *     tiên, nên import tĩnh sẽ chạy `src/lib/prisma.ts` (ném lỗi khi thiếu
 *     DATABASE_URL) trước cả loadEnv. Giống scripts/backfill-assignment-rows.ts.
 */
import { config as loadEnv } from "dotenv";

loadEnv({ path: ".env.local" });
loadEnv();

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const { prisma } = await import("../src/lib/prisma");
  const {
    backfillCourseClasses,
    backfillCourseCompletedAt,
    NOT_YET_BACKFILLED,
    MISSING_CLASS_JOINED_AT,
  } = await import("../src/lib/class-backfill");

  try {
    const courses = await prisma.course.findMany({ select: { id: true, title: true } });
    console.log(`${courses.length} khóa cần xử lý${dryRun ? " (DRY RUN)" : ""}\n`);

    let totalMoved = 0;
    let totalGraduated = 0;

    for (const course of courses) {
      if (dryRun) {
        const pending = await prisma.enrollment.count({
          where: { courseId: course.id, ...NOT_YET_BACKFILLED },
        });
        const hasOpen = await prisma.course.findUnique({
          where: { id: course.id },
          select: { openClassId: true },
        });
        console.log(
          `  [dry] ${course.title}: ${pending} ghi danh sẽ chuyển` +
            `${hasOpen?.openClassId ? "" : ", sẽ tạo lớp OPEN"}`,
        );
        totalMoved += pending;
        continue;
      }

      const { managedClassId, movedEnrollments } = await backfillCourseClasses(course.id);
      const graduated = await backfillCourseCompletedAt(course.id);
      totalMoved += movedEnrollments;
      totalGraduated += graduated;
      console.log(
        `  ✓ ${course.title}: ${movedEnrollments} ghi danh → ${managedClassId ?? "(chỉ lớp OPEN)"}` +
          `, ${graduated} tốt nghiệp`,
      );
    }

    console.log(`\nXong. ${totalMoved} ghi danh đã chuyển, ${totalGraduated} đánh dấu tốt nghiệp.`);

    if (dryRun) {
      console.log("(dry run — chưa ghi gì vào DB)");
      return;
    }

    // Cổng chặn PR3: migration SET NOT NULL sẽ thất bại nếu còn hàng null.
    const orphans = await prisma.enrollment.count({ where: NOT_YET_BACKFILLED });
    const noJoinedAt = await prisma.enrollment.count({ where: MISSING_CLASS_JOINED_AT });
    const coursesWithoutOpen = await prisma.course.count({ where: { openClassId: null } });
    if (orphans > 0 || noJoinedAt > 0 || coursesWithoutOpen > 0) {
      console.error(
        `\n⚠️  CÒN ${orphans} ghi danh thiếu classId, ${noJoinedAt} thiếu classJoinedAt, ` +
          `${coursesWithoutOpen} khóa chưa có lớp OPEN — KHÔNG được merge PR3.`,
      );
      process.exitCode = 1;
    } else {
      console.log("✓ Không còn ghi danh nào thiếu classId — có thể merge PR3.");
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
