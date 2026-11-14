import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

// Cookie mở-khoá-mô-phỏng (D-349). Mặc định RỖNG để mọi test cũ giữ nguyên nghĩa.
const cookieValue = { current: undefined as string | undefined };
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "lh-sim-unlock-c1" && cookieValue.current != null
        ? { value: cookieValue.current }
        : undefined,
  }),
}));

// URL phát Bunny được ký theo request từ `bunnyVideoId` (D-193) và cần biến môi trường —
// mock ở đây để test khoá 3 tầng (D-410) kiểm được `bunnyVideoId` bị giữ lại.
vi.mock("@/utils/bunny-stream", () => ({ bunnySignedHlsUrl: (id: string) => `https://cdn/${id}` }));

import { getCoursePlayerData } from "./get-course-player";
import { getLessonGate } from "@/lib/course-access";

const admin = { id: "u-admin", email: "a@x.com", role: "admin" };
const owner = { id: "owner-1", email: "o@x.com", role: "teacher" };
const student = { id: "u1", email: "u1@x.com", role: "student" };

function lesson(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "l1",
    title: "L1",
    type: "READING",
    sortOrder: 1,
    sectionId: null,
    optional: false,
    estimatedMinutes: 5,
    videoUrl: null,
    completionRule: "VIEW",
    completionThreshold: null,
    completionEnforced: false,
    quiz: null,
    attachments: [],
    ...overrides,
  };
}

function moduleRow(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "m1",
    title: "Module 1",
    summary: null,
    sortOrder: 1,
    passwordHash: null,
    availableFrom: null,
    availableUntil: null,
    lessons: [lesson()],
    sections: [],
    ...overrides,
  };
}

function baseCourse(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "c1",
    slug: "course-1",
    title: "Course 1",
    excerpt: "excerpt",
    description: "desc",
    coverImage: null,
    tags: [],
    visibility: "PUBLIC",
    ownerId: "owner-1",
    accentKey: null,
    invites: [],
    teachers: [],
    enrollments: [],
    modules: [moduleRow()],
    attachments: [],
    ...overrides,
  };
}

beforeEach(() => {
  resetPrismaMock();
  cookieValue.current = undefined;
  // Bảng unlock cấp nhóm/bài (D-410): mặc định không ai mở gì.
  prismaMock.sectionUnlock.findMany.mockResolvedValue([]);
  prismaMock.lessonUnlock.findMany.mockResolvedValue([]);
});

