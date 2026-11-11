import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
// course-access imports prisma via the relative "./prisma" path; alias-mocking
// @/lib/prisma covers it because both resolve to the same module id.
vi.mock("./prisma", () => ({ prisma: prismaMock }));

// Cookie mở-khoá-mô-phỏng (D-349) và mở-khoá-khách (Guest #8). Mặc định RỖNG để mọi test cũ không đổi nghĩa.
const cookieValue = {
  current: undefined as string | undefined,
  guest: undefined as string | undefined,
};
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      if (name === "lh-sim-unlock-c1" && cookieValue.current != null) {
        return { value: cookieValue.current };
      }
      if (name.startsWith("lh-guest-unlock-") && cookieValue.guest != null) {
        return { value: cookieValue.guest };
      }
      return undefined;
    },
  }),
}));

import {
  canEnrollByRole,
  loadUnlockedIds,
  canViewContent,
  canViewOverview,
  getCourseOwner,
  getCourseViewAccess,
  getLessonContext,
  getLessonGate,
  getModuleContext,
  getSectionContext,
} from "./course-access";
import { signGuest } from "./guest-sign";

const owner = { id: "owner1", email: "o@x.com", role: "teacher" };
const admin = { id: "admin1", email: "a@x.com", role: "admin" };
const stranger = { id: "s1", email: "s@x.com", role: "student" };
/** Giáo viên KHÔNG sở hữu khóa này — nhân vật trung tâm của S1. */
const otherTeacher = { id: "t9", email: "t9@x.com", role: "teacher" };
const noRel = { invited: false, enrolled: false };
const invitedOnly = { invited: true, enrolled: false };
const enrolledOnly = { invited: false, enrolled: true };

beforeEach(() => {
  process.env.BETTER_AUTH_SECRET = "super-secret-better-auth-key-for-tests-12345";
  cookieValue.current = undefined;
  cookieValue.guest = undefined;
  resetPrismaMock();
  vi.clearAllMocks();
});

const PUB = { visibility: "PUBLIC" as const, ownerId: "owner1" };
const PRIV = { visibility: "PRIVATE" as const, ownerId: "owner1" };
const DRAFT = { visibility: "DRAFT" as const, ownerId: "owner1" };

describe("canViewOverview (luật cũ của canViewCourse, chỉ đổi tên)", () => {
  it("owner and admin always view", () => {
    expect(canViewOverview(DRAFT, owner, noRel)).toBe(true);
    expect(canViewOverview(DRAFT, admin, noRel)).toBe(true);
  });

  it("PUBLIC is viewable by anyone including anonymous", () => {
    expect(canViewOverview(PUB, stranger, noRel)).toBe(true);
    expect(canViewOverview(PUB, null, noRel)).toBe(true);
  });

  it("PRIVATE needs an invite or enrollment", () => {
    expect(canViewOverview(PRIV, stranger, noRel)).toBe(false);
    expect(canViewOverview(PRIV, stranger, invitedOnly)).toBe(true);
    expect(canViewOverview(PRIV, stranger, enrolledOnly)).toBe(true);
  });

  it("DRAFT is hidden from non-owners", () => {
    expect(canViewOverview(DRAFT, stranger, { invited: true, enrolled: true })).toBe(false);
    expect(canViewOverview(DRAFT, null, noRel)).toBe(false);
  });
});

describe("canViewContent — vá lỗ §1.4", () => {
  it("LỖ ĐÃ VÁ: học viên chỉ ĐƯỢC MỜI khóa PRIVATE thấy trang giới thiệu nhưng KHÔNG lấy được nội dung", () => {
    expect(canViewOverview(PRIV, stranger, invitedOnly)).toBe(true);
    expect(canViewContent(PRIV, stranger, invitedOnly)).toBe(false);
  });

  it("học viên ĐÃ GHI DANH xem được nội dung", () => {
    expect(canViewContent(PRIV, stranger, enrolledOnly)).toBe(true);
  });

  it("S1: GIÁO VIÊN được mời khóa PRIVATE VẪN xem được nội dung (họ không ghi danh nổi)", () => {
    expect(canViewContent(PRIV, otherTeacher, invitedOnly)).toBe(true);
  });

  it("S1: ADMIN thì đã qua nhánh owner-or-admin nên luôn xem được", () => {
    expect(canViewContent(PRIV, admin, noRel)).toBe(true);
  });

  it("S1 KHÔNG nới quá tay: giáo viên KHÔNG được mời vẫn không xem được khóa PRIVATE", () => {
    expect(canViewContent(PRIV, otherTeacher, noRel)).toBe(false);
  });

  it("PUBLIC vẫn mở cho mọi người — Guest Mode (D-233) không hồi quy", () => {
    expect(canViewContent(PUB, null, noRel)).toBe(true);
    expect(canViewContent(PUB, stranger, noRel)).toBe(true);
  });

  it("DRAFT vẫn chỉ chủ khóa / admin", () => {
    expect(canViewContent(DRAFT, stranger, enrolledOnly)).toBe(false);
    expect(canViewContent(DRAFT, otherTeacher, invitedOnly)).toBe(false);
    expect(canViewContent(DRAFT, owner, noRel)).toBe(true);
  });

  it("khách chưa đăng nhập + khóa PRIVATE ⇒ không xem nội dung dù rel nói đã mời", () => {
    expect(canViewContent(PRIV, null, invitedOnly)).toBe(false);
  });

  it("chủ khóa xem được nội dung khóa PRIVATE của mình mà không cần ghi danh", () => {
    expect(canViewContent(PRIV, owner, noRel)).toBe(true);
  });
});

