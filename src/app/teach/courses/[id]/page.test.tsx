import { beforeEach, describe, expect, it, vi } from "vitest";

const NOT_FOUND = new Error("NEXT_NOT_FOUND");

vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw NOT_FOUND;
  }),
}));

vi.mock("../../components/CourseEditor", () => ({
  default: () => <div data-testid="course-editor-stub" />,
}));

vi.mock("../../components/classroom/InviteAcceptanceView", () => ({
  default: () => <div data-testid="invite-acceptance-stub" />,
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(),
  isCourseTeacher: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    courseTeacher: { findUnique: vi.fn() },
    category: { findMany: vi.fn() },
    course: { findUnique: vi.fn() },
  },
}));

vi.mock("@/lib/course-access", () => ({
  getCourseOwner: vi.fn(),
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

import CourseEditorPage from "./page";
import { getCurrentUser, isCourseTeacher } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getCourseOwner } from "@/lib/course-access";
import { getCatalog } from "@/lib/entitlements";
import { buildOwnerSnapshot } from "@/lib/entitlements-core";
import { getCourseDetailById } from "@/utils/get-course";
import { getCourseReadiness } from "@/utils/get-course-readiness";
import { listClasses } from "@/lib/class-roster";

const prismaMock = vi.mocked(prisma);

describe("CourseEditorPage (/teach/courses/[id])", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isCourseTeacher).mockResolvedValue(true);
    vi.mocked(getCourseDetailById).mockResolvedValue({
      id: "c1",
      title: "Khoá 1",
      ownerId: "u-owner",
      modules: [],
    } as never);
    vi.mocked(getCourseReadiness).mockResolvedValue({});
    prismaMock.category.findMany.mockResolvedValue([] as never);
    prismaMock.course.findUnique.mockResolvedValue({ shareToken: null } as never);
    vi.mocked(getCourseOwner).mockResolvedValue({ ownerTier: "free" } as never);
    vi.mocked(getCatalog).mockResolvedValue({ catalog: {} } as never);
    vi.mocked(buildOwnerSnapshot).mockReturnValue({} as never);
    vi.mocked(listClasses).mockResolvedValue([] as never);
  });

  it("admin viewer on a free-tier owner passes admin role to buildOwnerSnapshot (D-487)", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: "u-admin",
      role: "admin",
      email: "admin@test.com",
    } as never);

    await CourseEditorPage({ params: Promise.resolve({ id: "c1" }) });

    expect(buildOwnerSnapshot).toHaveBeenCalledWith({}, "free", "admin");
  });

  it("teacher viewer passes teacher role to buildOwnerSnapshot", async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: "u-owner",
      role: "teacher",
      email: "owner@test.com",
    } as never);

    await CourseEditorPage({ params: Promise.resolve({ id: "c1" }) });

    expect(buildOwnerSnapshot).toHaveBeenCalledWith({}, "free", "teacher");
  });
});
