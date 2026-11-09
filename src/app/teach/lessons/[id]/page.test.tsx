import { beforeEach, describe, expect, it, vi } from "vitest";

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
  buildSnapshot: vi.fn(),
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

vi.mock("../../components/author/outline", () => ({
  buildCourseOutline: vi.fn(() => []),
}));

import LessonEditorPage from "./page";
import { getCurrentUser, isCourseTeacher } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getLessonContext } from "@/lib/course-access";
import { getCatalog } from "@/lib/entitlements";
import { buildSnapshot } from "@/lib/entitlements-core";
import { getCourseDetailById } from "@/utils/get-course";
import { getCourseReadiness } from "@/utils/get-course-readiness";
import { listClasses } from "@/lib/class-roster";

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
      module: {
        title: "Chương 1",
        course: { id: "c1", slug: "khoa-1", ownerId: "u-owner" },
        sections: [],
      },
    } as never);

    vi.mocked(isCourseTeacher).mockResolvedValue(true);
    vi.mocked(getLessonContext).mockResolvedValue({ ownerTier: "free" } as never);
    vi.mocked(getCatalog).mockResolvedValue({ catalog: {} } as never);
    vi.mocked(buildSnapshot).mockReturnValue({} as never);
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
});