describe("canEnrollByRole", () => {
  it.each([
    ["student", stranger, true],
    ["admin", admin, true],
    ["teacher", otherTeacher, false],
    ["chưa đăng nhập", null, false],
  ])("%s ⇒ %s", (_label, viewer, expected) => {
    expect(canEnrollByRole(viewer)).toBe(expected);
  });
});

describe("ownership context lookups", () => {
  it("getCourseOwner maps the row or null", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      id: "c1",
      ownerId: "owner1",
      owner: { tier: "ultra", tierExpiresAt: new Date("2099-01-01") },
    });
    expect(await getCourseOwner("c1")).toEqual({
      courseId: "c1",
      ownerId: "owner1",
      ownerTier: "ultra",
    });

    prismaMock.course.findUnique.mockResolvedValue(null);
    expect(await getCourseOwner("missing")).toBeNull();
  });

  // Course-scoped capabilities gate on this, so a lapsed subscription must read
  // as free here rather than keeping the course's paid powers alive (D-203).
  it("getCourseOwner reports an expired paid tier as free", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      id: "c1",
      ownerId: "owner1",
      owner: { tier: "premium", tierExpiresAt: new Date("2000-01-01") },
    });
    expect((await getCourseOwner("c1"))?.ownerTier).toBe("free");
  });

  it("getCourseOwner treats an ownerless course as free", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ id: "c1", ownerId: null, owner: null });
    expect((await getCourseOwner("c1"))?.ownerTier).toBe("free");
  });

  it("getModuleContext resolves the parent course owner", async () => {
    prismaMock.module.findUnique.mockResolvedValue({
      id: "m1",
      courseId: "c1",
      course: { ownerId: "owner1", owner: { tier: "premium", tierExpiresAt: null } },
    });
    expect(await getModuleContext("m1")).toEqual({
      moduleId: "m1",
      courseId: "c1",
      ownerId: "owner1",
      ownerTier: "premium",
    });

    prismaMock.module.findUnique.mockResolvedValue(null);
    expect(await getModuleContext("missing")).toBeNull();
  });

  it("getSectionContext resolves module + course owner", async () => {
    prismaMock.section.findUnique.mockResolvedValue({
      id: "sec1",
      moduleId: "m1",
      module: {
        courseId: "c1",
        course: { ownerId: "owner1", owner: { tier: "premium", tierExpiresAt: null } },
      },
    });
    expect(await getSectionContext("sec1")).toEqual({
      sectionId: "sec1",
      moduleId: "m1",
      courseId: "c1",
      ownerId: "owner1",
      ownerTier: "premium",
    });
    // Chủ khoá mồ côi (owner null) ⇒ free (D-410).
    prismaMock.section.findUnique.mockResolvedValue({
      id: "sec1",
      moduleId: "m1",
      module: { courseId: "c1", course: { ownerId: null, owner: null } },
    });
    expect((await getSectionContext("sec1"))?.ownerTier).toBe("free");
    prismaMock.section.findUnique.mockResolvedValue({
      id: "sec1",
      moduleId: "m1",
      module: {
        courseId: "c1",
        course: { ownerId: "owner1", owner: { tier: "premium", tierExpiresAt: null } },
      },
    });

    prismaMock.section.findUnique.mockResolvedValue(null);
    expect(await getSectionContext("missing")).toBeNull();
  });

  it("getLessonContext resolves module + course owner", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue({
      id: "l1",
      moduleId: "m1",
      module: {
        courseId: "c1",
        course: { ownerId: "owner1", owner: { tier: "ultra", tierExpiresAt: null } },
      },
    });
    expect(await getLessonContext("l1")).toEqual({
      lessonId: "l1",
      moduleId: "m1",
      courseId: "c1",
      ownerId: "owner1",
      ownerTier: "ultra",
    });

    prismaMock.lesson.findUnique.mockResolvedValue(null);
    expect(await getLessonContext("missing")).toBeNull();
  });
});

