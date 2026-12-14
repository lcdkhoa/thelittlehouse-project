import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prismaMock, resetPrismaMock } from "../../../../../../test/prisma-mock";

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
  return { AuthError, requireAuth: vi.fn() };
});

vi.mock("@/lib/course-access", () => ({
  getCourseViewAccess: vi.fn(),
}));

import { GET, PUT } from "./route";
import { AuthError, requireAuth } from "@/lib/auth";
import { getCourseViewAccess } from "@/lib/course-access";

const mockedRequireAuth = vi.mocked(requireAuth);
const mockedGetAccess = vi.mocked(getCourseViewAccess);

function makeReq(body?: unknown): NextRequest {
  return {
    headers: new Headers(),
    json: async () => body ?? {},
  } as unknown as NextRequest;
}

const params = { params: Promise.resolve({ id: "c1" }) };

function viewAccess(overrides: Record<string, unknown> = {}) {
  return {
    visibility: "PUBLIC" as const,
    ownerId: "u-owner",
    isOwnerOrAdmin: false,
    canView: true,
    canViewContent: true,
    ...overrides,
  };
}

beforeEach(() => {
  resetPrismaMock();
  vi.clearAllMocks();
});

describe("GET /api/courses/[id]/settings", () => {
  it("returns 401 when signed out", async () => {
    mockedRequireAuth.mockRejectedValueOnce(new AuthError(401, "Unauthorized"));

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(401);
    expect(mockedGetAccess).not.toHaveBeenCalled();
  });

  it("returns 404 for an unknown course", async () => {
    mockedRequireAuth.mockResolvedValueOnce({ id: "u-student", role: "student" } as never);
    mockedGetAccess.mockResolvedValueOnce(null);

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(404);
    expect(prismaMock.courseSetting.findUnique).not.toHaveBeenCalled();
  });

  it("returns 404 for a DRAFT course when caller is an outsider student", async () => {
    mockedRequireAuth.mockResolvedValueOnce({ id: "u-student", role: "student" } as never);
    mockedGetAccess.mockResolvedValueOnce(
      viewAccess({ visibility: "DRAFT", canView: false, canViewContent: false }),
    );

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(404);
    expect(prismaMock.courseSetting.findUnique).not.toHaveBeenCalled();
  });

  it("returns 403 for a PRIVATE course when caller is invited but not enrolled", async () => {
    mockedRequireAuth.mockResolvedValueOnce({ id: "u-student", role: "student" } as never);
    mockedGetAccess.mockResolvedValueOnce(
      viewAccess({ visibility: "PRIVATE", canView: true, canViewContent: false }),
    );

    const res = await GET(makeReq(), params);

    expect(res.status).toBe(403);
    expect(prismaMock.courseSetting.findUnique).not.toHaveBeenCalled();
  });

  it.each([
    {
      label: "enrolled student",
      user: { id: "u-student", role: "student" },
      isOwnerOrAdmin: false,
    },
    { label: "owner", user: { id: "u-owner", role: "teacher" }, isOwnerOrAdmin: true },
    { label: "co-teacher ACCEPTED", user: { id: "u-co", role: "teacher" }, isOwnerOrAdmin: true },
    { label: "admin", user: { id: "u-admin", role: "admin" }, isOwnerOrAdmin: true },
  ])("returns 200 for $label", async ({ user, isOwnerOrAdmin }) => {
    mockedRequireAuth.mockResolvedValueOnce(user as never);
    mockedGetAccess.mockResolvedValueOnce(viewAccess({ isOwnerOrAdmin }));
    prismaMock.courseSetting.findUnique.mockResolvedValueOnce({ fontScale: 110 });

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.fontScale).toBe(110);
    expect(mockedGetAccess).toHaveBeenCalledWith("c1", user);
  });

  it("returns normalized defaults when no row is saved", async () => {
    mockedRequireAuth.mockResolvedValueOnce({ id: "u-student", role: "student" } as never);
    mockedGetAccess.mockResolvedValueOnce(viewAccess());
    prismaMock.courseSetting.findUnique.mockResolvedValueOnce(null);

    const res = await GET(makeReq(), params);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data).toMatchObject({ fontScale: 100, contentWidth: "comfortable" });
    expect(body.data).not.toHaveProperty("bgType");
  });
});

