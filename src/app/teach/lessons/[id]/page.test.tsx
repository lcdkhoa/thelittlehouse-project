import { beforeEach, describe, expect, it, vi } from "vitest";

const NOT_FOUND = new Error("NEXT_NOT_FOUND");

vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw NOT_FOUND;
  }),
}));

vi.mock("../../components/LessonEditor", () => ({
  default: () => <div data-testid="lesson-editor-stub" />,
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(),
  isCourseTeacher: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    lesson: { findUnique: vi.fn() },
  },
}));

vi.mock("@/lib/course-access", () => ({
  getLessonContext: vi.fn(),
}));

vi.mock("@/lib/entitlements", () => ({
  getCatalog: vi.fn(),
}));

vi.mock("@/lib/entitlements-core", () => ({
  buildOwnerSnapshot: vi.fn(),
}));

vi.mock("@/utils/get-course", () => ({
  getCourseDetailById: vi.fn(),
}));

vi.mock("@/utils/get-course-readiness", () => ({
  getCourseReadiness: vi.fn(),
}));

vi.mock("@/lib/class-roster", () => ({
  listClasses: vi.fn(),
}));

vi.mock("../../components/author/outline", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../components/author/outline")>();
  return {
    ...actual,
    buildCourseOutline: vi.fn(() => []),
  };
});

import LessonEditorPage from "./page";
import { getCurrentUser, isCourseTeacher } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getLessonContext } from "@/lib/course-access";
import { getCatalog } from "@/lib/entitlements";
import { buildOwnerSnapshot } from "@/lib/entitlements-core";
import { getCourseDetailById } from "@/utils/get-course";
import { getCourseReadiness } from "@/utils/get-course-readiness";
import { listClasses } from "@/lib/class-roster";
import { buildCourseOutline } from "../../components/author/outline";

const prismaMock = vi.mocked(prisma);