describe("getCourseViewAccess", () => {
  it("returns null when the course does not exist", async () => {
    prismaMock.course.findUnique.mockResolvedValue(null);
    expect(await getCourseViewAccess("missing", owner)).toBeNull();
  });

  it("flags the owner as privileged", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      visibility: "PRIVATE",
      ownerId: "owner1",
      invites: [],
      enrollments: [],
      teachers: [],
    });
    const res = await getCourseViewAccess("c1", owner);
    expect(res).toMatchObject({ isOwnerOrAdmin: true, canView: true, ownerId: "owner1" });
  });

  it("treats an accepted co-teacher as privileged staff", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      visibility: "PRIVATE",
      ownerId: "owner1",
      invites: [],
      enrollments: [],
      teachers: [{ id: "t1" }],
    });
    const coTeacher = { id: "s1", email: "co@x.com", role: "teacher" };
    const res = await getCourseViewAccess("c1", coTeacher);
    expect(res?.isOwnerOrAdmin).toBe(true);
    expect(res?.canView).toBe(true);
  });

  it("treats a user with role 'student' as non-staff (isOwnerOrAdmin=false) even if owner or co-teacher", async () => {
    const studentOwner = { id: "owner1", email: "owner@x.com", role: "student" };
    prismaMock.course.findUnique.mockResolvedValue({
      visibility: "PUBLIC",
      ownerId: "owner1",
      invites: [],
      enrollments: [],
      teachers: [{ id: "t1" }],
    });
    const res = await getCourseViewAccess("c1", studentOwner);
    expect(res?.isOwnerOrAdmin).toBe(false);
  });

  it("a stranger cannot view a PRIVATE course without invite/enroll", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      visibility: "PRIVATE",
      ownerId: "owner1",
      invites: [],
      enrollments: [],
      teachers: [],
    });
    const res = await getCourseViewAccess("c1", stranger);
    expect(res?.isOwnerOrAdmin).toBe(false);
    expect(res?.canView).toBe(false);
  });

  it("an enrolled learner can view a PRIVATE course", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      visibility: "PRIVATE",
      ownerId: "owner1",
      invites: [],
      enrollments: [{ id: "e1" }],
      teachers: [],
    });
    const res = await getCourseViewAccess("c1", stranger);
    expect(res?.canView).toBe(true);
  });

  it("an anonymous viewer (null) can see a PUBLIC course, empty relation filters", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      visibility: "PUBLIC",
      ownerId: "owner1",
      invites: [],
      enrollments: [],
      teachers: [],
    });
    const res = await getCourseViewAccess("c1", null);
    expect(res).toMatchObject({ isOwnerOrAdmin: false, canView: true });
  });

  it("§1.4: khóa PRIVATE + học viên chỉ ĐƯỢC MỜI ⇒ canView TRUE, canViewContent FALSE", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      visibility: "PRIVATE",
      ownerId: "owner1",
      invites: [{ id: "i1" }],
      enrollments: [],
      teachers: [],
    });

    const res = await getCourseViewAccess("c1", stranger);
    expect(res).toMatchObject({ canView: true, canViewContent: false });
  });

  it("S1: khóa PRIVATE + GIÁO VIÊN được mời ⇒ cả hai TRUE (họ không ghi danh nổi)", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      visibility: "PRIVATE",
      ownerId: "owner1",
      invites: [{ id: "i1" }],
      enrollments: [],
      teachers: [], // KHÔNG phải trợ giảng — chỉ là một giáo viên được chia sẻ khóa
    });

    const res = await getCourseViewAccess("c1", otherTeacher);
    expect(res).toMatchObject({ canView: true, canViewContent: true, isOwnerOrAdmin: false });
  });

  it("khóa PRIVATE + học viên ĐÃ ghi danh ⇒ cả hai TRUE", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      visibility: "PRIVATE",
      ownerId: "owner1",
      invites: [],
      enrollments: [{ id: "e1" }],
      teachers: [],
    });

    const res = await getCourseViewAccess("c1", stranger);
    expect(res).toMatchObject({ canView: true, canViewContent: true });
  });
});

