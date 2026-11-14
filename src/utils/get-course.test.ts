import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import {
  courseListWhere,
  getCourseDetailById,
  getCourseDetailBySlug,
  serializeLockable,
  serializeModule,
  toSafeCourse,
} from "./get-course";

const admin = { id: "u-admin", email: "a@x.com", role: "admin" };
const user = { id: "u1", email: "u1@x.com", role: "student" };

beforeEach(() => {
  resetPrismaMock();
});

describe("courseListWhere", () => {
  it("returns {} for admin", () => {
    expect(courseListWhere(admin)).toEqual({});
  });

  it("returns PUBLIC-only for anonymous", () => {
    expect(courseListWhere(null)).toEqual({ visibility: "PUBLIC" });
  });

  it("returns OR clause for a regular user", () => {
    const where = courseListWhere(user);
    expect(where).toEqual({
      OR: [
        { visibility: "PUBLIC" },
        { ownerId: user.id },
        { visibility: { not: "DRAFT" }, enrollments: { some: { userId: user.id } } },
        { visibility: "PRIVATE", invites: { some: { email: user.email } } },
      ],
    });
  });
});

describe("serializeModule", () => {
  it("strips passwordHash and exposes hasPassword=true", () => {
    const mod = { id: "m1", passwordHash: "hash", title: "M" };
    expect(serializeModule(mod)).toEqual({ id: "m1", title: "M", hasPassword: true });
  });

  it("exposes hasPassword=false when null", () => {
    const mod = { id: "m1", passwordHash: null, title: "M" };
    expect(serializeModule(mod)).toEqual({ id: "m1", title: "M", hasPassword: false });
  });
});

function baseModule(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "m1",
    courseId: "c1",
    title: "Module 1",
    sortOrder: 1,
    passwordHash: null,
    availableFrom: null,
    availableUntil: null,
    lessons: [
      { id: "l2", sortOrder: 2, title: "L2", videoUrl: "http://v2", unlocks: [] },
      { id: "l1", sortOrder: 1, title: "L1", videoUrl: "http://v1", unlocks: [] },
    ],
    sections: [
      { id: "s2", sortOrder: 2, title: "S2", unlocks: [] },
      { id: "s1", sortOrder: 1, title: "S1", unlocks: [] },
    ],
    unlocks: [],
    ...overrides,
  };
}

function baseCourse(modules: unknown[] = [baseModule()], teachers: unknown[] = []) {
  return {
    id: "c1",
    slug: "course-1",
    ownerId: "owner-1",
    teachers,
    modules,
  };
}

describe("getCourseDetailById", () => {
  it("returns null when the course does not exist", async () => {
    prismaMock.course.findUnique.mockResolvedValue(null);
    expect(await getCourseDetailById("missing")).toBeNull();
  });

  it("sorts modules/lessons/sections and strips videoUrl for locked modules (anon viewer)", async () => {
    const lockedModule = baseModule({ passwordHash: "hash" });
    prismaMock.course.findUnique.mockResolvedValue(baseCourse([lockedModule]));

    const result = await getCourseDetailById("c1", null);
    expect(result).not.toBeNull();
    expect(result!.modules[0].locked).toBe(true);
    expect(result!.modules[0].lockReasons).toContain("password");
    // Sorted by sortOrder, and videoUrl stripped since locked.
    expect(result!.modules[0].lessons.map((l) => l.id)).toEqual(["l1", "l2"]);
    expect(result!.modules[0].lessons.every((l) => l.videoUrl === null)).toBe(true);
    expect(result!.modules[0].sections.map((s) => s.id)).toEqual(["s1", "s2"]);
  });

  it("keeps videoUrl for unlocked modules and treats owner as unlocked", async () => {
    const lockedModule = baseModule({ passwordHash: "hash" });
    prismaMock.course.findUnique.mockResolvedValue(baseCourse([lockedModule]));

    const owner = { id: "owner-1", email: "o@x.com", role: "teacher" };
    const result = await getCourseDetailById("c1", owner);
    expect(result!.modules[0].locked).toBe(false);
    expect(result!.modules[0].lessons.every((l) => l.videoUrl != null)).toBe(true);
  });

  it("sorts multiple modules by sortOrder", async () => {
    const m1 = baseModule({ id: "m1", sortOrder: 2 });
    const m2 = baseModule({ id: "m2", sortOrder: 1 });
    prismaMock.course.findUnique.mockResolvedValue(baseCourse([m1, m2]));

    const result = await getCourseDetailById("c1", null);
    expect(result!.modules.map((m) => m.id)).toEqual(["m2", "m1"]);
  });
});

const LOCK_FIELDS = ["videoUrl", "bunnyVideoId", "audioUrl", "audioTranscript"] as const;

