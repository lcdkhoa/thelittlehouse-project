/**
 * Dựng khoá cố định cho cổng bất biến layout (D-393).
 *
 * Vì sao cần một khoá RIÊNG: cổng `npm run test:layout` phải đo trang học bài,
 * mà trang đó chỉ vào được không-cần-tài-khoản qua link `?share=`. Trước script
 * này, cổng trỏ vào một khoá THẬT của khách hàng — giáo viên sửa nội dung hay
 * xoay vòng token là cổng đỏ vì **dữ liệu** chứ không phải vì **code**.
 *
 * Thân bài CỐ Ý chỉ có CHỮ, không ảnh. Ảnh làm chiều cao phình dần khi tải xong
 * (`ContentImage` dựng `width:100%; height:auto`, không giữ chỗ theo tỉ lệ), nên
 * một khoá đo mà có ảnh sẽ đẻ ra đúng cái flaky D-393 đã phải đi bịt.
 *
 * PRIVATE + `shareToken`: PRIVATE để nó không lọt vào danh mục công khai; token
 * để khách vô danh vào được. Đúng cấu hình đang chạy được của khoá thật.
 *
 * Idempotent — chạy lại thì cập nhật tại chỗ, KHÔNG đẻ khoá thứ hai và KHÔNG
 * xoay vòng token đang dùng (xoay vòng là làm hỏng secret trên GitHub).
 *
 *   npm run seed:qa-layout -- --dry-run   # in ra định làm gì, không ghi
 *   npm run seed:qa-layout                # ghi thật
 *
 * ⚠ Ghi vào DB THẬT (Supabase production). Owner đã đồng ý 2026-08-16.
 */
import { prisma } from "@/lib/prisma";
import { writeLessonContent } from "@/utils/lesson-content";

export const QA_COURSE_SLUG = "qa-layout";

/**
 * PHẢI có ít nhất HAI bài: một bài thì nút "Bài tiếp" bị ẩn
 * (`visibility: hidden` khi `nextHref` là null, `LessonPane.tsx`), nên bất biến
 * "bấm Bài tiếp thì bài mới mở ở ĐẦU bài" không có gì để bấm. Đã cắn: cổng đỏ
 * ngay lần chạy đầu với khoá một bài.
 *
 * Cả hai bài đều DÀI: sau khi chuyển bài, cổng đo lại chiều cao, nên một bài
 * đích ngắn sẽ làm phép đo mất ý nghĩa.
 */
export const QA_LESSON_TITLES = ["Bài đo 1 — nội dung dài", "Bài đo 2 — nội dung dài"] as const;

/** Số đoạn văn. Đủ để ruột bài luôn cao hơn khung đọc ở mọi viewport hợp lý. */
export const QA_PARAGRAPH_COUNT = 40;

type Doc = { type: "doc"; content: unknown[] };

/**
 * Thân bài THUẦN CHỮ, sinh tất định (không random, không ảnh).
 *
 * Tất định là một yêu cầu, không phải sở thích: cổng đo so sánh các con số, nên
 * cùng một lần chạy script phải cho ra cùng một chiều cao.
 */
export function buildQaLessonDoc(paragraphs = QA_PARAGRAPH_COUNT): Doc {
  const content: unknown[] = [
    {
      type: "heading",
      attrs: { level: 2 },
      content: [{ type: "text", text: "Khoá này do máy dựng — đừng sửa tay" }],
    },
    {
      type: "paragraph",
      content: [
        {
          type: "text",
          text:
            "Đây là dữ liệu cố định cho cổng `npm run test:layout` (D-393). Nội dung dài có " +
            "chủ đích: cổng cần một bài cao hơn khung đọc thì mới trả lời được câu hỏi " +
            "“phần tử nào thật sự cuộn?”. Sửa hay rút ngắn bài này sẽ làm cổng mất tác dụng.",
        },
      ],
    },
  ];
  for (let i = 1; i <= paragraphs; i++) {
    content.push({
      type: "paragraph",
      content: [
        {
          type: "text",
          text:
            `Đoạn ${i}. Trình phát khoá học phải tự quản chiều cao của nó: vỏ app không cuộn, ` +
            `chỉ ruột bài cuộn. Cây chương bên trái, thanh trên, tiêu đề bài và thanh điều ` +
            `hướng Bài trước/Bài tiếp đều phải đứng yên khi người học lăn chuột.`,
        },
      ],
    });
  }
  return { type: "doc", content };
}

export type SeedResult = {
  courseId: string;
  lessonIds: string[];
  playerPath: string;
  created: boolean;
};

/** Đường dẫn để đặt vào secret `LAYOUT_PLAYER_URL`. */
export function playerPathFor(slug: string, lessonId?: string): string {
  return lessonId ? `/courses/${slug}/learn?lesson=${lessonId}` : `/courses/${slug}/learn`;
}