describe("getLessonGate", () => {
  // Hình dạng khớp `select` của getLessonGate: cột khoá cấp BÀI + `section` (D-410).
  const lessonRow = (
    over: Record<string, unknown> = {},
    lessonOver: Record<string, unknown> = {},
  ) => ({
    type: "READING",
    completionRule: "MANUAL",
    passwordHash: null,
    availableFrom: null,
    availableUntil: null,
    unlocks: [],
    section: null,
    ...lessonOver,
    module: {
      passwordHash: null,
      availableFrom: null,
      availableUntil: null,
      courseId: "c1",
      course: {
        visibility: "PUBLIC",
        ownerId: "owner1",
        invites: [],
        enrollments: [],
        teachers: [],
      },
      unlocks: [],
      ...over,
    },
  });

  const FUTURE = new Date("2999-01-01");
  const sec = (over: Record<string, unknown> = {}) => ({
    id: "s1",
    passwordHash: null,
    availableFrom: null,
    availableUntil: null,
    unlocks: [],
    ...over,
  });

  it("D-410: học sinh bị chặn bởi khoá NHÓM", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue(
      lessonRow({ id: "m1" }, { section: sec({ passwordHash: "h" }) }),
    );
    const gate = await getLessonGate("l1", stranger);
    expect(gate?.lock).toMatchObject({ locked: true, scope: "section", targetId: "s1" });
  });

  it("D-410: học sinh bị chặn bởi khoá lịch của BÀI", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue(
      lessonRow({ id: "m1" }, { availableFrom: FUTURE }),
    );
    const gate = await getLessonGate("l1", stranger);
    expect(gate?.lock).toMatchObject({ locked: true, scope: "lesson", targetId: "l1" });
  });

  it("D-410: đã mở mật khẩu bài ⇒ mở; đã mở mật khẩu nhóm ⇒ mở", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue(
      lessonRow({ id: "m1" }, { passwordHash: "h", unlocks: [{ id: "u" }] }),
    );
    expect((await getLessonGate("l1", stranger))?.lock.locked).toBe(false);
    prismaMock.lesson.findUnique.mockResolvedValue(
      lessonRow({ id: "m1" }, { section: sec({ passwordHash: "h", unlocks: [{ id: "u" }] }) }),
    );
    expect((await getLessonGate("l1", stranger))?.lock.locked).toBe(false);
  });

  it("D-410: mở mật khẩu CHƯƠNG không mở khoá NHÓM bên trong", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue(
      lessonRow(
        { id: "m1", passwordHash: "h", unlocks: [{ id: "u" }] },
        { section: sec({ passwordHash: "h" }) },
      ),
    );
    expect((await getLessonGate("l1", stranger))?.lock).toMatchObject({
      locked: true,
      scope: "section",
    });
  });

  it.each([
    ["owner", owner],
    ["admin", admin],
  ])("D-410: %s bỏ qua khoá nhóm + bài", async (_n, viewer) => {
    prismaMock.lesson.findUnique.mockResolvedValue(
      lessonRow({ id: "m1" }, { section: sec({ passwordHash: "h" }), availableFrom: FUTURE }),
    );
    expect((await getLessonGate("l1", viewer))?.lock.locked).toBe(false);
  });

  it("D-410: co-teacher ACCEPTED bỏ qua khoá nhóm", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue(
      lessonRow(
        {
          id: "m1",
          course: {
            visibility: "PUBLIC",
            ownerId: "owner1",
            invites: [],
            enrollments: [],
            teachers: [{ id: "ct" }],
          },
        },
        { section: sec({ passwordHash: "h" }) },
      ),
    );
    expect((await getLessonGate("l1", otherTeacher))?.lock.locked).toBe(false);
  });

  it("D-410: chủ khoá đang mô phỏng bị khoá nhóm chặn; cookie mở được", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue(
      lessonRow({ id: "m1" }, { section: sec({ passwordHash: "h" }) }),
    );
    cookieValue.current = undefined;
    expect((await getLessonGate("l1", owner, { simulate: true }))?.lock.locked).toBe(true);
    cookieValue.current = "s1";
    expect((await getLessonGate("l1", owner, { simulate: true }))?.lock.locked).toBe(false);
    cookieValue.current = undefined;
  });

  it("returns null when the lesson does not exist", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue(null);
    expect(await getLessonGate("missing", owner)).toBeNull();
  });

  it("§1.4 VÁ: khóa PRIVATE + học viên chỉ được MỜI ⇒ canView FALSE (không lấy được nội dung)", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue(
      lessonRow({
        course: {
          visibility: "PRIVATE",
          ownerId: "owner1",
          invites: [{ id: "i1" }],
          enrollments: [],
          teachers: [],
        },
      }),
    );

    const gate = await getLessonGate("l1", stranger);
    expect(gate?.canView).toBe(false);
  });

  it("S1: khóa PRIVATE + GIÁO VIÊN được mời ⇒ canView TRUE (không phải trợ giảng, vẫn xem được)", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue(
      lessonRow({
        course: {
          visibility: "PRIVATE",
          ownerId: "owner1",
          invites: [{ id: "i1" }],
          enrollments: [],
          teachers: [],
        },
      }),
    );

    const gate = await getLessonGate("l1", otherTeacher);
    expect(gate?.canView).toBe(true);
    expect(gate?.isOwnerOrAdmin).toBe(false);
  });

  it("khóa PRIVATE + học viên ĐÃ ghi danh ⇒ canView TRUE", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue(
      lessonRow({
        course: {
          visibility: "PRIVATE",
          ownerId: "owner1",
          invites: [],
          enrollments: [{ id: "e1" }],
          teachers: [],
        },
      }),
    );

    expect((await getLessonGate("l1", stranger))?.canView).toBe(true);
  });

  it("a password-locked module locks a non-owner viewer", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue(
      lessonRow({
        passwordHash: "salt:hash",
        course: {
          visibility: "PUBLIC",
          ownerId: "owner1",
          invites: [],
          enrollments: [],
          teachers: [],
        },
      }),
    );
    const gate = await getLessonGate("l1", stranger);
    expect(gate?.canView).toBe(true); // PUBLIC → viewable
    expect(gate?.lock.locked).toBe(true);
    expect(gate?.lock.reasons).toContain("password");
    expect(gate?.type).toBe("READING");
  });

  it("the owner bypasses the module lock", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue(lessonRow({ passwordHash: "salt:hash" }));
    const gate = await getLessonGate("l1", owner);
    expect(gate?.isOwnerOrAdmin).toBe(true);
    expect(gate?.lock.locked).toBe(false);
  });

  it("an anonymous viewer (null) cannot view a PUBLIC non-trial lesson", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue(lessonRow());
    const gate = await getLessonGate("l1", null);
    expect(gate?.isOwnerOrAdmin).toBe(false);
    expect(gate?.canView).toBe(false); // not the trial lesson
    expect(gate?.lock.locked).toBe(false);
  });

  // ── Strict learner simulation (D-349) ──────────────────────────────────────
  // `simulate` may reach EXACTLY ONE thing: the `isOwnerOrAdmin` argument of
  // computeModuleLock. Every visibility/ownership answer must be untouched —
  // otherwise an owner 404s out of their own DRAFT course.
  describe("simulate (D-349)", () => {
    const future = () => new Date(Date.now() + 60 * 60 * 1000);

    beforeEach(() => {
      cookieValue.current = undefined;
    });

    it("keeps a SCHEDULED module locked for the owner while simulating", async () => {
      prismaMock.lesson.findUnique.mockResolvedValue(lessonRow({ availableFrom: future() }));
      const gate = await getLessonGate("l1", owner, { simulate: true });
      expect(gate?.lock.locked).toBe(true);
      expect(gate?.lock.reasons).toContain("schedule_before");
    });

    it("keeps a PASSWORD module locked for the owner while simulating", async () => {
      prismaMock.lesson.findUnique.mockResolvedValue(lessonRow({ passwordHash: "salt:hash" }));
      const gate = await getLessonGate("l1", owner, { simulate: true });
      expect(gate?.lock.locked).toBe(true);
      expect(gate?.lock.reasons).toContain("password");
    });

    it("leaves the owner unlocked when NOT simulating (D-227 behaviour unchanged)", async () => {
      prismaMock.lesson.findUnique.mockResolvedValue(lessonRow({ availableFrom: future() }));
      const gate = await getLessonGate("l1", owner);
      expect(gate?.lock.locked).toBe(false);
    });

    it("never removes ACCESS: a DRAFT course stays visible to its owner while simulating", async () => {
      prismaMock.lesson.findUnique.mockResolvedValue(
        lessonRow({
          availableFrom: future(),
          course: {
            visibility: "DRAFT",
            ownerId: "owner1",
            invites: [],
            enrollments: [],
            teachers: [],
          },
        }),
      );
      const gate = await getLessonGate("l1", owner, { simulate: true });
      expect(gate?.isOwnerOrAdmin).toBe(true);
      expect(gate?.canView).toBe(true);
      expect(gate?.lock.locked).toBe(true);
    });

    it("locks an ACCEPTED co-teacher too while simulating", async () => {
      prismaMock.lesson.findUnique.mockResolvedValue(
        lessonRow({
          availableFrom: future(),
          course: {
            visibility: "PUBLIC",
            ownerId: "owner1",
            invites: [],
            enrollments: [],
            teachers: [{ id: "ct1" }],
          },
        }),
      );
      const gate = await getLessonGate("l1", otherTeacher, { simulate: true });
      expect(gate?.isOwnerOrAdmin).toBe(true);
      expect(gate?.lock.locked).toBe(true);
    });

    it("locks an ADMIN too while simulating", async () => {
      prismaMock.lesson.findUnique.mockResolvedValue(lessonRow({ availableFrom: future() }));
      const gate = await getLessonGate("l1", admin, { simulate: true });
      expect(gate?.lock.locked).toBe(true);
    });

    it("treats a module listed in the sim-unlock cookie as unlocked while simulating", async () => {
      cookieValue.current = "m1";
      prismaMock.lesson.findUnique.mockResolvedValue(
        lessonRow({ id: "m1", passwordHash: "salt:hash" }),
      );
      const gate = await getLessonGate("l1", owner, { simulate: true });
      expect(gate?.lock.locked).toBe(false);
    });

    it("the cookie only clears PASSWORD — a scheduled module stays locked", async () => {
      cookieValue.current = "m1";
      prismaMock.lesson.findUnique.mockResolvedValue(
        lessonRow({ id: "m1", passwordHash: "salt:hash", availableFrom: future() }),
      );
      const gate = await getLessonGate("l1", owner, { simulate: true });
      expect(gate?.lock.locked).toBe(true);
      expect(gate?.lock.reasons).toEqual(["schedule_before"]);
    });

    it("a cookie for ANOTHER module does not unlock this one", async () => {
      cookieValue.current = "m-other";
      prismaMock.lesson.findUnique.mockResolvedValue(
        lessonRow({ id: "m1", passwordHash: "salt:hash" }),
      );
      const gate = await getLessonGate("l1", owner, { simulate: true });
      expect(gate?.lock.locked).toBe(true);
    });

    it("ignores the cookie entirely when NOT simulating — no unlock leaks to a student", async () => {
      cookieValue.current = "m1";
      prismaMock.lesson.findUnique.mockResolvedValue(
        lessonRow({ id: "m1", passwordHash: "salt:hash" }),
      );
      const gate = await getLessonGate("l1", stranger);
      expect(gate?.lock.locked).toBe(true);
    });

    it.each([
      ["chương", { passwordHash: "salt:hash" }, {}, "m1"],
      ["bài", {}, { passwordHash: "salt:hash" }, "l1"],
    ])(
      "học sinh giả cookie id %s + simulate=1 KHÔNG mở được khoá mật khẩu",
      async (_n, modOver, lessonOver, id) => {
        cookieValue.current = id;
        prismaMock.lesson.findUnique.mockResolvedValue(
          lessonRow({ id: "m1", ...modOver }, lessonOver),
        );
        const gate = await getLessonGate("l1", stranger, { simulate: true });
        expect(gate?.lock.locked).toBe(true);
      },
    );

    it("changes NOTHING for a student — they are already under every restriction", async () => {
      prismaMock.lesson.findUnique.mockResolvedValue(lessonRow({ availableFrom: future() }));
      const plain = await getLessonGate("l1", stranger);
      prismaMock.lesson.findUnique.mockResolvedValue(lessonRow({ availableFrom: future() }));
      const simulated = await getLessonGate("l1", stranger, { simulate: true });
      expect(simulated?.lock.locked).toBe(plain?.lock.locked);
      expect(simulated?.canView).toBe(plain?.canView);
      expect(simulated?.isOwnerOrAdmin).toBe(plain?.isOwnerOrAdmin);
    });
  });

  describe("ghi đè lịch / mật khẩu theo lớp (P3-2)", () => {
    const future = () => new Date(Date.now() + 60 * 60 * 1000);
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

    it("đọc ghi đè cùng truy vấn, lọc theo lớp MANAGED người xem đang ghi danh", async () => {
      prismaMock.lesson.findUnique.mockResolvedValue(lessonRow({ id: "m1" }));
      await getLessonGate("l1", stranger);
      const select = prismaMock.lesson.findUnique.mock.calls[0][0].select;
      const where = { class: { kind: "MANAGED", enrollments: { some: { userId: "s1" } } } };
      expect(select.classOverrides.where).toEqual(where);
      expect(select.section.select.classOverrides.where).toEqual(where);
      expect(select.module.select.classOverrides.where).toEqual(where);
    });

    it("HỌC SINH: lớp mở sớm chương mà khoá còn hẹn ⇒ KHÔNG khoá", async () => {
      prismaMock.lesson.findUnique.mockResolvedValue(
        lessonRow({
          id: "m1",
          availableFrom: future(),
          classOverrides: [ov({ moduleId: "m1", windowSet: true })],
        }),
      );
      expect((await getLessonGate("l1", stranger))?.lock.locked).toBe(false);
    });

    it("HỌC SINH: lớp hẹn ngày cho bài mà khoá không hẹn ⇒ khoá schedule_before", async () => {
      prismaMock.lesson.findUnique.mockResolvedValue(
        lessonRow(
          { id: "m1" },
          { classOverrides: [ov({ lessonId: "l1", windowSet: true, availableFrom: future() })] },
        ),
      );
      const gate = await getLessonGate("l1", stranger);
      expect(gate?.lock.reasons).toContain("schedule_before");
    });

    it("HỌC SINH: lớp bỏ mật khẩu chương ⇒ không khoá dù khoá có mật khẩu", async () => {
      prismaMock.lesson.findUnique.mockResolvedValue(
        lessonRow({
          id: "m1",
          passwordHash: "salt:hash",
          classOverrides: [ov({ moduleId: "m1", passwordSet: true, passwordHash: null })],
        }),
      );
      expect((await getLessonGate("l1", stranger))?.lock.locked).toBe(false);
    });

    it("trả lessonOverride của bài cho route bài tập", async () => {
      const due = new Date("2026-12-01");
      prismaMock.lesson.findUnique.mockResolvedValue(
        lessonRow(
          { id: "m1" },
          { classOverrides: [ov({ lessonId: "l1", dueSet: true, dueAt: due })] },
        ),
      );
      expect((await getLessonGate("l1", stranger))?.lessonOverride?.dueAt).toEqual(due);
    });

    it.each([
      ["CHỦ KHOÁ", owner],
      ["ADMIN", admin],
    ])("%s đang MÔ PHỎNG ⇒ lịch KHOÁ, bỏ qua ghi đè lớp", async (_l, who) => {
      prismaMock.lesson.findUnique.mockResolvedValue(
        lessonRow({
          id: "m1",
          availableFrom: future(),
          classOverrides: [ov({ moduleId: "m1", windowSet: true })],
        }),
      );
      const gate = await getLessonGate("l1", who, { simulate: true });
      expect(gate?.lock.locked).toBe(true);
      expect(gate?.lessonOverride).toBeNull();
    });
  });
});