describe("khoá nhóm/bài trong cây editor (D-410)", () => {
  const FUTURE = new Date("2999-01-01");
  /** s1 khoá mật khẩu; l1 thuộc s1; l2 ngoài nhóm có lịch tương lai; l3 ngoài nhóm, mở. */
  function lockedTree() {
    const media = {
      videoUrl: "http://v",
      bunnyVideoId: "b",
      audioUrl: "http://a",
      audioTranscript: "t",
    };
    return baseModule({
      sections: [{ id: "s1", sortOrder: 1, title: "S1", passwordHash: "hash", unlocks: [] }],
      lessons: [
        { id: "l1", sortOrder: 1, sectionId: "s1", title: "L1", ...media, unlocks: [] },
        {
          id: "l2",
          sortOrder: 2,
          sectionId: null,
          title: "L2",
          availableFrom: FUTURE,
          ...media,
          unlocks: [],
        },
        { id: "l3", sortOrder: 3, sectionId: null, title: "L3", ...media, unlocks: [] },
      ],
    });
  }
  const byId = (r: Awaited<ReturnType<typeof getCourseDetailById>>, id: string) =>
    r!.modules[0].lessons.find((l) => l.id === id)!;

  it("học sinh: bài trong nhóm khoá và bài có lịch riêng bị giữ lại đủ 4 trường; bài mở thì không", async () => {
    prismaMock.course.findUnique.mockResolvedValue(baseCourse([lockedTree()]));
    const r = await getCourseDetailById("c1", user);
    for (const id of ["l1", "l2"]) {
      for (const k of LOCK_FIELDS) expect(byId(r, id)[k]).toBeNull();
    }
    for (const k of LOCK_FIELDS) expect(byId(r, "l3")[k]).not.toBeNull();
  });

  it("không bao giờ lộ passwordHash hay unlocks ở nhóm và bài; nhóm có hasPassword", async () => {
    prismaMock.course.findUnique.mockResolvedValue(baseCourse([lockedTree()]));
    const r = await getCourseDetailById("c1", user);
    const sec = r!.modules[0].sections[0] as Record<string, unknown>;
    expect(sec.hasPassword).toBe(true);
    expect(sec).not.toHaveProperty("passwordHash");
    expect(sec).not.toHaveProperty("unlocks");
    for (const l of r!.modules[0].lessons) {
      expect(l).not.toHaveProperty("passwordHash");
      expect(l).not.toHaveProperty("unlocks");
    }
  });

  it("đã mở mật khẩu nhóm ⇒ bài trong nhóm không bị giữ lại", async () => {
    const tree = lockedTree();
    (tree.sections[0] as { unlocks: unknown[] }).unlocks = [{ id: "u" }];
    prismaMock.course.findUnique.mockResolvedValue(baseCourse([tree]));
    const r = await getCourseDetailById("c1", user);
    for (const k of LOCK_FIELDS) expect(byId(r, "l1")[k]).not.toBeNull();
  });

  it.each([
    ["chủ khoá", { id: "owner-1", email: "o@x.com", role: "teacher" }, []],
    ["admin", admin, []],
    // D-411: bug có sẵn — co-teacher ACCEPTED từng bị coi như học sinh trong editor.
    ["co-teacher ACCEPTED", { id: "ct1", email: "ct@x.com", role: "teacher" }, [{ id: "t-row" }]],
  ])("%s thấy đủ nội dung của bài khoá", async (_n, viewer, teachers) => {
    prismaMock.course.findUnique.mockResolvedValue(baseCourse([lockedTree()], teachers));
    const r = await getCourseDetailById("c1", viewer);
    for (const id of ["l1", "l2"]) {
      for (const k of LOCK_FIELDS) expect(byId(r, id)[k]).not.toBeNull();
    }
  });

  it("D-411 (bug có sẵn): co-teacher ACCEPTED mở editor thấy videoUrl kể cả khi CHƯƠNG bị khoá", async () => {
    const locked = baseModule({ passwordHash: "hash" });
    prismaMock.course.findUnique.mockResolvedValue(baseCourse([locked], [{ id: "t-row" }]));
    const r = await getCourseDetailById("c1", { id: "ct1", email: "ct@x.com", role: "teacher" });
    expect(r!.modules[0].locked).toBe(false);
    expect(r!.modules[0].lessons.every((l) => l.videoUrl != null)).toBe(true);
  });

  it("giáo viên NGOÀI đội ngũ bị giữ lại như học sinh", async () => {
    prismaMock.course.findUnique.mockResolvedValue(baseCourse([lockedTree()], []));
    const r = await getCourseDetailById("c1", { id: "t9", email: "t9@x.com", role: "teacher" });
    for (const k of LOCK_FIELDS) expect(byId(r, "l1")[k]).toBeNull();
  });

  it("khoá `teachers` chỉ dùng để kiểm nhân sự, không có trong output", async () => {
    prismaMock.course.findUnique.mockResolvedValue(baseCourse([lockedTree()], [{ id: "x" }]));
    expect(await getCourseDetailById("c1", user)).not.toHaveProperty("teachers");
  });

  it("toSafeCourse loại bỏ shareToken khỏi output (D-444 R2-C1)", () => {
    const raw = {
      ...baseCourse(),
      shareToken: "secret-share-token",
    };
    const safe = toSafeCourse(raw as never, null, new Map());
    expect("shareToken" in safe).toBe(false);
    expect((safe as { shareToken?: unknown }).shareToken).toBeUndefined();
  });

  it("getCourseDetailById không trả shareToken của khoá cho người xem (D-444 R2-C1)", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      ...baseCourse(),
      shareToken: "secret-share-token",
    } as never);
    const result = await getCourseDetailById("c1", user);
    expect(result).not.toBeNull();
    expect("shareToken" in (result ?? {})).toBe(false);
  });

  it("fetch: unlock của người xem được lọc ở nhóm và bài; teachers lọc ACCEPTED theo người xem", async () => {
    prismaMock.course.findUnique.mockResolvedValue(baseCourse());
    await getCourseDetailById("c1", user);
    const inc = prismaMock.course.findUnique.mock.calls[0][0].include;
    expect(inc.modules.include.lessons.include.unlocks.where.userId).toBe("u1");
    expect(inc.modules.include.sections.include.unlocks.where.userId).toBe("u1");
    expect(inc.teachers.where).toEqual({ userId: "u1", status: "ACCEPTED" });
  });
});

