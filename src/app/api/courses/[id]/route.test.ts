import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../test/prisma-mock";

/**
 * Tests for /api/courses/[id] (GET / PATCH / DELETE). The DB, auth, entitlement,
 * course-access, course-detail and R2 seams are mocked; validation + the JSON
 * envelope run for real. `@/lib/auth` re-exports a real `AuthError` so
 * `handleApiError` instanceof-mapping still works.
 */

vi.mock("@/lib/prisma", () => ({ prisma: prismaMock }));

vi.mock("@/lib/auth", () => {
  class AuthError extends Error {
    constructor(
      public status: 401 | 403,
      message: string,
    ) {
      super(message);
      this.name = "AuthError";
    }
  }
  return { AuthError, getAuthContext: vi.fn(), requirePermission: vi.fn() };
});

vi.mock("@/lib/entitlements", () => ({ requireFeature: vi.fn(), requireWithin: vi.fn() }));
vi.mock("@/lib/course-access", () => ({ getCourseViewAccess: vi.fn() }));
vi.mock("@/utils/get-course", () => ({
  COURSE_CARD_SELECT: {},
  getCourseDetailById: vi.fn(),
}));
vi.mock("@/utils/lesson-content", () => ({ deleteLessonContent: vi.fn() }));

import { DELETE, GET, PATCH } from "./route";
import { AuthError, getAuthContext, requirePermission } from "@/lib/auth";
import { requireFeature, requireWithin } from "@/lib/entitlements";
import { getCourseViewAccess } from "@/lib/course-access";
import { getCourseDetailById } from "@/utils/get-course";
import { deleteLessonContent } from "@/utils/lesson-content";

const mockedGetAuthContext = vi.mocked(getAuthContext);
const mockedRequirePermission = vi.mocked(requirePermission);
const mockedRequireWithin = vi.mocked(requireWithin);
const mockedRequireFeature = vi.mocked(requireFeature);
const mockedGetCourseViewAccess = vi.mocked(getCourseViewAccess);
const mockedGetCourseDetailById = vi.mocked(getCourseDetailById);
const mockedDeleteLessonContent = vi.mocked(deleteLessonContent);

