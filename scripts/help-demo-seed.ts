/**
 * Seeds realistic Vietnamese demo content onto an already-created help-guide
 * demo course (see capture-help-screenshots.ts), so data-driven teacher
 * screens — gradebook, question bank, co-teachers, certificates, proctoring —
 * render populated instead of empty when screenshotted.
 *
 * Talks to Prisma and R2 directly rather than importing the app's guarded
 * helpers: src/utils/lesson-content.ts starts with `import "server-only"`,
 * which throws unconditionally under plain Node/tsx execution (it's only a
 * no-op inside Next's bundler). src/utils/cloudflare-bucket.ts has no such
 * guard, so its exports are imported directly here.
 */
import { PutObjectCommand } from "@aws-sdk/client-s3";
import type { PrismaClient } from "@prisma/client";
import { getR2Bucket, getR2Client } from "../src/utils/cloudflare-bucket";

// Every demo account this module creates (students, the co-teacher) is written
// directly via Prisma with no auth.Account row — they never sign in, they only
// exist to populate rows other UI screens read (gradebook, co-teachers tab...).
const DEMO_EMAIL_DOMAIN = "help-demo.invalid";

// Raw-client script (no tenant context): scoped rows must name their tenant.
// Single root tenant today (P1a).
const ROOT_TENANT_ID = "root";

interface SeedOpts {
  runId: number;
  teacherId: string;
  teacherName: string;
  courseId: string;
}

async function putJson(key: string, content: unknown) {
  await getR2Client().send(
    new PutObjectCommand({
      Bucket: getR2Bucket(),
      Key: key,
      Body: JSON.stringify(content),
      ContentType: "application/json",
    }),
  );
}

function proseDoc(paragraphs: string[]) {
  return {
    type: "doc",
    content: paragraphs.map((text) => ({
      type: "paragraph",
      content: [{ type: "text", text }],
    })),
  };
}

async function createDemoStudents(prisma: PrismaClient, runId: number) {
  const names = ["Nguyễn Thị An", "Trần Văn Bình", "Lê Thị Chi", "Phạm Văn Duy"];
  const students = [];
  for (let i = 0; i < names.length; i++) {
    const student = await prisma.user.create({
      data: {
        tenantId: ROOT_TENANT_ID,
        name: names[i],
        email: `student${i + 1}+${runId}@${DEMO_EMAIL_DOMAIN}`,
        emailVerified: true,
        role: "student",
        tier: "free",
      },
    });
    students.push(student);
  }
  return students;
}

/** Extra modules/lessons so the course outline, breadcrumb, and player nav have real depth. */
async function seedExtraContent(prisma: PrismaClient, courseId: string) {
  const module2 = await prisma.module.create({
    data: { tenantId: ROOT_TENANT_ID, courseId, title: "Biến và kiểu dữ liệu", sortOrder: 1 },
  });
  const readingLesson = await prisma.lesson.create({
    data: {
      tenantId: ROOT_TENANT_ID,
      moduleId: module2.id,
      title: "Biến là gì?",
      type: "READING",
      sortOrder: 0,
      estimatedMinutes: 8,
    },
  });
  await putJson(
    `courses/${courseId}/lessons/${readingLesson.id}.json`,
    proseDoc([
      "Biến (variable) là một vùng nhớ được đặt tên, dùng để lưu trữ giá trị mà chương trình có thể đọc và thay đổi trong khi chạy.",
      "Trong JavaScript, bạn khai báo biến bằng let hoặc const. Dùng const khi giá trị không đổi, dùng let khi bạn cần gán lại.",
      "Ví dụ: const soHoc = 10; khai báo một biến không đổi tên soHoc với giá trị 10.",
    ]),
  );
  const videoLesson = await prisma.lesson.create({
    data: {
      tenantId: ROOT_TENANT_ID,
      moduleId: module2.id,
      title: "Thực hành: khai báo biến",
      type: "VIDEO",
      sortOrder: 1,
      videoUrl: "https://www.youtube.com/watch?v=W6NZfCO5SIk",
      completionRule: "WATCH_END",
      completionThreshold: 90,
    },
  });
  const module3 = await prisma.module.create({
    data: { tenantId: ROOT_TENANT_ID, courseId, title: "Câu lệnh điều kiện", sortOrder: 2 },
  });
  const discussionLesson = await prisma.lesson.create({
    data: {
      tenantId: ROOT_TENANT_ID,
      moduleId: module3.id,
      title: "Thảo luận: khi nào dùng if/else?",
      type: "DISCUSSION",
      sortOrder: 0,
    },
  });
  return { readingLesson, videoLesson, discussionLesson };
}