export async function seed(dryRun: boolean): Promise<SeedResult> {
  const studentEmail = process.env.STUDENT_EMAIL;
  if (!studentEmail) {
    throw new Error("Thiếu biến môi trường STUDENT_EMAIL để ghi danh vào khoá qa-layout.");
  }

  const owner = await prisma.user.findFirst({
    where: { role: "admin" },
    orderBy: { createdAt: "asc" },
    select: { id: true, email: true },
  });
  if (!owner) throw new Error("Không tìm thấy tài khoản admin nào để làm chủ khoá.");

  const student = await prisma.user.findUnique({
    where: { email: studentEmail },
    select: { id: true },
  });
  if (!student) {
    throw new Error(`Không tìm thấy tài khoản học sinh với email cung cấp.`);
  }

  const existing = await prisma.course.findUnique({
    where: { slug: QA_COURSE_SLUG },
    select: {
      id: true,
      openClassId: true,
      modules: { select: { id: true, lessons: true } },
    },
  });

  const doc = buildQaLessonDoc();

  if (dryRun) {
    const lessonIds = existing?.modules[0]?.lessons.map((l) => l.id) ?? ["<sinh-khi-chay-that>"];
    console.log(
      JSON.stringify(
        {
          dryRun: true,
          course: existing ? "CẬP NHẬT khoá sẵn có" : "TẠO khoá mới",
          slug: QA_COURSE_SLUG,
          paragraphs: QA_PARAGRAPH_COUNT,
          playerPath: playerPathFor(QA_COURSE_SLUG, lessonIds[0]),
        },
        null,
        2,
      ),
    );
    return {
      courseId: existing?.id ?? "",
      lessonIds,
      playerPath: playerPathFor(QA_COURSE_SLUG, lessonIds[0]),
      created: !existing,
    };
  }

  const { courseId, lessonIds, created } = await prisma.$transaction(async (tx) => {
    let courseId = existing?.id;
    let openClassId = existing?.openClassId;
    let createdNow = false;
    if (!courseId) {
      const course = await tx.course.create({
        data: {
          slug: QA_COURSE_SLUG,
          title: "QA — bất biến layout",
          excerpt: "Dữ liệu cố định cho npm run test:layout. Không dùng để dạy.",
          visibility: "PRIVATE",
          ownerId: owner.id,
        },
        select: { id: true },
      });
      courseId = course.id;
      createdNow = true;
      const openClass = await tx.class.create({
        data: { courseId, kind: "OPEN", status: "ACTIVE" },
        select: { id: true },
      });
      await tx.course.update({ where: { id: courseId }, data: { openClassId: openClass.id } });
      openClassId = openClass.id;
    }

    if (!openClassId) {
      const openClass = await tx.class.findFirst({
        where: { courseId, kind: "OPEN" },
        select: { id: true },
      });
      if (openClass) {
        openClassId = openClass.id;
        await tx.course.update({ where: { id: courseId }, data: { openClassId } });
      } else {
        const createdClass = await tx.class.create({
          data: { courseId, kind: "OPEN", status: "ACTIVE" },
          select: { id: true },
        });
        openClassId = createdClass.id;
        await tx.course.update({ where: { id: courseId }, data: { openClassId } });
      }
    }

    const moduleRow =
      existing?.modules[0] ??
      (await tx.module.create({
        data: { courseId, title: "Chương đo", sortOrder: 0 },
        select: { id: true, lessons: true },
      }));

    // Khớp theo VỊ TRÍ, không xoá gì: chạy lại chỉ bù bài còn thiếu.
    const lessonIds: string[] = [];
    for (const [index, title] of QA_LESSON_TITLES.entries()) {
      const found = moduleRow.lessons?.[index];
      if (found) {
        lessonIds.push(found.id);
        continue;
      }
      const made = await tx.lesson.create({
        data: {
          moduleId: moduleRow.id,
          title,
          type: "READING",
          sortOrder: index,
          estimatedMinutes: 3,
        },
        select: { id: true },
      });
      lessonIds.push(made.id);
    }

    // Ghi danh học sinh test vào lớp OPEN của khoá qa-layout (idempotent)
    await tx.enrollment.upsert({
      where: { userId_courseId: { userId: student.id, courseId } },
      update: {},
      create: {
        userId: student.id,
        courseId,
        classId: openClassId,
        classJoinedAt: new Date(),
      },
    });

    const existingMembership = await tx.classMembership.findFirst({
      where: { classId: openClassId, userId: student.id, leftAt: null },
      select: { id: true },
    });
    if (!existingMembership) {
      await tx.classMembership.create({
        data: {
          classId: openClassId,
          courseId,
          ownerId: owner.id,
          userId: student.id,
        },
      });
    }

    return { courseId, lessonIds, created: createdNow };
  });

  // R2 nằm NGOÀI transaction: nó không có rollback, nên ghi sau khi DB đã chốt.
  for (const id of lessonIds) await writeLessonContent(courseId, id, doc);

  return {
    courseId,
    lessonIds,
    playerPath: playerPathFor(QA_COURSE_SLUG, lessonIds[0]),
    created,
  };
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const r = await seed(dryRun);
  if (dryRun) return;
  console.log(`\n✓ ${r.created ? "Đã tạo" : "Đã cập nhật"} khoá ${QA_COURSE_SLUG}`);
  console.log(`  courseId : ${r.courseId}`);
  console.log(`  lessonIds: ${r.lessonIds.join(", ")}`);
  console.log(`\n  Đặt secret LAYOUT_PLAYER_URL trên GitHub =`);
  console.log(`  ${r.playerPath}\n`);
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/seed-qa-layout-course.ts")) {
  void main()
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