function makeReq(body?: unknown): NextRequest {
  return { headers: new Headers(), json: async () => body } as unknown as NextRequest;
}
const params = { params: Promise.resolve({ id: "c1" }) };
const teacherCtx = { user: { id: "u-teacher", role: "teacher" } };

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("GET /api/courses/[id]", () => {
  it("returns the course detail when the viewer has access", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    mockedGetCourseViewAccess.mockResolvedValue({ canView: true } as never);
    mockedGetCourseDetailById.mockResolvedValue({ id: "c1", slug: "intro" } as never);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { id: "c1", slug: "intro" } });
  });

  it("returns 404 when the viewer cannot see the course", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    mockedGetCourseViewAccess.mockResolvedValue(null as never);

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
    expect(mockedGetCourseDetailById).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/courses/[id]", () => {
  it("updates course metadata and returns 200", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "u-teacher",
      visibility: "PUBLIC",
      accentKey: null,
      seriesId: null,
      seriesOrder: 0,
    });
    mockedRequirePermission.mockResolvedValue(teacherCtx as never);
    prismaMock.course.update.mockResolvedValue({ id: "c1", title: "New" });

    const res = await PATCH(makeReq({ title: "New" }), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(prismaMock.course.update).toHaveBeenCalledOnce();
    expect(mockedRequireWithin).not.toHaveBeenCalled();
  });

  it("gates the flip into PRIVATE through max_private_courses", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "u-teacher",
      visibility: "PUBLIC",
      accentKey: null,
      seriesId: null,
      seriesOrder: 0,
    });
    mockedRequirePermission.mockResolvedValue(teacherCtx as never);
    prismaMock.course.count.mockResolvedValue(0);
    prismaMock.course.update.mockResolvedValue({ id: "c1" });

    const res = await PATCH(makeReq({ visibility: "PRIVATE" }), params);

    expect(res.status).toBe(200);
    expect(prismaMock.course.count).toHaveBeenCalledWith({
      where: { ownerId: "u-teacher", visibility: "PRIVATE", id: { not: "c1" } },
    });
    expect(mockedRequireWithin).toHaveBeenCalledOnce();
  });

  it("gates setting an accent through customize_appearance", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "u-teacher",
      visibility: "PUBLIC",
      accentKey: null,
      seriesId: null,
      seriesOrder: 0,
    });
    mockedRequirePermission.mockResolvedValue(teacherCtx as never);
    prismaMock.course.update.mockResolvedValue({ id: "c1" });

    // "son" is a valid whitelisted accent key; setting it (owner-only change)
    // hits both the owner re-check and the customize_appearance gate.
    const res = await PATCH(makeReq({ accentKey: "son" }), params);

    expect(res.status).toBe(200);
    expect(mockedRequireFeature).toHaveBeenCalledOnce();
  });

  it("returns 400 on an invalid slug (zod validation)", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "u-teacher",
      visibility: "PUBLIC",
      accentKey: null,
      seriesId: null,
      seriesOrder: 0,
    });
    mockedRequirePermission.mockResolvedValue(teacherCtx as never);

    const res = await PATCH(makeReq({ slug: "Not A Slug" }), params);
    expect(res.status).toBe(400);
    expect(prismaMock.course.update).not.toHaveBeenCalled();
  });

  it("returns 404 when the course does not exist", async () => {
    prismaMock.course.findUnique.mockResolvedValue(null);
    const res = await PATCH(makeReq({ title: "x" }), params);
    expect(res.status).toBe(404);
  });

  it("maps an AuthError from requirePermission to 403", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "u-teacher",
      visibility: "PUBLIC",
      accentKey: null,
      seriesId: null,
      seriesOrder: 0,
    });
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await PATCH(makeReq({ title: "x" }), params);
    const body = await res.json();
    expect(res.status).toBe(403);
    expect(body).toEqual({ success: false, error: "Forbidden" });
  });
});

describe("DELETE /api/courses/[id]", () => {
  it("deletes the course and its R2 lesson bodies", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ ownerId: "u-teacher" });
    mockedRequirePermission.mockResolvedValue(teacherCtx as never);
    prismaMock.lesson.findMany.mockResolvedValue([{ id: "l1" }]);
    prismaMock.course.delete.mockResolvedValue({ id: "c1" });
    mockedDeleteLessonContent.mockResolvedValue(undefined as never);

    const res = await DELETE(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, data: { id: "c1", filesDeleted: true } });
    expect(prismaMock.course.delete).toHaveBeenCalledWith({ where: { id: "c1" } });
    expect(mockedDeleteLessonContent).toHaveBeenCalledWith("c1", "l1");
  });

  it("reports filesDeleted:false when an R2 delete throws", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ ownerId: "u-teacher" });
    mockedRequirePermission.mockResolvedValue(teacherCtx as never);
    prismaMock.lesson.findMany.mockResolvedValue([{ id: "l1" }]);
    prismaMock.course.delete.mockResolvedValue({ id: "c1" });
    mockedDeleteLessonContent.mockRejectedValue(new Error("R2 down"));

    const res = await DELETE(makeReq(), params);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.data.filesDeleted).toBe(false);
  });

  it("maps an AuthError from requirePermission to 403", async () => {
    prismaMock.course.findUnique.mockResolvedValue({ ownerId: "u-teacher" });
    mockedRequirePermission.mockRejectedValue(new AuthError(403, "Forbidden"));

    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(403);
    expect(prismaMock.course.delete).not.toHaveBeenCalled();
  });

  it("returns 404 when the course does not exist", async () => {
    prismaMock.course.findUnique.mockResolvedValue(null);
    const res = await DELETE(makeReq(), params);
    expect(res.status).toBe(404);
  });
});
