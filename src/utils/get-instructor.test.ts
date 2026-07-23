import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../test/prisma-mock";

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { getInstructorProfile } from "./get-instructor";

const viewer = { id: "u1", email: "u1@x.com", role: "student" };

beforeEach(() => {
  resetPrismaMock();
});

describe("getInstructorProfile", () => {
  it("returns null when no user matches by id or username", async () => {
    // id lookup is findUnique; username fallback is findFirst (username re-scoped, P1a).
    prismaMock.user.findUnique.mockResolvedValueOnce(null);
    prismaMock.user.findFirst.mockResolvedValueOnce(null);
    const result = await getInstructorProfile("missing", viewer);
    expect(result).toBeNull();
    expect(prismaMock.user.findUnique).toHaveBeenCalledTimes(1);
    expect(prismaMock.user.findFirst).toHaveBeenCalledTimes(1);
  });

  it("looks up by id first, and falls back to username when id lookup misses", async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce(null);
    prismaMock.user.findFirst.mockResolvedValueOnce({
      id: "t1",
      name: "Teacher",
      image: null,
      bio: "bio",
      role: "teacher",
    });
    prismaMock.course.findMany.mockResolvedValue([]);

    const result = await getInstructorProfile("teacher-handle", viewer);
    expect(result).not.toBeNull();
    expect(result!.id).toBe("t1");
    // username fallback is findFirst (username re-scoped to tenant_username, P1a).
    const secondCall = prismaMock.user.findFirst.mock.calls[0][0];
    expect(secondCall.where).toEqual({ username: "teacher-handle" });
  });

  it("returns a teacher profile with courses even when courses is empty", async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce({
      id: "t1",
      name: "Teacher",
      image: "img.png",
      bio: "bio",
      role: "teacher",
    });
    prismaMock.course.findMany.mockResolvedValue([]);

    const result = await getInstructorProfile("t1", viewer);
    expect(result).toEqual({
      id: "t1",
      name: "Teacher",
      image: "img.png",
      bio: "bio",
      courses: [],
    });
  });

  it("returns null for a student account with no visible courses", async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce({
      id: "s1",
      name: "Student",
      image: null,
      bio: null,
      role: "student",
    });
    prismaMock.course.findMany.mockResolvedValue([]);

    const result = await getInstructorProfile("s1", viewer);
    expect(result).toBeNull();
  });

  it("returns a student account when they own visible courses (edge case)", async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce({
      id: "s1",
      name: "Student",
      image: null,
      bio: null,
      role: "student",
    });
    const courses = [
      {
        id: "c1",
        slug: "c1",
        title: "Course",
        excerpt: "e",
        coverImage: null,
        coverPosition: null,
        level: "beginner",
        accentKey: null,
      },
    ];
    prismaMock.course.findMany.mockResolvedValue(courses);

    const result = await getInstructorProfile("s1", viewer);
    expect(result).not.toBeNull();
    expect(result!.courses).toEqual(courses);
  });

  it("defaults role to student when role is null/undefined", async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce({
      id: "s1",
      name: "NoRole",
      image: null,
      bio: null,
      role: null,
    });
    prismaMock.course.findMany.mockResolvedValue([]);

    const result = await getInstructorProfile("s1", viewer);
    expect(result).toBeNull();
  });

  it("filters courses using courseListWhere AND ownerId", async () => {
    prismaMock.user.findUnique.mockResolvedValueOnce({
      id: "t1",
      name: "Teacher",
      image: null,
      bio: null,
      role: "teacher",
    });
    prismaMock.course.findMany.mockResolvedValue([]);

    await getInstructorProfile("t1", null);
    const callArgs = prismaMock.course.findMany.mock.calls[0][0];
    expect(callArgs.where.AND[1]).toEqual({ ownerId: "t1" });
    expect(callArgs.where.AND[0]).toEqual({ visibility: "PUBLIC" });
  });
});