/** Finds the quiz-type lesson the capture script already created via the UI and fills in real questions. */
async function seedQuizContent(prisma: PrismaClient, courseId: string) {
  const quizLesson = await prisma.lesson.findFirstOrThrow({
    where: { module: { courseId }, type: "QUIZ" },
  });
  const quiz = await prisma.quiz.upsert({
    where: { lessonId: quizLesson.id },
    update: {},
    create: { tenantId: ROOT_TENANT_ID, lessonId: quizLesson.id, passingScore: 70 },
  });

  await prisma.question.create({
    data: {
      tenantId: ROOT_TENANT_ID,
      quizId: quiz.id,
      prompt: "const và let khác nhau ở điểm nào?",
      type: "SINGLE_CHOICE",
      points: 1,
      sortOrder: 0,
      options: {
        create: [
          {
            tenantId: ROOT_TENANT_ID,
            text: "const không cho phép gán lại giá trị",
            isCorrect: true,
            sortOrder: 0,
          },
          {
            tenantId: ROOT_TENANT_ID,
            text: "let chỉ dùng được trong hàm",
            isCorrect: false,
            sortOrder: 1,
          },
          {
            tenantId: ROOT_TENANT_ID,
            text: "Không có khác biệt nào",
            isCorrect: false,
            sortOrder: 2,
          },
        ],
      },
    },
  });
  await prisma.question.create({
    data: {
      tenantId: ROOT_TENANT_ID,
      quizId: quiz.id,
      prompt: "Kiểu dữ liệu nào sau đây là kiểu nguyên thủy trong JavaScript?",
      type: "MULTIPLE_CHOICE",
      points: 2,
      sortOrder: 1,
      options: {
        create: [
          { tenantId: ROOT_TENANT_ID, text: "string", isCorrect: true, sortOrder: 0 },
          { tenantId: ROOT_TENANT_ID, text: "number", isCorrect: true, sortOrder: 1 },
          { tenantId: ROOT_TENANT_ID, text: "Array", isCorrect: false, sortOrder: 2 },
          { tenantId: ROOT_TENANT_ID, text: "boolean", isCorrect: true, sortOrder: 3 },
        ],
      },
    },
  });
  await prisma.question.create({
    data: {
      tenantId: ROOT_TENANT_ID,
      quizId: quiz.id,
      prompt: 'typeof null trả về "object" trong JavaScript.',
      type: "TRUE_FALSE",
      points: 1,
      sortOrder: 2,
      options: {
        create: [
          { tenantId: ROOT_TENANT_ID, text: "Đúng", isCorrect: true, sortOrder: 0 },
          { tenantId: ROOT_TENANT_ID, text: "Sai", isCorrect: false, sortOrder: 1 },
        ],
      },
    },
  });
  await prisma.question.create({
    data: {
      tenantId: ROOT_TENANT_ID,
      quizId: quiz.id,
      prompt: 'Điền từ khóa để khai báo một hàm: ____ chao(ten) { return "Xin chào " + ten; }',
      type: "FILL_BLANK",
      points: 1,
      sortOrder: 3,
      data: { blanks: [{ accept: ["function"] }] },
    },
  });
  await prisma.question.create({
    data: {
      tenantId: ROOT_TENANT_ID,
      quizId: quiz.id,
      prompt: "Nối kiểu dữ liệu với ví dụ tương ứng.",
      type: "MATCHING",
      points: 2,
      sortOrder: 4,
      data: {
        pairs: [
          { left: "string", right: '"xin chào"' },
          { left: "number", right: "42" },
          { left: "boolean", right: "true" },
        ],
        matchPartial: true,
      },
    },
  });
  await prisma.question.create({
    data: {
      tenantId: ROOT_TENANT_ID,
      quizId: quiz.id,
      prompt: "Kéo cột để biểu diễn số học viên hoàn thành mỗi module.",
      type: "CHART",
      points: 2,
      sortOrder: 5,
      data: {
        chart: {
          kind: "BAR",
          title: "Số học viên hoàn thành mỗi module",
          tasks: { values: true, labels: false },
          tolerance: 5,
          partialCredit: true,
          step: 1,
          series: [
            { label: "Module 1", values: [8] },
            { label: "Module 2", values: [5] },
            { label: "Module 3", values: [2] },
          ],
          axis: { max: 10, unit: "học viên" },
          initial: "zero",
        },
      },
    },
  });

  return quizLesson;
}