describe("loadUnlockedIds (D-410)", () => {
  it("gộp id của ba bảng unlock trong khoá học", async () => {
    prismaMock.moduleUnlock.findMany.mockResolvedValue([{ moduleId: "m1" }]);
    prismaMock.sectionUnlock.findMany.mockResolvedValue([{ sectionId: "s1" }]);
    prismaMock.lessonUnlock.findMany.mockResolvedValue([{ lessonId: "l1" }]);
    expect([...(await loadUnlockedIds("u1", "c1"))].sort()).toEqual(["l1", "m1", "s1"]);
    expect(prismaMock.sectionUnlock.findMany).toHaveBeenCalledWith({
      where: { userId: "u1", section: { module: { courseId: "c1" } } },
      select: { sectionId: true },
    });
  });
  it("người xem vô danh ⇒ rỗng, không truy vấn", async () => {
    expect((await loadUnlockedIds(null, "c1")).size).toBe(0);
    expect(prismaMock.moduleUnlock.findMany).not.toHaveBeenCalled();
  });
  it("simulate ⇒ cộng id trong cookie", async () => {
    cookieValue.current = "s9";
    expect((await loadUnlockedIds(null, "c1", { simulate: true })).has("s9")).toBe(true);
    cookieValue.current = undefined;
  });
});

