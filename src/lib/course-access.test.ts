import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));
// course-access imports prisma via the relative "./prisma" path; alias-mocking
// @/lib/prisma covers it because both resolve to the same module id.
vi.mock("./prisma", () => ({ prisma: prismaMock }));

import {
  canViewCourse,
  getCourseOwner,
  getCourseViewAccess,
  getLessonContext,
  getLessonGate,
  getModuleContext,
  getSectionContext,
} from "./course-access";

const owner = { id: "owner1", email: "o@x.com", role: "teacher" };
const admin = { id: "admin1", email: "a@x.com", role: "admin" };
const stranger = { id: "s1", email: "s@x.com", role: "student" };
const noRel = { invited: false, enrolled: false };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("canViewCourse (pure)", () => {
  it("owner and admin always view", () => {
    const c = { visibility: "DRAFT" as const, ownerId: "owner1" };
    expect(canViewCourse(c, owner, noRel)).toBe(true);
    expect(canViewCourse(c, admin, noRel)).toBe(true);
  });

  it("PUBLIC is viewable by anyone including anonymous", () => {
    const c = { visibility: "PUBLIC" as const, ownerId: "owner1" };
    expect(canViewCourse(c, stranger, noRel)).toBe(true);
    expect(canViewCourse(c, null, noRel)).toBe(true);
  });

  it("PRIVATE needs an invite or enrollment", () => {
    const c = { visibility: "PRIVATE" as const, ownerId: "owner1" };
    expect(canViewCourse(c, stranger, noRel)).toBe(false);
    expect(canViewCourse(c, stranger, { invited: true, enrolled: false })).toBe(true);
    expect(canViewCourse(c, stranger, { invited: false, enrolled: true })).toBe(true);
  });

  it("DRAFT is hidden from non-owners", () => {
    const c = { visibility: "DRAFT" as const, ownerId: "owner1" };
    expect(canViewCourse(c, stranger, { invited: true, enrolled: true })).toBe(false);
    expect(canViewCourse(c, null, noRel)).toBe(false);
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
      module: { courseId: "c1", course: { ownerId: "owner1" } },
    });
    expect(await getSectionContext("sec1")).toEqual({
      sectionId: "sec1",
      moduleId: "m1",
      courseId: "c1",
      ownerId: "owner1",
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
    const res = await getCourseViewAccess("c1", stranger);
    expect(res?.isOwnerOrAdmin).toBe(true);
    expect(res?.canView).toBe(true);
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
});

describe("getLessonGate", () => {
  const lessonRow = (over: Record<string, unknown> = {}) => ({
    type: "READING",
    completionRule: "MANUAL",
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

  it("returns null when the lesson does not exist", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue(null);
    expect(await getLessonGate("missing", owner)).toBeNull();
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

  it("an anonymous viewer (null) gates on PUBLIC visibility with empty relation filters", async () => {
    prismaMock.lesson.findUnique.mockResolvedValue(lessonRow());
    const gate = await getLessonGate("l1", null);
    expect(gate?.isOwnerOrAdmin).toBe(false);
    expect(gate?.canView).toBe(true); // PUBLIC
    expect(gate?.lock.locked).toBe(false);
  });
});