describe("LessonEditorPage (/teach/lessons/[id])", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    prismaMock.lesson.findUnique.mockResolvedValue({
      id: "l1",
      title: "Bài 1",
      type: "READING",
      optional: false,
      estimatedMinutes: null,
      videoUrl: null,
      bunnyVideoId: null,
      audioUrl: null,
      audioTranscript: null,
      completionRule: "MANUAL",
      completionThreshold: null,
      completionEnforced: false,
      sectionId: null,
      passwordHash: null,
      availableFrom: null,
      availableUntil: null,
      lastEditedAt: new Date("2026-12-07T17:30:00Z"),
      updatedAt: new Date("2026-12-07T10:00:00Z"),
      lastEditedBy: { id: "u-owner", name: "Cô Lan" },
      module: {
        title: "Chương 1",
        course: { id: "c1", slug: "khoa-1", ownerId: "u-owner" },
        sections: [],
      },
    } as never);

    vi.mocked(isCourseTeacher).mockResolvedValue(true);
    vi.mocked(getLessonContext).mockResolvedValue({ ownerTier: "free" } as never);
    vi.mocked(getCatalog).mockResolvedValue({ catalog: {} } as never);
    vi.mocked(buildOwnerSnapshot).mockReturnValue({} as never);
    vi.mocked(getCourseReadiness).mockResolvedValue({});
  });

  it("truyền đúng activeClassCount chỉ tính các lớp MANAGED + ACTIVE", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: "u-owner",
      role: "teacher",
      email: "owner@test.com",
    } as never);

    vi.mocked(getCourseDetailById).mockResolvedValue({
      id: "c1",
      title: "Khoá học 1",
      visibility: "DRAFT",
      ownerId: "u-owner",
      modules: [],
    } as never);

    vi.mocked(listClasses).mockResolvedValue([
      { id: "cls-1", kind: "MANAGED", status: "ACTIVE" },
      { id: "cls-2", kind: "MANAGED", status: "ENDED" },
      { id: "cls-3", kind: "OPEN", status: "ACTIVE" },
      { id: "cls-4", kind: "MANAGED", status: "ACTIVE" },
    ] as never);

    const jsx = (await LessonEditorPage({
      params: Promise.resolve({ id: "l1" }),
    })) as React.ReactElement<{
      children: React.ReactElement<{ author?: { activeClassCount: number } }>;
    }>;

    const author = jsx.props.children.props.author;
    expect(author?.activeClassCount).toBe(2);
  });

  it("truyền isOwner=true cho chủ khoá (owner)", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: "u-owner",
      role: "teacher",
      email: "owner@test.com",
    } as never);

    vi.mocked(getCourseDetailById).mockResolvedValue({
      id: "c1",
      title: "Khoá học 1",
      visibility: "DRAFT",
      ownerId: "u-owner",
      modules: [],
    } as never);

    vi.mocked(listClasses).mockResolvedValue([] as never);

    const jsx = (await LessonEditorPage({
      params: Promise.resolve({ id: "l1" }),
    })) as React.ReactElement<{ children: React.ReactElement<{ author?: { isOwner: boolean } }> }>;

    const author = jsx.props.children.props.author;
    expect(author?.isOwner).toBe(true);
  });

  it("truyền isOwner=true cho admin (kể cả không phải owner)", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: "u-admin",
      role: "admin",
      email: "admin@test.com",
    } as never);

    vi.mocked(getCourseDetailById).mockResolvedValue({
      id: "c1",
      title: "Khoá học 1",
      visibility: "DRAFT",
      ownerId: "u-owner",
      modules: [],
    } as never);

    vi.mocked(listClasses).mockResolvedValue([] as never);

    const jsx = (await LessonEditorPage({
      params: Promise.resolve({ id: "l1" }),
    })) as React.ReactElement<{ children: React.ReactElement<{ author?: { isOwner: boolean } }> }>;

    const author = jsx.props.children.props.author;
    expect(author?.isOwner).toBe(true);
  });

  it("truyền isOwner=false cho co-teacher", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: "u-coteacher",
      role: "teacher",
      email: "coteacher@test.com",
    } as never);

    vi.mocked(getCourseDetailById).mockResolvedValue({
      id: "c1",
      title: "Khoá học 1",
      visibility: "DRAFT",
      ownerId: "u-owner",
      modules: [],
    } as never);

    vi.mocked(listClasses).mockResolvedValue([] as never);

    const jsx = (await LessonEditorPage({
      params: Promise.resolve({ id: "l1" }),
    })) as React.ReactElement<{ children: React.ReactElement<{ author?: { isOwner: boolean } }> }>;

    const author = jsx.props.children.props.author;
    expect(author?.isOwner).toBe(false);
  });

  it("chặn co-teacher PENDING và ném notFound mà không gọi các truy vấn khoá", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: "u-coteacher-pending",
      role: "teacher",
      email: "pending@test.com",
    } as never);
    vi.mocked(isCourseTeacher).mockResolvedValue(false);

    await expect(LessonEditorPage({ params: Promise.resolve({ id: "l1" }) })).rejects.toThrow(
      NOT_FOUND,
    );

    expect(getCourseDetailById).not.toHaveBeenCalled();
    expect(getCourseReadiness).not.toHaveBeenCalled();
    expect(listClasses).not.toHaveBeenCalled();
  });

  it("chặn học sinh và ném notFound mà không gọi các truy vấn khoá", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: "u-student",
      role: "student",
      email: "student@test.com",
    } as never);
    vi.mocked(isCourseTeacher).mockResolvedValue(false);

    await expect(LessonEditorPage({ params: Promise.resolve({ id: "l1" }) })).rejects.toThrow(
      NOT_FOUND,
    );

    expect(getCourseDetailById).not.toHaveBeenCalled();
    expect(getCourseReadiness).not.toHaveBeenCalled();
    expect(listClasses).not.toHaveBeenCalled();
  });

  it("chặn người dùng chưa đăng nhập và ném notFound mà không gọi các truy vấn khoá", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(null);

    await expect(LessonEditorPage({ params: Promise.resolve({ id: "l1" }) })).rejects.toThrow(
      NOT_FOUND,
    );

    expect(getCourseDetailById).not.toHaveBeenCalled();
    expect(getCourseReadiness).not.toHaveBeenCalled();
    expect(listClasses).not.toHaveBeenCalled();
  });

  it("ném notFound khi getCourseDetailById trả null và không gọi getCourseReadiness", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: "u-owner",
      role: "teacher",
      email: "owner@test.com",
    } as never);
    vi.mocked(isCourseTeacher).mockResolvedValue(true);
    vi.mocked(getCourseDetailById).mockResolvedValue(null);
    vi.mocked(listClasses).mockResolvedValue([] as never);

    await expect(LessonEditorPage({ params: Promise.resolve({ id: "l1" }) })).rejects.toThrow(
      NOT_FOUND,
    );

    expect(getCourseReadiness).not.toHaveBeenCalled();
  });

  it("truyền đúng course.modules và readiness vào buildCourseOutline", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: "u-owner",
      role: "teacher",
      email: "owner@test.com",
    } as never);
    vi.mocked(isCourseTeacher).mockResolvedValue(true);

    const mockModules = [
      {
        id: "m1",
        title: "Chương 1",
        lessons: [{ id: "l1", title: "Bài 1", type: "READING", sectionId: null }],
        sections: [],
      },
    ];
    const mockReadiness = { l1: true };

    vi.mocked(getCourseDetailById).mockResolvedValue({
      id: "c1",
      title: "Khoá 1",
      visibility: "DRAFT",
      ownerId: "u-owner",
      modules: mockModules,
    } as never);
    vi.mocked(getCourseReadiness).mockResolvedValue(mockReadiness);
    vi.mocked(listClasses).mockResolvedValue([] as never);

    await LessonEditorPage({ params: Promise.resolve({ id: "l1" }) });

    expect(buildCourseOutline).toHaveBeenCalledWith(mockModules, mockReadiness);
  });

  it("passes admin viewer role to buildOwnerSnapshot on a free-tier owner (D-487)", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: "u-admin",
      role: "admin",
      email: "admin@test.com",
    } as never);
    vi.mocked(getCourseDetailById).mockResolvedValue({
      id: "c1",
      title: "Khoá học 1",
      visibility: "DRAFT",
      ownerId: "u-owner",
      modules: [],
    } as never);
    vi.mocked(listClasses).mockResolvedValue([] as never);

    await LessonEditorPage({ params: Promise.resolve({ id: "l1" }) });

    expect(buildOwnerSnapshot).toHaveBeenCalledWith({}, "free", "admin");
  });
});