/** ~20 cross-course bank questions so the question-bank list isn't empty. */
async function seedQuestionBank(prisma: PrismaClient, teacherId: string) {
  const topics = [
    "Biến và kiểu dữ liệu",
    "Toán tử",
    "Câu lệnh điều kiện",
    "Vòng lặp",
    "Hàm",
    "Mảng",
    "Đối tượng",
    "DOM cơ bản",
    "Sự kiện",
    "Bất đồng bộ",
  ];
  for (let i = 0; i < topics.length; i++) {
    await prisma.bankQuestion.create({
      data: {
        tenantId: ROOT_TENANT_ID,
        ownerId: teacherId,
        prompt: `${topics[i]}: phát biểu nào sau đây đúng?`,
        type: "SINGLE_CHOICE",
        points: 1,
        tags: [topics[i]],
        options: {
          create: [
            { tenantId: ROOT_TENANT_ID, text: "Phát biểu A", isCorrect: true, sortOrder: 0 },
            { tenantId: ROOT_TENANT_ID, text: "Phát biểu B", isCorrect: false, sortOrder: 1 },
            { tenantId: ROOT_TENANT_ID, text: "Phát biểu C", isCorrect: false, sortOrder: 2 },
          ],
        },
      },
    });
    await prisma.bankQuestion.create({
      data: {
        tenantId: ROOT_TENANT_ID,
        ownerId: teacherId,
        prompt: `${topics[i]}: chọn TẤT CẢ đáp án đúng.`,
        type: "MULTIPLE_CHOICE",
        points: 2,
        tags: [topics[i]],
        options: {
          create: [
            { tenantId: ROOT_TENANT_ID, text: "Đáp án đúng 1", isCorrect: true, sortOrder: 0 },
            { tenantId: ROOT_TENANT_ID, text: "Đáp án đúng 2", isCorrect: true, sortOrder: 1 },
            { tenantId: ROOT_TENANT_ID, text: "Đáp án sai", isCorrect: false, sortOrder: 2 },
          ],
        },
      },
    });
  }
}

async function seedEnrollmentsAndProgress(
  prisma: PrismaClient,
  courseId: string,
  students: { id: string }[],
  lessons: { readingLesson: { id: string }; quizLesson: { id: string } },
) {
  for (let i = 0; i < students.length; i++) {
    await prisma.enrollment.create({
      data: { tenantId: ROOT_TENANT_ID, userId: students[i].id, courseId },
    });
    await prisma.lessonProgress.create({
      data: {
        tenantId: ROOT_TENANT_ID,
        userId: students[i].id,
        lessonId: lessons.readingLesson.id,
        status: i < 3 ? "COMPLETED" : "IN_PROGRESS",
        completedAt: i < 3 ? new Date() : null,
      },
    });
  }

  // Quiz attempts for the first 3 students (2 pass, 1 fail) — the gradebook and
  // the quiz's own attempt list both read from QuizAttempt.
  const attempts = [
    { student: students[0], score: 90, passed: true },
    { student: students[1], score: 75, passed: true },
    { student: students[2], score: 40, passed: false },
  ];
  for (const { student, score, passed } of attempts) {
    await prisma.quizAttempt.create({
      data: {
        tenantId: ROOT_TENANT_ID,
        userId: student.id,
        lessonId: lessons.quizLesson.id,
        score,
        passed,
      },
    });
    await prisma.lessonProgress.upsert({
      where: { userId_lessonId: { userId: student.id, lessonId: lessons.quizLesson.id } },
      update: { status: "COMPLETED", score, completedAt: new Date() },
      create: {
        tenantId: ROOT_TENANT_ID,
        userId: student.id,
        lessonId: lessons.quizLesson.id,
        status: "COMPLETED",
        score,
        completedAt: new Date(),
      },
    });
  }
}

/** Finds the assignment-type lesson the capture script already created via the UI and adds submissions. */
async function seedSubmissions(
  prisma: PrismaClient,
  courseId: string,
  teacherId: string,
  students: { id: string }[],
) {
  const assignmentLesson = await prisma.lesson.findFirstOrThrow({
    where: { module: { courseId }, type: "ASSIGNMENT" },
  });
  const assignment = await prisma.assignment.upsert({
    where: { lessonId: assignmentLesson.id },
    update: {},
    create: { tenantId: ROOT_TENANT_ID, lessonId: assignmentLesson.id, maxPoints: 100 },
  });

  const bodies = [
    "Bài làm của em: em đã viết một hàm tính tổng hai số và kiểm tra bằng console.log.",
    "Em nộp bài kèm giải thích từng bước xử lý điều kiện trong chương trình.",
    "Em vẫn đang hoàn thiện phần cuối, xin nộp trước để thầy/cô xem qua.",
  ];
  const statuses: Array<{ grade: number | null; feedback: string | null; graded: boolean }> = [
    {
      grade: 92,
      feedback: "Bài làm rõ ràng, giải thích tốt. Cố gắng thêm ví dụ thực tế nhé!",
      graded: true,
    },
    {
      grade: 68,
      feedback: "Đúng hướng nhưng thiếu xử lý trường hợp biên. Xem lại phần điều kiện.",
      graded: true,
    },
    { grade: null, feedback: null, graded: false },
  ];

  for (let i = 0; i < 3; i++) {
    const key = `courses/${courseId}/submissions/${assignment.id}/${students[i].id}.json`;
    await putJson(key, proseDoc([bodies[i]]));
    await prisma.submission.create({
      data: {
        tenantId: ROOT_TENANT_ID,
        assignmentId: assignment.id,
        userId: students[i].id,
        status: statuses[i].graded ? "GRADED" : "SUBMITTED",
        grade: statuses[i].grade,
        feedback: statuses[i].feedback,
        gradedById: statuses[i].graded ? teacherId : null,
        gradedAt: statuses[i].graded ? new Date() : null,
      },
    });
  }
}