describe("getCoursePlayerData", () => {
  it("returns null when the course does not exist", async () => {
    prismaMock.course.findUnique.mockResolvedValue(null);
    expect(await getCoursePlayerData("missing", null)).toBeNull();
  });

  it("returns null when a DRAFT course is not visible to the viewer", async () => {
    prismaMock.course.findUnique.mockResolvedValue(baseCourse({ visibility: "DRAFT" }));
    expect(await getCoursePlayerData("course-1", student)).toBeNull();
  });

  it("returns null for a PRIVATE course with no invite/enrollment", async () => {
    prismaMock.course.findUnique.mockResolvedValue(baseCourse({ visibility: "PRIVATE" }));
    expect(await getCoursePlayerData("course-1", student)).toBeNull();
  });

  it("allows admin to view a DRAFT course and bypass lock", async () => {
    const locked = moduleRow({ passwordHash: "hash", lessons: [lesson({ videoUrl: "http://v" })] });
    prismaMock.course.findUnique.mockResolvedValue(
      baseCourse({ visibility: "DRAFT", modules: [locked] }),
    );
    prismaMock.moduleUnlock.findMany.mockResolvedValue([]);
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);
    const result = await getCoursePlayerData("course-1", admin);
    expect(result).not.toBeNull();
    expect(result!.isOwnerOrAdmin).toBe(true);
    expect(result!.modules[0].lock.locked).toBe(false);
    expect(result!.modules[0].lessons[0].videoUrl).toBe("http://v");
  });

  it("allows the course owner to view a DRAFT course and bypass module lock", async () => {
    const locked = moduleRow({ passwordHash: "hash", lessons: [lesson({ videoUrl: "http://v" })] });
    prismaMock.course.findUnique.mockResolvedValue(
      baseCourse({ visibility: "DRAFT", modules: [locked] }),
    );
    prismaMock.moduleUnlock.findMany.mockResolvedValue([]);
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);
    const result = await getCoursePlayerData("course-1", owner);
    expect(result).not.toBeNull();
    expect(result!.isOwnerOrAdmin).toBe(true);
    expect(result!.modules[0].lock.locked).toBe(false);
  });

  it("denies a DRAFT course to a teacher who is neither the owner nor an accepted co-teacher", async () => {
    const otherTeacher = { id: "t-other", email: "other@x.com", role: "teacher" };
    prismaMock.course.findUnique.mockResolvedValue(baseCourse({ visibility: "DRAFT" }));
    expect(await getCoursePlayerData("course-1", otherTeacher)).toBeNull();
  });

  // Link chia sẻ cho người ĐÃ ĐĂNG NHẬP (2026-08-16). Cờ này chỉ được bên gọi bật
  // cho vai KHÔNG ghi danh được — xem luật L1/L2, plan 2026-08-16.
  describe("shareGranted", () => {
    const otherTeacher = { id: "t-other", email: "other@x.com", role: "teacher" };

    beforeEach(() => {
      prismaMock.moduleUnlock.findMany.mockResolvedValue([]);
      prismaMock.lessonProgress.findMany.mockResolvedValue([]);
    });

    it("giáo viên KHÔNG phải nhân sự xem được khoá PRIVATE khi có shareGranted", async () => {
      prismaMock.course.findUnique.mockResolvedValue(baseCourse({ visibility: "PRIVATE" }));
      const data = await getCoursePlayerData("course-1", otherTeacher, { shareGranted: true });
      expect(data).not.toBeNull();
      expect(data!.enrolled).toBe(false);
      expect(data!.isOwnerOrAdmin).toBe(false);
    });

    it("mở được cả khoá DRAFT — token đứng thay cho quyền hiển thị (D-233)", async () => {
      prismaMock.course.findUnique.mockResolvedValue(baseCourse({ visibility: "DRAFT" }));
      const data = await getCoursePlayerData("course-1", otherTeacher, { shareGranted: true });
      expect(data).not.toBeNull();
    });

    it("vẫn 'không thấy' khoá PRIVATE khi KHÔNG có shareGranted", async () => {
      prismaMock.course.findUnique.mockResolvedValue(baseCourse({ visibility: "PRIVATE" }));
      await expect(getCoursePlayerData("course-1", otherTeacher, {})).resolves.toBeNull();
    });

    // Chốt quan trọng: cờ này KHÔNG được chảy vào computeModuleLock (bài học D-349).
    it("shareGranted KHÔNG mở khoá module (lịch/mật khẩu vẫn có hiệu lực)", async () => {
      prismaMock.course.findUnique.mockResolvedValue(
        baseCourse({
          visibility: "PRIVATE",
          modules: [
            moduleRow({ passwordHash: "hash", lessons: [lesson({ videoUrl: "http://v" })] }),
          ],
        }),
      );
      const data = await getCoursePlayerData("course-1", otherTeacher, { shareGranted: true });
      expect(data!.modules[0].lock.locked).toBe(true);
      expect(data!.modules[0].lessons[0].videoUrl).toBeNull();
    });
  });

  it("allows accepted co-teacher to bypass visibility gating", async () => {
    prismaMock.course.findUnique.mockResolvedValue(
      baseCourse({ visibility: "PRIVATE", teachers: [{ id: "t1" }] }),
    );
    prismaMock.moduleUnlock.findMany.mockResolvedValue([]);
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);
    const coTeacher = { id: "co-1", email: "co@x.com", role: "teacher" };
    const result = await getCoursePlayerData("course-1", coTeacher);
    expect(result).not.toBeNull();
    expect(result!.isOwnerOrAdmin).toBe(true);
  });

  it("returns isOwnerOrAdmin=false for a user with role 'student' even if they own the course or are a co-teacher", async () => {
    const studentOwner = { id: "owner-1", email: "o@x.com", role: "student" };
    const studentCoTeacher = { id: "co-1", email: "co@x.com", role: "student" };

    prismaMock.course.findUnique.mockResolvedValue(baseCourse({ visibility: "PUBLIC" }));
    prismaMock.moduleUnlock.findMany.mockResolvedValue([]);
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);

    const ownerRes = await getCoursePlayerData("course-1", studentOwner);
    expect(ownerRes).not.toBeNull();
    expect(ownerRes!.isOwnerOrAdmin).toBe(false);

    prismaMock.course.findUnique.mockResolvedValue(
      baseCourse({ visibility: "PUBLIC", teachers: [{ id: "t1" }] }),
    );
    const coRes = await getCoursePlayerData("course-1", studentCoTeacher);
    expect(coRes).not.toBeNull();
    expect(coRes!.isOwnerOrAdmin).toBe(false);
  });

  // ── Strict learner simulation (D-349) ──────────────────────────────────────
  it("returns the DRAFT course to its owner while simulating, but with the module LOCKED", async () => {
    const locked = moduleRow({
      passwordHash: "hash",
      lessons: [lesson({ id: "l1", type: "VIDEO", videoUrl: "http://v" })],
    });
    prismaMock.course.findUnique.mockResolvedValue(
      baseCourse({ visibility: "DRAFT", modules: [locked] }),
    );
    prismaMock.moduleUnlock.findMany.mockResolvedValue([]);
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);
    const result = await getCoursePlayerData("course-1", owner, { simulate: true });
    // Access is untouched — this is the trap the design calls out.
    expect(result).not.toBeNull();
    expect(result!.isOwnerOrAdmin).toBe(true);
    // …but gating now applies, including the body strip a student gets.
    expect(result!.modules[0].lock.locked).toBe(true);
    expect(result!.modules[0].lock.reasons).toContain("password");
    expect(result!.modules[0].lessons[0].videoUrl).toBeNull();
  });

  it("opens a password module for a simulating owner once the sim-unlock cookie carries it", async () => {
    cookieValue.current = "m1";
    const locked = moduleRow({
      passwordHash: "hash",
      lessons: [lesson({ id: "l1", type: "VIDEO", videoUrl: "http://v" })],
    });
    prismaMock.course.findUnique.mockResolvedValue(baseCourse({ modules: [locked] }));
    prismaMock.moduleUnlock.findMany.mockResolvedValue([]);
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);
    const result = await getCoursePlayerData("course-1", owner, { simulate: true });
    expect(result!.modules[0].lock.locked).toBe(false);
    expect(result!.modules[0].lessons[0].videoUrl).toBe("http://v");
  });

  it("a student forging the sim-unlock cookie + simulate flag does NOT open a password module", async () => {
    cookieValue.current = "m1";
    const locked = moduleRow({
      passwordHash: "hash",
      lessons: [lesson({ id: "l1", type: "VIDEO", videoUrl: "http://v" })],
    });
    prismaMock.course.findUnique.mockResolvedValue(baseCourse({ modules: [locked] }));
    prismaMock.moduleUnlock.findMany.mockResolvedValue([]);
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);
    const result = await getCoursePlayerData("course-1", student, { simulate: true });
    expect(result!.modules[0].lock.locked).toBe(true);
    expect(result!.modules[0].lessons[0].lock.locked).toBe(true);
    expect(result!.modules[0].lessons[0].videoUrl).toBeNull();
  });

  it("keeps a scheduled module locked for an admin while simulating", async () => {
    const scheduled = moduleRow({ availableFrom: new Date(Date.now() + 3_600_000) });
    prismaMock.course.findUnique.mockResolvedValue(baseCourse({ modules: [scheduled] }));
    prismaMock.moduleUnlock.findMany.mockResolvedValue([]);
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);
    const result = await getCoursePlayerData("course-1", admin, { simulate: true });
    expect(result!.modules[0].lock.locked).toBe(true);
    expect(result!.modules[0].lock.reasons).toContain("schedule_before");
  });

  it("leaves the owner unlocked when NOT simulating (D-227 unchanged)", async () => {
    const locked = moduleRow({ passwordHash: "hash" });
    prismaMock.course.findUnique.mockResolvedValue(baseCourse({ modules: [locked] }));
    prismaMock.moduleUnlock.findMany.mockResolvedValue([]);
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);
    const result = await getCoursePlayerData("course-1", owner, { simulate: false });
    expect(result!.modules[0].lock.locked).toBe(false);
  });

  it("is inert for a student: same lock with and without the flag", async () => {
    const locked = moduleRow({ passwordHash: "hash" });
    prismaMock.course.findUnique.mockResolvedValue(baseCourse({ modules: [locked] }));
    prismaMock.moduleUnlock.findMany.mockResolvedValue([]);
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);
    const plain = await getCoursePlayerData("course-1", student);
    prismaMock.course.findUnique.mockResolvedValue(baseCourse({ modules: [locked] }));
    const simulated = await getCoursePlayerData("course-1", student, { simulate: true });
    expect(simulated!.modules[0].lock.locked).toBe(plain!.modules[0].lock.locked);
    expect(simulated!.isOwnerOrAdmin).toBe(plain!.isOwnerOrAdmin);
  });

  it("strips videoUrl for locked modules for a regular viewer", async () => {
    const locked = moduleRow({
      passwordHash: "hash",
      lessons: [lesson({ id: "l1", type: "VIDEO", videoUrl: "http://v" })],
    });
    prismaMock.course.findUnique.mockResolvedValue(baseCourse({ modules: [locked] }));
    const result = await getCoursePlayerData("course-1", null);
    expect(result!.modules[0].lock.locked).toBe(true);
    expect(result!.modules[0].lock.reasons).toContain("password");
    expect(result!.modules[0].lessons[0].videoUrl).toBeNull();
  });

  it("computes progress totals, byType breakdown, and hasRequiredQuiz for a VIDEO lesson", async () => {
    const readingLesson = lesson({ id: "l1", type: "READING" });
    const videoLesson = lesson({
      id: "l2",
      type: "VIDEO",
      sortOrder: 2,
      videoUrl: "http://v",
      quiz: { required: true, questions: [{ id: "q1" }] },
    });
    const mod = moduleRow({ lessons: [readingLesson, videoLesson] });
    prismaMock.course.findUnique.mockResolvedValue(
      baseCourse({ modules: [mod], enrollments: [{ lastLessonId: "l1" }] }),
    );
    prismaMock.moduleUnlock.findMany.mockResolvedValue([]);
    prismaMock.lessonProgress.findMany.mockResolvedValue([{ lessonId: "l1", status: "COMPLETED" }]);

    const result = await getCoursePlayerData("course-1", student);
    expect(result!.enrolled).toBe(true);
    expect(result!.resumeLessonId).toBe("l1");
    expect(result!.progress.total).toBe(2);
    expect(result!.progress.completed).toBe(1);
    expect(result!.progress.byType).toEqual([
      { type: "READING", total: 1, completed: 1 },
      { type: "VIDEO", total: 1, completed: 0 },
    ]);
    const video = result!.modules[0].lessons.find((l) => l.id === "l2");
    expect(video!.hasRequiredQuiz).toBe(true);
    expect(result!.modules[0].groups).toEqual([
      { id: null, title: null, lock: null, lessons: result!.modules[0].lessons },
    ]);
  });

  it("(C-1) computes requiredTotal and requiredCompleted excluding optional lessons", async () => {
    const l1 = lesson({ id: "l1", type: "READING", optional: false });
    const l2 = lesson({ id: "l2", type: "READING", optional: false });
    const l3 = lesson({ id: "l3", type: "READING", optional: false });
    const lOpt1 = lesson({ id: "lo1", type: "READING", optional: true });
    const lOpt2 = lesson({ id: "lo2", type: "READING", optional: true });
    const mod = moduleRow({ lessons: [l1, l2, l3, lOpt1, lOpt2] });
    prismaMock.course.findUnique.mockResolvedValue(baseCourse({ modules: [mod] }));
    prismaMock.moduleUnlock.findMany.mockResolvedValue([]);
    prismaMock.lessonProgress.findMany.mockResolvedValue([
      { lessonId: "lo1", status: "COMPLETED" },
      { lessonId: "lo2", status: "COMPLETED" },
      { lessonId: "l1", status: "COMPLETED" },
    ]);

    const result = await getCoursePlayerData("course-1", student);
    expect(result!.progress.total).toBe(5);
    expect(result!.progress.completed).toBe(3);
    expect(result!.progress.requiredTotal).toBe(3);
    expect(result!.progress.requiredCompleted).toBe(1);
  });

  it("does not flag hasRequiredQuiz when quiz has no questions", async () => {
    const videoLesson = lesson({
      id: "l2",
      type: "VIDEO",
      videoUrl: "http://v",
      quiz: { required: true, questions: [] },
    });
    const mod = moduleRow({ lessons: [videoLesson] });
    prismaMock.course.findUnique.mockResolvedValue(baseCourse({ modules: [mod] }));
    const result = await getCoursePlayerData("course-1", null);
    expect(result!.modules[0].lessons[0].hasRequiredQuiz).toBe(false);
  });

  it("groups lessons by section, ungrouped lessons first", async () => {
    const ungrouped = lesson({ id: "l1", sectionId: null, sortOrder: 1 });
    const grouped = lesson({ id: "l2", sectionId: "s1", sortOrder: 2 });
    const mod = moduleRow({
      lessons: [ungrouped, grouped],
      sections: [{ id: "s1", title: "Section 1", sortOrder: 1 }],
    });
    prismaMock.course.findUnique.mockResolvedValue(baseCourse({ modules: [mod] }));
    const result = await getCoursePlayerData("course-1", null);
    expect(result!.modules[0].groups).toHaveLength(2);
    expect(result!.modules[0].groups[0].id).toBeNull();
    expect(result!.modules[0].groups[0].lessons.map((l) => l.id)).toEqual(["l1"]);
    expect(result!.modules[0].groups[1].id).toBe("s1");
    expect(result!.modules[0].groups[1].lessons.map((l) => l.id)).toEqual(["l2"]);
    expect(result!.modules[0].lessons.map((l) => l.id)).toEqual(["l1", "l2"]);
  });

  it("resolves unlocked module state from moduleUnlock rows", async () => {
    const mod = moduleRow({ passwordHash: "hash" });
    prismaMock.course.findUnique.mockResolvedValue(
      baseCourse({ modules: [mod], enrollments: [{ lastLessonId: null }] }),
    );
    prismaMock.moduleUnlock.findMany.mockResolvedValue([{ moduleId: "m1" }]);
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);

    const result = await getCoursePlayerData("course-1", student);
    expect(result!.modules[0].lock.locked).toBe(false);
  });

  it("skips unlock/progress lookups for anonymous viewers", async () => {
    prismaMock.course.findUnique.mockResolvedValue(baseCourse());
    const result = await getCoursePlayerData("course-1", null);
    expect(result).not.toBeNull();
    expect(prismaMock.moduleUnlock.findMany).not.toHaveBeenCalled();
    expect(prismaMock.lessonProgress.findMany).not.toHaveBeenCalled();
  });

  it("admits a guest via matching token on a PRIVATE course (no DB progress)", async () => {
    prismaMock.course.findUnique.mockResolvedValue(baseCourse({ visibility: "PRIVATE" }));
    const data = await getCoursePlayerData("course-1", null, {
      guest: { kind: "guest", courseId: "c1", slug: "course-1" },
    });
    expect(data).not.toBeNull();
    expect(data!.enrolled).toBe(false);
    expect(data!.isOwnerOrAdmin).toBe(false);
    expect(data!.resumeLessonId).toBeNull();
    expect(data!.progress.completed).toBe(0);
    expect(prismaMock.lessonProgress.findMany).not.toHaveBeenCalled();
  });

  it("rejects a guest whose token courseId does not match the course", async () => {
    prismaMock.course.findUnique.mockResolvedValue(baseCourse({ visibility: "PRIVATE" }));
    const data = await getCoursePlayerData("course-1", null, {
      guest: { kind: "guest", courseId: "OTHER", slug: "course-1" },
    });
    expect(data).toBeNull();
  });

  it("trả tệp đính kèm của bài khi module KHÔNG khoá", async () => {
    const attachedLesson = lesson({
      attachments: [
        {
          id: "a1",
          name: "Syllabus",
          fileName: "syllabus.pdf",
          mime: "application/pdf",
          sizeBytes: 1024,
          r2Key: "courses/c1/attachments/abc.pdf",
        },
      ],
    });
    const mod = moduleRow({ lessons: [attachedLesson] });
    prismaMock.course.findUnique.mockResolvedValue(baseCourse({ modules: [mod] }));
    const data = await getCoursePlayerData("course-1", null);
    expect(data!.modules[0].groups[0].lessons[0].attachments).toHaveLength(1);
    expect(data!.modules[0].groups[0].lessons[0].attachments[0].name).toBe("Syllabus");
  });

  it("che sạch tệp của bài khi module đang khoá — đúng như audioUrl", async () => {
    const attachedLesson = lesson({
      attachments: [
        {
          id: "a1",
          name: "Syllabus",
          fileName: "syllabus.pdf",
          mime: "application/pdf",
          sizeBytes: 1024,
          r2Key: "courses/c1/attachments/abc.pdf",
        },
      ],
    });
    const locked = moduleRow({ passwordHash: "hash", lessons: [attachedLesson] });
    prismaMock.course.findUnique.mockResolvedValue(baseCourse({ modules: [locked] }));
    prismaMock.moduleUnlock.findMany.mockResolvedValue([]);
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);
    const data = await getCoursePlayerData("course-1", student);
    expect(data!.modules[0].lock.locked).toBe(true);
    expect(data!.modules[0].groups[0].lessons[0].attachments).toEqual([]);
  });

  it("KHÔNG che tệp cấp khoá học khi một module bị khoá", async () => {
    const locked = moduleRow({ passwordHash: "hash" });
    prismaMock.course.findUnique.mockResolvedValue(
      baseCourse({
        modules: [locked],
        attachments: [
          {
            id: "a2",
            name: "Nội quy",
            fileName: "nq.pdf",
            mime: "application/pdf",
            sizeBytes: 2048,
            r2Key: "courses/c1/attachments/def.pdf",
          },
        ],
      }),
    );
    prismaMock.moduleUnlock.findMany.mockResolvedValue([]);
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);
    const data = await getCoursePlayerData("course-1", student);
    expect(data!.modules[0].lock.locked).toBe(true);
    expect(data!.courseAttachments).toHaveLength(1);
  });

  it("không trả r2Key xuống client", async () => {
    const attachedLesson = lesson({
      attachments: [
        {
          id: "a1",
          name: "Syllabus",
          fileName: "syllabus.pdf",
          mime: "application/pdf",
          sizeBytes: 1024,
          r2Key: "courses/c1/attachments/abc.pdf",
        },
      ],
    });
    const mod = moduleRow({ lessons: [attachedLesson] });
    prismaMock.course.findUnique.mockResolvedValue(
      baseCourse({
        modules: [mod],
        attachments: [
          {
            id: "a2",
            name: "Nội quy",
            fileName: "nq.pdf",
            mime: "application/pdf",
            sizeBytes: 2048,
            r2Key: "courses/c1/attachments/def.pdf",
          },
        ],
      }),
    );
    prismaMock.moduleUnlock.findMany.mockResolvedValue([]);
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);
    const data = await getCoursePlayerData("course-1", owner);
    expect(JSON.stringify(data)).not.toContain("r2Key");
    expect(JSON.stringify(data)).not.toContain("abc.pdf");
    expect(JSON.stringify(data)).not.toContain("def.pdf");
  });

  describe("hasCertificate field", () => {
    it("returns hasCertificate: false when user is null or guest", async () => {
      prismaMock.course.findUnique.mockResolvedValue(baseCourse());
      const data = await getCoursePlayerData("course-1", null);
      expect(data?.hasCertificate).toBe(false);
    });

    it("returns hasCertificate: false when CourseCertConfig is missing or disabled", async () => {
      prismaMock.course.findUnique.mockResolvedValue(baseCourse());
      prismaMock.moduleUnlock.findMany.mockResolvedValue([]);
      prismaMock.lessonProgress.findMany.mockResolvedValue([]);
      prismaMock.courseCertConfig.findUnique.mockResolvedValue(null);
      prismaMock.certificate.findUnique.mockResolvedValue(null);

      const data = await getCoursePlayerData("course-1", student);
      expect(data?.hasCertificate).toBe(false);
    });

    it("returns hasCertificate: true when student has a non-revoked certificate", async () => {
      prismaMock.course.findUnique.mockResolvedValue(
        baseCourse() as unknown as Parameters<
          typeof prismaMock.course.findUnique.mockResolvedValue
        >[0],
      );
      prismaMock.moduleUnlock.findMany.mockResolvedValue([]);
      prismaMock.lessonProgress.findMany.mockResolvedValue([]);
      prismaMock.courseCertConfig.findUnique.mockResolvedValue({
        enabled: true,
      } as unknown as Parameters<
        typeof prismaMock.courseCertConfig.findUnique.mockResolvedValue
      >[0]);
      prismaMock.certificate.findUnique.mockResolvedValue({
        revoked: false,
      } as unknown as Parameters<typeof prismaMock.certificate.findUnique.mockResolvedValue>[0]);

      const data = await getCoursePlayerData("course-1", student);
      expect(data?.hasCertificate).toBe(true);
    });

    it("returns hasCertificate: true when certConfig is enabled, owner is Ultra, and learner has managed membership", async () => {
      prismaMock.course.findUnique.mockResolvedValue(
        baseCourse({
          owner: { tier: "ultra", tierExpiresAt: null },
        }) as unknown as Parameters<typeof prismaMock.course.findUnique.mockResolvedValue>[0],
      );
      prismaMock.plan.findMany.mockResolvedValue([
        {
          key: "ultra",
          name: "Ultra",
          rank: 3,
          features: [{ enabled: true, value: null, feature: { key: "course_certificate" } }],
        },
      ] as unknown as Parameters<typeof prismaMock.plan.findMany.mockResolvedValue>[0]);
      prismaMock.moduleUnlock.findMany.mockResolvedValue([]);
      prismaMock.lessonProgress.findMany.mockResolvedValue([]);
      prismaMock.courseCertConfig.findUnique.mockResolvedValue({
        enabled: true,
      } as unknown as Parameters<
        typeof prismaMock.courseCertConfig.findUnique.mockResolvedValue
      >[0]);
      prismaMock.certificate.findUnique.mockResolvedValue(null);
      prismaMock.class.findMany.mockResolvedValue([{ id: "cls-1" }] as unknown as Parameters<
        typeof prismaMock.class.findMany.mockResolvedValue
      >[0]);
      prismaMock.classMembership.findFirst.mockResolvedValue({ id: "cm1" } as unknown as Parameters<
        typeof prismaMock.classMembership.findFirst.mockResolvedValue
      >[0]);

      const data = await getCoursePlayerData("course-1", student);
      expect(data?.hasCertificate).toBe(true);
    });
  });
});