describe("getLessonGate & loadUnlockedIds — nhánh khách (Guest #8, D-443)", () => {
  it("loadUnlockedIds đọc cookie khách khi !userId và guestToken hợp lệ", async () => {
    cookieValue.guest = signGuest(
      { courseId: "c1", token: "valid-share-token", ids: ["m1", "s2"] },
      "unlock",
    );
    const ids = await loadUnlockedIds(null, "c1", { guestToken: "valid-share-token" });
    expect([...ids].sort()).toEqual(["m1", "s2"]);
  });

  it("loadUnlockedIds KHÔNG đọc cookie khách khi có userId", async () => {
    cookieValue.guest = signGuest(
      { courseId: "c1", token: "valid-share-token", ids: ["m1"] },
      "unlock",
    );
    prismaMock.moduleUnlock.findMany.mockResolvedValue([]);
    prismaMock.sectionUnlock.findMany.mockResolvedValue([]);
    prismaMock.lessonUnlock.findMany.mockResolvedValue([]);
    const ids = await loadUnlockedIds("u1", "c1", { guestToken: "valid-share-token" });
    expect(ids.has("m1")).toBe(false);
  });

  it("getLessonGate cho khách có shareToken hợp lệ: canView true và mở khoá theo cookie", async () => {
    // Lesson trong module có passwordHash
    prismaMock.lesson.findUnique.mockResolvedValue({
      type: "READING",
      completionRule: "VIEW",
      passwordHash: null,
      availableFrom: null,
      availableUntil: null,
      unlocks: [],
      classOverrides: [],
      section: null,
      module: {
        id: "m1",
        passwordHash: "some-hash",
        availableFrom: null,
        availableUntil: null,
        courseId: "c1",
        course: {
          visibility: "PRIVATE",
          ownerId: "owner1",
          invites: [],
          enrollments: [],
          teachers: [],
        },
        unlocks: [],
        classOverrides: [],
      },
    } as never);
    prismaMock.course.findFirst.mockResolvedValue({ id: "c1" } as never);

    // Chưa mở khoá ⇒ module locked
    const lockedGate = await getLessonGate("l1", null, { guestToken: "valid-tok" });
    expect(lockedGate?.canView).toBe(true);
    expect(lockedGate?.lock.locked).toBe(true);

    // Đặt cookie mở khoá cho m1
    cookieValue.guest = signGuest({ courseId: "c1", token: "valid-tok", ids: ["m1"] }, "unlock");
    const unlockedGate = await getLessonGate("l1", null, { guestToken: "valid-tok" });
    expect(unlockedGate?.canView).toBe(true);
    expect(unlockedGate?.lock.locked).toBe(false);
  });
});

