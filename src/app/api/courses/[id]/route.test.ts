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

vi.mock("@/lib/entitlements", () => ({ requireFeature: vi.fn(), requireWithinForTier: vi.fn() }));
vi.mock("@/lib/subscription-core", () => ({ effectiveTier: vi.fn(() => "premium") }));
vi.mock("@/lib/course-access", () => ({ getCourseViewAccess: vi.fn() }));
vi.mock("@/utils/get-course", () => ({
  COURSE_CARD_SELECT: {},
  getCourseDetailById: vi.fn(),
}));
vi.mock("@/utils/lesson-content", () => ({ deleteLessonContent: vi.fn() }));

import { DELETE, GET, PATCH } from "./route";
import { AuthError, getAuthContext, requirePermission } from "@/lib/auth";
import { requireFeature, requireWithinForTier } from "@/lib/entitlements";
import { effectiveTier } from "@/lib/subscription-core";
import { getCourseViewAccess } from "@/lib/course-access";
import { getCourseDetailById } from "@/utils/get-course";
import { deleteLessonContent } from "@/utils/lesson-content";

const mockedGetAuthContext = vi.mocked(getAuthContext);
const mockedRequirePermission = vi.mocked(requirePermission);
const mockedRequireWithinForTier = vi.mocked(requireWithinForTier);
const mockedEffectiveTier = vi.mocked(effectiveTier);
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

  it("returns 404 when access is granted but the detail loader finds nothing", async () => {
    mockedGetAuthContext.mockResolvedValue({ user: null } as never);
    mockedGetCourseViewAccess.mockResolvedValue({ canView: true } as never);
    mockedGetCourseDetailById.mockResolvedValue(null as never);

    const res = await GET(makeReq(), params);
    expect(res.status).toBe(404);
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
    expect(mockedRequireWithinForTier).not.toHaveBeenCalled();
  });

  it("gates the flip into PRIVATE on the OWNER's tier, not the requester's", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "u-teacher",
      visibility: "PUBLIC",
      accentKey: null,
      seriesId: null,
      seriesOrder: 0,
      owner: { tier: "premium", tierExpiresAt: new Date("2099-01-01") },
    });
    mockedRequirePermission.mockResolvedValue(teacherCtx as never);
    mockedEffectiveTier.mockReturnValue("premium");
    prismaMock.course.count.mockResolvedValue(3);
    prismaMock.course.update.mockResolvedValue({ id: "c1" });

    const res = await PATCH(makeReq({ visibility: "PRIVATE" }), params);

    expect(res.status).toBe(200);
    // count is the OWNER's other private courses…
    expect(prismaMock.course.count).toHaveBeenCalledWith({
      where: { ownerId: "u-teacher", visibility: "PRIVATE", id: { not: "c1" } },
    });
    // …and the limit is resolved on the OWNER's effective tier with that count.
    expect(mockedEffectiveTier).toHaveBeenCalledWith("premium", expect.any(Date), expect.any(Date));
    expect(mockedRequireWithinForTier).toHaveBeenCalledWith("premium", expect.any(String), 3);
  });

  it("skips the private-course gate entirely for an admin requester", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "u-teacher",
      visibility: "PUBLIC",
      accentKey: null,
      seriesId: null,
      seriesOrder: 0,
      owner: { tier: "free", tierExpiresAt: null },
    });
    mockedRequirePermission.mockResolvedValue({ user: { id: "u-admin", role: "admin" } } as never);
    prismaMock.course.count.mockResolvedValue(99);
    prismaMock.course.update.mockResolvedValue({ id: "c1" });

    const res = await PATCH(makeReq({ visibility: "PRIVATE" }), params);

    expect(res.status).toBe(200);
    expect(mockedRequireWithinForTier).not.toHaveBeenCalled();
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

  // The content background moved off the per-learner CourseSetting row onto the
  // course (2026-07-28). It is owner-only branding like the accent, and turning
  // it ON is plan-gated while clearing it never is.
  describe("content background", () => {
    const bgCourse = (over: Record<string, unknown> = {}) => ({
      ownerId: "u-teacher",
      visibility: "PUBLIC",
      accentKey: null,
      bgType: "none",
      bgColor: null,
      bgImage: null,
      seriesId: null,
      seriesOrder: 0,
      ...over,
    });

    it("re-checks ownership before letting the background change", async () => {
      prismaMock.course.findUnique.mockResolvedValue(bgCourse());
      mockedRequirePermission.mockResolvedValue(teacherCtx as never);
      prismaMock.course.update.mockResolvedValue({ id: "c1" });

      await PATCH(makeReq({ bgType: "color", bgColor: "#ffffff" }), params);

      // second call is the owner-only re-check (requireOwner: true)
      expect(mockedRequirePermission).toHaveBeenCalledTimes(2);
      expect(mockedRequirePermission.mock.calls[1][3]).toMatchObject({ requireOwner: true });
    });

    it("403s a co-teacher who tries to repaint the course", async () => {
      prismaMock.course.findUnique.mockResolvedValue(bgCourse());
      // base write passes (co-teachers may edit metadata), the owner-only
      // re-check is what rejects them
      mockedRequirePermission
        .mockResolvedValueOnce({ user: { id: "u-coteacher", role: "teacher" } } as never)
        .mockRejectedValueOnce(new AuthError(403, "Owner only"));

      const res = await PATCH(makeReq({ bgType: "color", bgColor: "#ffffff" }), params);

      expect(res.status).toBe(403);
      expect(prismaMock.course.update).not.toHaveBeenCalled();
    });

    it("gates turning a background ON through customize_appearance", async () => {
      prismaMock.course.findUnique.mockResolvedValue(bgCourse());
      mockedRequirePermission.mockResolvedValue(teacherCtx as never);
      mockedRequireFeature.mockRejectedValue(new AuthError(403, "Forbidden"));

      const res = await PATCH(makeReq({ bgType: "image", bgImage: "https://x/b.png" }), params);

      expect(res.status).toBe(403);
      expect(prismaMock.course.update).not.toHaveBeenCalled();
    });

    it("never gates clearing it, so a lapsed plan can still switch it off", async () => {
      prismaMock.course.findUnique.mockResolvedValue(
        bgCourse({ bgType: "color", bgColor: "#fff" }),
      );
      mockedRequirePermission.mockResolvedValue(teacherCtx as never);
      prismaMock.course.update.mockResolvedValue({ id: "c1" });

      const res = await PATCH(makeReq({ bgType: "none" }), params);

      expect(res.status).toBe(200);
      expect(mockedRequireFeature).not.toHaveBeenCalled();
    });

    it("leaves a save that re-sends the unchanged background ungated", async () => {
      prismaMock.course.findUnique.mockResolvedValue(
        bgCourse({ bgType: "color", bgColor: "#fff" }),
      );
      mockedRequirePermission.mockResolvedValue(teacherCtx as never);
      prismaMock.course.update.mockResolvedValue({ id: "c1" });

      // CourseEditor always sends all three fields — an unrelated title edit
      // must not trip the gate (or a co-teacher's every save would 403).
      // `visibility` is sent too because zod's .default("DRAFT") injects it
      // whenever it is omitted, which would itself trip the owner re-check.
      const res = await PATCH(
        makeReq({
          title: "New",
          visibility: "PUBLIC",
          bgType: "color",
          bgColor: "#fff",
          bgImage: null,
        }),
        params,
      );

      expect(res.status).toBe(200);
      expect(mockedRequireFeature).not.toHaveBeenCalled();
      expect(mockedRequirePermission).toHaveBeenCalledTimes(1);
    });
  });

  it("shelves the course into a series the actor owns", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "u-teacher",
      visibility: "PUBLIC",
      accentKey: null,
      seriesId: null,
      seriesOrder: 0,
    });
    mockedRequirePermission.mockResolvedValue(teacherCtx as never);
    prismaMock.courseSeries.findUnique.mockResolvedValue({ ownerId: "u-teacher" });
    prismaMock.course.update.mockResolvedValue({ id: "c1" });

    const res = await PATCH(makeReq({ seriesId: "s1" }), params);
    expect(res.status).toBe(200);
    // owner-only re-check fired (changingSeries) then the ownership lookup.
    expect(prismaMock.courseSeries.findUnique).toHaveBeenCalledWith({
      where: { id: "s1" },
      select: { ownerId: true },
    });
  });

  it("404 when assigning a series that does not exist", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "u-teacher",
      visibility: "PUBLIC",
      accentKey: null,
      seriesId: null,
      seriesOrder: 0,
    });
    mockedRequirePermission.mockResolvedValue(teacherCtx as never);
    prismaMock.courseSeries.findUnique.mockResolvedValue(null);

    const res = await PATCH(makeReq({ seriesId: "ghost" }), params);
    expect(res.status).toBe(404);
    expect(prismaMock.course.update).not.toHaveBeenCalled();
  });

  it("403 when assigning a series owned by someone else", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "u-teacher",
      visibility: "PUBLIC",
      accentKey: null,
      seriesId: null,
      seriesOrder: 0,
    });
    mockedRequirePermission.mockResolvedValue(teacherCtx as never);
    prismaMock.courseSeries.findUnique.mockResolvedValue({ ownerId: "someone-else" });

    const res = await PATCH(makeReq({ seriesId: "s2" }), params);
    const body = await res.json();
    expect(res.status).toBe(403);
    expect(body.error).toMatch(/your own series/);
  });

  it("allows an admin to assign any series", async () => {
    prismaMock.course.findUnique.mockResolvedValue({
      ownerId: "u-teacher",
      visibility: "PUBLIC",
      accentKey: null,
      seriesId: null,
      seriesOrder: 0,
    });
    mockedRequirePermission.mockResolvedValue({ user: { id: "a1", role: "admin" } } as never);
    prismaMock.courseSeries.findUnique.mockResolvedValue({ ownerId: "someone-else" });
    prismaMock.course.update.mockResolvedValue({ id: "c1" });

    const res = await PATCH(makeReq({ seriesId: "s3" }), params);
    expect(res.status).toBe(200);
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
