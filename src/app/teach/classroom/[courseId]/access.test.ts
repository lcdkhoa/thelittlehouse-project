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

vi.mock("@/lib/class-roster", () => ({
  listClasses: vi.fn(),
  pickDefaultClass: vi.fn(),
  resolveClassForCourse: vi.fn(),
}));

import { getCurrentUser, isCourseTeacher } from "@/lib/auth";
import {
  listClasses,
  pickDefaultClass,
  resolveClassForCourse,
  type ClassSummary,
} from "@/lib/class-roster";
import { notFound } from "next/navigation";
import { requireClassroomAccess } from "./access";

const mockedGetCurrentUser = vi.mocked(getCurrentUser);
const mockedIsCourseTeacher = vi.mocked(isCourseTeacher);
const mockedNotFound = vi.mocked(notFound);
const mockedListClasses = vi.mocked(listClasses);
const mockedPickDefault = vi.mocked(pickDefaultClass);
const mockedResolve = vi.mocked(resolveClassForCourse);

const course = { id: "c1", title: "Algebra", slug: "algebra", ownerId: "owner1" };

const managed: ClassSummary = {
  id: "cls-m",
  kind: "MANAGED",
  status: "ACTIVE",
  title: "Kỳ 1",
  note: null,
  anchor: "CLASS_START",
  startsAt: null,
  endsAt: null,
  seatCount: 2,
};

const open: ClassSummary = {
  id: "cls-o",
  kind: "OPEN",
  status: "ACTIVE",
  title: null,
  note: null,
  anchor: "CLASS_START",
  startsAt: null,
  endsAt: null,
  seatCount: 5,
};

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
  mockedNotFound.mockImplementation(() => {
    throw NOT_FOUND;
  });
  mockedListClasses.mockResolvedValue([managed, open]);
  mockedPickDefault.mockReturnValue(managed);
  mockedResolve.mockResolvedValue(managed);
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
    expect(mockedListClasses).not.toHaveBeenCalled();
  });

  it("calls notFound when there is no signed-in user", async () => {
    prismaMock.course.findUnique.mockResolvedValue(course);
    mockedGetCurrentUser.mockResolvedValue(null);

    await expect(requireClassroomAccess("c1")).rejects.toThrow(NOT_FOUND);
    expect(mockedNotFound).toHaveBeenCalledTimes(1);
    expect(mockedIsCourseTeacher).not.toHaveBeenCalled();
  });

  it("returns user, course, classes, and default activeClass for an accepted co-teacher", async () => {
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

    expect(result).toEqual({
      user,
      course,
      classes: [managed, open],
      activeClass: managed,
    });
    expect(mockedListClasses).toHaveBeenCalledWith("c1");
    expect(mockedPickDefault).toHaveBeenCalledWith([managed, open]);
    expect(mockedResolve).not.toHaveBeenCalled();
    expect(mockedNotFound).not.toHaveBeenCalled();
  });

  it("resolves ?class= through resolveClassForCourse (S4)", async () => {
    const user = {
      id: "t1",
      role: "teacher",
    } as Awaited<ReturnType<typeof getCurrentUser>>;
    prismaMock.course.findUnique.mockResolvedValue(course);
    mockedGetCurrentUser.mockResolvedValue(user);
    mockedIsCourseTeacher.mockResolvedValue(true);
    mockedResolve.mockResolvedValue(open);

    const result = await requireClassroomAccess("c1", "cls-o");

    expect(mockedResolve).toHaveBeenCalledWith("cls-o", "c1");
    expect(mockedPickDefault).not.toHaveBeenCalled();
    expect(result.activeClass).toEqual(open);
  });

  it("calls notFound when ?class= does not belong to this course (S4 IDOR)", async () => {
    const user = {
      id: "t1",
      role: "teacher",
    } as Awaited<ReturnType<typeof getCurrentUser>>;
    prismaMock.course.findUnique.mockResolvedValue(course);
    mockedGetCurrentUser.mockResolvedValue(user);
    mockedIsCourseTeacher.mockResolvedValue(true);
    mockedResolve.mockResolvedValue(null);

    await expect(requireClassroomAccess("c1", "other-course-class")).rejects.toThrow(NOT_FOUND);
    expect(mockedResolve).toHaveBeenCalledWith("other-course-class", "c1");
    expect(mockedNotFound).toHaveBeenCalledTimes(1);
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

    expect(result.user).toEqual(admin);
    expect(result.activeClass).toEqual(managed);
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
    expect(mockedListClasses).not.toHaveBeenCalled();
  });
});