describe("getLessonGate — học thử bài đầu (đợt 4, D-444)", () => {
  const lessonRow = (
    over: Record<string, unknown> = {},
    lessonOver: Record<string, unknown> = {},
  ) => ({
    type: "READING",
    completionRule: "MANUAL",
    passwordHash: null,
    availableFrom: null,
    availableUntil: null,
    unlocks: [],
    section: null,
    ...lessonOver,
    module: {
      id: "m1",
      passwordHash: null,
      availableFrom: null,
      availableUntil: null,
      courseId: "c1",
      course: {
        visibility: "PUBLIC",
        ownerId: "owner1",
        invites: [],
        enrollments: [],
        teachers: [],
      },
      unlocks: [],
      ...over,
    },
  });

  const trialCourse = (firstLessonId: string) => ({
    id: "c1",
    slug: "s1",
    visibility: "PUBLIC",
    modules: [
      {
        id: "m1",
        sortOrder: 0,
        passwordHash: null,
        availableFrom: null,
        availableUntil: null,
        sections: [],
        lessons: [
          {
            id: firstLessonId,
            sortOrder: 0,
            sectionId: null,
            passwordHash: null,
            availableFrom: null,
            availableUntil: null,
          },
          {
            id: "l2",
            sortOrder: 1,
            sectionId: null,
            passwordHash: null,
            availableFrom: null,
            availableUntil: null,
          },
        ],
      },
    ],
  });

  const student = { id: "s2", email: "s2@x.com", role: "student" };

  it("anonymous + PUBLIC + trial lesson ⇒ canView true", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue(lessonRow());
    prismaMock.course.findUnique.mockResolvedValue(trialCourse("l1") as never);
    const gate = await getLessonGate("l1", null);
    expect(gate?.canView).toBe(true);
  });

  it("anonymous + PUBLIC + second lesson ⇒ canView false", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue(lessonRow());
    prismaMock.course.findUnique.mockResolvedValue(trialCourse("l1") as never);
    const gate = await getLessonGate("l2", null);
    expect(gate?.canView).toBe(false);
  });

  it("anonymous + valid share on PUBLIC second lesson ⇒ canView true", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue(lessonRow());
    prismaMock.course.findFirst.mockResolvedValue({ id: "c1" } as never);
    const gate = await getLessonGate("l2", null, { guestToken: "valid-tok" });
    expect(gate?.canView).toBe(true);
    expect(prismaMock.course.findUnique).not.toHaveBeenCalled();
  });

  it("anonymous + PRIVATE first lesson ⇒ canView false", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue(
      lessonRow({
        course: {
          visibility: "PRIVATE",
          ownerId: "owner1",
          invites: [],
          enrollments: [],
          teachers: [],
        },
      }),
    );
    prismaMock.course.findUnique.mockResolvedValue({
      ...trialCourse("l1"),
      visibility: "PRIVATE",
    } as never);
    const gate = await getLessonGate("l1", null);
    expect(gate?.canView).toBe(false);
  });

  it("enrolled student on second lesson ⇒ canView true (unchanged)", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue(
      lessonRow({
        course: {
          visibility: "PUBLIC",
          ownerId: "owner1",
          invites: [],
          enrollments: [{ id: "e1" }],
          teachers: [],
        },
      }),
    );
    const gate = await getLessonGate("l2", student);
    expect(gate?.canView).toBe(true);
  });

  it("signed-in not enrolled on PUBLIC second lesson ⇒ canView true (unchanged)", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue(lessonRow());
    const gate = await getLessonGate("l2", student);
    expect(gate?.canView).toBe(true);
    expect(prismaMock.course.findUnique).not.toHaveBeenCalled();
  });
});