// ── Khoá nhóm / bài (D-410) ─────────────────────────────────────────────────
describe("getCoursePlayerData — khoá hiệu lực 3 tầng (D-410)", () => {
  const FUTURE = new Date("2999-01-01T00:00:00Z");
  const media = {
    videoUrl: "http://v",
    bunnyVideoId: "b",
    audioUrl: "http://a",
    audioTranscript: "t",
  };
  const open = { passwordHash: null, availableFrom: null, availableUntil: null };
  const att = [{ id: "a1", name: "n", fileName: "f", mime: "m", sizeBytes: 1 }];

  /** s1 khoá mật khẩu; l1 thuộc s1; l2 ngoài nhóm có lịch riêng; l3 ngoài nhóm, mở. */
  function tree() {
    return moduleRow({
      sections: [{ id: "s1", sortOrder: 1, title: "S1", ...open, passwordHash: "hash" }],
      lessons: [
        lesson({ id: "l1", sortOrder: 1, sectionId: "s1", ...media, ...open, attachments: att }),
        lesson({
          id: "l2",
          sortOrder: 2,
          ...media,
          ...open,
          availableFrom: FUTURE,
          attachments: att,
        }),
        lesson({ id: "l3", sortOrder: 3, ...media, ...open, attachments: att }),
      ],
    });
  }
  function arm(modules = [tree()], extra: Record<string, unknown> = {}) {
    prismaMock.course.findUnique.mockResolvedValue(baseCourse({ modules, ...extra }));
    prismaMock.mediaAsset.findMany.mockResolvedValue([]); // transcript của file audio (D-251)
    prismaMock.moduleUnlock.findMany.mockResolvedValue([]);
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);
  }
  const lessonOf = (r: Awaited<ReturnType<typeof getCoursePlayerData>>, id: string) =>
    r!.modules[0].lessons.find((l) => l.id === id)!;

  it("học sinh: bài trong NHÓM khoá bị giữ nội dung; group.lock + lesson.lock báo scope section", async () => {
    arm();
    const r = await getCoursePlayerData("course-1", student);
    const l1 = lessonOf(r, "l1");
    expect(l1.lock).toMatchObject({ locked: true, scope: "section", targetId: "s1" });
    expect(l1.videoUrl).toBeNull();
    expect(l1.bunnyVideoId).toBeNull();
    expect(l1.audioUrl).toBeNull();
    expect(l1.audioTranscript).toBeNull();
    expect(l1.attachments).toEqual([]);
    const group = r!.modules[0].groups.find((g) => g.id === "s1")!;
    expect(group.lock).toMatchObject({ locked: true, reasons: ["password"] });
    // Chương mở nên khoá chương vẫn mở.
    expect(r!.modules[0].lock.locked).toBe(false);
  });

  it("học sinh: bài có khoá lịch RIÊNG bị giữ nội dung; bài cạnh nó thì không", async () => {
    arm();
    const r = await getCoursePlayerData("course-1", student);
    expect(lessonOf(r, "l2").lock).toMatchObject({ locked: true, scope: "lesson", targetId: "l2" });
    expect(lessonOf(r, "l2").audioUrl).toBeNull();
    const l3 = lessonOf(r, "l3");
    expect(l3.lock.locked).toBe(false);
    expect(l3.videoUrl).toBe("https://cdn/b");
    expect(l3.attachments).toHaveLength(1);
    // Nhóm "không nhóm" không có khoá riêng.
    expect(r!.modules[0].groups.find((g) => g.id === null)!.lock).toBeNull();
  });

  it("đã mở mật khẩu nhóm (sectionUnlock) ⇒ bài trong nhóm mở", async () => {
    arm();
    prismaMock.sectionUnlock.findMany.mockResolvedValue([{ sectionId: "s1" }]);
    const r = await getCoursePlayerData("course-1", student);
    expect(lessonOf(r, "l1").lock.locked).toBe(false);
    expect(lessonOf(r, "l1").videoUrl).toBe("https://cdn/b");
    expect(r!.modules[0].groups.find((g) => g.id === "s1")!.lock!.locked).toBe(false);
  });

  it("mô phỏng: chủ khoá bị khoá nhóm chặn; cookie mở được", async () => {
    arm();
    const locked = await getCoursePlayerData("course-1", owner, { simulate: true });
    expect(lessonOf(locked, "l1").lock.locked).toBe(true);
    cookieValue.current = "s1";
    const opened = await getCoursePlayerData("course-1", owner, { simulate: true });
    expect(lessonOf(opened, "l1").lock.locked).toBe(false);
  });

  it.each([
    ["chủ khoá", owner, []],
    ["admin", admin, []],
    ["co-teacher ACCEPTED", { id: "ct1", email: "ct@x.com", role: "teacher" }, [{ id: "t-row" }]],
  ])("%s thấy đủ nội dung của bài khoá", async (_n, viewer, teachers) => {
    arm([tree()], { teachers });
    const r = await getCoursePlayerData("course-1", viewer);
    for (const id of ["l1", "l2"]) {
      expect(lessonOf(r, id).lock.locked).toBe(false);
      expect(lessonOf(r, id).videoUrl).toBe("https://cdn/b");
    }
  });

  it("D-213: PlayerLesson.lock trùng getLessonGate(...).lock cho CÙNG bài + CÙNG người xem", async () => {
    const t = tree();
    arm([t]);
    const player = await getCoursePlayerData("course-1", student);
    for (const l of t.lessons) {
      const section =
        t.sections.find((sec) => sec.id === (l as { sectionId: string | null }).sectionId) ?? null;
      prismaMock.lesson.findUnique.mockResolvedValue({
        type: l.type,
        completionRule: l.completionRule,
        passwordHash: (l as { passwordHash: string | null }).passwordHash,
        availableFrom: (l as { availableFrom: Date | null }).availableFrom,
        availableUntil: null,
        unlocks: [],
        section: section ? { ...section, unlocks: [] } : null,
        module: {
          id: "m1",
          passwordHash: null,
          availableFrom: null,
          availableUntil: null,
          courseId: "c1",
          course: {
            visibility: "PUBLIC",
            ownerId: "owner-1",
            invites: [],
            enrollments: [],
            teachers: [],
          },
          unlocks: [],
        },
      });
      const gate = await getLessonGate(l.id, student);
      const pick = (x: {
        locked: boolean;
        scope: unknown;
        targetId: unknown;
        reasons: unknown;
      }) => ({
        locked: x.locked,
        scope: x.scope,
        targetId: x.targetId,
        reasons: x.reasons,
      });
      expect(pick(gate!.lock)).toEqual(pick(lessonOf(player, l.id).lock));
    }
  });
});