async function seedCertificate(
  prisma: PrismaClient,
  courseId: string,
  teacherName: string,
  student: { id: string; name: string },
  runId: number,
): Promise<string> {
  await prisma.courseCertConfig.upsert({
    where: { courseId },
    update: { enabled: true },
    create: {
      tenantId: ROOT_TENANT_ID,
      courseId,
      enabled: true,
      language: "vi",
      mode: "builtin",
      issuerName: teacherName,
      issuerTitle: "Giảng viên",
    },
  });

  const course = await prisma.course.findUniqueOrThrow({
    where: { id: courseId },
    select: { title: true },
  });
  const code = `LH-DEMO-${runId}`;
  const fileKey = `certificates/${courseId}/${student.id}.pdf`;
  // Placeholder bytes — good enough for the drawer list + /verify/[code] page,
  // both of which read from Certificate's DB fields, not this file. Only the
  // "Download certificate" button needs the R2 object to exist at all.
  await putJson(fileKey, { placeholder: true });

  await prisma.certificate.create({
    data: {
      tenantId: ROOT_TENANT_ID,
      code,
      userId: student.id,
      courseId,
      studentName: student.name,
      courseTitle: course.title,
      issuerName: teacherName,
      language: "vi",
      fileKey,
    },
  });
  return code;
}

async function seedLiveSession(prisma: PrismaClient, courseId: string, teacherId: string) {
  const startsAt = new Date();
  startsAt.setDate(startsAt.getDate() + 3);
  await prisma.liveSession.create({
    data: {
      tenantId: ROOT_TENANT_ID,
      courseId,
      title: "Buổi hỏi đáp trực tiếp",
      url: "https://meet.google.com/help-demo-session",
      note: "Mang theo câu hỏi về bài tập tuần này.",
      startsAt,
      durationMinutes: 45,
      createdById: teacherId,
    },
  });
}

async function seedOrder(prisma: PrismaClient, teacherId: string, runId: number) {
  await prisma.order.create({
    data: {
      orderCode: `HELP-DEMO-${runId}`,
      userId: teacherId,
      planKey: "ultra",
      interval: "MONTH",
      amount: 199000,
      provider: "VIETQR",
      status: "PAID",
      paidAt: new Date(),
      appliedAt: new Date(),
    },
  });
}

export async function seedHelpDemoData(
  prisma: PrismaClient,
  opts: SeedOpts,
): Promise<{ certificateCode: string }> {
  const { runId, teacherId, teacherName, courseId } = opts;

  const students = await createDemoStudents(prisma, runId);

  const coTeacher = await prisma.user.create({
    data: {
      tenantId: ROOT_TENANT_ID,
      name: "Đỗ Thị Giang",
      email: `coteacher+${runId}@${DEMO_EMAIL_DOMAIN}`,
      emailVerified: true,
      role: "teacher",
      tier: "free",
    },
  });
  await prisma.courseTeacher.create({
    data: {
      tenantId: ROOT_TENANT_ID,
      courseId,
      userId: coTeacher.id,
      invitedById: teacherId,
      status: "ACCEPTED",
    },
  });

  const { readingLesson } = await seedExtraContent(prisma, courseId);
  const quizLesson = await seedQuizContent(prisma, courseId);
  await seedQuestionBank(prisma, teacherId);
  await seedEnrollmentsAndProgress(prisma, courseId, students, { readingLesson, quizLesson });
  await seedSubmissions(prisma, courseId, teacherId, students);
  const certificateCode = await seedCertificate(prisma, courseId, teacherName, students[0], runId);
  await prisma.courseProctorConfig.create({
    data: { tenantId: ROOT_TENANT_ID, courseId, enabled: true },
  });
  await seedLiveSession(prisma, courseId, teacherId);
  await seedOrder(prisma, teacherId, runId);

  return { certificateCode };
}
