import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import {
  courseListWhere,
  getCourseDetailById,
  getCourseDetailBySlug,
  serializeLockable,
  serializeModule,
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
      { id: "l2", sortOrder: 2, title: "L2", videoUrl: "http://v2" },
      { id: "l1", sortOrder: 1, title: "L1", videoUrl: "http://v1" },
    ],
    sections: [
      { id: "s2", sortOrder: 2, title: "S2" },
      { id: "s1", sortOrder: 1, title: "S1" },
    ],
    unlocks: [],
    ...overrides,
  };
}

function baseCourse(modules: unknown[] = [baseModule()]) {
  return {
    id: "c1",
    slug: "course-1",
    ownerId: "owner-1",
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