describe("getCoursePlayerData — lịch theo lớp (P3-2)", () => {
  const ov = (over: Record<string, unknown>) => ({
    moduleId: null,
    sectionId: null,
    lessonId: null,
    windowSet: false,
    availableFrom: null,
    availableUntil: null,
    dueSet: false,
    dueAt: null,
    passwordSet: false,
    passwordHash: null,
    ...over,
  });
  const farFuture = new Date("2999-01-01");

  beforeEach(() => {
    prismaMock.moduleUnlock.findMany.mockResolvedValue([]);
    prismaMock.lessonProgress.findMany.mockResolvedValue([]);
  });

  it("HỌC SINH trong lớp: lớp mở chương khoá còn hẹn ⇒ chương + bài mở, giữ nội dung", async () => {
    prismaMock.course.findUnique.mockResolvedValue(
      baseCourse({
        enrollments: [{ lastLessonId: null }],
        modules: [
          moduleRow({ availableFrom: farFuture, lessons: [lesson({ videoUrl: "http://v" })] }),
        ],
      }),
    );
    prismaMock.classScheduleOverride.findMany.mockResolvedValue([
      ov({ moduleId: "m1", windowSet: true }),
    ]);

    const data = await getCoursePlayerData("course-1", student);

    expect(data!.modules[0].lock.locked).toBe(false);
    expect(data!.modules[0].lessons[0].lock.locked).toBe(false);
    expect(data!.modules[0].lessons[0].videoUrl).toBe("http://v");
  });

  it("HỌC SINH không ở lớp nào (không có ghi đè) ⇒ lịch khoá vẫn khoá", async () => {
    prismaMock.course.findUnique.mockResolvedValue(
      baseCourse({ modules: [moduleRow({ availableFrom: farFuture })] }),
    );
    prismaMock.classScheduleOverride.findMany.mockResolvedValue([]);
    const data = await getCoursePlayerData("course-1", student);
    expect(data!.modules[0].lock.locked).toBe(true);
  });

  it("CHỦ KHOÁ mô phỏng ⇒ không nạp ghi đè, thấy lịch khoá", async () => {
    prismaMock.course.findUnique.mockResolvedValue(
      baseCourse({ modules: [moduleRow({ availableFrom: farFuture })] }),
    );
    const data = await getCoursePlayerData("course-1", owner, { simulate: true });
    expect(prismaMock.classScheduleOverride.findMany).not.toHaveBeenCalled();
    expect(data!.modules[0].lock.locked).toBe(true);
  });
});