describe("getCourseDetailById — lịch theo lớp (P3-2)", () => {
  const clearedPassword = {
    moduleId: "m1",
    sectionId: null,
    lessonId: null,
    windowSet: false,
    availableFrom: null,
    availableUntil: null,
    dueSet: false,
    dueAt: null,
    passwordSet: true,
    passwordHash: null,
  };

  it("HỌC SINH: lớp bỏ mật khẩu chương ⇒ không khoá, hasPassword false", async () => {
    prismaMock.course.findUnique.mockResolvedValue(baseCourse([baseModule({ passwordHash: "h" })]));
    prismaMock.classScheduleOverride.findMany.mockResolvedValue([clearedPassword]);
    const result = await getCourseDetailById("c1", user);
    expect(result!.modules[0].hasPassword).toBe(false);
    expect(result!.modules[0].locked).toBe(false);
  });

  it("CHỦ KHOÁ ⇒ vẫn thấy mật khẩu khoá và không đọc ghi đè", async () => {
    prismaMock.course.findUnique.mockResolvedValue(baseCourse([baseModule({ passwordHash: "h" })]));
    const owner = { id: "owner-1", email: "o@x.com", role: "teacher" };
    const result = await getCourseDetailById("c1", owner);
    expect(result!.modules[0].hasPassword).toBe(true);
    expect(prismaMock.classScheduleOverride.findMany).not.toHaveBeenCalled();
  });
});

describe("getCourseDetailBySlug", () => {
  it("returns null when the course does not exist", async () => {
    prismaMock.course.findUnique.mockResolvedValue(null);
    expect(await getCourseDetailBySlug("missing")).toBeNull();
  });

  it("fetches by slug and passes viewer id into unlocks filter", async () => {
    prismaMock.course.findUnique.mockResolvedValue(baseCourse());
    const viewer = { id: "u1", email: "u1@x.com", role: "student" };
    const result = await getCourseDetailBySlug("course-1", viewer);
    expect(result).not.toBeNull();
    const callArgs = prismaMock.course.findUnique.mock.calls[0][0];
    expect(callArgs.where).toEqual({ slug: "course-1" });
    expect(callArgs.include.modules.include.unlocks.where.userId).toBe("u1");
  });

  it("uses empty-string userId filter when viewer is null", async () => {
    prismaMock.course.findUnique.mockResolvedValue(baseCourse());
    await getCourseDetailBySlug("course-1", null);
    const callArgs = prismaMock.course.findUnique.mock.calls[0][0];
    expect(callArgs.include.modules.include.unlocks.where.userId).toBe("");
  });
});

describe("serializeLockable (D-410)", () => {
  it("bỏ passwordHash, thêm hasPassword", () => {
    const out = serializeLockable({ id: "s1", passwordHash: "salt:hash" });
    expect(out).toEqual({ id: "s1", hasPassword: true });
    expect(out).not.toHaveProperty("passwordHash");
  });
  it("hash null hoặc thiếu ⇒ hasPassword false", () => {
    expect(serializeLockable({ id: "s1", passwordHash: null }).hasPassword).toBe(false);
    expect(serializeLockable({ id: "s1" }).hasPassword).toBe(false);
  });
});