describe("PUT /api/courses/[id]/settings", () => {
  it("returns 401 when signed out", async () => {
    mockedRequireAuth.mockRejectedValueOnce(new AuthError(401, "Unauthorized"));

    const res = await PUT(makeReq({ fontScale: 120 }), params);

    expect(res.status).toBe(401);
    expect(prismaMock.courseSetting.upsert).not.toHaveBeenCalled();
  });

  it("returns 404 for an unknown course", async () => {
    mockedRequireAuth.mockResolvedValueOnce({ id: "u-student", role: "student" } as never);
    mockedGetAccess.mockResolvedValueOnce(null);

    const res = await PUT(makeReq({ fontScale: 120 }), params);

    expect(res.status).toBe(404);
    expect(prismaMock.courseSetting.upsert).not.toHaveBeenCalled();
  });

  it("returns 404 for a DRAFT course (outsider student) and does not upsert", async () => {
    mockedRequireAuth.mockResolvedValueOnce({ id: "u-student", role: "student" } as never);
    mockedGetAccess.mockResolvedValueOnce(
      viewAccess({ visibility: "DRAFT", canView: false, canViewContent: false }),
    );

    const res = await PUT(makeReq({ fontScale: 120 }), params);

    expect(res.status).toBe(404);
    expect(prismaMock.courseSetting.findUnique).not.toHaveBeenCalled();
    expect(prismaMock.courseSetting.upsert).not.toHaveBeenCalled();
  });

  it("returns 403 for a PRIVATE course when caller is invited but not enrolled", async () => {
    mockedRequireAuth.mockResolvedValueOnce({ id: "u-student", role: "student" } as never);
    mockedGetAccess.mockResolvedValueOnce(
      viewAccess({ visibility: "PRIVATE", canView: true, canViewContent: false }),
    );

    const res = await PUT(makeReq({ fontScale: 120 }), params);

    expect(res.status).toBe(403);
    expect(prismaMock.courseSetting.upsert).not.toHaveBeenCalled();
  });

  it("returns 404 for a non-team teacher on a DRAFT course without upsert", async () => {
    const user = { id: "u-other-teacher", role: "teacher" };
    mockedRequireAuth.mockResolvedValueOnce(user as never);
    mockedGetAccess.mockResolvedValueOnce(
      viewAccess({
        visibility: "DRAFT",
        canView: false,
        canViewContent: false,
        isOwnerOrAdmin: false,
      }),
    );

    const res = await PUT(makeReq({ fontScale: 120 }), params);

    expect(res.status).toBe(404);
    expect(mockedGetAccess).toHaveBeenCalledWith("c1", user);
    expect(prismaMock.courseSetting.upsert).not.toHaveBeenCalled();
  });

  it("returns 200 for enrolled student and seeds from the owner's row", async () => {
    mockedRequireAuth.mockResolvedValueOnce({ id: "u-student", role: "student" } as never);
    mockedGetAccess.mockResolvedValueOnce(viewAccess({ ownerId: "u-owner" }));
    prismaMock.courseSetting.findUnique.mockResolvedValueOnce({
      fontScale: 125,
      contentWidth: "wide",
      focusMode: true,
      hideWidgets: false,
    });
    prismaMock.courseSetting.upsert.mockResolvedValueOnce({
      fontScale: 125,
      contentWidth: "narrow",
      focusMode: true,
      hideWidgets: false,
    });

    const res = await PUT(makeReq({ contentWidth: "narrow" }), params);

    expect(res.status).toBe(200);
    expect(prismaMock.courseSetting.findUnique).toHaveBeenCalledWith({
      where: { userId_courseId: { userId: "u-owner", courseId: "c1" } },
    });
    expect(prismaMock.courseSetting.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          userId: "u-student",
          courseId: "c1",
          fontScale: 125,
          focusMode: false,
          contentWidth: "narrow",
        }),
      }),
    );
  });

  it("returns 200 for owner and seeds from system defaults without reading owner row", async () => {
    mockedRequireAuth.mockResolvedValueOnce({ id: "u-owner", role: "teacher" } as never);
    mockedGetAccess.mockResolvedValueOnce(viewAccess({ ownerId: "u-owner", isOwnerOrAdmin: true }));
    prismaMock.courseSetting.upsert.mockResolvedValueOnce({ fontScale: 115 });

    const res = await PUT(makeReq({ fontScale: 115 }), params);

    expect(res.status).toBe(200);
    expect(prismaMock.courseSetting.findUnique).not.toHaveBeenCalled();
    expect(prismaMock.courseSetting.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          userId: "u-owner",
          courseId: "c1",
          fontScale: 115,
        }),
      }),
    );
  });

  it.each([
    { label: "co-teacher ACCEPTED", user: { id: "u-co", role: "teacher" } },
    { label: "admin", user: { id: "u-admin", role: "admin" } },
  ])("returns 200 for $label", async ({ user }) => {
    mockedRequireAuth.mockResolvedValueOnce(user as never);
    mockedGetAccess.mockResolvedValueOnce(viewAccess({ ownerId: "u-owner", isOwnerOrAdmin: true }));
    prismaMock.courseSetting.findUnique.mockResolvedValueOnce(null);
    prismaMock.courseSetting.upsert.mockResolvedValueOnce({ fontScale: 120 });

    const res = await PUT(makeReq({ fontScale: 120 }), params);

    expect(res.status).toBe(200);
  });

  it.each([
    ["a learner", { id: "learner", role: "student" }, false],
    ["the course owner", { id: "owner1", role: "teacher" }, true],
    ["an admin", { id: "admin1", role: "admin" }, true],
  ])("ignores a background sent by %s", async (_who, actor, isOwnerOrAdmin) => {
    mockedRequireAuth.mockResolvedValueOnce(actor as never);
    mockedGetAccess.mockResolvedValueOnce(viewAccess({ ownerId: "owner1", isOwnerOrAdmin }));
    prismaMock.courseSetting.findUnique.mockResolvedValueOnce(null);
    prismaMock.courseSetting.upsert.mockResolvedValueOnce({ fontScale: 110 });

    const res = await PUT(makeReq({ bgType: "color", bgColor: "#fff", fontScale: 110 }), params);

    expect(res.status).toBe(200);
    const call = prismaMock.courseSetting.upsert.mock.calls[0][0];
    expect(call.update).toEqual({ fontScale: 110 });
    expect(call.create).not.toHaveProperty("bgType");
  });

  it("returns 400 on an out-of-range fontScale (zod validation)", async () => {
    mockedRequireAuth.mockResolvedValueOnce({ id: "u-student", role: "student" } as never);
    mockedGetAccess.mockResolvedValueOnce(viewAccess());

    const res = await PUT(makeReq({ fontScale: 999 }), params);

    expect(res.status).toBe(400);
    expect(prismaMock.courseSetting.upsert).not.toHaveBeenCalled();
  });
});
