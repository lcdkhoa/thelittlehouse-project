import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

const NOT_FOUND = new Error("NOT_FOUND");

vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw NOT_FOUND;
  }),
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(),
  isCourseTeacher: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

import { getCurrentUser, isCourseTeacher } from "@/lib/auth";
import { notFound } from "next/navigation";
import { requireClassroomAccess } from "./access";

const mockedGetCurrentUser = vi.mocked(getCurrentUser);
const mockedIsCourseTeacher = vi.mocked(isCourseTeacher);
const mockedNotFound = vi.mocked(notFound);

const course = { id: "c1", title: "Algebra", slug: "algebra", ownerId: "owner1" };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedNotFound.mockImplementation(() => {
    throw NOT_FOUND;
  });
});

describe("requireClassroomAccess", () => {
  it("calls notFound when the course does not exist", async () => {
    prismaMock.course.findUnique.mockResolvedValue(null);
    mockedGetCurrentUser.mockResolvedValue({
      id: "u1",
      role: "teacher",
    } as Awaited<ReturnType<typeof getCurrentUser>>);

    await expect(requireClassroomAccess("missing")).rejects.toThrow(NOT_FOUND);
    expect(mockedNotFound).toHaveBeenCalledTimes(1);
    expect(mockedIsCourseTeacher).not.toHaveBeenCalled();
  });

  it("calls notFound when there is no signed-in user", async () => {
    prismaMock.course.findUnique.mockResolvedValue(course);
    mockedGetCurrentUser.mockResolvedValue(null);

    await expect(requireClassroomAccess("c1")).rejects.toThrow(NOT_FOUND);
    expect(mockedNotFound).toHaveBeenCalledTimes(1);
    expect(mockedIsCourseTeacher).not.toHaveBeenCalled();
  });

  it("returns user and course for an accepted co-teacher or owner", async () => {
    const user = {
      id: "t1",
      role: "teacher",
      email: "t@x.com",
      name: "Teacher",
    } as Awaited<ReturnType<typeof getCurrentUser>>;
    prismaMock.course.findUnique.mockResolvedValue(course);
    mockedGetCurrentUser.mockResolvedValue(user);
    mockedIsCourseTeacher.mockResolvedValue(true);

    const result = await requireClassroomAccess("c1");

    expect(result).toEqual({ user, course });
    expect(mockedIsCourseTeacher).toHaveBeenCalledWith("t1", "c1");
    expect(mockedNotFound).not.toHaveBeenCalled();
  });

  it("allows admin even when isCourseTeacher is false", async () => {
    const admin = {
      id: "a1",
      role: "admin",
      email: "admin@x.com",
      name: "Admin",
    } as Awaited<ReturnType<typeof getCurrentUser>>;
    prismaMock.course.findUnique.mockResolvedValue(course);
    mockedGetCurrentUser.mockResolvedValue(admin);
    mockedIsCourseTeacher.mockResolvedValue(false);

    const result = await requireClassroomAccess("c1");

    expect(result).toEqual({ user: admin, course });
    expect(mockedIsCourseTeacher).not.toHaveBeenCalled();
    expect(mockedNotFound).not.toHaveBeenCalled();
  });

  it("calls notFound for a pending co-teacher who is not admin", async () => {
    const pending = {
      id: "p1",
      role: "teacher",
      email: "pending@x.com",
      name: "Pending",
    } as Awaited<ReturnType<typeof getCurrentUser>>;
    prismaMock.course.findUnique.mockResolvedValue(course);
    mockedGetCurrentUser.mockResolvedValue(pending);
    mockedIsCourseTeacher.mockResolvedValue(false);

    await expect(requireClassroomAccess("c1")).rejects.toThrow(NOT_FOUND);
    expect(mockedIsCourseTeacher).toHaveBeenCalledWith("p1", "c1");
    expect(mockedNotFound).toHaveBeenCalledTimes(1);
  });
});
